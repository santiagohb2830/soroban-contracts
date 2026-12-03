//! Verifier decisions (#7): `verify`, `reject` and `revoke`.
//!
//! Only an address in the verifier list (for example Fecolsure, for its
//! associations) can decide, it must sign the call, and it can never decide on
//! its own record. Every decision stores who took it and in which ledger, so
//! an auditor can rebuild the history from the record and the events.
//!
//! Valid transitions:
//!
//! | Call     | From       | To         |
//! |----------|------------|------------|
//! | `verify` | `Pending`  | `Verified` |
//! | `reject` | `Pending`  | `Rejected` |
//! | `revoke` | `Verified` | `Revoked`  |
//!
//! Anything else fails with `InvalidStatus`.

use soroban_sdk::{contractimpl, Address, Env};
use truway_common::ttl;

use crate::contract::{IdentityRegistry, IdentityRegistryArgs, IdentityRegistryClient};
use crate::errors::Error;
use crate::types::{DataKey, Record, Status};

#[contractimpl]
impl IdentityRegistry {
    /// Approves a pending KYC (donor) or KYB (organisation) submission.
    pub fn verify(env: Env, verifier: Address, addr: Address) -> Result<(), Error> {
        decide(&env, &verifier, &addr, Status::Pending, Status::Verified)?;
        Ok(())
    }

    /// Rejects a pending submission. The owner can submit again afterwards.
    pub fn reject(env: Env, verifier: Address, addr: Address) -> Result<(), Error> {
        decide(&env, &verifier, &addr, Status::Pending, Status::Rejected)?;
        Ok(())
    }

    /// Withdraws a verification, for example when an association stops
    /// meeting the requirements.
    pub fn revoke(env: Env, verifier: Address, addr: Address) -> Result<(), Error> {
        decide(&env, &verifier, &addr, Status::Verified, Status::Revoked)?;
        Ok(())
    }
}

/// Checks the verifier and the transition, then stores the new status.
fn decide(
    env: &Env,
    verifier: &Address,
    addr: &Address,
    from: Status,
    to: Status,
) -> Result<Record, Error> {
    verifier.require_auth();
    if !IdentityRegistry::is_verifier(env.clone(), verifier.clone()) {
        return Err(Error::NotVerifier);
    }
    // A verifier never decides on its own identity.
    if verifier == addr {
        return Err(Error::NotVerifier);
    }

    let key = DataKey::Record(addr.clone());
    let mut record: Record = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(Error::NotFound)?;
    if record.status != from {
        return Err(Error::InvalidStatus);
    }

    record.status = to;
    record.verifier = Some(verifier.clone());
    record.updated_ledger = env.ledger().sequence();
    env.storage().persistent().set(&key, &record);
    ttl::extend_persistent(env, &key);
    ttl::extend_instance(env);
    Ok(record)
}
