import { createHash } from "node:crypto";
import type { Config } from "./config.ts";
import { conflict, unavailable } from "./errors.ts";
import type { AccessEntry, Store } from "./store.ts";
import type { Registry } from "./stellar-registry.ts";

export const genesisHash = "0".repeat(64);
export const accessHashAlgorithm =
  'hash = sha256_hex(prevHash + JSON.stringify({account, at, contractId, verifier})) with keys in that order; first prevHash = 64 zeros';

// The canonical entry has sorted keys and only public identifiers, never dossier fields.
export function accessHash(contractId: string, prevHash: string, entry: Pick<AccessEntry, "at" | "verifier" | "account">) {
  const canonical = JSON.stringify({ account: entry.account, at: entry.at, contractId, verifier: entry.verifier });
  return createHash("sha256").update(prevHash + canonical, "utf8").digest("hex");
}

export function chainValid(contractId: string, entries: AccessEntry[]): boolean {
  let previous = genesisHash;
  for (const entry of entries) {
    if (entry.prev_hash !== previous || accessHash(contractId, previous, entry) !== entry.hash) return false;
    previous = entry.hash;
  }
  return true;
}

export function createAudit(config: Config, store: Store, registry: Registry) {
  // Fail closed: the caller only returns the dossier after this append succeeds.
  async function record(verifier: string, account: string): Promise<void> {
    for (let attempt = 0; attempt < 8; attempt++) {
      const prev_hash = (await store.lastAccessHash()) ?? genesisHash;
      const at = new Date().toISOString();
      const entry = { at, verifier, account, prev_hash, hash: accessHash(config.contractId, prev_hash, { at, verifier, account }) };
      if (await store.appendAccess(entry)) return;
    }
    throw conflict("The access log is busy. Retry the review");
  }

  async function list(caller: string) {
    let verifier: boolean;
    try {
      verifier = await registry.isVerifier(caller);
    } catch {
      throw unavailable();
    }
    const all = await store.accessLog();
    const visible = verifier ? all : all.filter((entry) => entry.account === caller);
    return {
      scope: verifier ? "contract" : "account",
      contractId: config.contractId,
      algorithm: accessHashAlgorithm,
      entries: visible.map(({ at, verifier: reader, account, prev_hash, hash }) => ({
        at, verifier: reader, account, prevHash: prev_hash, hash,
      })),
      chainValid: chainValid(config.contractId, all),
    };
  }

  return { record, list };
}
