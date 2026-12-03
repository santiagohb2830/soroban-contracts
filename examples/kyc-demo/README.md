# Demo KYC/KYB paso a paso (web)

The whole of [`docs/demo-kyc-paso-a-paso.md`](../../docs/demo-kyc-paso-a-paso.md) in the browser,
with the same look as the identity portal. No terminal and no Stellar CLI keys are needed.

```bash
python3 -m http.server 8002 --directory examples
```

Open <http://localhost:8002/kyc-demo/>.

- **Preparación**: creates the admin and the verifier (Fecolsure) keys in the browser and funds
  them with Friendbot, deploys a new `identity-registry` instance from the WASM already on testnet
  (no compiling), runs `init` and `add_verifier`, and picks the organisation account: a test
  account created here, or your Rabet wallet.
- **Flujo completo**: the 14 steps of the guide. Each card shows who acts, the expected result and
  the real one. Expected contract errors (`#2`, `#3`, `#4`, `#5`) are caught in simulation, so
  nothing is sent for them.
- **Ejecutar todo** runs every pending step in order; **Reiniciar demo** starts over with new keys
  and a new contract.

The keys generated here live in the browser's localStorage and only exist on testnet.
