use soroban_sdk::{contract, contractimpl, contractmeta};

// Declares how identity data is anchored, so indexers and auditors can
// recognise it: only the SHA-256 of the SEP-12 fields is stored.
contractmeta!(key = "identity_schema", val = "sep-12-hash/1");

#[contract]
pub struct IdentityRegistry;

#[contractimpl]
impl IdentityRegistry {}
