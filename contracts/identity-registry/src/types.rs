use soroban_sdk::{contracterror, contracttype, Address, BytesN};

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

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// The caller is not the admin.
    Unauthorized = 1,
    /// The caller is not an appointed verifier.
    NotVerifier = 2,
    /// The address has no record.
    NotFound = 3,
    /// The address already has a pending or verified record.
    AlreadySubmitted = 4,
    /// The record is not in a status that allows this change.
    InvalidStatus = 5,
    /// A verifier cannot change its own record.
    SelfVerification = 6,
    /// Reserved for legacy deployments where initialization was a separate call.
    AlreadyInitialized = 7,
    /// The administrator entry is missing.
    NotInitialized = 8,
}
