use soroban_sdk::testutils::{Address as _, Events as _};
use soroban_sdk::{Address, BytesN, Env, Event};

use crate::events::IdentitySubmitted;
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
