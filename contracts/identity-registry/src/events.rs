//! Audit events emitted by the identity registry.

use soroban_sdk::{contractevent, Address, BytesN};

use crate::types::Kind;

#[contractevent]
pub struct IdentitySubmitted {
    #[topic]
    pub addr: Address,
    pub kind: Kind,
    pub data_hash: BytesN<32>,
}

#[contractevent]
pub struct IdentityVerified {
    #[topic]
    pub addr: Address,
    pub kind: Kind,
    pub verifier: Address,
}

#[contractevent]
pub struct IdentityRejected {
    #[topic]
    pub addr: Address,
    pub kind: Kind,
    pub verifier: Address,
}

#[contractevent]
pub struct IdentityRevoked {
    #[topic]
    pub addr: Address,
    pub kind: Kind,
    pub verifier: Address,
}

#[contractevent]
pub struct VerifierAdded {
    #[topic]
    pub verifier: Address,
}

#[contractevent]
pub struct VerifierRemoved {
    #[topic]
    pub verifier: Address,
}
