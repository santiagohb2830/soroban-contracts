# Verificación KYB en la web

The main steps of [`docs/demo-kyc-paso-a-paso.md`](../../docs/demo-kyc-paso-a-paso.md) in the
browser, with the same look as the identity portal. No terminal and no Stellar CLI keys.

```bash
python3 -m http.server 8002 --directory examples
```

Open <http://localhost:8002/kyc-demo/>.

- **In the background, on load**: creates the admin and the verifier (Fecolsure) keys and funds
  them with Friendbot, deploys a new `identity-registry` instance from the WASM already on testnet
  (no compiling), runs `init` and `add_verifier`, and prepares the organisation's test account.
  "Usar mi Rabet" signs as the organisation with your wallet instead.
- **Five visible steps**: the organisation registers, Fecolsure rejects, the organisation corrects
  and resubmits, Fecolsure approves, Fecolsure revokes.
- **Rules from the guide checked behind each step** and shown as chips: no double submission, only
  a verifier decides, no rejecting twice, no switching kind after a rejection, verified as an
  organisation but not as a donor, no approving twice, a revoked identity cannot be rejected, and
  an unregistered account cannot be verified. These are caught in simulation, so nothing is sent.
- **Ejecutar todo** runs the pending steps in order; **Reiniciar** starts over with new keys and a
  new contract.

The keys generated here live in the browser's localStorage and only exist on testnet.
