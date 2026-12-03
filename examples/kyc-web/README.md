# KYC/KYB journey (web)

A one-page, no-build web app to verify a donor (KYC) or an organisation (KYB) in
`identity-registry` on testnet, with the Rabet wallet. Five steps unlock one after the other:
connect the wallet, choose donor or organisation, type the SEP-12 fields (hashed in the browser,
never sent), sign `submit_kyc` / `submit_kyb`, and check `is_verified`.

```bash
python3 -m http.server 8001 --directory examples/kyc-web
```

Open <http://localhost:8001>. Without Rabet the page links to its install page. A verifier
approves with `scripts/try-kyc.sh` (option 3, paste the G address).

Design: Nunito, Truway blue `#1E42D8`, 3D buttons, the mascot "Tru" in inline SVG (idle, blink,
wave, happy, sad, thinking), XP and progress bar, confetti and a short sound generated in the
browser (mute button). Respects `prefers-reduced-motion` and dark mode. Progress is kept in
localStorage.
