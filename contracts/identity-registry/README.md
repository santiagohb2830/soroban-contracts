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

## Functions

| Function | Signed by | What it does |
|---|---|---|
| `init(admin)` | — | Sets the admin. Callable once (`AlreadyInitialized`). |
| `add_verifier(verifier)` | admin | Appoints a verifier. |
| `remove_verifier(verifier)` | admin | Removes a verifier; its past decisions stand. |
| `admin()` | — | The admin, or `NotInitialized`. |
| `is_verifier(addr)` | — | Whether `addr` is a verifier. |
| `submit_kyc(donor, data_hash)` | donor | A donor submits the hash of its SEP-12 data. |
| `submit_kyb(org, data_hash)` | org | An organisation submits the hash of its SEP-12 data. |
| `verify(verifier, addr)` | verifier | `Pending` → `Verified`. |
| `reject(verifier, addr)` | verifier | `Pending` → `Rejected`; the owner may submit again. |
| `revoke(verifier, addr)` | verifier | `Verified` → `Revoked`. |
| `is_verified(addr, kind)` | — | `true` only for a `Verified` record of that kind. |
| `get_record(addr)` | — | The record, or nothing. |

A verifier never decides on its own record (`SelfVerification`).

## Errors

| Code | Error | When |
|---|---|---|
| 1 | `Unauthorized` | The caller is not the admin. |
| 2 | `NotVerifier` | The caller is not a verifier. |
| 3 | `NotFound` | The address has no record. |
| 4 | `AlreadySubmitted` | A pending or verified record exists. |
| 5 | `InvalidStatus` | The transition is not allowed. |
| 6 | `SelfVerification` | A verifier decides on itself. |
| 7 | `AlreadyInitialized` | `init` called twice. |
| 8 | `NotInitialized` | Called before `init`. |

## Build, test and deploy

```bash
make test                                    # unit tests for every contract
stellar contract build --package identity-registry

stellar contract deploy \
  --wasm target/wasm32v1-none/release/identity_registry.wasm \
  --source-account <identity> --network testnet --alias identity-registry

stellar contract invoke --id identity-registry --source-account <identity> \
  --network testnet -- init --admin <G...>
```

The end-to-end demo on testnet (admin, verifier, organisation and donor) is
[`scripts/demo-kyc.sh`](../../scripts/demo-kyc.sh).
