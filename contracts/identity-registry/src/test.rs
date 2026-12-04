extern crate std;

use crate::{IdentityRegistry, IdentityRegistryClient};
use soroban_sdk::testutils::Address as _;
use soroban_sdk::{Address, Env, IntoVal, Symbol, Val};

struct Ctx {
    env: Env,
    client: IdentityRegistryClient<'static>,
    admin: Address,
}

fn setup() -> Ctx {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let contract_id = env.register(IdentityRegistry, (admin.clone(),));
    let client = IdentityRegistryClient::new(&env, &contract_id);
    Ctx { env, client, admin }
}

#[test]
fn the_deployed_admin_cannot_be_replaced_via_init() {
    let ctx = setup();
    let other = Address::generate(&ctx.env);
    assert!(ctx
        .env
        .try_invoke_contract::<Val, soroban_sdk::Error>(
            &ctx.client.address,
            &Symbol::new(&ctx.env, "init"),
            (other,).into_val(&ctx.env),
        )
        .is_err());
    assert_eq!(ctx.client.admin(), ctx.admin);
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
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let contract_id = env.register(IdentityRegistry, (admin.clone(),));
    let client = IdentityRegistryClient::new(&env, &contract_id);
    let intruder = Address::generate(&env);
    env.set_auths(&[]);
    assert!(client.try_add_verifier(&intruder).is_err());
    assert!(!client.is_verifier(&intruder));
    assert_eq!(client.admin(), admin);
}
