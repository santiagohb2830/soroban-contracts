import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  Address, BASE_FEE, Contract, Keypair, Networks, Operation, Transaction,
  TransactionBuilder, nativeToScVal, rpc, scValToNative,
} from "@stellar/stellar-sdk";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { stellarReaders } from "../src/stellar-registry.ts";
import { Store } from "../src/store.ts";

type StellarOperation = Parameters<TransactionBuilder["addOperation"]>[0];

if (process.env.RUN_TESTNET_E2E !== "1") {
  throw new Error("Set RUN_TESTNET_E2E=1 to fund temporary accounts and send transactions on testnet");
}

const sourceId = "CCH3E7DYLWERETQ27VDT32ADJVGM7TWHWZOSQCOF3NDFZQLHTH57CEX4";
const wasmHash = "d7080c2349c1488d02c9fc3db934283c3043dd34f1cdc64653469305458a1392";
const network = Networks.TESTNET;
const chain = new rpc.Server("https://soroban-testnet.stellar.org", { timeout: 12_000 });
const samples = JSON.parse(await readFile(new URL("../fixtures/synthetic.json", import.meta.url), "utf8")) as {
  donor: Record<string, string>[]; organization: Record<string, string>[];
};
const toAddress = (account: Keypair) => Address.fromString(account.publicKey()).toScVal();
const toKind = (name: string) => nativeToScVal([nativeToScVal(name, { type: "symbol" })]);
const admin = Keypair.random();
const verifier = Keypair.random();
const donor = Keypair.random();
const organization = Keypair.random();

async function fund(key: Keypair) {
  const address = key.publicKey();
  const response = await fetch(`https://friendbot.stellar.org/?addr=${address}`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Friendbot returned HTTP ${response.status}`);
  await response.arrayBuffer();
}

async function build(signer: Keypair, op: StellarOperation) {
  return new TransactionBuilder(await chain.getAccount(signer.publicKey()), { fee: BASE_FEE, networkPassphrase: network })
    .addOperation(op).setTimeout(90).build();
}

async function send(label: string, signer: Keypair, op: StellarOperation) {
  const tx = await chain.prepareTransaction(await build(signer, op));
  tx.sign(signer);
  let sent = await chain.sendTransaction(tx);
  for (let attempt = 0; sent.status === "TRY_AGAIN_LATER" && attempt < 2; attempt++) {
    await delay(1_000);
    sent = await chain.sendTransaction(tx);
  }
  if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
    throw new Error(`${label}: Stellar RPC rejected submission (${sent.status})`);
  }
  const result = await chain.pollTransaction(sent.hash, { attempts: 25 });
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`${label}: transaction ${sent.hash} ended in ${result.status}`);
  }
  console.log(`${label}: ${sent.hash}`);
  return { hash: sent.hash, ledger: result.ledger, returnValue: result.returnValue };
}

const wasm = await chain.getContractWasmByContractId(sourceId);
assert.equal(createHash("sha256").update(wasm).digest("hex"), wasmHash, "Shared WASM changed, review its manifest");
await Promise.all([admin, verifier, donor, organization].map(fund));
console.log("Four temporary testnet accounts funded with Friendbot");

const deployment = await send("deploy isolated registry", admin, Operation.createCustomContract({
  address: Address.fromString(admin.publicKey()),
  wasmHash: Buffer.from(wasmHash, "hex"),
}));
assert.ok(deployment.returnValue, "Deployment returned no contract address");
const contractId = scValToNative(deployment.returnValue);
assert.equal(typeof contractId, "string");
assert.notEqual(contractId, sourceId);
const contract = new Contract(contractId);
const initialized = await send("init", admin, contract.call("init", toAddress(admin)));
const appointed = await send("add_verifier", admin, contract.call("add_verifier", toAddress(verifier)));

const config = loadConfig({
  PUBLIC_URL: "http://127.0.0.1:8789",
  PORT: "8789",
  DEMO_DB_DIR: ":memory:",
  SEP10_SIGNING_SECRET: Keypair.random().secret(),
  JWT_SECRET: randomBytes(32).toString("base64"),
  EXPEDIENT_DATA_KEY: randomBytes(32).toString("base64"),
  IDENTITY_REGISTRY_ID: contractId,
  STELLAR_READ_SOURCE: admin.publicKey(),
});
const db = new PGlite();
await db.exec(await readFile(new URL("../migrations/001-init.sql", import.meta.url), "utf8"));
const store = new Store({ query: (sql, params) => db.query(sql, params) }, contractId);
const { registry, policy } = stellarReaders(config);
const server = createApp(config, store, policy, registry).listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert.ok(address && typeof address === "object");
const base = `http://127.0.0.1:${address.port}`;

async function call(path: string, method = "GET", token?: string, body?: unknown, expected = 200) {
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(base + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20_000),
  });
  const value = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${value.error ?? response.status}`);
  return value;
}

async function login(signer: Keypair) {
  const challenge = await call(`/auth?account=${signer.publicKey()}`);
  assert.equal(challenge.network_passphrase, network);
  const tx = TransactionBuilder.fromXDR(challenge.transaction, network);
  assert.ok(tx instanceof Transaction);
  tx.sign(signer);
  const { token } = await call("/auth", "POST", undefined, { transaction: tx.toXDR() });
  assert.equal(typeof token, "string");
  return token as string;
}

async function checkPublic(signer: Keypair, kind: string) {
  const simulation = await chain.simulateTransaction(await build(admin, contract.call("is_verified", toAddress(signer), toKind(kind))));
  assert.ok(rpc.Api.isSimulationSuccess(simulation) && simulation.result);
  return scValToNative(simulation.result.retval);
}

async function flow(type: "donor" | "organization", account: Keypair, verifierToken: string) {
  const kind = type === "donor" ? "Donor" : "Org";
  const action = type === "donor" ? "submit_kyc" : "submit_kyb";
  const owner = account.publicKey();
  const token = await login(account);
  const empty = await call(`/customer?type=${type}`, "GET", token);
  assert.equal(empty.status, "NEEDS_INFO");
  const { id } = await call("/customer", "PUT", token, { type, ...samples[type][0] }, 202);
  assert.equal((await call("/customer", "PUT", token, { id, type, ...samples[type][0] }, 202)).id, id);
  const query = `/demo/customer/commitment?id=${id}`;
  const commitment = await call(query, "GET", token);
  assert.equal(commitment.contractId, contractId);
  assert.equal(commitment.linked, false);
  assert.match(commitment.dataHash, /^[a-f0-9]{64}$/);

  const submitted = await send(`${type} ${action}`, account,
    contract.call(action, toAddress(account), nativeToScVal(Buffer.from(commitment.dataHash, "hex"), { type: "bytes" })));
  const pending = await call(query, "GET", token);
  assert.equal(pending.linked, true);
  assert.equal(pending.chainStatus, "Pending");
  assert.equal((await call(`/customer?id=${id}`, "GET", token)).status, "PROCESSING");
  assert.equal(await checkPublic(account, kind), false);
  const reviewRoute = `/demo/reviews/${owner}`;
  await call(reviewRoute, "GET", token, undefined, 403);
  const review = await call(reviewRoute, "GET", verifierToken);
  assert.equal(review.commitment.dataHash, commitment.dataHash);
  assert.deepEqual(review.fields, samples[type][0]);

  const verified = await send(`${type} verify`, verifier, contract.call("verify", toAddress(verifier), toAddress(account)));
  assert.equal((await call(`/customer?id=${id}`, "GET", token)).status, "ACCEPTED");
  assert.equal(await checkPublic(account, kind), true);
  assert.equal(await checkPublic(account, kind === "Donor" ? "Org" : "Donor"), false);
  const revoked = await send(`${type} revoke`, verifier, contract.call("revoke", toAddress(verifier), toAddress(account)));
  assert.equal((await call(query, "GET", token)).chainStatus, "Revoked");
  assert.equal((await call(`/customer?id=${id}`, "GET", token)).status, "NEEDS_INFO");
  assert.equal(await checkPublic(account, kind), false);
  await call(reviewRoute, "GET", verifierToken, undefined, 409);

  return { owner, kind, token, id, dataHash: commitment.dataHash, submitted, verified, revoked };
}

try {
  const verifierToken = await login(verifier);
  const kyc = await flow("donor", donor, verifierToken);
  const kyb = await flow("organization", organization, verifierToken);
  await call(`/customer?id=${kyc.id}`, "GET", kyb.token, undefined, 404);
  await call(`/customer?id=${kyb.id}`, "GET", kyc.token, undefined, 404);
  const events = (await chain.getEvents({
    filters: [{ type: "contract", contractIds: [contractId] }],
    startLedger: deployment.ledger,
    limit: 100,
  })).events;
  const observed = events.map((event) => ({
    hash: event.txHash, ledger: event.ledger, name: scValToNative(event.topic[0]),
    subject: scValToNative(event.topic[1]), data: scValToNative(event.value),
  }));
  assert.ok(observed.find((event) =>
    event.name === "verifier_added" && event.hash === appointed.hash && event.subject === verifier.publicKey()));
  for (const entry of [kyc, kyb]) {
    const expected = [
      { name: "identity_submitted", hash: entry.submitted.hash },
      { name: "identity_verified", hash: entry.verified.hash },
      { name: "identity_revoked", hash: entry.revoked.hash },
    ];
    for (const item of expected) {
      const event = observed.find((value) => value.hash === item.hash && value.name === item.name);
      assert.ok(event);
      assert.equal(event.subject, entry.owner);
      assert.equal(event.data.kind[0], entry.kind);
      if (item.name === "identity_submitted") {
        assert.equal(Buffer.from(event.data.data_hash).toString("hex"), entry.dataHash);
      } else {
        assert.equal(event.data.verifier, verifier.publicKey());
      }
    }
  }
  console.log("Validated the verifier appointment and six lifecycle events by RPC");

  await mkdir("evidence", { recursive: true });
  const evidenceFile = `evidence/testnet-sep-e2e-${Date.now()}.json`;
  await writeFile(evidenceFile, JSON.stringify({
    network: "testnet", recordedAt: new Date().toISOString(), contractId, wasmHash,
    deployment: deployment.hash, initialized: initialized.hash, appointed: appointed.hash,
    donor: { account: kyc.owner, submitted: kyc.submitted.hash, verified: kyc.verified.hash, revoked: kyc.revoked.hash },
    organization: { account: kyb.owner, submitted: kyb.submitted.hash, verified: kyb.verified.hash, revoked: kyb.revoked.hash },
    events: observed.map(({ hash, ledger, name, subject }) => ({ hash, ledger, name, subject })),
  }, null, 2) + "\n", { flag: "wx" });
  console.log(`Isolated contract: ${contractId}; ${evidenceFile}`);
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.close();
}
