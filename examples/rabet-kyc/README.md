# KYC/KYB with Rabet

A single page that lets a donor or an organisation register in `identity-registry` from the
browser, signing with the [Rabet](https://rabet.io) wallet. No build step.

1. Install Rabet, create a testnet account and fund it with Friendbot.
2. Serve this folder (Rabet does not inject into `file://` pages):

   ```bash
   python3 -m http.server 8000 --directory examples/rabet-kyc
   ```

3. Open <http://localhost:8000>, connect Rabet, fill in the SEP-12 fields and sign.

The page hashes the fields in the browser (SHA-256 of compact JSON, the same format as
`scripts/demo-kyc.sh`) and sends only the hash with `submit_kyc` or `submit_kyb` to the testnet
instance in `deployments/testnet.json`. A verifier then runs `verify`; "¿Estoy verificado?"
reads `is_verified` and `get_record`.
