#!/usr/bin/env bash
# End-to-end KYC/KYB demo of identity-registry on Stellar testnet.
#
# Usage:
#   scripts/demo-kyc.sh [--contract <C...>] [--skip-build]
#
# Steps:
#   1. Creates (or reuses) four CLI identities funded with Friendbot:
#      kyc-admin, kyc-fecolsure (verifier), kyc-donor and kyc-org.
#   2. Builds and deploys identity-registry (unless --contract is given).
#   3. init, add_verifier, submit_kyb (organisation), submit_kyc (donor),
#      verify both, and reads is_verified / get_record.
#
# Personal data never reaches the ledger: the script hashes the SEP-12 fields
# locally (SHA-256) and only the hash is submitted. The fields below are demo
# data, not real people.
set -euo pipefail
cd "$(dirname "$0")/.."

NETWORK=testnet
contract_id=""
skip_build=false
while [ $# -gt 0 ]; do
  case "$1" in
    --contract) contract_id="$2"; shift 2 ;;
    --skip-build) skip_build=true; shift ;;
    *) sed -n '2,16p' "$0" >&2; exit 1 ;;
  esac
done

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

# sha256 that works with GNU coreutils (Linux, Git Bash) and macOS.
sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    printf '%s' "$1" | sha256sum | cut -d' ' -f1
  else
    printf '%s' "$1" | shasum -a 256 | cut -d' ' -f1
  fi
}

identity() {
  local name="$1"
  if ! stellar keys address "$name" >/dev/null 2>&1; then
    stellar keys generate "$name" --network "$NETWORK" --fund >/dev/null
  fi
  stellar keys address "$name"
}

invoke() {
  local source="$1"
  shift
  stellar contract invoke --id "$contract_id" --source-account "$source" \
    --network "$NETWORK" -- "$@"
}

step "1. Identidades en testnet (fondeadas con Friendbot)"
ADMIN=$(identity kyc-admin)
VERIFIER=$(identity kyc-fecolsure)
DONOR=$(identity kyc-donor)
ORG=$(identity kyc-org)
printf '  admin       %s\n  verificador %s (Fecolsure)\n  donante     %s\n  organizacion %s\n' \
  "$ADMIN" "$VERIFIER" "$DONOR" "$ORG"

if [ -z "$contract_id" ]; then
  step "2. Build y deploy de identity-registry"
  if [ "$skip_build" = false ]; then
    stellar contract build --package identity-registry
  fi
  wasm=target/wasm32v1-none/release/identity_registry.wasm
  contract_id=$(stellar contract deploy --wasm "$wasm" \
    --source-account kyc-admin --network "$NETWORK")
  echo "  contract_id $contract_id"

  step "3. init y add_verifier (Fecolsure)"
  invoke kyc-admin init --admin "$ADMIN"
  invoke kyc-admin add_verifier --verifier "$VERIFIER"
else
  step "2-3. Usando el contrato existente $contract_id"
fi

# SEP-12 / SEP-9 fields, hashed off-ledger. Demo data only.
ORG_FIELDS='{"organization.name":"Fundacion Demo Legacy Ledger","organization.VAT_number":"900123456-7","organization.registration_number":"S0001234","organization.registered_address":"Bogota, Colombia"}'
DONOR_FIELDS='{"first_name":"Donante","last_name":"Demo","id_type":"CC","id_number":"1000000000","email_address":"donante@example.com"}'
ORG_HASH=$(sha256 "$ORG_FIELDS")
DONOR_HASH=$(sha256 "$DONOR_FIELDS")

step "4. KYB: la organizacion envia el hash de sus datos SEP-12"
echo "  data_hash $ORG_HASH"
invoke kyc-org submit_kyb --org "$ORG" --data_hash "$ORG_HASH"

step "5. KYC: el donante envia el hash de sus datos SEP-12"
echo "  data_hash $DONOR_HASH"
invoke kyc-donor submit_kyc --donor "$DONOR" --data_hash "$DONOR_HASH"

step "6. Fecolsure verifica a ambos"
invoke kyc-fecolsure verify --verifier "$VERIFIER" --addr "$ORG"
invoke kyc-fecolsure verify --verifier "$VERIFIER" --addr "$DONOR"

step "7. Cualquiera puede consultar (sin cuenta ni permisos)"
printf '  organizacion verificada (Org):  '
invoke kyc-admin is_verified --addr "$ORG" --kind Org
printf '  donante verificado (Donor):     '
invoke kyc-admin is_verified --addr "$DONOR" --kind Donor
echo "  registro del donante:"
invoke kyc-admin get_record --addr "$DONOR"

step "Listo"
echo "  contract_id $contract_id"
echo "  https://stellar.expert/explorer/testnet/contract/$contract_id"
