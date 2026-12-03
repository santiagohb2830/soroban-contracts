//! Read-only queries (#8) so that other contracts, such as `budget-treasury`,
//! can rely on the registry before accepting funds or a signer.
//!
//! ```ignore
//! let registry = IdentityRegistryClient::new(&env, &registry_id);
//! if !registry.is_verified(&org, &Kind::Org) {
//!     panic_with_error!(&env, Error::OrgNotVerified);
//! }
//! ```
//!
//! Reads extend the TTL of the record they touch (policy of
//! `truway-common`), so an identity that is still being checked by other
//! contracts never expires from the ledger.

use soroban_sdk::{contractimpl, Address, Env};
use truway_common::ttl;

use crate::contract::{IdentityRegistry, IdentityRegistryArgs, IdentityRegistryClient};
use crate::storage::DataKey;
use crate::types::{Kind, Record, Status};

#[contractimpl]
impl IdentityRegistry {
    /// `true` only if `addr` has a record of this `kind` and it is `Verified`.
    /// Pending, rejected, revoked or unknown addresses return `false`, and so
    /// does a verified donor asked for as an organisation (and vice versa).
    pub fn is_verified(env: Env, addr: Address, kind: Kind) -> bool {
        match read_record(&env, &addr) {
            Some(record) => record.kind == kind && record.status == Status::Verified,
            None => false,
        }
    }

    /// The full record of `addr`, or `None` if it never submitted.
    pub fn get_record(env: Env, addr: Address) -> Option<Record> {
        read_record(&env, &addr)
    }
}

fn read_record(env: &Env, addr: &Address) -> Option<Record> {
    let key = DataKey::Record(addr.clone());
    let record: Option<Record> = env.storage().persistent().get(&key);
    if record.is_some() {
        ttl::extend_persistent(env, &key);
    }
    record
}
