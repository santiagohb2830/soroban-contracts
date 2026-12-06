import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { Keypair, Networks, Transaction, TransactionBuilder, WebAuth, rpc, SorobanDataBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { SignJWT, decodeJwt } from "jose";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import type { SignerPolicy } from "../src/sep10.ts";
import { stellarReaders, type ChainRecord, type Registry } from "../src/stellar-registry.ts";
import { Store, type Database } from "../src/store.ts";

const schema = await readFile(new URL("../migrations/001-init.sql", import.meta.url), "utf8");
const samples = JSON.parse(await readFile(new URL("../fixtures/synthetic.json", import.meta.url), "utf8")) as {
  donor: Record<string, string>[]; organization: Record<string, string>[];
};
const registryId = "CCH3E7DYLWERETQ27VDT32ADJVGM7TWHWZOSQCOF3NDFZQLHTH57CEX4";
const alice = Keypair.random();
const bob = Keypair.random();
const verifier = Keypair.random();
const reader = Keypair.random();
const config = loadConfig({
  DATABASE_URL: "postgresql://unused",
  PUBLIC_URL: "http://localhost:8787",
  PORT: "8787",
  SEP10_SIGNING_SECRET: Keypair.random().secret(),
  JWT_SECRET: randomBytes(32).toString("base64"),
  EXPEDIENT_DATA_KEY: randomBytes(32).toString("base64"),
  IDENTITY_REGISTRY_ID: registryId,
  STELLAR_READ_SOURCE: reader.publicKey(),
});

async function setup(db = new PGlite(), registryOverride?: Registry) {
  await db.exec(schema);
  const sql: Database = { query: (text, params) => db.query(text, params) };
  const store = new Store(sql, config.contractId);
  const records = new Map<string, ChainRecord>();
  const approved = new Set([verifier.publicKey()]);
  const policies = new Map([alice, bob, verifier].map((key) => [
    key.publicKey(), { threshold: 1, signers: [{ key: key.publicKey(), weight: 1 }] },
  ]));
  const registry: Registry = registryOverride ?? {
    record: async (account) => records.get(account) ?? null,
    isVerifier: async (account) => approved.has(account),
  };
  let horizonRequests = 0;
  const policy: SignerPolicy = { load: async (account) => {
    horizonRequests++;
    return policies.get(account) ?? null;
  } };
  const app = createApp(config, store, policy, registry);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  function call(path: string, method = "GET", token?: string, body?: unknown) {
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    return fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  async function challenge(key: Keypair): Promise<string> {
    const res = await call(`/auth?account=${key.publicKey()}`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.network_passphrase, Networks.TESTNET);
    return data.transaction;
  }
  async function login(key: Keypair): Promise<string> {
    const transaction = sign(await challenge(key), key);
    const res = await call("/auth", "POST", undefined, { transaction });
    assert.equal(res.status, 200);
    return (await res.json()).token;
  }
  async function close() {
    await new Promise<void>((done) => server.close(() => done()));
    await db.close();
  }
  return { base, db, store, records, approved, policies, call, challenge, login, close, horizonRequests: () => horizonRequests };
}

function sign(xdr: string, key: Keypair, network = Networks.TESTNET): string {
  const tx = TransactionBuilder.fromXDR(xdr, network);
  assert.ok(tx instanceof Transaction);
  tx.sign(key);
  return tx.toXDR();
}

async function fixture(t: TestContext) {
  const ctx = await setup();
  t.after(() => ctx.close());
  return ctx;
}

test("SEP-1 discovery and SEP-10 use zero sequence, both signatures, JWT and CORS", async (t) => {
  const ctx = await fixture(t);
  const discovery = await ctx.call("/.well-known/stellar.toml");
  assert.equal(discovery.headers.get("access-control-allow-origin"), "*");
  assert.match(await discovery.text(), /WEB_AUTH_ENDPOINT = "http:\/\/localhost:8787\/auth"/);
  const preflight = await ctx.call("/auth", "OPTIONS");
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("access-control-allow-methods") ?? "", /POST/);
  const challenge = await ctx.challenge(alice);
  const tx = WebAuth.readChallengeTx(challenge, config.authSigner.publicKey(), Networks.TESTNET, config.homeDomain, config.webAuthDomain).tx;
  assert.equal(tx.sequence, "0");
  assert.equal(tx.signatures.length, 1);
  const signed = TransactionBuilder.fromXDR(sign(challenge, alice), Networks.TESTNET);
  assert.equal(signed.signatures.length, 2);
  assert.deepEqual(Buffer.from(signed.hash()), Buffer.from(tx.hash()));
  const tokenResponse = await ctx.call("/auth", "POST", undefined, { transaction: signed.toXDR() });
  assert.equal(tokenResponse.status, 200);
  const payload = decodeJwt((await tokenResponse.json()).token);
  assert.equal(payload.sub, alice.publicKey());
  assert.equal(payload.iss, config.publicOrigin);
  assert.equal(payload.exp! - payload.iat!, 900);
});

test("SEP-10 rejects wrong signer, wrong network, altered challenge, expiration and insufficient signers", async (t) => {
  const ctx = await fixture(t);
  const challenge = await ctx.challenge(alice);
  for (const transaction of [challenge, sign(challenge, bob), sign(challenge, alice, Networks.PUBLIC), "not-xdr"]) {
    assert.equal((await ctx.call("/auth", "POST", undefined, { transaction })).status, 400);
  }

  const forged = WebAuth.buildChallengeTx(
    config.authSigner, alice.publicKey(), config.homeDomain, 300, Networks.TESTNET, config.webAuthDomain,
  );
  const beforeUnknown = ctx.horizonRequests();
  assert.equal((await ctx.call("/auth", "POST", undefined, { transaction: sign(forged, alice) })).status, 400);
  assert.equal(ctx.horizonRequests(), beforeUnknown);
  const expired = WebAuth.buildChallengeTx(
    config.authSigner, alice.publicKey(), config.homeDomain, 1, Networks.TESTNET, config.webAuthDomain,
  );
  await delay(1_100);
  assert.equal((await ctx.call("/auth", "POST", undefined, { transaction: sign(expired, alice) })).status, 400);
  ctx.policies.get(alice.publicKey())!.threshold = 2;
  assert.equal((await ctx.call("/auth", "POST", undefined, { transaction: sign(challenge, alice) })).status, 400);
});

test("SEP-10 only issues one token across simultaneous requests and supports URL-encoded XDR", async (t) => {
  const ctx = await fixture(t);
  const transaction = sign(await ctx.challenge(alice), alice);
  const res = await Promise.all(Array.from({ length: 8 }, () => ctx.call("/auth", "POST", undefined, { transaction })));
  assert.equal(res.filter(({ status }) => status === 200).length, 1);
  assert.equal(res.filter(({ status }) => status === 400).length, 7);
  const beforeReplay = ctx.horizonRequests();
  assert.equal((await ctx.call("/auth", "POST", undefined, { transaction })).status, 400);
  assert.equal(ctx.horizonRequests(), beforeReplay);
  const form = new URLSearchParams({ transaction: sign(await ctx.challenge(bob), bob) });
  const formResponse = await fetch(ctx.base + "/auth", { method: "POST", body: form });
  assert.equal(formResponse.status, 200);
  assert.equal(decodeJwt((await formResponse.json()).token).sub, bob.publicKey());
});

test("SEP-10 accepts medium threshold zero only with a positive-weight client signature", async (t) => {
  const ctx = await fixture(t);
  ctx.policies.set(alice.publicKey(), {
    threshold: 0,
    signers: [
      { key: alice.publicKey(), weight: 1 },
      { key: bob.publicKey(), weight: 0 },
      { key: config.authSigner.publicKey(), weight: 100 },
    ],
  });
  const challenge = await ctx.challenge(alice);
  for (const transaction of [challenge, sign(challenge, bob), sign(challenge, verifier)]) {
    assert.equal((await ctx.call("/auth", "POST", undefined, { transaction })).status, 400);
  }
  const answer = await ctx.call("/auth", "POST", undefined, { transaction: sign(challenge, alice) });
  assert.equal(answer.status, 200);
  assert.equal(decodeJwt((await answer.json()).token).sub, alice.publicKey());
});

test("SEP-10 enforces the full medium threshold for distinct client signers", async (t) => {
  const ctx = await fixture(t);
  ctx.policies.set(alice.publicKey(), {
    threshold: 3,
    signers: [
      { key: alice.publicKey(), weight: 2 },
      { key: bob.publicKey(), weight: 1 },
      { key: config.authSigner.publicKey(), weight: 100 },
    ],
  });
  const challenge = await ctx.challenge(alice);
  const signedOnce = sign(challenge, alice);
  for (const transaction of [signedOnce, sign(challenge, bob), sign(signedOnce, alice), sign(signedOnce, verifier)]) {
    assert.equal((await ctx.call("/auth", "POST", undefined, { transaction })).status, 400);
  }
  const answer = await ctx.call("/auth", "POST", undefined, { transaction: sign(signedOnce, bob) });
  assert.equal(answer.status, 200);
  assert.equal(decodeJwt((await answer.json()).token).sub, alice.publicKey());
});

test("SEP-12 discovers fields, rejects unauthorized access, encrypts fixtures and isolates customer operations", async (t) => {
  const ctx = await fixture(t);
  const tokenA = await ctx.login(alice);
  const tokenB = await ctx.login(bob);
  assert.equal((await ctx.call("/customer")).status, 401);
  assert.equal((await ctx.call("/customer", "GET", tokenA + "x")).status, 401);

  const fields = await (await ctx.call("/customer?type=organization", "GET", tokenA)).json();
  assert.equal(fields.status, "NEEDS_INFO");
  assert.ok(fields.fields["organization.VAT_number"]);
  assert.equal((await ctx.call("/customer", "PUT", tokenA, { type: "donor", first_name: "Real input" })).status, 400);
  const input = { type: "organization", ...samples.organization[0] };
  const writes = await Promise.all(Array.from({ length: 5 }, () => ctx.call("/customer", "PUT", tokenA, input)));
  assert.ok(writes.every((res) => res.status === 202));
  const ids = new Set((await Promise.all(writes.map((res) => res.json()))).map(({ id }) => id));
  assert.equal(ids.size, 1);
  const [id] = ids;
  const info = await (await ctx.call(`/demo/customer/commitment?id=${id}`, "GET", tokenA)).json();
  assert.equal(info.revision, 1);
  assert.match(info.dataHash, /^[a-f0-9]{64}$/);
  assert.equal((await ctx.call(`/customer?id=${id}`, "GET", tokenB)).status, 404);
  assert.equal((await ctx.call("/customer", "PUT", tokenB, { ...input, id })).status, 404);
  assert.equal((await ctx.call(`/demo/customer/commitment?id=${id}`, "GET", tokenB)).status, 404);
  assert.equal((await ctx.call(`/customer/${alice.publicKey()}`, "DELETE", tokenB)).status, 401);
  assert.equal((await ctx.call(`/demo/reviews/${alice.publicKey()}`, "GET", tokenB)).status, 403);
  assert.equal((await ctx.call(`/customer/${alice.publicKey()}?memo=42`, "DELETE", tokenA)).status, 400);
  assert.equal((await ctx.call(`/customer/${alice.publicKey()}`, "DELETE", tokenA, { memo: "42" })).status, 400);
  const { rows } = await ctx.db.query<{ encrypted: Record<string, string> }>("SELECT encrypted FROM customers");
  assert.deepEqual(Object.keys(rows[0].encrypted).sort(), ["ciphertext", "iv", "tag"]);
  assert.ok(!JSON.stringify(rows[0]).includes(samples.organization[0]["organization.name"]));
  assert.equal((await ctx.call(`/customer/${alice.publicKey()}`, "DELETE", tokenA)).status, 200);
  assert.equal((await ctx.call(`/customer?id=${id}`, "GET", tokenA)).status, 404);
  assert.equal((await ctx.db.query("SELECT id FROM customers")).rows.length, 0);
});

test("SEP-12 accepts supported text transports and rejects expired or mis-scoped JWTs", async (t) => {
  const ctx = await fixture(t);
  const token = await ctx.login(alice);
  const requestHeaders = { Authorization: `Bearer ${token}` };
  const textFields = { type: "donor", ...samples.donor[0] };
  const multipart = new FormData();
  for (const [name, value] of Object.entries(textFields)) multipart.set(name, value);
  const first = await fetch(ctx.base + "/customer", { method: "PUT", headers: requestHeaders, body: multipart });
  assert.equal(first.status, 202);
  const { id } = await first.json();
  const form = await fetch(ctx.base + "/customer", {
    method: "PUT", headers: requestHeaders, body: new URLSearchParams(textFields),
  });
  assert.equal(form.status, 202);
  assert.equal((await form.json()).id, id);
  multipart.set("photo", new Blob(["synthetic"]), "demo.txt");
  const attachment = await fetch(ctx.base + "/customer", { method: "PUT", headers: requestHeaders, body: multipart });
  assert.ok([400, 413].includes(attachment.status));
  const now = Math.floor(Date.now() / 1000);
  for (const [audience, expires] of [[config.publicOrigin + "/customer", now - 1], ["https://other.example/customer", now + 300]] as const) {
    const invalid = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(config.publicOrigin).setAudience(audience).setSubject(alice.publicKey())
      .setIssuedAt(now - 60).setExpirationTime(expires).setJti("fixture")
      .sign(config.jwtKey);
    assert.equal((await ctx.call("/customer", "GET", invalid)).status, 401);
  }
});

test("Reconciles matching on-chain submissions, denies wrong commitments and allows same-kind resubmission", async (t) => {
  const ctx = await fixture(t);
  const tokenA = await ctx.login(alice);
  const tokenV = await ctx.login(verifier);
  const account = alice.publicKey();
  const draft = await ctx.call("/customer", "PUT", tokenA, { type: "donor", ...samples.donor[0] });
  assert.equal(draft.status, 202);
  const { id } = await draft.json();
  const path = `/demo/customer/commitment?id=${id}`;
  const commitment = await (await ctx.call(path, "GET", tokenA)).json();
  assert.equal(commitment.linked, false);
  const status = async () => (await (await ctx.call("/customer", "GET", tokenA)).json()).status;
  assert.equal(await status(), "PROCESSING");

  ctx.records.set(account, { kind: "donor", status: "Pending", hash: "f".repeat(64) });
  assert.equal((await ctx.call(`/demo/reviews/${account}`, "GET", tokenV)).status, 409);
  ctx.records.set(account, { kind: "donor", status: "Pending", hash: commitment.dataHash });
  const review = await ctx.call(`/demo/reviews/${account}`, "GET", tokenV);
  assert.equal(review.status, 200);
  assert.deepEqual((await review.json()).fields, samples.donor[0]);
  assert.equal((await ctx.call("/customer", "PUT", tokenA, { type: "donor", ...samples.donor[1] })).status, 409);
  ctx.approved.clear();
  assert.equal((await ctx.call(`/demo/reviews/${account}`, "GET", tokenV)).status, 403);
  ctx.records.get(account)!.status = "Verified";
  assert.equal(await status(), "ACCEPTED");
  ctx.records.get(account)!.kind = "organization";
  assert.equal(await status(), "PROCESSING");
  ctx.records.set(account, { kind: "donor", status: "Revoked", hash: commitment.dataHash });
  assert.equal(await status(), "NEEDS_INFO");
  assert.equal((await ctx.call("/customer", "PUT", tokenA, { type: "organization", ...samples.organization[0] })).status, 409);
  assert.equal((await ctx.call("/customer", "PUT", tokenA, { type: "donor", ...samples.donor[1] })).status, 202);
  const next = await (await ctx.call(path, "GET", tokenA)).json();
  assert.equal(next.revision, 2);
  assert.notEqual(next.dataHash, commitment.dataHash);
  assert.equal(next.linked, false);
  ctx.records.set(account, { kind: "donor", status: "Verified", hash: next.dataHash });
  assert.equal(await status(), "ACCEPTED");
});

test("Persistent PostgreSQL storage retains the encrypted revision and consumed challenge across restarts", async (t) => {
  const root = resolve(tmpdir());
  const dir = await mkdtemp(join(root, "truway-sep-test-"));
  const data = join(dir, "pg");
  t.after(async () => {
    assert.ok(resolve(dir).startsWith(join(root, "truway-sep-test-")) && resolve(dir).startsWith(root + sep));
    await rm(dir, { recursive: true, force: true });
  });

  let ctx = await setup(new PGlite(data));
  const transaction = sign(await ctx.challenge(alice), alice);
  const response = await ctx.call("/auth", "POST", undefined, { transaction });
  assert.equal(response.status, 200);
  const { token } = await response.json();
  const { id } = await (await ctx.call("/customer", "PUT", token, { type: "donor", ...samples.donor[0] })).json();
  const path = `/demo/customer/commitment?id=${id}`;
  const before = await (await ctx.call(path, "GET", token)).json();
  await ctx.close();

  ctx = await setup(new PGlite(data));
  try {
    assert.deepEqual(await (await ctx.call(path, "GET", token)).json(), before);
    assert.equal((await ctx.call("/auth", "POST", undefined, { transaction })).status, 400);
  } finally {
    await ctx.close();
  }
});

test("SEP-12 lang preserves SEP-9 field names and defaults to English", async (t) => {
  const ctx = await fixture(t);
  const token = await ctx.login(alice);
  for (const kind of ["donor", "organization"] as const) {
    const en = await ctx.call(`/customer?type=${kind}`, "GET", token);
    const es = await ctx.call(`/customer?type=${kind}&lang=es`, "GET", token);
    assert.equal(en.status, 200);
    assert.equal(es.status, 200);
    const english = await en.json();
    const spanish = await es.json();
    assert.equal(spanish.status, "NEEDS_INFO");
    assert.deepEqual(Object.keys(spanish.fields).sort(), Object.keys(samples[kind][0]).sort());
    for (const name of Object.keys(english.fields)) {
      assert.equal(spanish.fields[name].type, "string");
      assert.notEqual(spanish.fields[name].description, english.fields[name].description);
    }
  }
  assert.equal((await ctx.call("/customer?lang=es&lang=en", "GET", token)).status, 400);
});

test("Only the assigned verifier receives pending fields and failures never disclose fixtures or tokens", async (t) => {
  const ctx = await fixture(t);
  const tokenA = await ctx.login(alice);
  const tokenB = await ctx.login(bob);
  const tokenV = await ctx.login(verifier);
  const fixtureFields = samples.donor[0];
  const account = alice.publicKey();
  const created = await ctx.call("/customer", "PUT", tokenA, fixtureFields);
  assert.equal(created.status, 202);
  const { id } = await created.json();
  const commitment = await (await ctx.call(`/demo/customer/commitment?id=${id}`, "GET", tokenA)).json();
  ctx.records.set(account, { kind: "donor", status: "Pending", hash: commitment.dataHash });

  const reviewPath = `/demo/reviews/${account}`;
  const allowed = await ctx.call(reviewPath, "GET", tokenV);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("cache-control"), "no-store");
  assert.deepEqual((await allowed.json()).fields, fixtureFields);
  ctx.approved.add(account); // An appointed account still cannot review itself.
  const responses = [
    [await ctx.call(reviewPath, "GET", tokenA), 403],
    [await ctx.call(reviewPath, "GET", tokenB), 403],
    [await ctx.call(`/customer?id=${id}`, "GET", tokenB), 404],
    [await ctx.call(`/customer?account=${account}`, "GET", tokenB), 404],
    [await ctx.call(`/customer?access_token=${encodeURIComponent(tokenA)}`), 401],
    [await ctx.call("/customer", "GET", tokenA.replace(/^[^.]+/, "eyJhbGciOiJub25lIn0")), 401],
    [await ctx.call(`/customer?id=${id}`, "GET", tokenA), 200],
  ] as const;
  ctx.approved.delete(verifier.publicKey());
  const removed = await ctx.call(reviewPath, "GET", tokenV);
  assert.equal(removed.status, 403);

  const logged = t.mock.method(console, "error", () => {});
  t.mock.method(ctx.store, "customer", async () => {
    throw new Error(JSON.stringify({ fixtureFields, tokenA }));
  });
  const failure = await ctx.call("/customer", "GET", tokenA);
  assert.equal(failure.status, 503);
  assert.deepEqual(await failure.clone().json(), { error: "Service unavailable", code: "SERVICE_UNAVAILABLE" });
  const outputs = (await Promise.all([...responses.map(([res, status]) => {
    assert.equal(res.status, status);
    assert.equal(res.headers.get("cache-control"), "no-store");
    return res.text();
  }), removed.text(), failure.text()])).join("\n") + JSON.stringify(logged.mock.calls.map((call) => call.arguments));
  assert.equal(logged.mock.callCount(), 1);
  for (const secret of [tokenA, tokenB, tokenV, ...Object.values(fixtureFields)]) {
    assert.ok(!outputs.includes(secret), "Sensitive fixture value or token was disclosed");
  }
});

test("RPC outages, invalid replies and archived reads cannot return an approved identity", async (t) => {
  type Simulation = Awaited<ReturnType<rpc.Server["simulateTransaction"]>>;
  const transactionData = new SorobanDataBuilder();
  function simulation(retval: xdr.ScVal) {
    return { _parsed: true as const, id: "test", latestLedger: 100, events: [],
      minResourceFee: "0", transactionData, result: { auth: [], retval } };
  }
  let reply: Simulation | Error = simulation(xdr.ScVal.scvVoid());
  const { registry } = stellarReaders(config, {
    simulateTransaction: async () => {
      if (reply instanceof Error) throw reply;
      return reply;
    },
  });
  const ctx = await setup(new PGlite(), registry);
  t.after(() => ctx.close());
  const token = await ctx.login(alice);
  const reviewer = await ctx.login(verifier);
  const res = await ctx.call("/customer", "PUT", token, samples.donor[0]);
  assert.equal(res.status, 202);
  const { id } = await res.json();
  const path = `/demo/customer/commitment?id=${id}`;
  const { dataHash } = await (await ctx.call(path, "GET", token)).json();
  const live = simulation(nativeToScVal({
    kind: ["Donor"], status: ["Verified"], data_hash: Buffer.from(dataHash, "hex"),
  }));
  reply = live;
  assert.equal((await (await ctx.call("/customer", "GET", token)).json()).status, "ACCEPTED");

  for (const outage of [
    new Error("RPC timeout"),
    { _parsed: true as const, id: "test", latestLedger: 100, events: [], error: "RPC simulation failed" },
    simulation(nativeToScVal("malformed record")),
    { ...live, restorePreamble: { minResourceFee: "0", transactionData } },
  ]) {
    reply = outage;
    for (const [endpoint, jwt] of [
      ["/customer", token], [path, token], [`/demo/reviews/${alice.publicKey()}`, reviewer],
    ] as const) {
      const response = await ctx.call(endpoint, "GET", jwt);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: "The service could not complete the check", code: "SERVICE_UNAVAILABLE" });
    }
  }
  reply = live;
  assert.equal((await (await ctx.call("/customer", "GET", token)).json()).status, "ACCEPTED");
});

test("An expired stored challenge cannot authenticate and is pruned on the next issue", async (t) => {
  const ctx = await fixture(t);
  const transaction = sign(await ctx.challenge(alice), alice);
  await ctx.db.query("UPDATE sep10_challenges SET expires_at = CURRENT_TIMESTAMP - INTERVAL '1 second'");
  const denied = await ctx.call("/auth", "POST", undefined, { transaction });
  assert.equal(denied.status, 400);
  const body = await denied.json();
  assert.ok(!("token" in body));
  await ctx.challenge(bob);
  const { rows } = await ctx.db.query("SELECT account FROM sep10_challenges");
  assert.deepEqual(rows, [{ account: bob.publicKey() }]);
});

test("Ciphertext tampering cannot inherit an otherwise verified ledger record", async (t) => {
  const ctx = await fixture(t);
  const token = await ctx.login(alice);
  const saved = await ctx.call("/customer", "PUT", token, samples.donor[0]);
  assert.equal(saved.status, 202);
  const { id } = await saved.json();
  const committed = await (await ctx.call(`/demo/customer/commitment?id=${id}`, "GET", token)).json();
  ctx.records.set(alice.publicKey(), { kind: "donor", status: "Verified", hash: committed.dataHash });
  assert.equal((await (await ctx.call("/customer", "GET", token)).json()).status, "ACCEPTED");
  const { rows: [row] } = await ctx.db.query<{ encrypted: { ciphertext: string } }>(
    "SELECT encrypted FROM customers WHERE id=$1", [id],
  );
  await ctx.db.query("UPDATE customers SET data_hash=$1 WHERE id=$2", ["f".repeat(64), id]);
  ctx.records.get(alice.publicKey())!.hash = "f".repeat(64);
  assert.equal((await ctx.call("/customer", "GET", token)).status, 503);
  await ctx.db.query("UPDATE customers SET data_hash=$1 WHERE id=$2", [committed.dataHash, id]);
  ctx.records.get(alice.publicKey())!.hash = committed.dataHash;
  const bytes = Buffer.from(row.encrypted.ciphertext, "base64");
  bytes[0] ^= 1;
  await ctx.db.query(
    "UPDATE customers SET encrypted = jsonb_set(encrypted, '{ciphertext}', to_jsonb($1::text)) WHERE id=$2",
    [bytes.toString("base64"), id],
  );
  for (const path of ["/customer", `/demo/customer/commitment?id=${id}`]) {
    const failure = await ctx.call(path, "GET", token);
    assert.equal(failure.status, 503);
    assert.equal((await failure.json()).code, "SERVICE_UNAVAILABLE");
  }
});
