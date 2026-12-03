use soroban_sdk::{contracttype, Address, Env};
use truway_common::ttl;

use crate::types::Record;

/// Storage keys. Variant names are part of the on-ledger encoding: never
/// rename or remove one used by a deployed instance without a migration.
#[contracttype]
pub enum DataKey {
    Admin,
    Verifier(Address),
    Record(Address),
}

pub(crate) fn admin(env: &Env) -> Option<Address> {
    env.storage().instance().get(&DataKey::Admin)
}

pub(crate) fn set_admin(env: &Env, admin: &Address) {
    env.storage().instance().set(&DataKey::Admin, admin);
    ttl::extend_instance(env);
}

pub(crate) fn is_verifier(env: &Env, who: &Address) -> bool {
    env.storage()
        .persistent()
        .has(&DataKey::Verifier(who.clone()))
}

pub(crate) fn set_verifier(env: &Env, who: &Address) {
    let key = DataKey::Verifier(who.clone());
    env.storage().persistent().set(&key, &true);
    ttl::extend_persistent(env, &key);
    ttl::extend_instance(env);
}

pub(crate) fn remove_verifier(env: &Env, who: &Address) {
    env.storage()
        .persistent()
        .remove(&DataKey::Verifier(who.clone()));
    ttl::extend_instance(env);
}

pub(crate) fn record(env: &Env, who: &Address) -> Option<Record> {
    env.storage()
        .persistent()
        .get(&DataKey::Record(who.clone()))
}

pub(crate) fn set_record(env: &Env, who: &Address, record: &Record) {
    let key = DataKey::Record(who.clone());
    env.storage().persistent().set(&key, record);
    ttl::extend_persistent(env, &key);
    ttl::extend_instance(env);
}
