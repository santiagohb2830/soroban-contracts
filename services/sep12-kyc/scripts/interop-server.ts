import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { stellarReaders } from "../src/stellar-registry.ts";
import type { SignerPolicy } from "../src/sep10.ts";
import { Store } from "../src/store.ts";

// Read only from the disposable registry recorded by the atomic-registry demo.
const evidence = JSON.parse(await readFile(new URL("../evidence/testnet-atomic-registry.json", import.meta.url), "utf8"));
const [mode, donor, organization, cosigner] = process.argv.slice(2);
if (mode && (mode !== "--offline" || ![donor, organization, cosigner].every(
  (account) => account && StrKey.isValidEd25519PublicKey(account),
))) throw new Error("Invalid offline fixture accounts");
const listener = createServer();
const db = new PGlite();
try {
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  if (!address || typeof address === "string") throw new Error("Expected a loopback address");
  const config = loadConfig({
    PUBLIC_URL: "http://127.0.0.1:" + address.port,
    DEMO_DB_DIR: ":memory:",
    SEP10_SIGNING_SECRET: Keypair.random().secret(),
    JWT_SECRET: randomBytes(32).toString("base64"),
    EXPEDIENT_DATA_KEY: randomBytes(32).toString("base64"),
    IDENTITY_REGISTRY_ID: evidence.contractId,
    STELLAR_READ_SOURCE: evidence.admin,
  });
  await db.exec(await readFile(new URL("../migrations/001-init.sql", import.meta.url), "utf8"));
  const store = new Store({ query: (sql, params) => db.query(sql, params) }, config.contractId);
  const { policy, registry } = stellarReaders(config);
  const offlinePolicy: SignerPolicy = {
    async load(account) {
      if (account === donor) return {
        threshold: 2, signers: [donor, cosigner].map((key) => ({ key, weight: 1 })),
      };
      return account === organization ? { threshold: 1, signers: [{ key: organization, weight: 1 }] } : null;
    },
  };
  listener.on("request", createApp(config, store, mode ? offlinePolicy : policy, mode
    ? { record: async () => null, isVerifier: async () => false }
    : registry));
  console.log(config.publicOrigin);
  process.stdin.resume();
  await once(process.stdin, "end");
} finally {
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  await db.close();
}
