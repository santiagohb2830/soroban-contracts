//! Submissions (#4, #5): a donor (KYC) or an organisation (KYB) registers
//! the SHA-256 of its SEP-12 fields. The fields themselves stay with the KYC
//! server; only the hash reaches the ledger.
//!
//! Only the owner of the address can submit for it. A pending or verified
//! address cannot submit again (`AlreadySubmitted`); a rejected or revoked one
//! can submit again under the same identity kind and goes back to `Pending`.

use soroban_sdk::{contractimpl, Address, BytesN, Env};

use crate::contract::{IdentityRegistry, IdentityRegistryArgs, IdentityRegistryClient};
use crate::events::IdentitySubmitted;
use crate::storage;
use crate::types::{Error, Kind, Record, Status};

#[contractimpl]
impl IdentityRegistry {
    /// KYC of a donor: `data_hash` is the SHA-256 of `first_name`,
    /// `last_name`, `id_type`, `id_number`, `email_address`...
    pub fn submit_kyc(env: Env, donor: Address, data_hash: BytesN<32>) -> Result<(), Error> {
        submit(&env, &donor, Kind::Donor, data_hash)
    }

    /// KYB of an organisation: `data_hash` is the SHA-256 of
    /// `organization.name`, `organization.VAT_number` (NIT),
    /// `organization.registration_number`, `organization.registered_address`...
    pub fn submit_kyb(env: Env, org: Address, data_hash: BytesN<32>) -> Result<(), Error> {
        submit(&env, &org, Kind::Org, data_hash)
    }
}

fn submit(env: &Env, who: &Address, kind: Kind, data_hash: BytesN<32>) -> Result<(), Error> {
    who.require_auth();
    if let Some(existing) = storage::record(env, who) {
        if matches!(existing.status, Status::Pending | Status::Verified) {
            return Err(Error::AlreadySubmitted);
        }
        if existing.kind != kind {
            return Err(Error::InvalidStatus);
        }
    }
    let record = Record {
        kind,
        status: Status::Pending,
        data_hash,
        verifier: None,
        updated_ledger: env.ledger().sequence(),
    };
    storage::set_record(env, who, &record);
    IdentitySubmitted {
        addr: who.clone(),
        kind: record.kind,
        data_hash: record.data_hash,
    }
    .publish(env);
    Ok(())
}
