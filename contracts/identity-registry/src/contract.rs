use soroban_sdk::{contract, contractimpl, contractmeta, Address, Env};

use crate::events::{VerifierAdded, VerifierRemoved};
use crate::storage;
use crate::types::Error;

// Declares how identity data is anchored, so indexers and auditors can
// recognise it: only the SHA-256 of the SEP-12 fields is stored.
contractmeta!(key = "identity_schema", val = "sep-12-hash/1");

// Child modules, so their `#[contractimpl]` blocks can reach the private
// fields of the client generated here.
#[path = "queries.rs"]
mod queries;
#[path = "submission.rs"]
mod submission;
#[path = "verification.rs"]
mod verification;

#[contract]
pub struct IdentityRegistry;

#[contractimpl]
impl IdentityRegistry {
    // Deployment leaves no separate initialization call. Tests cover attempted replacement
    // and verifier changes without the administrator signature.
    /// Sets the consenting administrator atomically during deployment.
    pub fn __constructor(env: Env, admin: Address) {
        admin.require_auth();
        storage::set_admin(&env, &admin);
    }

    /// Appoints a verifier, for example a federation that audits its member
    /// associations. Signed by the admin.
    pub fn add_verifier(env: Env, verifier: Address) -> Result<(), Error> {
        require_admin(&env)?;
        let already_added = storage::is_verifier(&env, &verifier);
        storage::set_verifier(&env, &verifier);
        if !already_added {
            VerifierAdded { verifier }.publish(&env);
        }
        Ok(())
    }

    /// The administrator set during deployment.
    pub fn admin(env: Env) -> Result<Address, Error> {
        storage::admin(&env).ok_or(Error::NotInitialized)
    }

    /// Whether `addr` is an appointed verifier.
    pub fn is_verifier(env: Env, addr: Address) -> bool {
        storage::is_verifier(&env, &addr)
    }

    /// Removes a verifier. Records it already decided keep their status.
    pub fn remove_verifier(env: Env, verifier: Address) -> Result<(), Error> {
        require_admin(&env)?;
        let was_verifier = storage::is_verifier(&env, &verifier);
        storage::remove_verifier(&env, &verifier);
        if was_verifier {
            VerifierRemoved { verifier }.publish(&env);
        }
        Ok(())
    }
}

/// Requires the admin's signature on the current call.
fn require_admin(env: &Env) -> Result<Address, Error> {
    let admin = storage::admin(env).ok_or(Error::NotInitialized)?;
    admin.require_auth();
    Ok(admin)
}
