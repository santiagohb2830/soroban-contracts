# Demo competitiva KYC/KYB en Stellar Testnet

Los dos ensayos crean cuentas y contratos aislados, validan la red y el estado
del RPC antes de fondear con Friendbot y usan datos ficticios. Las llaves se
generan en memoria. Cada corrida escribe un JSON local fechado en
`services/sep12-kyc/evidence/` con direcciones, transacciones y resultados.

## Comprobaciones previas

Clona el repositorio en una carpeta nueva y entra en ella. Usa Bash (WSL en Windows), Git, Rust según `rust-toolchain.toml`, Stellar CLI y Node.js 24. Comprueba que Node.js y Stellar CLI estén disponibles en la terminal que ejecutará cada bloque. El primer build descarga dependencias de Rust y npm instala las dependencias bloqueadas. Los ensayos requieren acceso a Friendbot y al RPC público de Testnet. La revisión del clon limpio usó Rust 1.96.0, Stellar CLI 30.0.1 y Node.js 24.15.0.

```bash
git clone --depth 1 --branch main https://github.com/santiagohb2830/soroban-contracts.git truway-demo
cd truway-demo
stellar --version
node --version
cargo test --locked -p identity-registry -p verified-donations
stellar contract build --package identity-registry
stellar contract build --package verified-donations
cd services/sep12-kyc
npm ci --ignore-scripts
npm run check
npm test
```

### Windows con Rust y Stellar CLI en WSL

Después de clonar en una carpeta accesible desde ambos entornos, abre Bash en WSL en la raíz del clon y ejecuta las comprobaciones de Stellar, las pruebas de Rust y los dos builds del bloque anterior. En PowerShell, desde la misma raíz, ejecuta:

```powershell
Set-Location services/sep12-kyc
node --version
npm.cmd ci --ignore-scripts
npm.cmd run check
npm.cmd test
```

Ejecuta los dos ensayos desde esa misma sesión de PowerShell.

```powershell
$env:RUN_TESTNET_E2E = "1"
$env:REGISTRY_WASM = "../../target/wasm32v1-none/release/identity_registry.wasm"
node scripts/testnet-e2e.ts
node scripts/testnet-donations.ts "../../target/wasm32v1-none/release/identity_registry.wasm" "../../target/wasm32v1-none/release/verified_donations.wasm"
```

## Constructor y SEP-10/SEP-12

Desde `services/sep12-kyc`:

```bash
RUN_TESTNET_E2E=1 REGISTRY_WASM=../../target/wasm32v1-none/release/identity_registry.wasm \
  node scripts/testnet-e2e.ts
```

El ensayo comprueba el administrador de despliegue, el permiso para nombrar al
verificador y el vínculo de cada expediente con su huella. Tras la aprobación,
el registro devuelve `Verified` y SEP-12 devuelve `ACCEPTED`. Tras revocar, el
registro devuelve `Revoked` y la API vuelve a `NEEDS_INFO`. Los expedientes
ajenos permanecen inaccesibles. La evidencia incluye el alta del verificador y
los eventos de envío, aprobación y revocación de ambos expedientes.

El ensayo automatizado firma con el SDK. La [guía del backend SEP](../services/sep12-kyc/README.md)
explica cómo probar la extensión Rabet. En un ensayo manual, comprueba que el
portal y la consola de verificación muestran la misma red y dirección de
contrato. Compara ese ID con el `contractId` que devuelve
`GET /demo/customer/commitment?id=…` con una sesión válida. El aprovisionamiento
web actual usa una referencia con la ABI de `init`. Conserva esa referencia para
el ensayo web hasta adaptar el aprovisionamiento con su responsable.

## Donación condicionada a KYC y KYB

Desde `services/sep12-kyc`:

```bash
RUN_TESTNET_E2E=1 node scripts/testnet-donations.ts \
  ../../target/wasm32v1-none/release/identity_registry.wasm \
  ../../target/wasm32v1-none/release/verified_donations.wasm
```

El script emite un activo ficticio `DEMO` y usa su Stellar Asset Contract.

| Identidades | Resultado | Saldo donante | Saldo organización |
|---|---|---:|---:|
| Ambas pendientes | Rechazo por KYC | 10 DEMO | 0 DEMO |
| Solo KYC aprobado | Rechazo por KYB | 10 DEMO | 0 DEMO |
| KYC y KYB aprobados | Transferencia de 2.5 DEMO | 7.5 DEMO | 2.5 DEMO |
| KYB revocado | Rechazo por KYB | 7.5 DEMO | 2.5 DEMO |

Los rechazos se simulan contra los contratos desplegados y se comprueban los
saldos antes y después. La transferencia aceptada se envía a Testnet y se
comprueba su evento. Las pruebas locales cubren además revocación del donante,
autorización, montos no positivos y saldo insuficiente. La condición se aplica
a las donaciones que pasan por la tesorería de demo.

## Evidencia del 4 de diciembre de 2026

- **Registro con constructor.** Testnet rechazó por autorización la simulación
  del despliegue con un administrador que no firmó y también rechazó el intento
  de nombrar un verificador desde la cuenta del donante. Los flujos SEP de
  donante y organización completaron envío, aprobación, consulta y revocación.
  [Despliegue](https://stellar.expert/explorer/testnet/tx/a3612467463bb0683f356afad3ffb011eb30e225ba3e19af2758aff9aecb634e) ·
  [Evidencia del registro](../services/sep12-kyc/evidence/testnet-atomic-registry.json).
- **Tesorería.** La transferencia de 2.5 DEMO quedó incluida en el ledger
  6080505. Los tres rechazos reportaron el código esperado y
  mantuvieron el saldo de ambas cuentas.
  [Transferencia](https://stellar.expert/explorer/testnet/tx/60f40615206bd31e25e784036bd527f0f109d4e02c736b906d3fab4ed98809cb) ·
  [Revocación KYB](https://stellar.expert/explorer/testnet/tx/6a0d3d609e85b1ef5a51bac70ac3938b5d8ac8e70178dd82928b794e82f0224b) ·
  [Evidencia de donaciones](../services/sep12-kyc/evidence/testnet-verified-donations.json).

Para comprobar las transacciones y el estado desde una consulta pública, sigue la [ficha de evidencias para el jurado](evidencias-jurado-testnet.md).
