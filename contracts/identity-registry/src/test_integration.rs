//! Integration test (#8): another contract consults the registry through the
//! generated `IdentityRegistryClient` before accepting a donation.
//!
//! `DonationGate` stands in for `budget-treasury::fund`: it only accepts a
//! donation to an organisation that passed KYB, from a donor that passed KYC.
extern crate std;

use crate::storage;
use crate::{IdentityRegistry, IdentityRegistryClient, Kind, Record, Status};
use soroban_sdk::testutils::Address as _;
use soroban_sdk::{contract, contracterror, contractimpl, contracttype, Address, BytesN, Env};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum GateError {
    OrgNotVerified = 1,
    DonorNotVerified = 2,
}

#[contracttype]
enum GateKey {
    Registry,
    Received(Address),
}

#[contract]
pub struct DonationGate;

#[contractimpl]
impl DonationGate {
    pub fn __constructor(env: Env, registry: Address) {
        env.storage().instance().set(&GateKey::Registry, &registry);
    }

    /// Accepts `amount` for `org` only if both sides are verified.
    pub fn donate(env: Env, donor: Address, org: Address, amount: i128) -> Result<i128, GateError> {
        donor.require_auth();
        let registry_id: Address = env.storage().instance().get(&GateKey::Registry).unwrap();
        let registry = IdentityRegistryClient::new(&env, &registry_id);
        if !registry.is_verified(&org, &Kind::Org) {
            return Err(GateError::OrgNotVerified);
        }
        if !registry.is_verified(&donor, &Kind::Donor) {
            return Err(GateError::DonorNotVerified);
        }
        let key = GateKey::Received(org);
        let total = env.storage().instance().get(&key).unwrap_or(0i128) + amount;
        env.storage().instance().set(&key, &total);
        Ok(total)
    }
}

struct Ctx {
    env: Env,
    registry: IdentityRegistryClient<'static>,
    gate: DonationGateClient<'static>,
    verifier: Address,
    donor: Address,
    org: Address,
}

fn setup() -> Ctx {
    let env = Env::default();
    env.mock_all_auths();
    let registry_id = env.register(IdentityRegistry, (Address::generate(&env),));
    let registry = IdentityRegistryClient::new(&env, &registry_id);
    let gate_id = env.register(DonationGate, (registry_id.clone(),));
    let gate = DonationGateClient::new(&env, &gate_id);

    let verifier = Address::generate(&env);
    let donor = Address::generate(&env);
    let org = Address::generate(&env);
    env.as_contract(&registry_id, || {
        storage::set_verifier(&env, &verifier);
        for (who, kind, n) in [(&donor, Kind::Donor, 1u8), (&org, Kind::Org, 2u8)] {
            let record = Record {
                kind,
                status: Status::Pending,
                data_hash: BytesN::from_array(&env, &[n; 32]),
                verifier: None,
                updated_ledger: 0,
            };
            storage::set_record(&env, who, &record);
        }
    });
    Ctx {
        env,
        registry,
        gate,
        verifier,
        donor,
        org,
    }
}

#[test]
fn donation_is_accepted_once_both_sides_are_verified() {
    let ctx = setup();
    ctx.registry.verify(&ctx.verifier, &ctx.org);
    ctx.registry.verify(&ctx.verifier, &ctx.donor);

    assert_eq!(ctx.gate.donate(&ctx.donor, &ctx.org, &100), 100);
    assert_eq!(ctx.gate.donate(&ctx.donor, &ctx.org, &50), 150);
}

#[test]
fn donation_to_an_unverified_org_is_refused() {
    let ctx = setup();
    ctx.registry.verify(&ctx.verifier, &ctx.donor);

    assert_eq!(
        ctx.gate.try_donate(&ctx.donor, &ctx.org, &100),
        Err(Ok(GateError::OrgNotVerified))
    );
}

#[test]
fn donation_from_an_unverified_donor_is_refused() {
    let ctx = setup();
    ctx.registry.verify(&ctx.verifier, &ctx.org);

    assert_eq!(
        ctx.gate.try_donate(&ctx.donor, &ctx.org, &100),
        Err(Ok(GateError::DonorNotVerified))
    );
}

#[test]
fn revoking_an_org_stops_new_donations() {
    let ctx = setup();
    ctx.registry.verify(&ctx.verifier, &ctx.org);
    ctx.registry.verify(&ctx.verifier, &ctx.donor);
    ctx.gate.donate(&ctx.donor, &ctx.org, &100);

    ctx.registry.revoke(&ctx.verifier, &ctx.org);

    assert_eq!(
        ctx.gate.try_donate(&ctx.donor, &ctx.org, &100),
        Err(Ok(GateError::OrgNotVerified))
    );
    let _ = &ctx.env;
}
