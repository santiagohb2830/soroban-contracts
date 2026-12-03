# identity-registry

On-ledger KYC and KYB status for Stellar addresses.

Proof of Spend proves that two **distinct addresses** approved a record. It does not prove that
those addresses belong to two real people, or that the organisation receiving funds exists
([`docs/proof-of-spend.md`](../../docs/proof-of-spend.md), section 6). `identity-registry` closes
that gap on Stellar:

- A **donor** (KYC) or an **organisation** (KYB) submits the SHA-256 hash of its SEP-12 data.
  The data itself never reaches the ledger.
- A **verifier** appointed by the admin, for example a federation that audits its member
  associations, verifies, rejects or revokes the record.
- Any contract or app asks `is_verified` before accepting a donation, a payee or a signer.

**Status: hackathon prototype (Legacy Ledger, December 2026), testnet only.**

See [`docs/kyc-kyb.md`](../../docs/kyc-kyb.md) for the full flow and the Fecolsure case.
