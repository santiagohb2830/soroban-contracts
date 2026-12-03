# KYC and KYB on Stellar

How `identity-registry` binds Stellar addresses to verified people and organisations, without
putting personal data on the ledger.

## The gap

Proof of Spend proves that a record was approved by two distinct addresses, against which budget
line and with which supporting document. It states on purpose what it does not prove:

> Binding addresses to real people (identity checks) is the implementer's responsibility and
> outside the ledger. ([`proof-of-spend.md`](proof-of-spend.md), section 6)

So a funder cannot tell, from the ledger alone, that the two signers of an expense are two
people, that a donor is who they claim, or that the organisation receiving the money exists.
`identity-registry` answers both questions of the bounty:

- **KYC:** how does a foundation know who donates?
- **KYB:** how does a donor know the foundation is real?

## The SEP-12 flow

[SEP-12](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0012.md) is the
Stellar standard for sending KYC data to a server. Its field names
([SEP-9](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0009.md)) are used
as is:

| Kind | Example SEP-9 fields |
|---|---|
| Donor (KYC) | `first_name`, `last_name`, `id_type`, `id_number`, `email_address` |
| Organisation (KYB) | `organization.name`, `organization.VAT_number` (NIT), `organization.registration_number`, `organization.registered_address` |

```
Donor or organisation
  │ 1. PUT /customer with its SEP-12 fields  ──►  KYC server (off the ledger)
  │ 2. data_hash = SHA-256 of those fields
  ▼
identity-registry.submit_kyc / submit_kyb (data_hash)      signed by the address itself
  │ status: Pending
  ▼
Verifier reviews the data on the KYC server, checks it hashes to data_hash
  │ 3. verify / reject                                      signed by the verifier
  ▼
status: Verified ──► any contract or app calls is_verified(addr, kind)
```

A verifier that later finds a problem calls `revoke`. A rejected or revoked address may submit
again with corrected data.

## Audit events

Soroban publishes these contract events after the registry writes the corresponding change.
The first topic is the event name. The second topic lets indexers filter by Stellar address.
The data is a map of the named fields below, or an empty map for verifier membership events.

| Event | Topics | Data fields | When emitted |
|---|---|---|---|
| `identity_submitted` | `("identity_submitted", addr)` | `kind`, `data_hash` | A KYC or KYB submission or resubmission is accepted and the record becomes `Pending`. |
| `identity_verified` | `("identity_verified", addr)` | `kind`, `verifier` | An authorised verifier moves the record from `Pending` to `Verified`. |
| `identity_rejected` | `("identity_rejected", addr)` | `kind`, `verifier` | An authorised verifier moves the record from `Pending` to `Rejected`. |
| `identity_revoked` | `("identity_revoked", addr)` | `kind`, `verifier` | An authorised verifier moves the record from `Verified` to `Revoked`. |
| `verifier_added` | `("verifier_added", verifier)` | Empty | The admin adds an address to the verifier list. |
| `verifier_removed` | `("verifier_removed", verifier)` | Empty | The admin removes an address from the verifier list. |

`addr` is the subject's Stellar address, `kind` is `Donor` or `Org`, and `verifier` is a
Stellar address. `data_hash` is the 32-byte SHA-256 hash of the off-ledger SEP-12 data. Failed
calls and verifier operations that leave membership unchanged produce no audit event.

## Privacy: only hashes on the ledger

The registry follows the same rule as the rest of Truway: the public record keeps values, codes
and hashes; personal data stays off the ledger.

| Data | Where | Who sees it |
|---|---|---|
| SEP-12 fields (name, ID, NIT, address) | KYC server, off the ledger | The verifier and the owner |
| `data_hash` (SHA-256 of those fields) | Ledger | Anyone |
| Status, verifier and ledger of the last change | Ledger | Anyone |
| Kind (`Donor` or `Org`) | Ledger | Anyone |

Anyone holding the original fields can check they match `data_hash`; nobody can recover the
fields from the hash. If a person's data must be erased, it is deleted from the KYC server and
the record is revoked: what stays on the ledger identifies no one.

## The Fecolsure case

Fecolsure is a Colombian federation of 45 associations of military veterans across the country.
The associations do the field work: they support veterans, reservists and their families, and
vulnerable communities such as children, older adults, people with disabilities and displaced
families. One of them, Acolsure in Ocaña (Norte de Santander), at the entrance to the Catatumbo
region, supports families displaced by the conflict. Fecolsure does not run the field work: it
oversees the associations, gives them financial and legal advice, and makes their impact visible
to donors.

That oversight role maps onto the registry:

| Who | Role in `identity-registry` |
|---|---|
| Fecolsure | **Verifier**: checks each association's legal documents (KYB) and each donor (KYC) |
| Each association, e.g. Acolsure Ocaña | **Org**: submits its KYB hash; receives funds only once `Verified` |
| A donor | **Donor**: submits its KYC hash, so the association knows who gives |
| `budget-treasury` or a payment link | Asks `is_verified(org, Org)` before accepting or paying out |

The result: a donor can check on Stellar that the association they give to was verified by the
federation, and the federation can show which verified donors funded which association, without
publishing anyone's personal data.
