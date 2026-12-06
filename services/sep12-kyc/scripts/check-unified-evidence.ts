import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Address, Contract, Keypair, StrKey, scValToNative } from "@stellar/stellar-sdk";
import { chain, checkTestnet, read } from "./testnet-helpers.ts";

const demo = JSON.parse(await readFile(new URL("../evidence/unified-demo.json", import.meta.url), "utf8"));
assert.equal(demo.network, "testnet");
for (const id of [demo.registry.id, demo.treasury.id, demo.token.id]) assert.ok(StrKey.isValidContract(id));
const source = Keypair.fromPublicKey(demo.admin);
const registry = new Contract(demo.registry.id);
const address = (key: string) => Address.fromString(key).toScVal();
await checkTestnet();
const records = await Promise.all([demo.donor, demo.organization].map((account: string) =>
  read(source, registry.call("get_record", address(account)))));
for (const [i, kind, status] of [[0, "Donor", "Revoked"], [1, "Org", "Verified"]] as const) {
  const record = records[i];
  assert.deepEqual(record.kind, [kind]);
  assert.deepEqual(record.status, [status]);
}
assert.equal(await read(source, registry.call("is_verifier", address(demo.verifier))), true);

const transactions = [
  demo.registry.deployment, demo.treasury.deployment, demo.appointed, demo.kyc, demo.kyb,
  demo.donorVerified, demo.organizationVerified, demo.accepted.hash, demo.revoked,
];
await Promise.all(transactions.map(async (hash: string) => {
  assert.match(hash, /^[a-f0-9]{64}$/);
  const response = await fetch("https://horizon-testnet.stellar.org/transactions/" + hash,
    { signal: AbortSignal.timeout(20_000) });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.hash, hash);
  assert.equal(result.successful, true);
}));
const [registryEvents, paymentEvents] = await Promise.all([
  chain.getEvents({
    startLedger: demo.fromLedger, endLedger: demo.accepted.ledger + 2,
    filters: [{ type: "contract", contractIds: [demo.registry.id] }],
    limit: 100,
  }),
  chain.getEvents({
    startLedger: demo.accepted.ledger, endLedger: demo.accepted.ledger + 1,
    filters: [{ type: "contract", contractIds: [demo.token.id],
      topics: [["*", address(demo.donor).toXDR("base64"), address(demo.organization).toXDR("base64"), "*"]] }],
    limit: 100,
  }),
]);
const events = [...registryEvents.events, ...paymentEvents.events];
const expected = [
  [demo.appointed, "verifier_added", demo.registry.id],
  [demo.kyc, "identity_submitted", demo.registry.id],
  [demo.kyb, "identity_submitted", demo.registry.id],
  [demo.donorVerified, "identity_verified", demo.registry.id],
  [demo.organizationVerified, "identity_verified", demo.registry.id],
  [demo.revoked, "identity_revoked", demo.registry.id],
  [demo.accepted.hash, "transfer", demo.token.id],
];
for (const [hash, name, contract] of expected) {
  assert.ok(events.some(event =>
    event.txHash === hash && event.contractId?.contractId() === contract && scValToNative(event.topic[0]) === name),
  "Missing " + name + " event");
}
assert.deepEqual(demo.rejected.map((attempt: { error: number }) => attempt.error), [2, 3, 2]);
for (const attempt of demo.rejected) assert.deepEqual(attempt.before, attempt.after);
assert.equal(BigInt(demo.accepted.balances[1]) - BigInt(demo.accepted.before[1]), 25_000_000n);
console.log("Two live identity states, verifier role, nine confirmed transactions, seven events and recorded rejection balances verified.");
