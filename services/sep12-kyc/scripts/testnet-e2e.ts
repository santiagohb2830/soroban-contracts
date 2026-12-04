import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  Address, Contract, Keypair, Operation, Transaction,
  TransactionBuilder, nativeToScVal, rpc, scValToNative,
} from "@stellar/stellar-sdk";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { stellarReaders } from "../src/stellar-registry.ts";
import { Store } from "../src/store.ts";

import { build, chain, checkTestnet, fund, network, read, requireTestnetOptIn, send, toAddress, toKind } from "./testnet-helpers.ts";

requireTestnetOptIn();

const sourceId = "CCH3E7DYLWERETQ27VDT32ADJVGM7TWHWZOSQCOF3NDFZQLHTH57CEX4";
const legacyWasmHash = "d7080c2349c1488d02c9fc3db934283c3043dd34f1cdc64653469305458a1392";
const registryWasmPath = process.env.REGISTRY_WASM;
const samples = JSON.parse(await readFile(new URL("../fixtures/synthetic.json", import.meta.url), "utf8")) as {
  donor: Record<string, string>[]; organization: Record<string, string>[];
};
const admin = Keypair.random();
const verifier = Keypair.random();
const donor = Keypair.random();
const organization = Keypair.random();

const wasm = registryWasmPath ? await readFile(registryWasmPath) : await chain.getContractWasmByContractId(sourceId);
const wasmHash = createHash("sha256").update(wasm).digest("hex");
if (!registryWasmPath) assert.equal(wasmHash, legacyWasmHash, "Shared WASM changed, review its manifest");
await checkTestnet();
await Promise.all([admin, verifier, donor, organization].map(fund));
console.log("Four temporary testnet accounts funded with Friendbot");

const uploaded = registryWasmPath
  ? await send("upload registry WASM", admin, Operation.uploadContractWasm({ wasm }))
  : undefined;
async function assertMissingSignature(signer: Keypair, op: Parameters<typeof build>[1]) {
  const tx = await build(signer, op);
  // A different constructor signer can require non-root authorization.
  const recorded = await chain.simulateTransaction(tx, undefined, "record_allow_nonroot");
  assert.ok(rpc.Api.isSimulationSuccess(recorded),
    rpc.Api.isSimulationError(recorded) ? recorded.error : "Expected an authorization recording");
  const prepared = rpc.assembleTransaction(tx, recorded).build();
  const denied = await chain.simulateTransaction(prepared, undefined, "enforce");
  assert.ok(rpc.Api.isSimulationError(denied), "Expected unsigned authorization to fail");
  const errors = denied.events.flatMap((entry) => entry.event.body.v0.topics)
    .filter((value) => value.type === "scvError");
  assert.ok(/Error\(Auth,/.test(denied.error) ||
    errors.some((value) => value.error.type === "sceAuth"), denied.error);
}

if (registryWasmPath) {
  await assertMissingSignature(donor, Operation.createCustomContract({
    address: Address.fromString(donor.publicKey()),
    wasmHash: Buffer.from(wasmHash, "hex"),
    constructorArgs: [toAddress(admin)],
  }));
  console.log("Enforced authorization rejected deployment without the nominated administrator's signature");
}

const deployment = await send("deploy isolated registry", admin, Operation.createCustomContract({
  address: Address.fromString(admin.publicKey()),
  wasmHash: Buffer.from(wasmHash, "hex"),
  constructorArgs: registryWasmPath ? [toAddress(admin)] : undefined,
}));
assert.ok(deployment.returnValue, "Deployment returned no contract address");
const contractId = scValToNative(deployment.returnValue);
assert.equal(typeof contractId, "string");
assert.notEqual(contractId, sourceId);
const contract = new Contract(contractId);
const initialized = registryWasmPath ? undefined : await send("init", admin, contract.call("init", toAddress(admin)));

assert.equal(await read(donor, contract.call("admin")), admin.publicKey());
await assertMissingSignature(donor, contract.call("add_verifier", toAddress(donor)));
assert.equal(await read(donor, contract.call("is_verifier", toAddress(donor))), false);
console.log("Read the deployment admin; enforced authorization rejected an unsigned verifier appointment");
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
  return read(admin, contract.call("is_verified", toAddress(signer), toKind(kind)));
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
    deployment: deployment.hash, uploaded: uploaded?.hash, initialized: initialized?.hash, appointed: appointed.hash,
    admin: admin.publicKey(), unauthorizedAppointmentRejected: true,
    unsignedConstructorRejected: registryWasmPath ? true : undefined,
    donor: { account: kyc.owner, submitted: kyc.submitted.hash, verified: kyc.verified.hash, revoked: kyc.revoked.hash },
    organization: { account: kyb.owner, submitted: kyb.submitted.hash, verified: kyb.verified.hash, revoked: kyb.revoked.hash },
    events: observed.map(({ hash, ledger, name, subject }) => ({ hash, ledger, name, subject })),
  }, null, 2) + "\n", { flag: "wx" });
  console.log(`Isolated contract: ${contractId}; ${evidenceFile}`);
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.close();
}
