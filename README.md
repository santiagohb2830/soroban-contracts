# Truway KYC/KYB · donaciones entre identidades verificadas en Stellar

El donante demuestra quién es con SEP-10 y SEP-12 sin publicar sus datos, la fundación demuestra que es real con un KYB verificable desde el navegador, y un contrato Soroban solo mueve el dinero si ambas identidades están verificadas en ese mismo instante.

[![CI](https://github.com/santiagohb2830/soroban-contracts/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/santiagohb2830/soroban-contracts/actions/workflows/ci.yml?query=branch%3Amain)
[![Red](https://img.shields.io/badge/Stellar-Testnet-7D00FF.svg)](https://stellar.expert/explorer/testnet/contract/CBYP4E4WI77LUWM6H2PQD7KIFJGBA6A7TRHSERHMYTIOVAPYNIDDXFWB)
[![SEP](https://img.shields.io/badge/SEP-1%20%C2%B7%209%20%C2%B7%2010%20%C2%B7%2012-0A7.svg)](services/sep12-kyc/SEP-CUMPLIMIENTO.md)
[![Licencia](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)

Entrega de Legacy Ledger 2026, bounty KYC/KYB de Truway. Todo corre en **Stellar Testnet** con datos **ficticios**.

## Pruébalo en 3 minutos

**Portal:** **[https://truway-kyc-portal.onrender.com](https://truway-kyc-portal.onrender.com)**. Funciona desde la URL corta, sin parámetros.

> El backend usa el plan gratuito de Render. Si llevaba un rato sin uso, el portal muestra un aviso de **“despertando el servidor”** y la primera respuesta puede tardar hasta un minuto. Hasta el 13 de diciembre, un monitor externo (UptimeRobot) visita la API cada 5 minutos para que no se duerma. El workflow [`keep-warm.yml`](.github/workflows/keep-warm.yml) queda solo como respaldo: GitHub no ejecuta workflows programados en un fork hasta que el propietario los activa.

![Demo de punta a punta sin wallet: inicio de sesión SEP-10, expediente SEP-12 con consentimiento, firma en Stellar, verificación, ficha de la fundación con huella recalculada, donación y constancia](docs/demo/truway-kyc-demo.gif)

Elige cómo entrar:

- **Probar sin wallet.** El portal crea una cuenta temporal de Testnet en tu navegador (la clave queda solo en este navegador, nunca sale de él), la fondea con Friendbot y firma por ti. No instalas nada.
- **Rabet.** Usa tu propia wallet [Rabet](https://rabet.io) en Testnet. Rabet te pide cada firma: SEP-10 y cada transacción Soroban.

> **Código de jurado: `JURADO-LEGACY-2026`**
>
> Es público a propósito. En el paso 5 te aprueba al instante como donante, sin esperar a nadie. Solo sirve para tu propio KYC de donante pendiente.

Usa el mismo navegador de principio a fin: la cuenta de prueba sin wallet se guarda solo ahí. Si cierras la pestaña, al volver sigue disponible; “Olvidar cuenta” la borra.

| Paso | Qué haces | Qué ves |
|---|---|---|
| 1. Conectar | “Probar sin wallet” o “Conectar Rabet” | Cuenta fondeada e inicio de sesión **SEP-10**: el servidor emite un desafío, tu cuenta lo firma y recibes un JWT que vive solo en memoria. |
| 2. Tipo de identidad | Elige **Donante (KYC)** | El portal pide al servidor los campos SEP-12 (vocabulario SEP-9) para ese tipo. |
| 3. Expediente | Elige una ficha sintética y marca el **consentimiento de la Ley 1581 de 2012** | `PUT /customer` guarda el expediente **cifrado** y registra la fecha del consentimiento. Ves el estado SEP-12 `PROCESSING` y la huella de 32 bytes. |
| 4. Firma y envío | Firma `submit_kyc` | Solo la huella llega a Stellar. Ves el enlace a la transacción en Stellar Expert y el registro en `Pending`. |
| 5. Aprobación | En la tarjeta de estado, bajo **“¿Eres jurado?”**, escribe el código y pulsa **Aprobar con el verificador de demo** | Si antes de aprobar intentas donar, el contrato rechaza la simulación con `DonorNotVerified` (#2) y no se mueve nada. Tras aprobar pasas a `Verified` en el contrato y a `ACCEPTED` en SEP-12. El verificador aparece como “(verificador de demo para jurados)”. |
| Después, en el paso 5 | Dona XLM y revisa la evidencia | Ves la **tarjeta de confianza de la fundación**, donas XLM, imprimes el **certificado de donación**, revisas **“Quién consultó mis datos”** (aparece la lectura del verificador de demo) y puedes **eliminar tus datos**. |

**Dos formas de quedar aprobado:**

- **Al instante con el código de jurado (recomendada para jurados).** El servidor firma `verify` con el **verificador de demo**, una cuenta verificadora aparte nombrada por el administrador del registro con `add_verifier` ([`GDTGHL…DZMO`](https://stellar.expert/explorer/testnet/account/GDTGHLVGLFZ4NU4MP3CXDB7RS65IFELDUF65HIZOZBV7PYTKEDE3DZMO), [tx de nombramiento](https://stellar.expert/explorer/testnet/tx/8f272be4b9b005a4eb7c85239098f55e44fe1a31d8eb5dd19a867a89a6cb1577)). Antes de firmar comprueba que el registro en Stellar es tuyo y está `Pending`, que diste el consentimiento de la Ley 1581 y que el expediente cifrado se descifra y recalcula a la huella de la cadena. Cada aprobación queda en la bitácora encadenada por hash y en Stellar como firmada por esa cuenta. Solo aprueba donantes: las organizaciones (KYB) las revisa el verificador del equipo.
- **Revisión de una persona.** En el paso 5, “Pide la aprobación en GitHub” abre el [formulario de issue](https://github.com/santiagohb2830/soroban-contracts/issues/new?template=aprobar-kyc.yml) con tu dirección pública ya escrita, y nada más. Una persona del equipo aprueba con la wallet Rabet del verificador [`GCY6QT…OT2B`](https://stellar.expert/explorer/testnet/account/GCY6QT7HKTSY6RDHS5Y3FOQL5IFTSBPZAWBPM3FTLLD2V3C2Y3KVOT2B). Cuando te aprueben, pulsa “¿Ya estoy verificado?”.

**Sin nada instalado y sin esperar a nadie:** en la portada pulsa **Ver ficha pública** de la fundación, o abre **Consulta pública** y pega `GCJ7KGW4OB6TJOBBM5GHEPHRZCVMZOTHVERI7GVNCYFK53HGGPSJL3NP`. Verás `KYB · Verified`, el verificador, el ledger de la última decisión, los eventos del registro con sus enlaces, su **sitio web oficial** comprobado por SEP-1 y el resultado del **filtro de listas restrictivas**. No necesitas wallet.

**Prueba el filtro de listas restrictivas:** en el paso 3 elige el **Expediente ficticio 3** (“aparece en una lista restrictiva ficticia”). Al usar el código de jurado, el servidor se niega a aprobarlo y explica por qué. Un verificador humano ve la coincidencia junto al expediente y decide. Para recorrer el resto de la demo, pulsa “Olvidar cuenta” en el paso 1 y empieza de nuevo con el expediente 1.

## El problema y nuestra respuesta

> **¿Cómo sabe una fundación quién le dona, y cómo sabe un donante que la fundación es real?**

| Pregunta | Respuesta |
|---|---|
| ¿Quién me dona? | El donante se autentica con **SEP-10** y entrega su expediente por **SEP-12**. El servidor lo cifra y calcula una huella con sal. El donante firma esa huella en el contrato `identity-registry` y un verificador nombrado la aprueba. La fundación ve `Verified` en cadena, no los datos personales. |
| ¿La fundación es real? | El KYB de una persona jurídica es público. El portal descarga el perfil de la fundación con `GET /organizations/:account`, **recalcula la huella KYB en el navegador** y la compara con la del contrato. También valida el NIT con su dígito de verificación DIAN y comprueba su **sitio web oficial con SEP-1**: la cuenta declara `home_domain` = [`semillas-de-paz.onrender.com`](https://semillas-de-paz.onrender.com) y ese dominio publica la misma cuenta en su [`stellar.toml`](https://semillas-de-paz.onrender.com/.well-known/stellar.toml). |
| ¿Puede donar o recibir alguien sancionado? | Cada expediente pasa por un **filtro de listas restrictivas** (sanciones y PEP; en la demo, listas ficticias). El verificador ve el resultado junto al expediente, el verificador automático nunca aprueba una posible coincidencia y el perfil público de la fundación dice si está limpia. |
| ¿Mi dinero llega a esa fundación? | El contrato `verified-donations` fija el registro, la fundación receptora y el token en su constructor. El portal **lee esa configuración on-chain** y la muestra en la tarjeta de confianza. Nadie puede cambiar el destinatario después del despliegue. |
| ¿Y si alguien deja de ser confiable? | El verificador revoca. Cada `donate` consulta `is_verified` del donante y de la fundación en la misma invocación. Tras una revocación, la donación falla y los saldos no cambian. |
| ¿Quién vio mis datos? | Cada lectura del expediente por un verificador queda en una **bitácora encadenada por hash**. El titular la consulta en “Quién consultó mis datos” y puede borrar su expediente con SEP-12 `DELETE`. |

## Arquitectura

```mermaid
sequenceDiagram
    autonumber
    actor D as Donante (portal)
    participant S as Servidor SEP-10 y SEP-12
    participant DB as PostgreSQL (expedientes cifrados)
    participant R as identity-registry (Soroban)
    actor V as Verificador (Rabet)
    participant G as verified-donations (Soroban)
    participant X as XLM SAC
    D->>S: GET y POST /auth, desafío SEP-10 firmado
    S-->>D: JWT, solo en memoria
    D->>S: PUT /customer, SEP-12 con consentimiento
    S->>DB: AES-256-GCM y huella con sal de 32 bytes
    S-->>D: id, estado PROCESSING y huella
    D->>R: submit_kyc(huella), firmado por el titular
    alt Verificador del equipo
        V->>S: GET /demo/reviews/cuenta, lectura anotada en la bitácora
        V->>R: verify(verificador, cuenta)
    else Jurado con el código
        D->>S: POST /demo/jury/approve, JWT y código
        S->>R: verify(verificador de demo, cuenta), anotado en la bitácora
    end
    S->>R: get_record, conciliación SEP-12 a ACCEPTED
    D->>G: donate(donante, monto)
    G->>R: is_verified(donante, Donor) e is_verified(fundación, Org)
    G->>X: transfer(donante a fundación)
    D->>G: lee Config on-chain y muestra la fundación fijada
```

El portal es estático ([`examples/kyc-web`](examples/kyc-web)). El servidor ([`services/sep12-kyc`](services/sep12-kyc)) lee el registro por RPC y no firma por los titulares ni por el verificador del equipo. Su única transacción es el `verify` del verificador de demo cuando un jurado usa el código. Los contratos están en [`contracts/identity-registry`](contracts/identity-registry) y [`contracts/verified-donations`](contracts/verified-donations).

## Rúbrica: dónde está y cómo comprobarlo

| Criterio (peso) | Dónde está | Cómo comprobarlo |
|---|---|---|
| Demo de punta a punta en vivo (30 %) | [Portal](examples/kyc-web), [servidor SEP](services/sep12-kyc/src), [registro](contracts/identity-registry/src), [donaciones](contracts/verified-donations/src/lib.rs) | Sigue [Pruébalo en 3 minutos](#pruébalo-en-3-minutos): con el código de jurado completas el recorrido solo, sin esperar a nadie. Revisa la [tabla de evidencias](#evidencia-en-stellar-testnet). Arriba hay una grabación en GIF del recorrido y aparte el [guion del video](docs/guion-demo.md) de 3 minutos. |
| Uso de SEP-12 y SEP-10 (25 %) | [`sep10.ts`](services/sep12-kyc/src/sep10.ts), [`sep12.ts`](services/sep12-kyc/src/sep12.ts), [`jury.ts`](services/sep12-kyc/src/jury.ts), [OpenAPI](services/sep12-kyc/openapi.json), [matriz SEP](services/sep12-kyc/SEP-CUMPLIMIENTO.md) | `curl https://truway-kyc-api.onrender.com/.well-known/stellar.toml`. El [cliente Python independiente](services/sep12-kyc/scripts/sep-interop.py) descubre el servidor por SEP-1 y prueba la [multifirma real en Testnet](services/sep12-kyc/evidence/testnet-python-interop.json). La autoaprobación de jurado usa el JWT SEP-10 del titular (`GET /demo/jury`, `POST /demo/jury/approve`). |
| Privacidad y seguridad (20 %) | [Modelo de amenazas](docs/seguridad-privacidad.md), [cifrado y huella](services/sep12-kyc/src/sep12.ts), [decisiones del verificador](contracts/identity-registry/src/verification.rs), [cabeceras de la API](services/sep12-kyc/src/app.ts) | Pruebas del backend (`npm test`) y del registro (`cargo test`). En el portal: consentimiento, “Quién consultó mis datos” y “Eliminar mis datos”. `curl -I https://truway-kyc-api.onrender.com/` muestra `nosniff`, `Referrer-Policy`, CSP y HSTS. |
| Confianza donante ↔ fundación (15 %) | [`verified-donations`](contracts/verified-donations/src/lib.rs), [ADR 0005](docs/adr/0005-kyc-gated-demo-donations.md), tarjeta de confianza del portal | Huella KYB recalculada en el navegador, sitio oficial de la fundación comprobado por SEP-1, filtro de listas restrictivas, receptor leído del contrato, donación aceptada y rechazada tras revocar con saldos iguales. |
| Commits y trabajo en equipo (10 %) | [Historial](https://github.com/santiagohb2830/soroban-contracts/commits/main), [equipo](#equipo), [CI](.github/workflows/ci.yml) | `git shortlog -sn` y el [gráfico de contribuciones](https://github.com/santiagohb2830/soroban-contracts/graphs/contributors). Commits pequeños en Conventional Commits. |

La matriz detallada, con pruebas, endpoints y transacciones por criterio, está en [docs/rubrica.md](docs/rubrica.md). Qué falta para llevarlo a producción con Truway, pieza por pieza: [docs/camino-a-produccion.md](docs/camino-a-produccion.md).

## Evidencia en Stellar Testnet

Instancia de la demo:
registro [`CBYP4E4WI77LUWM6H2PQD7KIFJGBA6A7TRHSERHMYTIOVAPYNIDDXFWB`](https://stellar.expert/explorer/testnet/contract/CBYP4E4WI77LUWM6H2PQD7KIFJGBA6A7TRHSERHMYTIOVAPYNIDDXFWB) ·
donaciones [`CACGUSMGPL6K3AI6VH5HA7B7YA4RIAHKMGR5RLJB6IO3ZHU23DZEB4TW`](https://stellar.expert/explorer/testnet/contract/CACGUSMGPL6K3AI6VH5HA7B7YA4RIAHKMGR5RLJB6IO3ZHU23DZEB4TW) ·
fundación [`GCJ7KGW4OB6TJOBBM5GHEPHRZCVMZOTHVERI7GVNCYFK53HGGPSJL3NP`](https://stellar.expert/explorer/testnet/account/GCJ7KGW4OB6TJOBBM5GHEPHRZCVMZOTHVERI7GVNCYFK53HGGPSJL3NP) ·
administrador [`GAP2ZHSAJRL73GYMQSXUFDTV3ADOL2JD7AXY2TK3U3PBTLFVK5W6UL3X`](https://stellar.expert/explorer/testnet/account/GAP2ZHSAJRL73GYMQSXUFDTV3ADOL2JD7AXY2TK3U3PBTLFVK5W6UL3X) ·
verificador [`GC7RWZSQAOVQM45XAJB45TMX4W3LTRPISN552ZCJL5FZKHJQVMRF7V5P`](https://stellar.expert/explorer/testnet/account/GC7RWZSQAOVQM45XAJB45TMX4W3LTRPISN552ZCJL5FZKHJQVMRF7V5P). La fundación declaró su dominio con `set_options` ([tx de `home_domain`](https://stellar.expert/explorer/testnet/tx/dd9b2873476c6ec5dd8a14abb5b6c8d04a1f871b76aaf4f775c37d9ce68cfee6)). Un segundo verificador, la wallet Rabet del equipo [`GCY6QT…OT2B`](https://stellar.expert/explorer/testnet/account/GCY6QT7HKTSY6RDHS5Y3FOQL5IFTSBPZAWBPM3FTLLD2V3C2Y3KVOT2B), aprueba desde el portal ([tx de nombramiento](https://stellar.expert/explorer/testnet/tx/34db417a1191fbdf6c4d60c274f3190efed72d950a8b3a0d8a6671debe01209d)). Un tercero, el verificador de demo para jurados [`GDTGHL…DZMO`](https://stellar.expert/explorer/testnet/account/GDTGHLVGLFZ4NU4MP3CXDB7RS65IFELDUF65HIZOZBV7PYTKEDE3DZMO), firma las autoaprobaciones con el código de jurado ([tx de nombramiento](https://stellar.expert/explorer/testnet/tx/8f272be4b9b005a4eb7c85239098f55e44fe1a31d8eb5dd19a867a89a6cb1577)).

| # | Paso | Resultado | Enlace |
|---|---|---|---|
| 1 | Despliegue de `identity-registry` con constructor | El administrador firma su propio nombramiento ([ADR 0004](docs/adr/0004-atomic-identity-registry-admin.md)) | [tx](https://stellar.expert/explorer/testnet/tx/6e141a3d83134d6bffb3e4ce03c046dee2dc03fa3c4b755442395ebe50a84c4d) |
| 2 | `add_verifier` | El administrador nombra al verificador | [tx](https://stellar.expert/explorer/testnet/tx/0b8e46dbfeb99053cc33eebf84070941236bc96f0b4713ed351755bf86e6247c) |
| 3 | Despliegue de `verified-donations` | Registro, fundación y XLM quedan fijados. Firma la fundación | [tx](https://stellar.expert/explorer/testnet/tx/3aad6343c966c30f4680d67246aad2ff5a7a213124c2e50dd998ef4d42617d84) |
| 4 | `submit_kyc` del donante | Huella KYC en cadena, estado `Pending` | [tx](https://stellar.expert/explorer/testnet/tx/fb28c63c7ff2d3e63d33ed72c44195c51d6758a2281c5c2fb17fdeb98a62a313) |
| 5 | `submit_kyb` de la fundación | Huella KYB en cadena, estado `Pending` | [tx](https://stellar.expert/explorer/testnet/tx/1281e3bb7e6f9a04e0204e04b85cf9bb9d5e3be7de085f02616501e2106023b7) |
| 6 | `donate` antes del KYC | **Rechazada**, `Error(Contract, #2)` `DonorNotVerified`. Saldos iguales | Simulación, sin hash |
| 7 | `verify` del donante | KYC `Verified`, SEP-12 `ACCEPTED` | [tx](https://stellar.expert/explorer/testnet/tx/8851d3ae81b57de5c2658d792378f87f0c49c7d074141a9d0e4d55c46ff771d0) |
| 8 | `donate` antes del KYB | **Rechazada**, `Error(Contract, #3)` `OrganizationNotVerified`. Saldos iguales | Simulación, sin hash |
| 9 | `verify` de la fundación | KYB `Verified`, SEP-12 `ACCEPTED` | [tx](https://stellar.expert/explorer/testnet/tx/5b8791d70a1fc0699d0e62f4d7012ed3d58b507822fa344b0a6d84318640934c) |
| 10 | `donate` con ambas identidades verificadas | **Transferencia** de XLM del donante a la fundación | [tx](https://stellar.expert/explorer/testnet/tx/58b9c5dca4179c5fc0deab178698844ff698f3e8702eea0f3b3e3ea93cd4b553) |
| 11 | `revoke` del donante | KYC `Revoked`, SEP-12 pasa a `REJECTED` y la fundación sigue `ACCEPTED` | [tx](https://stellar.expert/explorer/testnet/tx/5e82bff801c6b8e8332c1316d9b26031ca6edeb13c550baf9655ab690c11464d) |
| 12 | `donate` tras la revocación | **Rechazada**, `Error(Contract, #2)`. Saldos iguales | Simulación, sin hash |

Los rechazos son simulaciones contra el contrato desplegado. Una transacción que el contrato rechaza no llega al ledger, así que no tiene hash. El ensayo lee los saldos antes y después de cada intento. Puedes repetir el rechazo #2 con [Stellar CLI](https://developers.stellar.org/docs/tools/cli), sin firmar ni enviar nada:

```bash
stellar keys generate juez --network testnet --fund
stellar contract invoke --network testnet --send=no --source-account juez \
  --id CACGUSMGPL6K3AI6VH5HA7B7YA4RIAHKMGR5RLJB6IO3ZHU23DZEB4TW -- donate --donor juez --amount 10000000
# Error(Contract, #2): la cuenta nueva no tiene KYC

stellar contract invoke --network testnet --send=no --source-account juez \
  --id CBYP4E4WI77LUWM6H2PQD7KIFJGBA6A7TRHSERHMYTIOVAPYNIDDXFWB -- get_record --addr GCJ7KGW4OB6TJOBBM5GHEPHRZCVMZOTHVERI7GVNCYFK53HGGPSJL3NP
# kind Org, status Verified, data_hash, verifier, updated_ledger
```

### Filtro de listas restrictivas y dominio de la fundación (6 de diciembre)

Recorrido en vivo en el portal con la cuenta sin wallet [`GAHBEV…UJ4S`](https://stellar.expert/explorer/testnet/account/GAHBEVAA3KHNYISCSLUAFZXERDI4B5USMEKYRFNL63SZOYNNAHHMUJ4S):

| Paso | Resultado | Enlace |
|---|---|---|
| `set_options` de la fundación | Su cuenta declara `home_domain` = `semillas-de-paz.onrender.com`, cuyo `stellar.toml` la lista en `ACCOUNTS` | [tx](https://stellar.expert/explorer/testnet/tx/dd9b2873476c6ec5dd8a14abb5b6c8d04a1f871b76aaf4f775c37d9ce68cfee6) |
| Expediente ficticio 3 con el código de jurado | **Negado** con `409 SCREENING_HIT`: coincidencia por nombre y documento en la lista ficticia de sanciones. Nada se firma | Respuesta del servidor, sin hash |
| `reject` del verificador del equipo | Tras ver la coincidencia junto al expediente, una persona rechaza | [tx](https://stellar.expert/explorer/testnet/tx/412d7ca777f3b7d496df0f698121f4d866d27af644e43bcbb63e57e01da12e1d) |
| Corrección con el expediente 1 y código de jurado | `Verified` por el verificador de demo | Portal |
| `donate` de 2 XLM | Constancia con el sitio oficial de la fundación comprobado | [tx](https://stellar.expert/explorer/testnet/tx/d6206da1d39433f1a91ffda173bfc7a6df4c65ae5c196b8e503324fda55e5d46) |

### Evidencia previa: instancia compartida del 5 y 6 de diciembre

Ensayo automatizado sobre la instancia anterior. Registro [`CBTT5JDL…FPUS3`](https://stellar.expert/explorer/testnet/contract/CBTT5JDLWVPLRPQQWSTZU2I4AOXEWVQVDGN44RLQL7BGQIOTPJ3FPUS3), donaciones [`CD6VQVPK…CPDZ`](https://stellar.expert/explorer/testnet/contract/CD6VQVPK7GIT3CMNZ2QEZ2KMSOSOQ4MKHSO7FOTZYTKDIXAWMP3XCPDZ), fundación [`GBWCQYDJ…LQV2`](https://stellar.expert/explorer/testnet/account/GBWCQYDJN2WVRNHF5OLZY47FAJVZDOWJL4GFIXTDWAEKIU77SIORLQV2). Datos completos y saldos en [`unified-demo.json`](services/sep12-kyc/evidence/unified-demo.json).

[Despliegue del registro](https://stellar.expert/explorer/testnet/tx/eacb1a02934863f4dd600eb2ed0efc48a07b3f828fc8ad15386e1bb4b434b267) ·
[despliegue de donaciones](https://stellar.expert/explorer/testnet/tx/45b6b222d0cd30661d9b10c3e7f9958cac85c371c5b5f0753f1245bd9f3a0943) ·
[alta del verificador](https://stellar.expert/explorer/testnet/tx/09a9bae7d2b46e50451d781819cfe00bcae11e62aa8c7e6f528f63775058cea9) ·
[submit_kyc](https://stellar.expert/explorer/testnet/tx/15b031cf19c0507434a868975d5f188dded86e58380af86bf2bae1959ef0e229) ·
[submit_kyb](https://stellar.expert/explorer/testnet/tx/368f586ea1b467a30943ec1647130c7a0e9bda9d03c4818a2688930629d01034) ·
[aprobación KYC](https://stellar.expert/explorer/testnet/tx/8546981a052fa765501e3f5900b2c2604df5ac02e17c7a122a8a8b136f93de00) ·
[aprobación KYB](https://stellar.expert/explorer/testnet/tx/1d1683e1675670ccb21faff07dc74f3349c4e0153f497ba37e6a9ea35c8775eb) ·
[donación de 2,5 XLM](https://stellar.expert/explorer/testnet/tx/de0f85987d5dbf329643165fde38a633a839a3df925073673fe68f9a68520e26) ·
[revocación](https://stellar.expert/explorer/testnet/tx/2e28dcee5b1c96744ed1b088703ae010de56c109114f7991e668f4b53d7e85c1).
Los rechazos #2 antes del KYC, #3 antes del KYB y #2 tras la revocación fueron simulaciones con saldos idénticos antes y después. Otras corridas están en [docs/evidencias-jurado-testnet.md](docs/evidencias-jurado-testnet.md) y [docs/deploy-unified-demo.md](docs/deploy-unified-demo.md).

## Privacidad y seguridad

Resumen. El modelo de amenazas completo, con sus límites, está en [docs/seguridad-privacidad.md](docs/seguridad-privacidad.md).

- **En cadena solo hay una huella.** Es un SHA-256 de 32 bytes sobre los campos, con una sal aleatoria de 32 bytes, el contrato, la cuenta, el tipo y la revisión. Sin la sal no se pueden probar valores por fuerza bruta.
- **Expediente cifrado.** AES-256-GCM con IV aleatorio. El sobre está ligado al contrato, la cuenta, el ID, el tipo y la revisión como datos asociados, así que no se puede mover a otro titular. Al descifrar, el servidor recalcula la huella y la compara con la de Stellar.
- **Sesión.** El desafío SEP-10 es de un solo uso, porque se consume de forma atómica antes de emitir el JWT. Se respeta el umbral medio de la cuenta, incluida la multifirma. El JWT tiene emisor, audiencia, sujeto y vencimiento, y el portal lo guarda solo en memoria.
- **Roles en cadena.** Solo el titular firma su envío. Solo un verificador nombrado decide, y nunca sobre su propio registro (`SelfVerification`). Solo el administrador nombra o retira verificadores. El constructor exige la firma del administrador.
- **Aislamiento.** Cada titular solo lee su expediente. La cuenta ajena recibe 404. El verificador solo ve expedientes pendientes y su rol se vuelve a comprobar en cadena en cada lectura.
- **Derechos del titular.** Consentimiento de la Ley 1581 de 2012 con fecha, borrado con `DELETE /customer/:account` y bitácora encadenada por hash de cada lectura del verificador, visible para el titular. Si la lectura no se puede anotar, el expediente no se entrega.
- **Verificador de demo para jurados.** Es una cuenta verificadora aparte, nombrada por el administrador. Solo aprueba el KYC de donante pendiente de quien llama, después de comprobar el consentimiento y la huella, y cada aprobación queda en la bitácora y en Stellar como suya. Nunca aprueba organizaciones. En producción no existiría. Detalle en el [modelo de amenazas](docs/seguridad-privacidad.md#verificador-de-demo-para-jurados).
- **Navegador.** Política CSP y SRI en los scripts externos. Las respuestas de la API llevan `nosniff`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'; frame-ancestors 'none'` y HSTS. `GET /` devuelve enlaces en JSON en lugar de un 404.
- **Listas restrictivas.** [`screening.ts`](services/sep12-kyc/src/screening.ts) compara nombre y documento, sin tildes ni mayúsculas, contra [listas ficticias](services/sep12-kyc/fixtures/watchlist.json) de sanciones y PEP. Una posible coincidencia responde `409 SCREENING_HIT` al verificador automático y solo la resuelve una persona.
- **Datos.** Solo se aceptan fichas sintéticas publicadas en [`fixtures/synthetic.json`](services/sep12-kyc/fixtures/synthetic.json). No se cargan datos reales.

## Cumplimiento SEP

Descubrimiento: [`https://truway-kyc-api.onrender.com/.well-known/stellar.toml`](https://truway-kyc-api.onrender.com/.well-known/stellar.toml), con `[DOCUMENTATION]`, `WEB_AUTH_ENDPOINT`, `KYC_SERVER` y `SIGNING_KEY`.

| SEP | Qué implementamos | Límites |
|---|---|---|
| [SEP-1](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0001.md) | `stellar.toml` con CORS abierto, red, clave de firma, endpoints y documentación. La fundación publica el suyo en su propio dominio, con `ACCOUNTS`, y su cuenta lo declara como `home_domain`. El portal comprueba los dos lados | Dominios `onrender.com` de la demo |
| [SEP-9](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0009.md) | Campos de persona natural y `organization.*` para KYB | Solo texto |
| [SEP-10](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0010.md) | Desafío con secuencia 0 y tiempo limitado, firma del servidor, umbral medio de Horizon con multifirma, consumo atómico y JWT | Cuentas `G` fondeadas. Sin cuentas `M`, memos ni `client_domain` |
| [SEP-12](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0012.md) | `GET`, `PUT` y `DELETE /customer`. Estados `ACCEPTED`, `PROCESSING`, `NEEDS_INFO` y `REJECTED` con `provided_fields`, conciliados con el registro. `lang=es` y `lang=en` | Sin archivos, callbacks ni códigos de verificación. Las rutas `/demo/*` son extensiones nuestras |

Extensiones propias, fuera de SEP: `GET /demo/audit` (bitácora de lecturas), `GET /organizations/:account` (perfil KYB público), `GET /demo/jury` y `POST /demo/jury/approve` (verificador de demo para jurados, con el JWT SEP-10 del titular).

Matriz completa: [SEP-CUMPLIMIENTO.md](services/sep12-kyc/SEP-CUMPLIMIENTO.md). Contrato HTTP: [openapi.json](services/sep12-kyc/openapi.json).

## Ejecutar en local

Requisitos: Rust (la toolchain se fija en [`rust-toolchain.toml`](rust-toolchain.toml)), Node.js 24, Python 3.11 o superior y, para desplegar, Stellar CLI.

```bash
# Contratos: pruebas unitarias e integración del registro y de las donaciones
cargo test --workspace

# Servidor SEP: typecheck y pruebas HTTP con PostgreSQL embebido
cd services/sep12-kyc
npm ci --ignore-scripts && npm run check && npm test

# Interoperabilidad con un cliente Python independiente, sin red
python -m pip install -r scripts/requirements-interop.txt
python scripts/sep-interop.py --offline

# Servidor local en http://127.0.0.1:8787 (crea .env con secretos nuevos)
npm run init:local && npm run start:local

# Portal en http://localhost:8001, desde la raíz del repositorio
python -m http.server 8001 --directory examples/kyc-web
```

Abre `http://localhost:8001/?api=http://127.0.0.1:8787` y apunta `IDENTITY_REGISTRY_ID` del `.env` al mismo registro que usa el portal. En Windows, compila los contratos con la toolchain MSVC o en WSL, porque el enlazador GNU falla al construir las librerías de prueba. Para desplegar una instancia propia en Testnet, sigue [docs/deploy-unified-demo.md](docs/deploy-unified-demo.md).

## Estructura del repositorio

```
contracts/
  identity-registry/     KYC y KYB: huellas SEP-12, verificadores, eventos (Soroban)
  verified-donations/    Donaciones que exigen KYC del donante y KYB de la fundación
  budget-treasury/       Proof of Spend de Truway, base del proyecto
services/sep12-kyc/      Servidor SEP-1, SEP-10 y SEP-12 con PostgreSQL cifrado
  evidence/              JSON públicos de cada ensayo en Testnet
  scripts/               Ensayos en Testnet, sonda de despliegue, cliente Python
examples/kyc-web/        Portal de identidad, estático
docs/                    Seguridad, rúbrica, guion de demo, ADR y evidencias
.github/workflows/       CI (lint, pruebas, SEP, WASM, secretos) y keep-warm (respaldo)
.github/ISSUE_TEMPLATE/  Formulario para pedir la aprobación humana de un KYC o KYB
```

`fund-tracker`, `expense-anchor` y `sbt-badge` son contratos heredados de Truway y no forman parte de esta entrega.

**Proyecto base: Truway Proof of Spend.** `budget-treasury` es la implementación de referencia de Proof of Spend de [Truway](https://truway.xyz), sobre la que construimos el registro de identidad. Su README original está en [docs/truway-upstream.md](docs/truway-upstream.md).

## Equipo

| Integrante | GitHub | Aportes principales |
|---|---|---|
| Andres | [Andres-devp](https://github.com/Andres-devp) | Portal de identidad desde el Figma del equipo (flujo de cinco pasos, consulta pública, panel del verificador, selector de wallet Rabet con fondeo por Friendbot). Decisiones `verify`, `reject` y `revoke`, consultas `is_verified` y `get_record`, envíos `submit_kyc` y `submit_kyb` con sus pruebas. Consola y scripts de demo. Fundación sintética con NIT válido según la DIAN. Instancia Testnet propia y despliegue en Render. |
| Santiago Hernandez | [santiagohb2830](https://github.com/santiagohb2830) | Base del registro: tipos, errores, almacenamiento, administrador y verificadores, con sus pruebas y documentación. Página Rabet inicial. Integración del portal con SEP-10 y SEP-12: cliente, inicio de sesión, expediente, relectura de la huella, revisión del verificador, donación, estado combinado, recuperación del expediente y eventos paginados. |
| Andrés Ortiz | [DresssOrtiz](https://github.com/DresssOrtiz) | Servidor SEP-1, SEP-10 y SEP-12 con cifrado y PostgreSQL. Seis eventos del registro, reenvío tras rechazo o revocación, constructor atómico (ADR 0004) y contrato `verified-donations` (ADR 0005). Interoperabilidad Python con multifirma real, pruebas de permisos y fallos de RPC, CI, despliegue en Render y evidencias de Testnet. |

La mayoría de los commits se hicieron en la sesión presencial del hackathon, el 3 de diciembre: 102 commits, más de la mitad del historial, son de ese día, y 76 de ellos caen entre las 9:00 y las 12:45 (hora local de los commits, UTC−5), la franja en que el evento contaba los commits a `main`.

Las contribuciones previas de Emanuel Benavides y Jairo Amaya corresponden al proyecto base de Truway.

## Licencia

[Apache-2.0](LICENSE).
