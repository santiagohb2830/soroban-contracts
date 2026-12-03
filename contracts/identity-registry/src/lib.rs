//! # identity-registry
//!
//! On-ledger KYC and KYB status for Stellar addresses.
//!
//! Proof of Spend proves that two distinct addresses approved a record, not
//! that they belong to real people (`docs/proof-of-spend.md`, section 6).
//! This contract closes that gap:
//!
//! * a donor (KYC) or an organisation (KYB) submits the SHA-256 hash of its
//!   SEP-12 data; the data itself never reaches the ledger;
//! * a verifier appointed by the admin (for example a federation that audits
//!   its member associations) verifies, rejects or revokes the record;
//! * any contract can ask `is_verified` before accepting funds or a signer.
#![no_std]

mod contract;
mod events;
mod storage;
mod types;

#[cfg(test)]
mod test;
#[cfg(test)]
mod test_events;
#[cfg(test)]
mod test_integration;
#[cfg(test)]
mod test_submission;
#[cfg(test)]
mod test_verification;

pub use contract::{IdentityRegistry, IdentityRegistryClient};
pub use storage::DataKey;
pub use types::{Error, Kind, Record, Status};
