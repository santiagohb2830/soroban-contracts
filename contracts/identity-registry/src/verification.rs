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

use crate::contract::{IdentityRegistry, IdentityRegistryArgs, IdentityRegistryClient};
use crate::events::{IdentityRejected, IdentityRevoked, IdentityVerified};
use crate::storage;
use crate::types::{Error, Record, Status};

#[contractimpl]
impl IdentityRegistry {
    /// Approves a pending KYC (donor) or KYB (organisation) submission.
    pub fn verify(env: Env, verifier: Address, addr: Address) -> Result<(), Error> {
        let record = decide(&env, &verifier, &addr, Status::Pending, Status::Verified)?;
        IdentityVerified {
            addr,
            kind: record.kind,
            verifier,
        }
        .publish(&env);
        Ok(())
    }

    /// Rejects a pending submission. The owner can submit again afterwards.
    pub fn reject(env: Env, verifier: Address, addr: Address) -> Result<(), Error> {
        let record = decide(&env, &verifier, &addr, Status::Pending, Status::Rejected)?;
        IdentityRejected {
            addr,
            kind: record.kind,
            verifier,
        }
        .publish(&env);
        Ok(())
    }

    /// Withdraws a verification, for example when an association stops
    /// meeting the requirements.
    pub fn revoke(env: Env, verifier: Address, addr: Address) -> Result<(), Error> {
        let record = decide(&env, &verifier, &addr, Status::Verified, Status::Revoked)?;
        IdentityRevoked {
            addr,
            kind: record.kind,
            verifier,
        }
        .publish(&env);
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
    if !storage::is_verifier(env, verifier) {
        return Err(Error::NotVerifier);
    }
    // A verifier never decides on its own identity.
    if verifier == addr {
        return Err(Error::SelfVerification);
    }

    let mut record = storage::record(env, addr).ok_or(Error::NotFound)?;
    if record.status != from {
        return Err(Error::InvalidStatus);
    }

    record.status = to;
    record.verifier = Some(verifier.clone());
    record.updated_ledger = env.ledger().sequence();
    storage::set_record(env, addr, &record);
    Ok(record)
}
