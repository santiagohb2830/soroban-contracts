# ADR 0005. Gate demo donations with the identity registry

## Context

A verified badge should have a visible consequence in the demo. The existing
budget treasury has a separate public interface and Proof of Spend responsibilities.

## Decision

Deploy a separate `verified-donations` contract with immutable addresses for the
identity registry, recipient organization and token. The organization authorizes
deployment. Each donation requires the donor's authorization and a positive
amount. The registry must confirm a verified `Donor` and a verified `Org` in
the same invocation before the token transfer. Funds move directly to the
organization through the Stellar Asset Contract.

## Consequences

The demo can show the token transfer and balances alongside registry decisions.
Revocation prevents subsequent donations through this contract. The same
Classic asset remains transferable outside the demo contract. The configured
token and registry must be trusted when deploying a demo instance.
