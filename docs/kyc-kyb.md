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
