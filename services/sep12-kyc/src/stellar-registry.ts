import { Account, Address, BASE_FEE, Contract, Horizon, Keypair, Networks, TransactionBuilder, rpc, scValToNative } from "@stellar/stellar-sdk";
import type { Config } from "./config.ts";
import type { SignerPolicy } from "./sep10.ts";
import type { Kind } from "./store.ts";

export type ChainStatus = "Pending" | "Verified" | "Rejected" | "Revoked";
export interface ChainRecord {
  kind: Kind;
  status: ChainStatus;
  hash: string;
  /** Verifier that made the last decision, when the contract reports one. */
  verifier?: string | null;
  /** Ledger of the last state change, when the contract reports it. */
  updatedLedger?: number | null;
}
export interface Registry {
  record(account: string): Promise<ChainRecord | null>;
  isVerifier(account: string): Promise<boolean>;
}

export function stellarReaders(
  config: Config,
  server: Pick<rpc.Server, "simulateTransaction"> = new rpc.Server(config.rpcUrl, { timeout: 8_000 }),
): { registry: Registry; policy: SignerPolicy } {
  const horizon = new Horizon.Server(config.horizonUrl);
  horizon.httpClient.defaults.timeout = 8_000;
  const contract = new Contract(config.contractId);

  async function read(method: string, account: string): Promise<unknown> {
    const tx = new TransactionBuilder(new Account(config.readSource, "0"), {
      fee: "100",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(contract.call(method, Address.fromString(account).toScVal()))
      .setTimeout(30)
      .build();
    const result = await server.simulateTransaction(tx);
    // A simulated restore can expose archived values. Reject it before decoding so SEP-12
    // cannot reuse an archived approval. The RPC outage regression also covers this response.
    if (!rpc.Api.isSimulationSuccess(result) || rpc.Api.isSimulationRestore(result) || !result.result) {
      throw new Error("Registry simulation did not return live state");
    }
    return scValToNative(result.result.retval);
  }

  return {
    policy: {
      async load(account) {
        try {
          const result = await horizon.loadAccount(account);
          return { threshold: result.thresholds.med_threshold, signers: result.signers };
        } catch (error) {
          if (error && typeof error === "object" && "response" in error) {
            const response = error.response as { status?: number } | undefined;
            if (response?.status === 404) return null;
          }
          throw error;
        }
      },
    },
    registry: {
      async record(account) {
        const value = await read("get_record", account);
        if (value == null) return null;
        if (typeof value !== "object" || !("kind" in value) || !("status" in value) || !("data_hash" in value)) {
          throw new Error("Unexpected registry record");
        }
        const kind = Array.isArray(value.kind) ? value.kind[0] : value.kind;
        const status = Array.isArray(value.status) ? value.status[0] : value.status;
        if ((kind !== "Donor" && kind !== "Org") ||
            (status !== "Pending" && status !== "Verified" && status !== "Rejected" && status !== "Revoked") ||
            !(value.data_hash instanceof Uint8Array) || value.data_hash.length !== 32) {
          throw new Error("Unexpected registry record");
        }
        const verifier = "verifier" in value && typeof value.verifier === "string" ? value.verifier : null;
        const ledger = "updated_ledger" in value ? Number(value.updated_ledger) : NaN;
        return {
          kind: kind === "Donor" ? "donor" : "organization", status, hash: Buffer.from(value.data_hash).toString("hex"),
          verifier, updatedLedger: Number.isSafeInteger(ledger) && ledger >= 0 ? ledger : null,
        };
      },
      async isVerifier(account) {
        const result = await read("is_verifier", account);
        if (typeof result !== "boolean") throw new Error("Unexpected verifier result");
        return result;
      },
    },
  };
}

export interface RegistryWriter {
  /** Signs identity-registry verify(signer, account) and returns the transaction hash once it succeeds. */
  verify(signer: Keypair, account: string): Promise<string>;
}

export function stellarWriter(
  config: Config,
  server: Pick<rpc.Server, "getAccount" | "prepareTransaction" | "sendTransaction" | "pollTransaction"> =
    new rpc.Server(config.rpcUrl, { timeout: 20_000 }),
): RegistryWriter {
  const contract = new Contract(config.contractId);
  // One account signs every approval, so submissions run one at a time to keep its sequence number in order.
  let queue: Promise<unknown> = Promise.resolve();

  async function submit(signer: Keypair, account: string): Promise<string> {
    const source = await server.getAccount(signer.publicKey());
    const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(contract.call("verify", Address.fromString(signer.publicKey()).toScVal(), Address.fromString(account).toScVal()))
      .setTimeout(60)
      .build();
    const prepared = await server.prepareTransaction(tx);
    prepared.sign(signer);
    const sent = await server.sendTransaction(prepared);
    if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") throw new Error(`verify was not accepted (${sent.status})`);
    const result = await server.pollTransaction(sent.hash, { attempts: 30 });
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`verify ended in ${result.status}`);
    return sent.hash;
  }

  return {
    verify(signer, account) {
      const run = queue.then(() => submit(signer, account));
      queue = run.catch(() => undefined);
      return run;
    },
  };
}
