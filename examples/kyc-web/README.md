# truway. Portal de identidad (KYC / KYB)

The web app for `identity-registry` on Stellar testnet, following the team's Figma
("Truway · Portal institucional KYC / KYB") and the Truway visual system.

The portal talks to two things: the **SEP-10 / SEP-12 backend** (`services/sep12-kyc`) for
sign-in and the encrypted dossier, and **Stellar testnet** for the record (`identity-registry`)
and the gated donation (`verified-donations`).

```bash
# 1. Backend (see services/sep12-kyc/README.md): IDENTITY_REGISTRY_ID in .env must be the
#    portal's contract, and CORS_ORIGINS must include the portal's origin.
cd services/sep12-kyc && npm ci --ignore-scripts && npm run init:local && npm run start:local
```

```bash
# 2. Portal
python3 -m http.server 8001 --directory examples/kyc-web
```

Open <http://localhost:8001> in a browser with the Rabet extension.

1. **Conectar wallet**: connects Rabet, funds new testnet accounts with Friendbot and signs in
   with **SEP-10** (Rabet signs the backend's challenge; the JWT stays in memory). A returning
   account gets its dossier back from the backend.
2. **Tipo de identidad**: donor (KYC) or organisation (KYB).
3. **Expediente**: pick one of the two published synthetic fixtures (the demo backend accepts
   only those). `PUT /customer` stores it encrypted (**SEP-12**) and
   `GET /demo/customer/commitment` returns the salted hash. The portal stops if the backend
   points at another contract.
4. **Firma y envío**: the commitment is read again, then `submit_kyc` or `submit_kyb` is signed
   with Rabet.
5. **Verificación y evidencia**:
   - the backend status (`NEEDS_INFO`, `PROCESSING`, `ACCEPTED`) next to the record on Stellar,
     with the texts from `services/sep12-kyc/INTEGRACION-ANDRES.md`;
   - the committed hash compared with the one on Stellar;
   - the registry events for the account (`identity_submitted`, `identity_verified`,
     `identity_rejected`, `identity_revoked`) with links to each transaction on Stellar Expert;
   - after a rejection or revocation, "Corregir expediente y reenviar" uses the second fixture;
   - **donation**: `donate` on `verified-donations` in testnet XLM; it only goes through when
     the donor has KYC and the organisation has KYB verified (otherwise `DonorNotVerified` or
     `OrganizationNotVerified`, and no funds move). Shows the organisation's balance before
     and after;
   - **verifier panel** (when the wallet is a verifier): its own SEP-10 session,
     `GET /demo/reviews/{account}` to see the pending dossier, refreshed right before signing
     `verify`, `reject` or `revoke`;
   - public lookup of any address, with its events.

**Configuration.** Defaults live at the top of `app.js` and `api.js`; each can be overridden in
the URL and is remembered (`=default` resets it):

| Parameter | What |
|---|---|
| `?api=https://…` | Backend origin (default `http://127.0.0.1:8787`) |
| `?contract=C…` | `identity-registry` instance |
| `?donations=C…` | `verified-donations` instance |
| `?org=G…` | Organisation that instance pays (the contract has no getter) |

Logos: the Truway mark comes from truway.xyz, the Stellar logo from Simple Icons and the Rabet
icon from rabet.io.

**Verifier console.** `examples/kyc-demo` (port 8002) opens the portal with `?contract=C…` so both
work on the same instance.
