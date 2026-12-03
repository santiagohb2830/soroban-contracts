extern crate std;

use crate::{Error, IdentityRegistry, IdentityRegistryClient};
use soroban_sdk::testutils::Address as _;
use soroban_sdk::{Address, Env};

struct Ctx {
    env: Env,
    client: IdentityRegistryClient<'static>,
    admin: Address,
}

fn setup() -> Ctx {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let contract_id = env.register(IdentityRegistry, ());
    let client = IdentityRegistryClient::new(&env, &contract_id);
    client.init(&admin);
    Ctx { env, client, admin }
}

#[test]
fn init_cannot_run_twice() {
    let ctx = setup();
    let other = Address::generate(&ctx.env);
    assert_eq!(
        ctx.client.try_init(&other),
        Err(Ok(Error::AlreadyInitialized))
    );
    let _ = &ctx.admin;
}

#[test]
fn admin_adds_and_removes_a_verifier() {
    let ctx = setup();
    let fecolsure = Address::generate(&ctx.env);
    assert_eq!(ctx.client.admin(), ctx.admin);
    assert!(!ctx.client.is_verifier(&fecolsure));

    ctx.client.add_verifier(&fecolsure);
    // The admin signed the call.
    assert_eq!(ctx.env.auths()[0].0, ctx.admin);
    assert!(ctx.client.is_verifier(&fecolsure));

    ctx.client.remove_verifier(&fecolsure);
    assert!(!ctx.client.is_verifier(&fecolsure));
}

#[test]
fn verifier_changes_need_the_admin_signature() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let contract_id = env.register(IdentityRegistry, ());
    let client = IdentityRegistryClient::new(&env, &contract_id);
    client.init(&admin);
    let intruder = Address::generate(&env);
    // No signature mocked: the admin did not sign.
    assert!(client.try_add_verifier(&intruder).is_err());
    assert!(!client.is_verifier(&intruder));
}

#[test]
fn verifier_changes_need_init() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(IdentityRegistry, ());
    let client = IdentityRegistryClient::new(&env, &contract_id);
    let verifier = Address::generate(&env);
    assert_eq!(
        client.try_add_verifier(&verifier),
        Err(Ok(Error::NotInitialized))
    );
    assert_eq!(client.try_admin(), Err(Ok(Error::NotInitialized)));
}
