import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Address, Asset, Contract, Keypair, Operation, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import { build, chain, checkTestnet, fund, network, read, requireTestnetOptIn, send, submit, toAddress, toKind } from "./testnet-helpers.ts";

requireTestnetOptIn();
const [registryPath, treasuryPath] = process.argv.slice(2);
assert.ok(registryPath && treasuryPath, "Pass the registry and verified-donations WASM paths");
const [registryWasm, treasuryWasm] = await Promise.all([readFile(registryPath), readFile(treasuryPath)]);

const admin = Keypair.random();
const verifier = Keypair.random();
const donor = Keypair.random();
const organization = Keypair.random();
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
    wasmHash: wasmHash.toString("hex"), upload: upload.hash, deployment: creation.hash,
  };
}

const registryInstance = await deploy("registry", admin, registryWasm, [toAddress(admin)]);
const registry = registryInstance.contract;
const appointed = await send("appoint verifier", admin, registry.call("add_verifier", toAddress(verifier)));

const asset = new Asset("DEMO", admin.publicKey());
const assetContract = new Contract(asset.contractId(network));
const createdAsset = await send("deploy test token", admin, Operation.createStellarAssetContract({ asset }));
assert.ok(createdAsset.returnValue);
assert.equal(Address.fromScVal(createdAsset.returnValue).toString(), assetContract.contractId());
const trustlines = await Promise.all([donor, organization].map(async (account) =>
  submit("open DEMO trustline", account, await build(account, Operation.changeTrust({ asset })))));
const mintedAmount = 100_000_000n;
const amount = 25_000_000n;
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });
const minted = await send("mint 10 DEMO", admin, assetContract.call("mint", toAddress(donor), i128(mintedAmount)));

const treasuryInstance = await deploy("verified donations", organization, treasuryWasm,
  [registry.address().toScVal(), toAddress(organization), assetContract.address().toScVal()]);
const treasury = treasuryInstance.contract;
const donation = treasury.call("donate", toAddress(donor), i128(amount));
const hashSample = (label: string) => nativeToScVal(createHash("sha256").update(label).digest(), { type: "bytes" });
const kyc = await send("submit synthetic KYC", donor,
  registry.call("submit_kyc", toAddress(donor), hashSample("synthetic donor")));
const kyb = await send("submit synthetic KYB", organization,
  registry.call("submit_kyb", toAddress(organization), hashSample("synthetic organization")));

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
  console.log(`${label}: rejected (#${code}), DEMO balances unchanged (${after.join(", ")} base units)`);
  return { label, error: code, before: before.map(String), after: after.map(String) };
}

async function verify(account: Keypair, kind: "Donor" | "Org") {
  const approved = await send(`verify ${kind}`, verifier, registry.call("verify", toAddress(verifier), toAddress(account)));
  assert.equal(await read(account, registry.call("is_verified", toAddress(account), toKind(kind))), true);
  return approved.hash;
}

const initial = [mintedAmount, 0n];
const beforeDonor = await assertRefused("Before KYC", 2, initial);
const donorVerified = await verify(donor, "Donor");
const beforeOrganization = await assertRefused("Before KYB", 3, initial);
const organizationVerified = await verify(organization, "Org");

const accepted = await send("donate 2.5 DEMO", donor, donation);
const paid = [mintedAmount - amount, amount];
assert.deepEqual(await balances(), paid);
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

const revoked = await send("revoke organization", verifier, registry.call("revoke", toAddress(verifier), toAddress(organization)));
assert.equal(await read(organization, registry.call("is_verified", toAddress(organization), toKind("Org"))), false);
const afterRevocation = await assertRefused("After KYB revocation", 3, paid);

const instance = ({ contract, ...data }: Awaited<ReturnType<typeof deploy>>) => ({ id: contract.contractId(), ...data });
await mkdir("evidence", { recursive: true });
const path = `evidence/testnet-verified-donations-${Date.now()}.json`;
await writeFile(path, JSON.stringify({
  network: "testnet", recordedAt: new Date().toISOString(),
  registry: instance(registryInstance), treasury: instance(treasuryInstance),
  token: { id: assetContract.contractId(), code: asset.code, issuer: asset.issuer, created: createdAsset.hash, minted: minted.hash },
  donor: donor.publicKey(), organization: organization.publicKey(),
  trustlines: trustlines.map(({ hash }) => hash),
  appointed: appointed.hash, kyc: kyc.hash, kyb: kyb.hash, donorVerified, organizationVerified,
  accepted: { hash: accepted.hash, ledger: accepted.ledger, amount: String(amount), balances: paid.map(String) },
  revoked: revoked.hash, rejected: [beforeDonor, beforeOrganization, afterRevocation],
}, null, 2) + "\n", { flag: "wx" });
console.log(`Isolated registry ${registry.contractId()}; treasury ${treasury.contractId()}; ${path}`);
