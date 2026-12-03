// Phase 2 (not wired yet): typed entry points to read the real record.
// Contract IDs come from deployments/testnet.json.

export const TESTNET = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  passphrase: "Test SDF Network ; September 2015",
  budgetTreasury: "CCDKD5G2OPQUCAWODXWR7JPZJWENNZMKQU5E3J6HSPIUY5ZFWC3QWWZN",
  identityRegistry: "CBCFWP6Y6WDQULHV4CBRISSQYFLW5KBUWP7T2Z5SQYRDQS53LN4TCXGQ",
} as const;

/** Proof of Spend events emitted by budget-treasury (docs/events.md). */
export type ProofOfSpendEvent =
  | { type: "project_funded"; ledger: number; txHash: string; project: string; source: string; amount: bigint }
  | { type: "budget_set"; ledger: number; txHash: string; project: string; line: string; source: string; amount: bigint }
  | { type: "expense_recorded"; ledger: number; txHash: string; proposalId: bigint; line: string; amount: bigint; receiptHash: string }
  | { type: "payment_executed"; ledger: number; txHash: string; proposalId: bigint; line: string; amount: bigint; receiptHash: string };

export type IdentityKind = "Donor" | "Org";
export type IdentityStatus = "Pending" | "Verified" | "Rejected" | "Revoked";

export interface IdentityRecord {
  kind: IdentityKind;
  status: IdentityStatus;
  dataHash: string;
  verifier: string | null;
  updatedLedger: number;
}

/** Reads Proof of Spend events from Stellar RPC (it keeps about 7 days; older ones need an indexer). */
export async function readProofOfSpendEvents(_opts: { startLedger?: number; limit?: number } = {}): Promise<ProofOfSpendEvent[]> {
  throw new Error("Phase 2: not implemented");
}

/** Which record, if any, a supporting document backs: `receipt_use(receipt_hash)`. */
export async function receiptUse(_receiptHashHex: string): Promise<bigint | null> {
  throw new Error("Phase 2: not implemented");
}

/** Connects the Rabet wallet and returns the active public key. */
export async function connectRabet(): Promise<string> {
  throw new Error("Phase 2: not implemented");
}

/** `is_verified(addr, kind)` on identity-registry (read-only simulation, nothing is signed). */
export async function isVerified(_address: string, _kind: IdentityKind): Promise<boolean> {
  throw new Error("Phase 2: not implemented");
}

/** `get_record(addr)` on identity-registry. */
export async function getIdentityRecord(_address: string): Promise<IdentityRecord | null> {
  throw new Error("Phase 2: not implemented");
}
