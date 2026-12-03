use soroban_sdk::{contract, contractimpl, contractmeta, Address, Env};

use crate::storage;
use crate::types::Error;

// Declares how identity data is anchored, so indexers and auditors can
// recognise it: only the SHA-256 of the SEP-12 fields is stored.
contractmeta!(key = "identity_schema", val = "sep-12-hash/1");

// Child modules, so their `#[contractimpl]` blocks can reach the private
// fields of the client generated here.
#[path = "queries.rs"]
mod queries;
#[path = "verification.rs"]
mod verification;

#[contract]
pub struct IdentityRegistry;

#[contractimpl]
impl IdentityRegistry {
    /// Sets the admin, who appoints and removes verifiers. Callable once.
    pub fn init(env: Env, admin: Address) -> Result<(), Error> {
        if storage::admin(&env).is_some() {
            return Err(Error::AlreadyInitialized);
        }
        storage::set_admin(&env, &admin);
        Ok(())
    }
}
