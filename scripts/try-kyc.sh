#!/usr/bin/env bash
# Interactive menu to try identity-registry on testnet by hand.
#
# Usage:
#   scripts/try-kyc.sh [--contract <C...>] [--verifier <cli-identity>]
#
# Uses the instance recorded in deployments/testnet.json unless --contract is
# given, and the verifier key kyc-fecolsure (created by scripts/demo-kyc.sh)
# unless --verifier names another CLI identity. New donors and organisations are created on the fly
# and funded with Friendbot. Only the SHA-256 of the data you type is sent.
set -euo pipefail
cd "$(dirname "$0")/.."

NETWORK=testnet
contract_id=""
verifier_key="kyc-fecolsure"
while [ $# -gt 0 ]; do
  case "$1" in
    --contract) contract_id="$2"; shift 2 ;;
    --verifier) verifier_key="$2"; shift 2 ;;
    *) sed -n '2,12p' "$0" >&2; exit 1 ;;
  esac
done
if [ -z "$contract_id" ]; then
  contract_id=$(sed -n '/"identity-registry"/,/}/s/.*"contract_id": "\(C[A-Z0-9]*\)".*/\1/p' \
    deployments/testnet.json | head -1)
fi
if [ -z "$contract_id" ]; then
  echo "No identity-registry in deployments/testnet.json: pass --contract or explicitly record a deployment with scripts/demo-kyc.sh --record-deployment." >&2
  exit 1
fi

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    printf '%s' "$1" | sha256sum | cut -d' ' -f1
  else
    printf '%s' "$1" | shasum -a 256 | cut -d' ' -f1
  fi
}

invoke() {
  local source="$1"
  shift
  stellar contract invoke --id "$contract_id" --source-account "$source" \
    --network "$NETWORK" -- "$@" 2>/dev/null || echo "  ✗ El contrato rechazo la operacion (ver el error arriba)."
}

# Like invoke but shows the contract error, for calls that may fail.
invoke_loud() {
  local source="$1" out
  shift
  if out=$(stellar contract invoke --id "$contract_id" --source-account "$source" \
    --network "$NETWORK" -- "$@" 2>&1); then
    echo "  ✓ OK"
  else
    echo "  ✗ Rechazado: $(printf '%s' "$out" | grep -o 'Error(Contract, #[0-9]*)' | head -1) $(explain "$out")"
  fi
}

explain() {
  case "$1" in
    *"#1)"*) echo "(Unauthorized)" ;;
    *"#2)"*) echo "(NotVerifier: no es verificador)" ;;
    *"#3)"*) echo "(NotFound: esa cuenta no ha enviado datos)" ;;
    *"#4)"*) echo "(AlreadySubmitted: ya tiene un registro pendiente o verificado)" ;;
    *"#5)"*) echo "(InvalidStatus: ese cambio de estado no se permite)" ;;
    *"#6)"*) echo "(SelfVerification: un verificador no puede verificarse a si mismo)" ;;
    *) echo "" ;;
  esac
}

ask() { local v; read -r -p "  $1: " v; printf '%s' "$v"; }

account() {
  local name="kyc-try-$1"
  if ! stellar keys address "$name" >/dev/null 2>&1; then
    echo "  Creando y fondeando la cuenta $name en testnet..." >&2
    stellar keys generate "$name" --network "$NETWORK" --fund >/dev/null 2>&1
  fi
  printf '%s' "$name"
}

# Accepts a short name created by this menu or a G... address (e.g. a Rabet
# wallet that registered through examples/rabet-kyc).
resolve() {
  case "$1" in
    G?????????????????????????????????????????????????????*) printf '%s' "$1" ;;
    *) stellar keys address "kyc-try-$1" ;;
  esac
}

VERIFIER=$(stellar keys address "$verifier_key")
if [ "$(stellar contract invoke --id "$contract_id" --source-account "$verifier_key" --network "$NETWORK"       --send=no -- is_verifier --addr "$VERIFIER" 2>/dev/null)" != "true" ]; then
  echo "Aviso: $verifier_key no es verificador en $contract_id." >&2
  echo "Las opciones 3, 4 y 5 seran rechazadas. Usa --verifier con la llave del verificador de esa instancia." >&2
fi

while true; do
  cat <<MENU

=== identity-registry en testnet ===
Contrato: $contract_id
Verificador (Fecolsure): $VERIFIER

  1) Nuevo donante: enviar KYC
  2) Nueva organizacion: enviar KYB
  3) Fecolsure VERIFICA una cuenta
  4) Fecolsure RECHAZA una cuenta
  5) Fecolsure REVOCA una cuenta
  6) Consultar: esta verificada?
  7) Ver el registro completo
  8) Intentar que alguien que NO es verificador apruebe
  9) Abrir el contrato en el explorador
  0) Salir
MENU
  read -r -p "Opcion: " op
  case "$op" in
    1)
      name=$(ask "Nombre corto para la cuenta (ej. maria)")
      first=$(ask "Nombre"); last=$(ask "Apellido"); idn=$(ask "Cedula")
      data="{\"first_name\":\"$first\",\"last_name\":\"$last\",\"id_type\":\"CC\",\"id_number\":\"$idn\"}"
      h=$(sha256 "$data")
      key=$(account "$name")
      echo "  Datos (se quedan en tu PC): $data"
      echo "  Hash que va a la blockchain: $h"
      invoke_loud "$key" submit_kyc --donor "$(stellar keys address "$key")" --data_hash "$h"
      ;;
    2)
      name=$(ask "Nombre corto para la cuenta (ej. fundacion1)")
      org=$(ask "Razon social"); nit=$(ask "NIT")
      data="{\"organization.name\":\"$org\",\"organization.VAT_number\":\"$nit\"}"
      h=$(sha256 "$data")
      key=$(account "$name")
      echo "  Datos (se quedan en tu PC): $data"
      echo "  Hash que va a la blockchain: $h"
      invoke_loud "$key" submit_kyb --org "$(stellar keys address "$key")" --data_hash "$h"
      ;;
    3 | 4 | 5)
      fn=$([ "$op" = 3 ] && echo verify || { [ "$op" = 4 ] && echo reject || echo revoke; })
      name=$(ask "Nombre corto de la cuenta o direccion G...")
      invoke_loud "$verifier_key" "$fn" --verifier "$VERIFIER" --addr "$(resolve "$name")"
      ;;
    6)
      name=$(ask "Nombre corto de la cuenta o direccion G...")
      addr=$(resolve "$name")
      echo "  Como donante (Donor):      $(invoke "$verifier_key" is_verified --addr "$addr" --kind Donor)"
      echo "  Como organizacion (Org):   $(invoke "$verifier_key" is_verified --addr "$addr" --kind Org)"
      ;;
    7)
      name=$(ask "Nombre corto de la cuenta o direccion G...")
      echo "  $(invoke "$verifier_key" get_record --addr "$(resolve "$name")")"
      ;;
    8)
      name=$(ask "Nombre corto de la cuenta a aprobar")
      intruder=$(account intruso)
      echo "  'intruso' intenta aprobar sin ser verificador:"
      invoke_loud "$intruder" verify --verifier "$(stellar keys address "$intruder")" \
        --addr "$(stellar keys address "kyc-try-$name")"
      ;;
    9) echo "  https://stellar.expert/explorer/testnet/contract/$contract_id" ;;
    0) exit 0 ;;
    *) echo "  Opcion no valida" ;;
  esac
done
