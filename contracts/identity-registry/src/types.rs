use soroban_sdk::{contracttype, Address, BytesN};

/// Who the identity belongs to.
///
/// * `Donor`: a person who gives funds (KYC).
/// * `Org`: an organisation that receives funds (KYB).
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Kind {
    Donor,
    Org,
}

/// Where a record is in its review.
///
/// `Pending` → `Verified` or `Rejected`; `Verified` → `Revoked`. A rejected
/// or revoked address may submit again.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Pending,
    Verified,
    Rejected,
    Revoked,
}

/// The identity record of one address. Personal data stays off the ledger:
/// `data_hash` is the SHA-256 of the SEP-12 fields the address submitted.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Record {
    pub kind: Kind,
    pub status: Status,
    pub data_hash: BytesN<32>,
    /// Verifier that last changed the status; `None` while pending.
    pub verifier: Option<Address>,
    /// Ledger sequence of the last change.
    pub updated_ledger: u32,
}
