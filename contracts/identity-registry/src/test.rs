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
