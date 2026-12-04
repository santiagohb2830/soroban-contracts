import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { Address, BASE_FEE, Keypair, Networks, Transaction, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";

export type StellarOperation = Parameters<TransactionBuilder["addOperation"]>[0];

export function requireTestnetOptIn() {
  if (process.env.RUN_TESTNET_E2E !== "1") {
    throw new Error("Set RUN_TESTNET_E2E=1 to fund temporary accounts and send transactions on testnet");
  }
}

export const network = Networks.TESTNET;
export const chain = new rpc.Server("https://soroban-testnet.stellar.org", { timeout: 12_000 });

export async function checkTestnet() {
  const [networkInfo, health] = await Promise.all([chain.getNetwork(), chain.getHealth()]);
  assert.equal(networkInfo.passphrase, network);
  assert.equal(health.status, "healthy");
  console.log(`Stellar Testnet RPC healthy at ledger ${health.latestLedger}`);
}

export const toAddress = (account: Keypair) => Address.fromString(account.publicKey()).toScVal();
export const toKind = (name: string) => nativeToScVal([nativeToScVal(name, { type: "symbol" })]);

export async function fund(key: Keypair) {
  const address = key.publicKey();
  const response = await fetch(`https://friendbot.stellar.org/?addr=${address}`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Friendbot returned HTTP ${response.status}`);
  await response.arrayBuffer();
}

export async function build(signer: Keypair, op: StellarOperation) {
  return new TransactionBuilder(await chain.getAccount(signer.publicKey()), { fee: BASE_FEE, networkPassphrase: network })
    .addOperation(op).setTimeout(90).build();
}

export async function send(label: string, signer: Keypair, op: StellarOperation) {
  return submit(label, signer, await chain.prepareTransaction(await build(signer, op)));
}

export async function submit(label: string, signer: Keypair, tx: Transaction) {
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

export async function read(signer: Keypair, op: StellarOperation) {
  const simulation = await chain.simulateTransaction(await build(signer, op));
  assert.ok(rpc.Api.isSimulationSuccess(simulation) && simulation.result);
  return scValToNative(simulation.result.retval);
}
