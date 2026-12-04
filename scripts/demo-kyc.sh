#!/usr/bin/env bash
# End-to-end KYC/KYB demo of identity-registry on Stellar testnet.
#
# Usage:
#   scripts/demo-kyc.sh [--contract <C...>] [--skip-build] [--record-deployment]
#
# Steps:
#   1. Creates (or reuses) four CLI identities funded with Friendbot:
#      kyc-admin, kyc-fecolsure (verifier), kyc-donor and kyc-org.
#   2. Builds and deploys identity-registry (unless --contract is given).
#   3. add_verifier, submit_kyb (organisation), submit_kyc (donor),
#      verify both, reads is_verified / get_record, then revokes the
#      organisation and shows that it is no longer verified.
#
# Personal data never reaches the ledger: the script hashes the SEP-12 fields
# locally (SHA-256) and only the hash is submitted. The fields below are demo
# data, not real people.
set -euo pipefail
cd "$(dirname "$0")/.."

NETWORK=testnet
contract_id=""
skip_build=false
record_deployment=false
while [ $# -gt 0 ]; do
  case "$1" in
    --contract) contract_id="$2"; shift 2 ;;
    --record-deployment) record_deployment=true; shift ;;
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

# Records the new instance under "identity-registry" in
# deployments/testnet.json; a previous entry is moved to "retired".
record_deployment() {
  local wasm="$1" py
  py=$(command -v python3 || command -v python) || {
    echo "  (python not found: add $contract_id to deployments/testnet.json by hand)" >&2
    return 0
  }
  local wasm_hash
  if command -v sha256sum >/dev/null 2>&1; then
    wasm_hash=$(sha256sum "$wasm" | cut -d' ' -f1)
  else
    wasm_hash=$(shasum -a 256 "$wasm" | cut -d' ' -f1)
  fi
  CONTRACT_ID="$contract_id" WASM_HASH="$wasm_hash" \
  SOURCE_COMMIT="$(git rev-parse --short HEAD)" ADMIN="$ADMIN" VERIFIER="$VERIFIER" \
    "$py" - deployments/testnet.json <<'PY'
import datetime, json, os, sys
path = sys.argv[1]
with open(path, encoding="utf-8") as f:
    manifest = json.load(f)
entry = {
    "contract_id": os.environ["CONTRACT_ID"],
    "wasm_hash": os.environ["WASM_HASH"],
    "source_commit": os.environ["SOURCE_COMMIT"],
    "version": "0.1.0",
    "deployed_at": datetime.date.today().isoformat(),
    "deployed_by": "scripts/demo-kyc.sh (demo identity kyc-admin)",
    "admin": os.environ["ADMIN"],
    "verifiers": [os.environ["VERIFIER"]],
    "identity_schema": "sep-12-hash/1",
    "purpose": "KYC/KYB demo for Legacy Ledger: demo donor and organisation verified by a demo Fecolsure key. Demo data only.",
    "build_verified": False,
}
old = manifest["contracts"].get("identity-registry")
if old and old.get("contract_id") and old["contract_id"] != entry["contract_id"]:
    old["superseded_by"] = entry["contract_id"]
    manifest.setdefault("retired", {})["identity-registry-" + str(old.get("source_commit"))] = old
manifest["contracts"]["identity-registry"] = entry
with open(path, "w", encoding="utf-8", newline="\n") as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)
    f.write("\n")
PY
  echo "  registrado en deployments/testnet.json (revisar y hacer commit)"
}

if [ "$record_deployment" = true ] && [ -n "$contract_id" ]; then
  echo "--record-deployment requiere un despliegue nuevo" >&2
  exit 1
fi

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
    --source-account kyc-admin --network "$NETWORK" -- --admin "$ADMIN")
  echo "  contract_id $contract_id"

  step "3. Nombrar a Fecolsure como verificador"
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
printf '  organizacion verificada (Org): %s
'   "$(invoke kyc-admin is_verified --addr "$ORG" --kind Org 2>/dev/null)"
printf '  donante verificado (Donor):    %s
'   "$(invoke kyc-admin is_verified --addr "$DONOR" --kind Donor 2>/dev/null)"
printf '  donante como organizacion:     %s (el tipo tambien cuenta)
'   "$(invoke kyc-admin is_verified --addr "$DONOR" --kind Org 2>/dev/null)"
printf '  registro del donante:          %s
'   "$(invoke kyc-admin get_record --addr "$DONOR" 2>/dev/null)"

step "8. La organizacion deja de cumplir: Fecolsure revoca su sello"
invoke kyc-fecolsure revoke --verifier "$VERIFIER" --addr "$ORG"
printf '  organizacion verificada (Org): %s
'   "$(invoke kyc-admin is_verified --addr "$ORG" --kind Org 2>/dev/null)"

if [ "$record_deployment" = true ]; then
  record_deployment "$wasm"
fi

step "Listo"
echo "  contract_id $contract_id"
echo "  https://stellar.expert/explorer/testnet/contract/$contract_id"
