import express from "express";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import type { Config } from "./config.ts";
import { createAudit } from "./audit.ts";
import { ApiError } from "./errors.ts";
import { createAuth } from "./sep10.ts";
import type { SignerPolicy } from "./sep10.ts";
import { createJury } from "./jury.ts";
import { createCustomers } from "./sep12.ts";
import type { Registry, RegistryWriter } from "./stellar-registry.ts";
import type { Store } from "./store.ts";
import { Networks } from "@stellar/stellar-sdk";
import { fileURLToPath } from "node:url";

export function createApp(config: Config, store: Store, policy: SignerPolicy, registry: Registry, writer?: RegistryWriter) {
  const auth = createAuth(config, store, policy);
  const customers = createCustomers(config, store, registry);
  const audit = createAudit(config, store, registry);
  const jury = createJury(config, customers, audit, writer);
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", 1);

  app.use((req, res, next) => {
    // Discovery, SEP-10 and the public KYB profile carry no cookies or bearer data, so any origin may read them.
    const discovery = req.path === "/.well-known/stellar.toml" || req.path === "/auth" || req.path.startsWith("/organizations/");
    const origin = req.get("origin");
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "no-referrer");
    res.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    if (config.publicOrigin.startsWith("https:")) res.set("Strict-Transport-Security", "max-age=31536000");
    if (discovery) res.set("Access-Control-Allow-Origin", "*");
    else {
      res.vary("Origin");
      if (origin && config.allowedOrigins.has(origin)) res.set("Access-Control-Allow-Origin", origin);
    }
    if (req.method === "OPTIONS") {
      res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
      res.sendStatus(204);
      return;
    }
    next();
  });

  let rateWindow = Date.now();
  const counts = new Map<string, number>();
  app.use((req, _res, next) => {
    if (Date.now() - rateWindow >= 60_000) {
      counts.clear();
      rateWindow = Date.now();
    }
    const key = req.ip ?? "unknown";
    const count = counts.get(key) ?? 0;
    if (count >= 120 || (!count && counts.size >= 4096)) {
      next(new ApiError(429, "RATE_LIMITED", "Try again in a minute"));
      return;
    }
    counts.set(key, count + 1);
    next();
  });

  const json = express.json({ limit: "32kb" });
  const urlencoded = express.urlencoded({ extended: false, limit: "32kb", parameterLimit: 16 });
  const multipart = multer({ limits: { fields: 16, fieldSize: 512, fieldNameSize: 64, fieldNestingDepth: 0, parts: 17, files: 0 } }).none();
  const authenticate = async (req: Request, res: Response, next: NextFunction) => {
    res.locals.account = await auth.authenticate(req.get("authorization"));
    next();
  };

  app.get("/.well-known/stellar.toml", (_req, res) => {
    res.type("text/plain").send([
      `NETWORK_PASSPHRASE = ${JSON.stringify(Networks.TESTNET)}`,
      `SIGNING_KEY = ${JSON.stringify(config.authSigner.publicKey())}`,
      `WEB_AUTH_ENDPOINT = ${JSON.stringify(config.publicOrigin + "/auth")}`,
      `KYC_SERVER = ${JSON.stringify(config.publicOrigin)}`, "",
      "[DOCUMENTATION]",
      `ORG_NAME = ${JSON.stringify("Truway · Portal de identidad (Legacy Ledger)")}`,
      `ORG_URL = ${JSON.stringify(config.portalUrl ?? config.publicOrigin)}`,
      `ORG_DESCRIPTION = ${JSON.stringify("Verificación KYC de donantes y KYB de fundaciones con SEP-10 y SEP-12 en Stellar Testnet. Datos ficticios cifrados; solo la huella queda on-chain.")}`, "",
    ].join("\n"));
  });

  if (config.rabetProbe) {
    const assets = {
      "/probe/": "../probe/index.html",
      "/probe/probe.js": "../probe/probe.js",
      "/probe/stellar-sdk.js": "../node_modules/@stellar/stellar-sdk/dist/stellar-sdk.min.js",
    };
    for (const [route, asset] of Object.entries(assets)) {
      app.get(route, (_req, res) => {
        res.set("Content-Security-Policy", "default-src 'self'; object-src 'none'; frame-ancestors 'none'");
        res.sendFile(fileURLToPath(new URL(asset, import.meta.url)));
      });
    }
  }
  app.get("/auth", async (req, res) => res.json(await auth.issue(req.query)));
  app.post("/auth", json, urlencoded, async (req, res) => res.json(await auth.exchange(req.body)));
  app.get("/customer", authenticate, async (req, res) => res.json(await customers.get(res.locals.account, req.query)));
  app.put("/customer", authenticate, json, urlencoded, multipart, async (req, res) => {
    res.status(202).json(await customers.put(res.locals.account, req.body));
  });
  app.delete("/customer/:account", authenticate, json, urlencoded, multipart, async (req, res) => {
    res.json(await customers.remove(res.locals.account, String(req.params.account), req.query, req.body));
  });
  app.get("/demo/customer/commitment", authenticate, async (req, res) => {
    res.json(await customers.ownCommitment(res.locals.account, req.query));
  });
  app.get("/demo/reviews/:account", authenticate, async (req, res) => {
    const account = String(req.params.account);
    const review = await customers.review(res.locals.account, account);
    await audit.record(res.locals.account, account); // Fail closed: no log entry, no dossier.
    res.json(review);
  });
  app.get("/demo/audit", authenticate, async (_req, res) => res.json(await audit.list(res.locals.account)));
  app.get("/demo/jury", (_req, res) => res.json(jury.info()));
  app.post("/demo/jury/approve", authenticate, json, async (req, res) => res.json(await jury.approve(res.locals.account, req.body)));
  app.get("/", (_req, res) => res.json({
    service: "Truway SEP-10 / SEP-12 (Stellar Testnet)",
    stellar_toml: config.publicOrigin + "/.well-known/stellar.toml",
    portal: config.portalUrl ?? null,
  }));
  app.get("/organizations/:account", async (req, res) => res.json(await customers.organization(String(req.params.account))));
  app.use((_req, res) => res.status(404).json({ error: "Endpoint not found", code: "NOT_FOUND" }));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      if (err.status === 401) res.set("WWW-Authenticate", "Bearer");
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    const parseStatus = typeof err === "object" && err !== null && "status" in err ? err.status : undefined;
    if (parseStatus === 413 || (err instanceof multer.MulterError && err.code !== "LIMIT_UNEXPECTED_FILE")) {
      res.status(413).json({ error: "Request too large", code: "REQUEST_TOO_LARGE" });
    } else if (parseStatus === 400 || err instanceof multer.MulterError) {
      res.status(400).json({ error: "Invalid request body", code: "INVALID_REQUEST" });
    } else {
      console.error("SEP service could not process a request");
      res.status(503).json({ error: "Service unavailable", code: "SERVICE_UNAVAILABLE" });
    }
  });
  return app;
}
