//! Tests for the verifier decisions (#7) and the queries (#8).
//!
//! State is seeded straight into storage, so these tests do not depend on
//! `add_verifier` or `submit_*` and keep passing while those evolve.
extern crate std;

use crate::storage;
use crate::{Error, IdentityRegistry, IdentityRegistryClient, Kind, Record, Status};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::{Address, BytesN, Env};

struct Ctx {
    env: Env,
    client: IdentityRegistryClient<'static>,
    verifier: Address,
}

fn setup() -> Ctx {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(IdentityRegistry, (Address::generate(&env),));
    let client = IdentityRegistryClient::new(&env, &contract_id);
    let verifier = Address::generate(&env);
    env.as_contract(&contract_id, || storage::set_verifier(&env, &verifier));
    Ctx {
        env,
        client,
        verifier,
    }
}

/// Seeds a record for a new address and returns it.
fn seed(ctx: &Ctx, kind: Kind, status: Status) -> Address {
    let who = Address::generate(&ctx.env);
    let record = Record {
        kind,
        status,
        data_hash: BytesN::from_array(&ctx.env, &[7; 32]),
        verifier: None,
        updated_ledger: 0,
    };
    ctx.env.as_contract(&ctx.client.address, || {
        storage::set_record(&ctx.env, &who, &record)
    });
    who
}

fn status(ctx: &Ctx, who: &Address) -> Status {
    ctx.client.get_record(who).unwrap().status
}

// ---- verify --------------------------------------------------------------

#[test]
fn verify_moves_pending_to_verified_and_records_the_verifier() {
    let ctx = setup();
    let donor = seed(&ctx, Kind::Donor, Status::Pending);
    ctx.env.ledger().set_sequence_number(42);

    ctx.client.verify(&ctx.verifier, &donor);

    let record = ctx.client.get_record(&donor).unwrap();
    assert_eq!(record.status, Status::Verified);
    assert_eq!(record.verifier, Some(ctx.verifier.clone()));
    assert_eq!(record.updated_ledger, 42);
}

#[test]
fn verify_rejects_a_record_that_is_not_pending() {
    let ctx = setup();
    for from in [Status::Verified, Status::Rejected, Status::Revoked] {
        let who = seed(&ctx, Kind::Org, from);
        assert_eq!(
            ctx.client.try_verify(&ctx.verifier, &who),
            Err(Ok(Error::InvalidStatus))
        );
        assert_eq!(status(&ctx, &who), from);
    }
}

// ---- reject --------------------------------------------------------------

#[test]
fn reject_moves_pending_to_rejected() {
    let ctx = setup();
    let org = seed(&ctx, Kind::Org, Status::Pending);
    ctx.client.reject(&ctx.verifier, &org);
    assert_eq!(status(&ctx, &org), Status::Rejected);
}

#[test]
fn reject_fails_unless_pending() {
    let ctx = setup();
    for from in [Status::Verified, Status::Rejected, Status::Revoked] {
        let who = seed(&ctx, Kind::Donor, from);
        assert_eq!(
            ctx.client.try_reject(&ctx.verifier, &who),
            Err(Ok(Error::InvalidStatus))
        );
    }
}

// ---- revoke --------------------------------------------------------------

#[test]
fn revoke_moves_verified_to_revoked() {
    let ctx = setup();
    let org = seed(&ctx, Kind::Org, Status::Pending);
    ctx.client.verify(&ctx.verifier, &org);
    assert!(ctx.client.is_verified(&org, &Kind::Org));

    ctx.client.revoke(&ctx.verifier, &org);

    assert_eq!(status(&ctx, &org), Status::Revoked);
    assert!(!ctx.client.is_verified(&org, &Kind::Org));
}

#[test]
fn revoke_fails_unless_verified() {
    let ctx = setup();
    for from in [Status::Pending, Status::Rejected, Status::Revoked] {
        let who = seed(&ctx, Kind::Org, from);
        assert_eq!(
            ctx.client.try_revoke(&ctx.verifier, &who),
            Err(Ok(Error::InvalidStatus))
        );
    }
}

// ---- who may decide ------------------------------------------------------

#[test]
fn only_a_verifier_can_decide() {
    let ctx = setup();
    let donor = seed(&ctx, Kind::Donor, Status::Pending);
    let stranger = Address::generate(&ctx.env);
    assert_eq!(
        ctx.client.try_verify(&stranger, &donor),
        Err(Ok(Error::NotVerifier))
    );
    assert_eq!(
        ctx.client.try_reject(&stranger, &donor),
        Err(Ok(Error::NotVerifier))
    );
    assert_eq!(status(&ctx, &donor), Status::Pending);
}

#[test]
fn a_verifier_cannot_verify_itself() {
    let ctx = setup();
    let record = Record {
        kind: Kind::Org,
        status: Status::Pending,
        data_hash: BytesN::from_array(&ctx.env, &[1; 32]),
        verifier: None,
        updated_ledger: 0,
    };
    ctx.env.as_contract(&ctx.client.address, || {
        storage::set_record(&ctx.env, &ctx.verifier, &record)
    });
    assert_eq!(
        ctx.client.try_verify(&ctx.verifier, &ctx.verifier),
        Err(Ok(Error::SelfVerification))
    );
}

#[test]
fn deciding_on_an_unknown_address_fails() {
    let ctx = setup();
    let nobody = Address::generate(&ctx.env);
    assert_eq!(
        ctx.client.try_verify(&ctx.verifier, &nobody),
        Err(Ok(Error::NotFound))
    );
}

#[test]
fn the_verifier_must_sign() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(IdentityRegistry, (Address::generate(&env),));
    env.set_auths(&[]);
    let client = IdentityRegistryClient::new(&env, &contract_id);
    let verifier = Address::generate(&env);
    env.as_contract(&contract_id, || storage::set_verifier(&env, &verifier));
    let donor = Address::generate(&env);
    let record = Record {
        kind: Kind::Donor,
        status: Status::Pending,
        data_hash: BytesN::from_array(&env, &[2; 32]),
        verifier: None,
        updated_ledger: 0,
    };
    env.as_contract(&contract_id, || storage::set_record(&env, &donor, &record));

    // No mocked auth: the call must fail.
    assert!(client.try_verify(&verifier, &donor).is_err());
}

// ---- queries -------------------------------------------------------------

#[test]
fn is_verified_checks_the_kind() {
    let ctx = setup();
    let donor = seed(&ctx, Kind::Donor, Status::Pending);
    assert!(!ctx.client.is_verified(&donor, &Kind::Donor));

    ctx.client.verify(&ctx.verifier, &donor);

    assert!(ctx.client.is_verified(&donor, &Kind::Donor));
    assert!(!ctx.client.is_verified(&donor, &Kind::Org));
}

#[test]
fn unknown_addresses_are_not_verified() {
    let ctx = setup();
    let nobody = Address::generate(&ctx.env);
    assert!(!ctx.client.is_verified(&nobody, &Kind::Org));
    assert_eq!(ctx.client.get_record(&nobody), None);
}
