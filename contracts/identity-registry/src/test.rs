extern crate std;

use crate::{IdentityRegistry, IdentityRegistryClient};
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
    Ctx { env, client, admin }
}

#[test]
fn registers_the_contract() {
    let ctx = setup();
    assert!(!ctx.client.address.to_string().is_empty());
    let _ = (&ctx.env, &ctx.admin);
}
