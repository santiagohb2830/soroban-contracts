# Demo KYC/KYB paso a paso

Guía para probar `identity-registry` de punta a punta en Stellar testnet: una persona u
organización se registra con su wallet Rabet, un verificador (por ejemplo Fecolsure) la aprueba, la
rechaza o la revoca, y cualquiera consulta su estado.

Todo pasa en **testnet**: el dinero es de prueba y no vale nada.

- **Parte 1:** preparar el computador (una sola vez).
- **Parte 2:** desplegar tu propia instancia del contrato, con tus propias llaves.
- **Parte 3:** abrir la página web y conectar Rabet.
- **Parte 4:** el flujo completo de prueba, en orden.

Convenciones:

- 💻 = comando en la terminal, desde la carpeta raíz del repo (`soroban-contracts`).
- 🌐 = acción en la página web, en Chrome con Rabet.
- ✅ = resultado esperado.

---

## Parte 1. Preparar el computador

### 1.1 Rust y el target de WebAssembly

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

Abre una terminal nueva y luego:

```bash
rustup target add wasm32v1-none
```

### 1.2 Stellar CLI

macOS:

```bash
brew install stellar-cli
```

Linux o WSL (Windows):

```bash
cargo install --locked stellar-cli
```

Comprueba:

```bash
stellar --version
```

### 1.3 El repositorio

```bash
git clone https://github.com/santiagohb2830/soroban-contracts.git
```

```bash
cd soroban-contracts
```

Comprueba que todo compila y pasan los tests:

```bash
make test
```

### 1.4 Rabet

1. Instala la extensión **Rabet** en Chrome desde la Chrome Web Store.
2. Crea una wallet. La contraseña y la **frase de recuperación** son tuyas: anótala en papel y no la
   compartas con nadie.
3. En Rabet, cambia la red a **Testnet** (menú → Settings → Network).
4. Copia tu dirección pública, la que empieza por `G...`.
5. Fondéala con XLM de prueba (cambia `TU_DIRECCION_G` por la tuya):

```bash
curl -s "https://friendbot.stellar.org/?addr=TU_DIRECCION_G" > /dev/null && echo "cuenta fondeada"
```

---

## Parte 2. Desplegar tu propia instancia

Si alguien del equipo ya te pasó una dirección de contrato **y** tienes en tu computador la llave
de su verificador, salta a la Parte 3. Si no, despliega la tuya: toma unos dos minutos.

### 2.1 Crear dos llaves de prueba y fondearlas

Una será el **admin** (nombra verificadores) y la otra el **verificador** ("Fecolsure"). Quedan
guardadas en tu computador; el CLI las crea y Friendbot las fondea.

```bash
stellar keys generate kyc-admin --network testnet --fund
```

```bash
stellar keys generate kyc-fecolsure --network testnet --fund
```

Si responde que ya existen, sirven las que tienes.

### 2.2 Compilar el contrato

```bash
stellar contract build --package identity-registry
```

✅ `Build Complete` y el archivo `target/wasm32v1-none/release/identity_registry.wasm`.

### 2.3 Desplegar

```bash
stellar contract deploy --wasm target/wasm32v1-none/release/identity_registry.wasm --source-account kyc-admin --network testnet -- --admin "$(stellar keys address kyc-admin)"
```

✅ Imprime la dirección del contrato, que empieza por `C...`. Cópiala.

### 2.4 Guardar las direcciones en variables

Cambia `TU_CONTRATO_C` por la dirección del paso 2.3 y `TU_DIRECCION_G` por tu cuenta de Rabet:

```bash
export ID=TU_CONTRATO_C U=TU_DIRECCION_G A=$(stellar keys address kyc-admin) V=$(stellar keys address kyc-fecolsure)
```

Las variables viven mientras no cierres esa terminal. Si abres otra, vuelve a correr esta línea.

### 2.5 Nombrar al verificador

El despliegue anterior ya guardó el administrador mediante el constructor.

```bash
stellar contract invoke --id $ID --source-account kyc-admin --network testnet -- add_verifier --verifier $V
```

Comprueba:

```bash
stellar contract invoke --id $ID --source-account kyc-admin --network testnet --send=no -- is_verifier --addr $V
```

✅ `true`

### 2.6 Apuntar las páginas web a tu contrato

```bash
perl -pi -e "s/const CONTRACT_ID = \"C[A-Z2-7]{55}\";/const CONTRACT_ID = \"$ID\";/" examples/kyc-web/app.js examples/rabet-kyc/index.html
```

Comprueba que las dos líneas cambiaron:

```bash
grep -n "const CONTRACT_ID" examples/kyc-web/app.js examples/rabet-kyc/index.html
```

---

## Parte 3. Abrir la página web

Hay dos páginas; las dos usan el mismo contrato.

**Portal `kyc-web`** (el principal: pasos guiados, consulta pública y panel del verificador):

```bash
python3 -m http.server 8001 --directory examples/kyc-web
```

Abre <http://localhost:8001> en Chrome.

**Página simple `rabet-kyc`** (respaldo), en otra terminal:

```bash
python3 -m http.server 8000 --directory examples/rabet-kyc
```

Abre <http://localhost:8000>.

Rabet no funciona en archivos abiertos con doble clic (`file://`): siempre usa uno de estos
servidores. Si cambiaste el contrato y la página sigue con el anterior, recarga con
`Cmd+Shift+R` (macOS) o `Ctrl+Shift+R` (Windows/Linux).

---

## Parte 4. Flujo completo de prueba

Arranca con tu cuenta **sin registro** en el contrato. Cada paso depende del anterior: hazlos en
orden.

"Consultar" = en la página, elige el tipo (Organización o Donante) y consulta tu estado.

Los estados se llaman igual en el contrato y en `rabet-kyc`; el portal `kyc-web` los muestra en
español:

| Contrato | `kyc-web` |
|---|---|
| `Pending` | PENDIENTE |
| `Verified` | VERIFICADA |
| `Rejected` | RECHAZADA |
| `Revoked` | REVOCADA |

### Paso 1 · 🌐 Estado inicial

Conecta Rabet, elige **Organización (KYB)** y consulta.

✅ No verificado · sin registro.

### Paso 2 · 💻 No se puede verificar a quien no se ha registrado

```bash
stellar contract invoke --id $ID --source-account kyc-fecolsure --network testnet -- verify --verifier $V --addr $U
```

✅ `Error(Contract, #3)` → `NotFound`.

### Paso 3 · 🌐 Registrarte como organización

Organización (KYB) → llena **todos** los datos (cambia una letra y mira cómo la huella cambia por
completo) → firma con Rabet → confirma en la ventana de Rabet.

✅ Registro confirmado. Al consultar: No verificado · Pending.

Comprobación por terminal (opcional, sirve en cualquier paso):

```bash
stellar contract invoke --id $ID --source-account kyc-admin --network testnet --send=no -- get_record --addr $U
```

### Paso 4 · 🌐 Registrarte dos veces

Envía el formulario otra vez.

✅ `AlreadySubmitted`. Rabet no llega a pedir la firma.

### Paso 5 · 💻 Alguien que no es verificador intenta aprobar

El admin no está en la lista de verificadores:

```bash
stellar contract invoke --id $ID --source-account kyc-admin --network testnet -- verify --verifier $A --addr $U
```

✅ `Error(Contract, #2)` → `NotVerifier`.

### Paso 6 · 💻 El verificador rechaza

```bash
stellar contract invoke --id $ID --source-account kyc-fecolsure --network testnet -- reject --verifier $V --addr $U
```

✅ Transacción enviada. 🌐 Consultar: No verificado · Rejected.

### Paso 7 · 💻 Rechazar otra vez

Repite el comando del paso 6.

✅ `Error(Contract, #5)` → `InvalidStatus`: solo se rechaza algo `Pending`.

### Paso 8 · 🌐 Después del rechazo no puedes cambiar de tipo

Donante (KYC) → llena los datos → envía.

✅ `InvalidStatus`: tu cuenta sigue siendo organización.

### Paso 9 · 🌐 Corregir y reenviar

Organización (KYB) → datos corregidos → firma con Rabet.

✅ Al consultar: No verificado · Pending.

### Paso 10 · 💻 El verificador aprueba

```bash
stellar contract invoke --id $ID --source-account kyc-fecolsure --network testnet -- verify --verifier $V --addr $U
```

✅ Transacción enviada con el evento `identity_verified`.

🌐 Consultar como **Organización**: ✅ Verificado · Verified.
🌐 Consultar como **Donante**: ✅ No verificado (estás verificado como organización, no como donante).

Por terminal:

```bash
stellar contract invoke --id $ID --source-account kyc-admin --network testnet --send=no -- is_verified --addr $U --kind Org
```

✅ `true`

### Paso 11 · 💻 Verificar otra vez

Repite el comando del paso 10.

✅ `Error(Contract, #5)` → ya está verificado.

### Paso 12 · 💻 El verificador revoca

Por ejemplo, la asociación dejó de cumplir los requisitos:

```bash
stellar contract invoke --id $ID --source-account kyc-fecolsure --network testnet -- revoke --verifier $V --addr $U
```

✅ 🌐 Consultar: No verificado · Revoked.

### Paso 13 · 💻 Rechazar algo revocado

Repite el comando del paso 6.

✅ `Error(Contract, #5)`.

### Paso 14 · 🌐 + 💻 Quedar verificado de nuevo

1. 🌐 Organización → datos → firma con Rabet. Quedas en Pending.
2. 💻 Comando del paso 10.
3. 🌐 Consultar: ✅ Verificado · Verified.

### Extra · Cancelar la firma

En el paso 3 o en el 9, presiona **Reject** en la ventana de Rabet.

✅ La página indica que falló y no se envía nada a la red.

### Extra · Un donante (segunda cuenta)

1. En Rabet crea otra cuenta, cámbiala a Testnet y fondéala con Friendbot (Parte 1.4).
2. Guarda su dirección (cambia `DIRECCION_DONANTE_G`):

```bash
export D=DIRECCION_DONANTE_G
```

3. 🌐 Conecta Rabet con esa cuenta → **Donante (KYC)** → datos → firma.
4. 💻 Verifícala:

```bash
stellar contract invoke --id $ID --source-account kyc-fecolsure --network testnet -- verify --verifier $V --addr $D
```

5. 🌐 Consultar como Donante: ✅ Verificado · Verified.

### Extra · Verificar desde el navegador

El panel del verificador de `kyc-web` aparece cuando la wallet de Rabet conectada es verificadora.
Crea otra cuenta en Rabet para el verificador, fondéala, y nómbrala (cambia
`DIRECCION_VERIFICADOR_G`):

```bash
stellar contract invoke --id $ID --source-account kyc-admin --network testnet -- add_verifier --verifier DIRECCION_VERIFICADOR_G
```

Un verificador nunca puede decidir sobre su propio registro (`SelfVerification`).

---

## Referencia

### Estados

| Acción | Desde | Hacia |
|---|---|---|
| Registrarse en la página (`submit_kyc` / `submit_kyb`) | sin registro, o `Rejected` / `Revoked` del mismo tipo | `Pending` |
| `verify` | `Pending` | `Verified` |
| `reject` | `Pending` | `Rejected` |
| `revoke` | `Verified` | `Revoked` |

Cualquier otra combinación falla con `#5`.

### Códigos de error

| Código | Error | Cuándo |
|---|---|---|
| `#1` | `Unauthorized` | Quien llama no es el admin |
| `#2` | `NotVerifier` | Quien llama no es verificador |
| `#3` | `NotFound` | La dirección no tiene registro |
| `#4` | `AlreadySubmitted` | Ya hay un registro pendiente o verificado |
| `#5` | `InvalidStatus` | Transición no permitida |
| `#6` | `SelfVerification` | Un verificador decide sobre sí mismo |
| `#7` | `AlreadyInitialized` | Reservado para despliegues con `init` |
| `#8` | `NotInitialized` | Falta la entrada del administrador |

### Problemas comunes

| Mensaje | Causa | Solución |
|---|---|---|
| `invalid signing key or identity name` | La llave no existe en esta terminal | `stellar keys ls`; créala (Parte 2.1) o usa la terminal donde la creaste |
| `Rabet no está instalado` | La extensión no cargó en la pestaña | Instala Rabet y recarga la página |
| La página usa otro contrato | Caché del navegador | `Cmd+Shift+R` / `Ctrl+Shift+R` |
| `Account not found` | La cuenta no está fondeada en testnet | Friendbot (Parte 1.4) |
| Variables vacías (`--id` sin valor) | Terminal nueva | Vuelve a correr el `export` del paso 2.4 |

### Privacidad

Al contrato solo llega la huella SHA-256 de los datos SEP-12, calculada en el navegador. Nombres,
documentos y NIT nunca salen del computador de quien se registra. Ver [`kyc-kyb.md`](kyc-kyb.md).

### Ver las transacciones

Cada operación deja un enlace a Stellar Expert. El contrato completo:
`https://stellar.expert/explorer/testnet/contract/<ID>`.
