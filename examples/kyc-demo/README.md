# Consola del verificador (back office)

The terminal side of [`docs/demo-kyc-paso-a-paso.md`](../../docs/demo-kyc-paso-a-paso.md), as a
web page with the same look as the client portal. The client registers on port 8001; the admin
and the verifier (Fecolsure) work here, on port 8002, on the same contract.

```bash
python3 -m http.server 8002 --directory examples
```

```bash
python3 -m http.server 8001 --directory examples/kyc-web
```

Open <http://localhost:8002/kyc-demo/>.

- **On load, in the background**: creates the admin and Fecolsure keys and funds them with
  Friendbot, deploys a new `identity-registry` instance from the WASM already on testnet, runs
  `init` and `add_verifier` (Fecolsure).
- **Abrir portal del cliente** opens <http://localhost:8001> with `?contract=` set to this instance,
  so what the client submits there shows up here.
- **Solicitudes**: built from the contract events (`identity_submitted`, `identity_verified`,
  `identity_rejected`, `identity_revoked`) and refreshed every few seconds, with filters by status
  and `verify` / `reject` / `revoke` per request. "Crear solicitud de prueba" submits one from a
  throwaway account when nobody has Rabet at hand.
- **Consultar una cuenta**: `get_record` and `is_verified` (Org and Donor).
- **Verificadores**: `add_verifier` / `remove_verifier`, signed by the admin. A verifier added here
  also gets the verifier panel in the client portal when it connects with Rabet.
- **Reiniciar** starts over with new keys and a new contract.

The keys generated here live in the browser's localStorage and only exist on testnet.
