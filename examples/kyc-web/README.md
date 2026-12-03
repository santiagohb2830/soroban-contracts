# truway. Portal de identidad (KYC / KYB)

The web app for `identity-registry` on Stellar testnet, following the team's Figma
("Truway · Portal institucional KYC / KYB") and the Truway visual system.

```bash
python3 -m http.server 8001 --directory examples/kyc-web
```

Open <http://localhost:8001> in a browser with the Rabet extension.

1. **Conectar wallet**: connects Rabet. New testnet accounts are funded automatically with
   Friendbot; without Rabet the page explains how to install and set it up.
2. **Tipo de identidad**: donor (KYC) or organisation (KYB).
3. **Datos y huella**: the SEP-12 fields are hashed in the browser (SHA-256 of compact JSON,
   same format as `scripts/demo-kyc.sh`). Personal data is never stored or sent.
4. **Firma y envío**: `submit_kyc` or `submit_kyb`, signed with Rabet.
5. **Verificación**: the status of your record, a public lookup of any address (no wallet), and,
   when the connected wallet is an authorised verifier (`is_verifier`), a panel to `verify`,
   `reject` or `revoke` an address, also signed with Rabet.

Logos: the Truway mark comes from truway.xyz, the Stellar logo from Simple Icons and the Rabet
icon from rabet.io.

**Contract.** By default the portal uses the instance in `app.js`. The verifier console on port
8002 (`examples/kyc-demo`) opens it with `?contract=C…` so both work on the same instance; the
choice is remembered, and `?contract=default` goes back to the default one.
