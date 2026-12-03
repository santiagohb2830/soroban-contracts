# Truway landing

An institutional landing page for Proof of Spend: what it proves, the two-signature rule, a
file check in the browser and the architecture, with links to real records on testnet.
Static HTML, CSS and JavaScript: no build step and no dependencies.

```bash
python3 -m http.server 8002 --directory examples/landing
```

Open <http://localhost:8002>. Design direction, tokens and the six animations are in
[`DESIGN.md`](DESIGN.md). `lib/stellar.ts` holds the typed, empty functions for phase 2
(reading real Proof of Spend events and `is_verified` with Rabet).

Names and amounts marked "ejemplo" are illustrative. Function names, events, rules and contract
IDs are the real ones from `contracts/`, `docs/` and `deployments/testnet.json`.
