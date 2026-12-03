use soroban_sdk::contracttype;

/// Who the identity belongs to.
///
/// * `Donor`: a person who gives funds (KYC).
/// * `Org`: an organisation that receives funds (KYB).
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Kind {
    Donor,
    Org,
}

/// Where a record is in its review.
///
/// `Pending` → `Verified` or `Rejected`; `Verified` → `Revoked`. A rejected
/// or revoked address may submit again.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Pending,
    Verified,
    Rejected,
    Revoked,
}
