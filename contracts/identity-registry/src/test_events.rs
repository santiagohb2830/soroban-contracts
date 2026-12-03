use soroban_sdk::testutils::{Address as _, Events as _};
use soroban_sdk::{Address, BytesN, Env, Event};

use crate::events::{
    IdentityRejected, IdentityRevoked, IdentitySubmitted, IdentityVerified, VerifierAdded,
    VerifierRemoved,
};
use crate::{Error, IdentityRegistry, IdentityRegistryClient, Kind};

struct Ctx {
    env: Env,
    client: IdentityRegistryClient<'static>,
    verifier: Address,
}

fn setup() -> Ctx {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(IdentityRegistry, ());
    let client = IdentityRegistryClient::new(&env, &contract_id);
    client.init(&Address::generate(&env));
    let verifier = Address::generate(&env);
    Ctx {
        env,
        client,
        verifier,
    }
}

#[test]
fn submission_emits_identity_kind_and_hash() {
    let ctx = setup();
    let donor = Address::generate(&ctx.env);
    let org = Address::generate(&ctx.env);
    let data_hash = BytesN::from_array(&ctx.env, &[1; 32]);

    ctx.client.submit_kyc(&donor, &data_hash);
    assert_eq!(
        ctx.env
            .events()
            .all()
            .filter_by_contract(&ctx.client.address),
        [IdentitySubmitted {
            addr: donor.clone(),
            kind: Kind::Donor,
            data_hash: data_hash.clone(),
        }
        .to_xdr(&ctx.env, &ctx.client.address)]
    );

    ctx.client.submit_kyb(&org, &data_hash);
    assert_eq!(
        ctx.env
            .events()
            .all()
            .filter_by_contract(&ctx.client.address),
        [IdentitySubmitted {
            addr: org,
            kind: Kind::Org,
            data_hash: data_hash.clone(),
        }
        .to_xdr(&ctx.env, &ctx.client.address)]
    );

    assert_eq!(
        ctx.client.try_submit_kyc(&donor, &data_hash),
        Err(Ok(Error::AlreadySubmitted))
    );
    assert!(ctx
        .env
        .events()
        .all()
        .filter_by_contract(&ctx.client.address)
        .events()
        .is_empty());
}

#[test]
fn verification_emits_identity_kind_and_verifier() {
    let ctx = setup();
    let org = Address::generate(&ctx.env);
    ctx.client.add_verifier(&ctx.verifier);
    ctx.client
        .submit_kyb(&org, &BytesN::from_array(&ctx.env, &[1; 32]));

    ctx.client.verify(&ctx.verifier, &org);
    assert_eq!(
        ctx.env
            .events()
            .all()
            .filter_by_contract(&ctx.client.address),
        [IdentityVerified {
            addr: org.clone(),
            kind: Kind::Org,
            verifier: ctx.verifier.clone(),
        }
        .to_xdr(&ctx.env, &ctx.client.address)]
    );

    assert_eq!(
        ctx.client.try_verify(&ctx.verifier, &org),
        Err(Ok(Error::InvalidStatus))
    );
    assert!(ctx
        .env
        .events()
        .all()
        .filter_by_contract(&ctx.client.address)
        .events()
        .is_empty());
}

#[test]
fn rejection_emits_identity_kind_and_verifier() {
    let ctx = setup();
    let org = Address::generate(&ctx.env);
    ctx.client.add_verifier(&ctx.verifier);
    ctx.client
        .submit_kyb(&org, &BytesN::from_array(&ctx.env, &[1; 32]));

    ctx.client.reject(&ctx.verifier, &org);
    assert_eq!(
        ctx.env
            .events()
            .all()
            .filter_by_contract(&ctx.client.address),
        [IdentityRejected {
            addr: org.clone(),
            kind: Kind::Org,
            verifier: ctx.verifier.clone(),
        }
        .to_xdr(&ctx.env, &ctx.client.address)]
    );

    assert_eq!(
        ctx.client.try_reject(&ctx.verifier, &org),
        Err(Ok(Error::InvalidStatus))
    );
    assert!(ctx
        .env
        .events()
        .all()
        .filter_by_contract(&ctx.client.address)
        .events()
        .is_empty());
}

#[test]
fn revocation_emits_identity_kind_and_verifier() {
    let ctx = setup();
    let org = Address::generate(&ctx.env);
    ctx.client.add_verifier(&ctx.verifier);
    ctx.client
        .submit_kyb(&org, &BytesN::from_array(&ctx.env, &[1; 32]));
    ctx.client.verify(&ctx.verifier, &org);

    ctx.client.revoke(&ctx.verifier, &org);
    assert_eq!(
        ctx.env
            .events()
            .all()
            .filter_by_contract(&ctx.client.address),
        [IdentityRevoked {
            addr: org.clone(),
            kind: Kind::Org,
            verifier: ctx.verifier.clone(),
        }
        .to_xdr(&ctx.env, &ctx.client.address)]
    );

    assert_eq!(
        ctx.client.try_revoke(&ctx.verifier, &org),
        Err(Ok(Error::InvalidStatus))
    );
    assert!(ctx
        .env
        .events()
        .all()
        .filter_by_contract(&ctx.client.address)
        .events()
        .is_empty());
}

#[test]
fn adding_a_verifier_emits_an_event_only_when_membership_changes() {
    let ctx = setup();

    ctx.client.add_verifier(&ctx.verifier);
    assert_eq!(
        ctx.env
            .events()
            .all()
            .filter_by_contract(&ctx.client.address),
        [VerifierAdded {
            verifier: ctx.verifier.clone(),
        }
        .to_xdr(&ctx.env, &ctx.client.address)]
    );

    ctx.client.add_verifier(&ctx.verifier);
    assert!(ctx
        .env
        .events()
        .all()
        .filter_by_contract(&ctx.client.address)
        .events()
        .is_empty());
}

#[test]
fn removing_a_verifier_emits_an_event_only_when_membership_changes() {
    let ctx = setup();
    ctx.client.add_verifier(&ctx.verifier);

    ctx.client.remove_verifier(&ctx.verifier);
    assert_eq!(
        ctx.env
            .events()
            .all()
            .filter_by_contract(&ctx.client.address),
        [VerifierRemoved {
            verifier: ctx.verifier.clone(),
        }
        .to_xdr(&ctx.env, &ctx.client.address)]
    );

    ctx.client.remove_verifier(&ctx.verifier);
    assert!(ctx
        .env
        .events()
        .all()
        .filter_by_contract(&ctx.client.address)
        .events()
        .is_empty());
}
