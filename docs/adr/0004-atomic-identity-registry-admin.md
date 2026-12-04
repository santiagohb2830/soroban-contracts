# ADR 0004. Set the identity registry administrator during deployment

## Context

The legacy registry can be deployed without an administrator. Its separate
`init` call lets whichever transaction lands first choose the administrator.
That account controls verifier appointments.

## Decision

Fresh deployments take the administrator as a Soroban constructor argument.
The nominated address must authorize initialization. The host runs the
constructor in the creation transaction, so failed authorization also prevents
creation. The new WASM exposes no `init` entry point.

## Compatibility

Storage keys, status and kind encoding, verification methods and the six
registry events retain their existing formats. The SEP backend still uses
`get_record` and `is_verifier` for both contract versions. The shared Testnet
instance and the browser demo's pinned reference keep their legacy WASM.
Switch a consumer to a fresh registry only after updating its deployment flow
and preparing its verifier accounts. A fresh deployment starts with no
identity records.
