import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Address, Asset, Contract, Keypair, Operation, Transaction, TransactionBuilder, nativeToScVal, rpc, scValToNative, } from "@stellar/stellar-sdk";
import { build, chain, checkTestnet, fund, network, read, requireTestnetOptIn, send, toAddress, toKind } from "./testnet-helpers.ts";

import { once } from "node:events";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { stellarReaders } from "../src/stellar-registry.ts";
import { Store } from "../src/store.ts";

requireTestnetOptIn();
const [registryPath, treasuryPath] = process.argv.slice(2);
assert.ok(registryPath && treasuryPath, "Pass the registry and verified-donations WASM paths");
const [registryWasm, treasuryWasm] = await Promise.all([readFile(registryPath), readFile(treasuryPath)]);

const admin = Keypair.random();
const verifier = Keypair.random();
const donor = Keypair.random();
const organization = Keypair.random();
const directory = ".data/unified-" + Date.now();
const signingKey = Keypair.random();
const jwtKey = randomBytes(32).toString("base64");
const dataKey = randomBytes(32).toString("base64");
// Save role seeds before broadcasting. DPAPI binds the encrypted file to this Windows user.
assert.equal(process.platform, "win32", "This provisioning command requires Windows DPAPI");
await mkdir(directory, { recursive: true });
const encrypted = execFileSync("pwsh.exe", ["-NoProfile", "-NonInteractive", "-Command",
  "$s=[Console]::In.ReadToEnd(); ConvertTo-SecureString $s -AsPlainText -Force | ConvertFrom-SecureString"
], { input: JSON.stringify({
  admin: admin.secret(), verifier: verifier.secret(), donor: donor.secret(), organization: organization.secret(),
  SEP10_SIGNING_SECRET: signingKey.secret(), JWT_SECRET: jwtKey, EXPEDIENT_DATA_KEY: dataKey,
}), encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] }).trim();
assert.match(encrypted, /^[a-f0-9]+$/i);
await writeFile(directory + "/roles.dpapi", encrypted + "\n", { flag: "wx", mode: 0o600 });
console.log("Protected role backup location: " + directory + "/roles.dpapi");
await checkTestnet();
await Promise.all([admin, verifier, donor, organization].map(fund));

async function deploy(label: string, signer: Keypair, wasm: Buffer, constructorArgs: ReturnType<typeof toAddress>[]) {
  const wasmHash = createHash("sha256").update(wasm).digest();
  const upload = await send(`upload ${label}`, signer, Operation.uploadContractWasm({ wasm }));
  const creation = await send(`deploy ${label}`, signer, Operation.createCustomContract({
    address: Address.fromString(signer.publicKey()), wasmHash, constructorArgs,
  }));
  assert.ok(creation.returnValue);
  return {
    contract: new Contract(Address.fromScVal(creation.returnValue).toString()),
    wasmHash: wasmHash.toString("hex"), upload: upload.hash, deployment: creation.hash, ledger: creation.ledger,
  };
}

const registryInstance = await deploy("registry", admin, registryWasm, [toAddress(admin)]);
const registry = registryInstance.contract;
const appointed = await send("appoint verifier", admin, registry.call("add_verifier", toAddress(verifier)));

const assetContract = new Contract(Asset.native().contractId(network));
assert.equal(assetContract.contractId(), "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC");
const amount = 25_000_000n;
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });

const treasuryInstance = await deploy("verified donations", organization, treasuryWasm,
  [registry.address().toScVal(), toAddress(organization), assetContract.address().toScVal()]);
const treasury = treasuryInstance.contract;
const donation = treasury.call("donate", toAddress(donor), i128(amount));
const db = new PGlite(directory + "/postgres");
const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const bind = listener.address();
assert.ok(bind && typeof bind !== "string");
const origin = "http://127.0.0.1:" + bind.port;
const config = loadConfig({
  PUBLIC_URL: origin, DEMO_DB_DIR: directory + "/postgres",
  SEP10_SIGNING_SECRET: signingKey.secret(), JWT_SECRET: jwtKey, EXPEDIENT_DATA_KEY: dataKey,
  IDENTITY_REGISTRY_ID: registry.contractId(), STELLAR_READ_SOURCE: admin.publicKey(),
});
try {
  await db.exec(await readFile(new URL("../migrations/001-init.sql", import.meta.url), "utf8"));
  const store = new Store({ query: (sql, params) => db.query(sql, params) }, config.contractId);
  const { policy, registry: reader } = stellarReaders(config);
  listener.on("request", createApp(config, store, policy, reader));
  const samples = JSON.parse(await readFile(new URL("../fixtures/synthetic.json", import.meta.url), "utf8"));

  async function api(path: string, expected: number, method = "GET", token?: string, body?: object) {
    const headers = new Headers();
    if (token) headers.set("Authorization", "Bearer " + token);
    if (body) headers.set("Content-Type", "application/json");
    const response = await fetch(origin + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
    assert.equal(response.status, expected, method + " " + path.split("?")[0]);
    return response.json();
  }
  async function login(account: Keypair) {
    const { transaction, network_passphrase } = await api("/auth?account=" + account.publicKey(), 200);
    assert.equal(network_passphrase, network);
    const challenge = TransactionBuilder.fromXDR(transaction, network);
    assert.ok(challenge instanceof Transaction);
    challenge.sign(account);
    return (await api("/auth", 200, "POST", undefined, { transaction: challenge.toXDR() })).token as string;
  }
  const reviewer = await login(verifier);
  async function register(account: Keypair, kind: "donor" | "organization") {
    const token = await login(account);
    assert.equal((await api("/customer?type=" + kind, 200, "GET", token)).status, "NEEDS_INFO");
    const { id } = await api("/customer", 202, "PUT", token, { type: kind, ...samples[kind][0] });
    const { dataHash, contractId } = await api("/demo/customer/commitment?id=" + id, 200, "GET", token);
    assert.equal(contractId, registry.contractId());
    const sent = await send("submit " + kind, account, registry.call(
      kind === "donor" ? "submit_kyc" : "submit_kyb", toAddress(account), nativeToScVal(Buffer.from(dataHash, "hex"), { type: "bytes" }),
    ));
    const status = async () => (await api("/customer?id=" + id, 200, "GET", token)).status;
    assert.equal(await status(), "PROCESSING");
    assert.deepEqual((await api("/demo/reviews/" + account.publicKey(), 200, "GET", reviewer)).fields, samples[kind][0]);
    await api("/demo/reviews/" + account.publicKey(), 403, "GET", token);
    return { hash: sent.hash, status };
  }

  const kyc = await register(donor, "donor");
  const kyb = await register(organization, "organization");

  async function balances(): Promise<bigint[]> {
    return Promise.all([donor, organization].map(async (account) => {
      const balance = await read(account, assetContract.call("balance", toAddress(account)));
      assert.equal(typeof balance, "bigint");
      return balance;
    }));
  }

  async function assertRefused(label: string, code: number, expected: bigint[]) {
    const before = await balances();
    assert.deepEqual(before, expected);
    const simulation = await chain.simulateTransaction(await build(donor, donation));
    assert.ok(rpc.Api.isSimulationError(simulation), `${label}: expected a contract rejection`);
    assert.match(simulation.error, new RegExp(`Error\\(Contract, #${code}\\)`));
    const after = await balances();
    assert.deepEqual(after, before);
    console.log(`${label}: rejected (#${code}), XLM balances unchanged (${after.join(", ")} base units)`);
    return { label, error: code, before: before.map(String), after: after.map(String) };
  }

  async function verify(account: Keypair, kind: "Donor" | "Org") {
    const approved = await send(`verify ${kind}`, verifier, registry.call("verify", toAddress(verifier), toAddress(account)));
    assert.equal(await read(account, registry.call("is_verified", toAddress(account), toKind(kind))), true);
    return approved.hash;
  }

  const initial = await balances();
  const beforeDonor = await assertRefused("Before KYC", 2, initial);
  const donorVerified = await verify(donor, "Donor");
  assert.equal(await kyc.status(), "ACCEPTED");
  const beforeOrganization = await assertRefused("Before KYB", 3, initial);
  const organizationVerified = await verify(organization, "Org");
  assert.equal(await kyb.status(), "ACCEPTED");

  const accepted = await send("donate 2.5 XLM", donor, donation);
  const paid = await balances();
  assert.equal(paid[1] - initial[1], amount);
  assert.ok(initial[0] - paid[0] >= amount); // The donor also pays the transaction fee.
  const transfers = (await chain.getEvents({
    startLedger: accepted.ledger,
    filters: [{ type: "contract", contractIds: [assetContract.contractId()] }],
    limit: 50,
  })).events;
  assert.ok(transfers.some((event) => event.txHash === accepted.hash &&
    scValToNative(event.topic[0]) === "transfer" &&
    scValToNative(event.topic[1]) === donor.publicKey() &&
    scValToNative(event.topic[2]) === organization.publicKey()),
  "Expected a token transfer event for this donation");

  const revoked = await send("revoke donor", verifier, registry.call("revoke", toAddress(verifier), toAddress(donor)));
  assert.equal(await read(donor, registry.call("is_verified", toAddress(donor), toKind("Donor"))), false);
  assert.equal(await kyc.status(), "NEEDS_INFO");
  assert.equal(await kyb.status(), "ACCEPTED");
  const afterRevocation = await assertRefused("After KYC revocation", 2, paid);

  const instance = ({ contract, ...data }: Awaited<ReturnType<typeof deploy>>) => ({ id: contract.contractId(), ...data });
  await mkdir("evidence", { recursive: true });
  const path = `evidence/testnet-unified-${Date.now()}.json`;
  await writeFile(path, JSON.stringify({
    network: "testnet", recordedAt: new Date().toISOString(),
    registry: instance(registryInstance), treasury: instance(treasuryInstance),
    token: { id: assetContract.contractId(), code: "XLM" },
    admin: admin.publicKey(), verifier: verifier.publicKey(),
    signingKey: signingKey.publicKey(), fromLedger: registryInstance.ledger,
    donor: donor.publicKey(), organization: organization.publicKey(),
    appointed: appointed.hash, kyc: kyc.hash, kyb: kyb.hash, donorVerified, organizationVerified,
    accepted: { hash: accepted.hash, ledger: accepted.ledger, amount: String(amount), before: initial.map(String), balances: paid.map(String) },
    revoked: revoked.hash, sep12Final: { donor: "NEEDS_INFO", organization: "ACCEPTED" }, rejected: [beforeDonor, beforeOrganization, afterRevocation],
  }, null, 2) + "\n", { flag: "wx" });
  console.log(`Isolated registry ${registry.contractId()}; treasury ${treasury.contractId()}; ${path}`);
} finally {
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  await db.close();
}
