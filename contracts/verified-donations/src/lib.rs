#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, token, Address, Env,
};
use truway_common::ttl;

#[cfg(test)]
mod test;

#[contracttype]
#[derive(Clone, Copy)]
enum Kind {
    Donor,
    Org,
}

#[contractclient(name = "RegistryClient")]
#[allow(dead_code)] // ABI declaration for the generated RegistryClient.
trait Registry {
    fn is_verified(env: Env, addr: Address, kind: Kind) -> bool;
}

#[contracttype]
#[derive(Clone)]
struct Config {
    registry: Address,
    organization: Address,
    token: Address,
}

#[contracttype]
enum Key {
    Config,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    DonorNotVerified = 2,
    OrganizationNotVerified = 3,
}

#[contract]
pub struct VerifiedDonations;

#[contractimpl]
impl VerifiedDonations {
    /// Pins the registry, recipient and token for this demo instance.
    pub fn __constructor(env: Env, registry: Address, organization: Address, token: Address) {
        organization.require_auth();
        env.storage().instance().set(
            &Key::Config,
            &Config {
                registry,
                organization,
                token,
            },
        );
        ttl::extend_instance(&env);
    }

    /// Transfers tokens directly to the configured organization.
    pub fn donate(env: Env, donor: Address, amount: i128) -> Result<(), Error> {
        donor.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }

        let config: Config = env.storage().instance().get(&Key::Config).unwrap();
        let registry = RegistryClient::new(&env, &config.registry);
        // Read both typed identities before transferring. The tests cover revocation and
        // unchanged balances after a rejection.
        if !registry.is_verified(&donor, &Kind::Donor) {
            return Err(Error::DonorNotVerified);
        }
        if !registry.is_verified(&config.organization, &Kind::Org) {
            return Err(Error::OrganizationNotVerified);
        }

        token::Client::new(&env, &config.token).transfer(&donor, &config.organization, &amount);
        ttl::extend_instance(&env);
        Ok(())
    }
}
