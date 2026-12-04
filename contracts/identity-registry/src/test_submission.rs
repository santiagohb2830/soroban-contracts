//! Tests for the submissions (#4, #5).
extern crate std;

use crate::{Error, IdentityRegistry, IdentityRegistryClient, Kind, Record, Status};
use soroban_sdk::testutils::{Address as _, Ledger as _, MockAuth, MockAuthInvoke};
use soroban_sdk::{Address, BytesN, Env, IntoVal};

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
    client.add_verifier(&verifier);
    Ctx {
        env,
        client,
        verifier,
    }
}

fn hash(env: &Env, n: u8) -> BytesN<32> {
    BytesN::from_array(env, &[n; 32])
}

#[test]
fn a_donor_submits_kyc_and_is_pending() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(IdentityRegistry, (Address::generate(&env),));
    env.set_auths(&[]);
    let client = IdentityRegistryClient::new(&env, &contract_id);
    let donor = Address::generate(&env);
    let data_hash = hash(&env, 1);
    env.ledger().set_sequence_number(7);

    client
        .mock_auths(&[MockAuth {
            address: &donor,
            invoke: &MockAuthInvoke {
                contract: &contract_id,
                fn_name: "submit_kyc",
                args: (&donor, &data_hash).into_val(&env),
                sub_invokes: &[],
            },
        }])
        .submit_kyc(&donor, &data_hash);

    let record = client.get_record(&donor).unwrap();
    assert_eq!(record.kind, Kind::Donor);
    assert_eq!(record.status, Status::Pending);
    assert_eq!(record.data_hash, data_hash);
    assert_eq!(record.verifier, None);
    assert_eq!(record.updated_ledger, 7);
    assert!(!client.is_verified(&donor, &Kind::Donor));
}

#[test]
fn an_organisation_submits_kyb_and_is_pending() {
    let ctx = setup();
    let org = Address::generate(&ctx.env);

    ctx.client.submit_kyb(&org, &hash(&ctx.env, 2));

    let record = ctx.client.get_record(&org).unwrap();
    assert_eq!(record.kind, Kind::Org);
    assert_eq!(record.status, Status::Pending);
}

#[test]
fn a_pending_or_verified_address_cannot_submit_again() {
    let ctx = setup();
    let donor = Address::generate(&ctx.env);
    let org = Address::generate(&ctx.env);
    ctx.client.submit_kyc(&donor, &hash(&ctx.env, 1));
    ctx.client.submit_kyb(&org, &hash(&ctx.env, 2));
    let pending_org = ctx.client.get_record(&org);
    assert_eq!(
        ctx.client.try_submit_kyc(&donor, &hash(&ctx.env, 9)),
        Err(Ok(Error::AlreadySubmitted))
    );
    assert_eq!(
        ctx.client.try_submit_kyb(&org, &hash(&ctx.env, 9)),
        Err(Ok(Error::AlreadySubmitted))
    );
    assert_eq!(ctx.client.get_record(&org), pending_org);

    ctx.client.verify(&ctx.verifier, &donor);
    let verified_donor = ctx.client.get_record(&donor);
    assert_eq!(
        ctx.client.try_submit_kyc(&donor, &hash(&ctx.env, 9)),
        Err(Ok(Error::AlreadySubmitted))
    );
    assert_eq!(
        ctx.client.try_submit_kyb(&donor, &hash(&ctx.env, 9)),
        Err(Ok(Error::AlreadySubmitted))
    );
    assert_eq!(ctx.client.get_record(&donor), verified_donor);
}

#[test]
fn a_rejected_address_can_submit_again() {
    let ctx = setup();
    let org = Address::generate(&ctx.env);
    ctx.client.submit_kyb(&org, &hash(&ctx.env, 1));
    ctx.client.reject(&ctx.verifier, &org);

    let rejected = ctx.client.get_record(&org);
    assert_eq!(
        ctx.client.try_submit_kyc(&org, &hash(&ctx.env, 3)),
        Err(Ok(Error::InvalidStatus))
    );
    assert_eq!(ctx.client.get_record(&org), rejected);
    ctx.client.submit_kyb(&org, &hash(&ctx.env, 3));

    let record = ctx.client.get_record(&org).unwrap();
    assert_eq!(record.status, Status::Pending);
    assert_eq!(record.data_hash, hash(&ctx.env, 3));
    assert_eq!(record.verifier, None);
}

#[test]
fn a_rejected_donor_can_resubmit_only_as_donor() {
    assert_donor_resubmission(Status::Rejected, |ctx, donor| {
        ctx.client.reject(&ctx.verifier, donor);
    });
}

#[test]
fn a_revoked_donor_can_resubmit_only_as_donor() {
    assert_donor_resubmission(Status::Revoked, |ctx, donor| {
        ctx.client.verify(&ctx.verifier, donor);
        ctx.client.revoke(&ctx.verifier, donor);
    });
}

fn assert_donor_resubmission(status: Status, decide: impl FnOnce(&Ctx, &Address)) {
    let ctx = setup();
    let donor = Address::generate(&ctx.env);
    ctx.client.submit_kyc(&donor, &hash(&ctx.env, 1));
    ctx.env.ledger().set_sequence_number(41);
    decide(&ctx, &donor);
    let previous = ctx.client.get_record(&donor).unwrap();
    assert_eq!(previous.status, status);
    assert_eq!(previous.verifier, Some(ctx.verifier.clone()));
    assert_eq!(previous.updated_ledger, 41);

    ctx.env.ledger().set_sequence_number(42);
    let data_hash = hash(&ctx.env, 2);
    assert_eq!(
        ctx.client.try_submit_kyb(&donor, &data_hash),
        Err(Ok(Error::InvalidStatus))
    );
    assert_eq!(ctx.client.get_record(&donor), Some(previous));

    ctx.client.submit_kyc(&donor, &data_hash);
    assert_eq!(
        ctx.client.get_record(&donor),
        Some(Record {
            kind: Kind::Donor,
            status: Status::Pending,
            data_hash,
            verifier: None,
            updated_ledger: 42,
        })
    );
}

#[test]
fn a_revoked_address_can_submit_again() {
    let ctx = setup();
    let org = Address::generate(&ctx.env);
    ctx.client.submit_kyb(&org, &hash(&ctx.env, 1));
    ctx.client.verify(&ctx.verifier, &org);
    ctx.client.revoke(&ctx.verifier, &org);

    let revoked = ctx.client.get_record(&org);
    assert_eq!(
        ctx.client.try_submit_kyc(&org, &hash(&ctx.env, 4)),
        Err(Ok(Error::InvalidStatus))
    );
    assert_eq!(ctx.client.get_record(&org), revoked);
    ctx.client.submit_kyb(&org, &hash(&ctx.env, 4));

    assert_eq!(ctx.client.get_record(&org).unwrap().status, Status::Pending);
}

#[test]
fn only_the_owner_can_submit() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(IdentityRegistry, (Address::generate(&env),));
    env.set_auths(&[]);
    let client = IdentityRegistryClient::new(&env, &contract_id);
    let donor = Address::generate(&env);
    let org = Address::generate(&env);

    // No mocked auth: the donor did not sign.
    assert!(client.try_submit_kyc(&donor, &hash(&env, 1)).is_err());
    assert_eq!(client.get_record(&donor), None);
    assert!(client.try_submit_kyb(&org, &hash(&env, 2)).is_err());
    assert_eq!(client.get_record(&org), None);
}

#[test]
fn full_flow_submit_verify_and_query() {
    let ctx = setup();
    let donor = Address::generate(&ctx.env);
    let org = Address::generate(&ctx.env);
    ctx.client.submit_kyc(&donor, &hash(&ctx.env, 1));
    ctx.client.submit_kyb(&org, &hash(&ctx.env, 2));

    ctx.client.verify(&ctx.verifier, &donor);
    ctx.client.verify(&ctx.verifier, &org);

    assert!(ctx.client.is_verified(&donor, &Kind::Donor));
    assert!(ctx.client.is_verified(&org, &Kind::Org));
    assert!(!ctx.client.is_verified(&donor, &Kind::Org));
}
