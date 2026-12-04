extern crate std;

use identity_registry::{IdentityRegistry, IdentityRegistryClient};
use soroban_sdk::{testutils::Address as _, token, Address, BytesN, Env};

use crate::{Error, VerifiedDonations, VerifiedDonationsClient};

struct Fixture {
    env: Env,
    registry: IdentityRegistryClient<'static>,
    treasury: VerifiedDonationsClient<'static>,
    token: token::Client<'static>,
    verifier: Address,
    donor: Address,
    organization: Address,
}

impl Fixture {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let verifier = Address::generate(&env);
        let donor = Address::generate(&env);
        let organization = Address::generate(&env);

        let registry_id = env.register(IdentityRegistry, (admin.clone(),));
        let registry = IdentityRegistryClient::new(&env, &registry_id);
        registry.add_verifier(&verifier);
        registry.submit_kyc(&donor, &BytesN::from_array(&env, &[1; 32]));
        registry.submit_kyb(&organization, &BytesN::from_array(&env, &[2; 32]));

        let asset = env.register_stellar_asset_contract_v2(admin);
        let token_id = asset.address();
        token::StellarAssetClient::new(&env, &token_id).mint(&donor, &100);
        let token = token::Client::new(&env, &token_id);
        let treasury_id = env.register(
            VerifiedDonations,
            (registry_id, organization.clone(), token_id),
        );
        let treasury = VerifiedDonationsClient::new(&env, &treasury_id);
        Self {
            env,
            registry,
            treasury,
            token,
            verifier,
            donor,
            organization,
        }
    }

    fn balances(&self) -> (i128, i128) {
        (
            self.token.balance(&self.donor),
            self.token.balance(&self.organization),
        )
    }

    fn verify_both(&self) {
        self.registry.verify(&self.verifier, &self.donor);
        self.registry.verify(&self.verifier, &self.organization);
    }

    fn assert_refused(&self, amount: i128, error: Error) {
        let before = self.balances();
        assert_eq!(
            self.treasury.try_donate(&self.donor, &amount),
            Err(Ok(error))
        );
        assert_eq!(self.balances(), before);
    }
}

#[test]
fn transfers_only_when_both_identities_are_verified() {
    let demo = Fixture::new();
    assert_eq!(demo.balances(), (100, 0));
    demo.assert_refused(25, Error::DonorNotVerified);
    demo.registry.verify(&demo.verifier, &demo.donor);
    demo.assert_refused(25, Error::OrganizationNotVerified);
    demo.registry.verify(&demo.verifier, &demo.organization);
    demo.treasury.donate(&demo.donor, &25);
    assert_eq!(demo.balances(), (75, 25));

    demo.registry.revoke(&demo.verifier, &demo.organization);
    demo.assert_refused(25, Error::OrganizationNotVerified);
}

#[test]
fn revoked_donor_cannot_transfer_to_a_verified_recipient() {
    let demo = Fixture::new();
    demo.verify_both();
    demo.registry.revoke(&demo.verifier, &demo.donor);
    demo.assert_refused(25, Error::DonorNotVerified);
}

#[test]
fn the_donor_must_authorize_the_transfer() {
    let demo = Fixture::new();
    demo.verify_both();
    demo.env.set_auths(&[]);
    assert!(demo.treasury.try_donate(&demo.donor, &25).is_err());
    assert_eq!(demo.balances(), (100, 0));
}

#[test]
fn non_positive_amounts_and_failed_token_transfers_leave_balances_unchanged() {
    let demo = Fixture::new();
    demo.verify_both();
    demo.assert_refused(0, Error::InvalidAmount);
    demo.assert_refused(-1, Error::InvalidAmount);
    assert!(demo.treasury.try_donate(&demo.donor, &101).is_err());
    assert_eq!(demo.balances(), (100, 0));
}
