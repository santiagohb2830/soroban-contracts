# Backend SEP-10 / SEP-12 de Truway

Servicio aislado para la demo de Legacy Ledger. El portal y el contrato del repositorio
compartido siguen separados. La API entrega desafíos SEP-10, recibe expedientes SEP-12 y consulta
el contrato existente. No firma transacciones de los titulares ni de los verificadores del equipo;
la única excepción es el `verify` opcional del
[verificador de demo para jurados](#verificador-de-demo-para-jurados). Solo admite los datos ficticios de
[fixtures/synthetic.json](fixtures/synthetic.json).

## Arranque local

Desde PowerShell, en `grupo_sueter/sep-backend`, con Node.js 24 y npm:

```powershell
npm ci --ignore-scripts
npm run check
npm test
npm run init:local
npm run start:local
```

`init:local` crea `.env` con tres secretos diferentes y conserva un archivo existente. En modo
local el servicio se enlaza a `127.0.0.1`, usa PostgreSQL embebido mediante PGlite y guarda los
datos de demo en `.data/postgres`. Ambos archivos/directorios se excluyen de Git. Preserva
`.env` para descifrar los datos después de reiniciar.

Para usar PostgreSQL por red, copia `env.example` a `.env`, desactiva
`DEMO_DB_DIR` y configura `DATABASE_URL`. Cada arranque (PostgreSQL o PGlite) aplica en orden
las migraciones idempotentes de `migrations/` mediante `src/migrate.ts`: `001-init.sql` y
`002-consent-audit.sql` (columna `consent_at` y bitácora de accesos).

## Comprobar Rabet

1. Abre <http://127.0.0.1:8787/probe/> en el perfil del navegador que tiene Rabet.
2. Selecciona una cuenta ficticia de Stellar testnet ya fondeada y abre la extensión.
3. Pulsa **Conectar Rabet y firmar desafío**. Confirma el diálogo de firma.
4. La sonda debe mostrar «SEP-10 confirmado con Rabet» y el estado devuelto por un
   GET autenticado de SEP-12. En una cuenta nueva se espera `NEEDS_INFO`.
5. Repite el flujo y cancela la firma. La sonda debe informar la cancelación y la API no debe
   entregar un JWT. El XDR de autenticación se canjea por HTTP.

La sonda comprueba la red, la dirección y la firma del servidor antes de pedir la firma. Tras
firmar, comprueba que la firma original sigue en el sobre. No guarda ni muestra el JWT.
Funciona en modo loopback con `RABET_PROBE=1` y carga el SDK desde el paquete fijado.

El servidor exige una firma válida de un firmante Ed25519 activo del cliente. Si Horizon
informa un umbral medio mayor a cero, las firmas del cliente deben alcanzarlo. Si informa
cero, al menos una firma del cliente debe aportar peso positivo. La firma del servidor
se verifica por separado y su peso nunca cuenta para el cliente.

## Integración del portal

El [OpenAPI del servicio](openapi.json) define respuestas y transporte. Secuencia:

1. Obtener `GET /.well-known/stellar.toml` y `GET /auth?account=G…`. Validar XDR, dominio,
   red y firma preexistente. Firmar con Rabet y devolver `{transaction}` a `POST /auth`.
2. Mantener el token en memoria. Enviar `Authorization: Bearer <token>` a
   `GET /customer?type=donor` o `organization` y a `PUT /customer` con el tipo y los campos de
   la fixture correspondiente. Guardar el `id` de la respuesta `202`.
3. Consultar `GET /demo/customer/commitment?id=…` y usar su `dataHash` hexadecimal de 32 bytes
   como argumento de `submit_kyc` o `submit_kyb` en el `contractId` que devuelve la API. La
   wallet del titular firma la transacción Soroban. Si la página apunta a otro contrato,
   el control debe detectarlo antes de pedir la firma.
4. Consultar el estado con `GET /customer?id=…`. `ACCEPTED` exige un registro `Verified`
   cuya cuenta, tipo y huella coinciden. Rechazo o revocación de la revisión enlazada se
   presentan como `REJECTED` con `message` (en/es) que indica cuál de los dos ocurrió; el
   `PUT /customer` con datos corregidos sigue aceptado y crea una revisión nueva. Cada entrada
   de `fields` incluye `optional`, y `provided_fields` informa por campo `PROCESSING`,
   `ACCEPTED` o `REJECTED` (con `error`) sin devolver valores.
5. Para revisar, la wallet verificadora inicia su propia sesión y llama a
   `GET /demo/reviews/{account}`. Solo recibe el expediente ficticio que coincide con una
   solicitud pendiente. Firma la decisión vía el flujo Soroban existente. Comprobar otra vez
   el estado justo antes de presentar la firma. El contrato actual no vincula esa decisión
   a una revisión concreta, así que también hay que volver a leer después de confirmarla.

### Consentimiento Ley 1581 de 2012 (Habeas Data)

`consent_ley_1581` es un campo opcional (`choices: ["true"]`). `PUT /customer` acepta `"true"` o
`true` y guarda la hora del primer consentimiento en `customers.consent_at`, fuera del sobre cifrado
y fuera del compromiso, así que las huellas on-chain existentes no cambian. `GET /customer` lo
devuelve como `consent_at` (ISO 8601 o `null`).

### Bitácora de accesos del verificador

Cada lectura exitosa de `GET /demo/reviews/{account}` añade una fila a `verifier_access_log`
antes de entregar el expediente; si no se puede escribir, responde 503. Cada fila guarda
`at`, `verifier`, `account`, `prev_hash` y
`hash = sha256_hex(prev_hash + JSON.stringify({account, at, contractId, verifier}))` (la primera
usa 64 ceros). `GET /demo/audit` (JWT SEP-10) devuelve todas las entradas del contrato a un
verificador on-chain y, a cualquier otra cuenta, solo las suyas («quién consultó mis datos»),
con `chainValid` recalculado en el servidor.

### Verificador de demo para jurados

Extensión opcional para que un jurado complete el recorrido sin esperar a una persona del equipo.
Se activa solo si están definidas las dos variables:

| Variable | Qué es |
|---|---|
| `DEMO_VERIFIER_SECRET` | Secreto (`S…`) de una cuenta verificadora aparte, nombrada en el registro con `add_verifier`. Opcional. Es un secreto del servidor: va en las variables privadas de Render, nunca en Git. Debe ser distinta de `SEP10_SIGNING_SECRET`. |
| `DEMO_JURY_CODE` | Código que el jurado escribe en el portal. Obligatorio si hay `DEMO_VERIFIER_SECRET`, con al menos 6 caracteres; si falta, el servidor no arranca. En la demo pública es `JURADO-LEGACY-2026` y está publicado a propósito. |

- `GET /demo/jury` es público y responde `{enabled, verifier, kinds}`. Activo:
  `{"enabled": true, "verifier": "G…", "kinds": ["donor"]}`. Inactivo:
  `{"enabled": false, "verifier": null, "kinds": []}`.
- `POST /demo/jury/approve` exige el JWT SEP-10 del titular y el cuerpo JSON `{"code": "…"}`. Solo
  actúa sobre la cuenta del JWT. Comprueba que el expediente es de donante, que tiene el
  consentimiento de la Ley 1581, que el registro en Stellar está `Pending` con la misma cuenta, tipo y
  huella, y que el expediente cifrado se descifra y recalcula a esa huella. Anota la aprobación en
  `verifier_access_log` (la ve el titular en `GET /demo/audit`) y después firma `verify` con la cuenta
  de demo. Responde `{status: "Verified", verifier, transaction}`.
- Errores: código incorrecto o expediente de organización, 403. Sin expediente en Stellar, sin
  consentimiento, registro no pendiente, huella distinta o aprobación ya en curso, 409. Fallo del
  RPC, 503. Sin las variables, 404.

Las organizaciones (KYB) nunca se aprueban por esta vía: las revisa el verificador del equipo. Para
crear la cuenta de demo, fondearla, nombrarla en el registro y escribir `DEMO_VERIFIER_SECRET` en un
archivo nuevo (pégalo en Render y borra el archivo):

```text
node scripts/instance-admin.ts demo-verifier <roles.dpapi> <registro C…> <archivo de salida>
```

En la instancia pública, la cuenta es
[`GDTGHLVGLFZ4NU4MP3CXDB7RS65IFELDUF65HIZOZBV7PYTKEDE3DZMO`](https://stellar.expert/explorer/testnet/account/GDTGHLVGLFZ4NU4MP3CXDB7RS65IFELDUF65HIZOZBV7PYTKEDE3DZMO)
([tx de `add_verifier`](https://stellar.expert/explorer/testnet/tx/8f272be4b9b005a4eb7c85239098f55e44fe1a31d8eb5dd19a867a89a6cb1577)).
Límites en el [modelo de amenazas](../../docs/seguridad-privacidad.md#verificador-de-demo-para-jurados).

### Cabeceras y raíz

Todas las respuestas llevan `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: no-referrer` y `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
Si `PUBLIC_URL` es HTTPS, añaden `Strict-Transport-Security: max-age=31536000`. `GET /` responde
`{service, stellar_toml, portal}` con enlaces en lugar de un 404.

### Perfil público verificable de fundaciones

`GET /organizations/{account}` no requiere autenticación y responde con
`Access-Control-Allow-Origin: *`. Solo devuelve datos si el registro on-chain es `Org`,
`Verified` y su `data_hash` coincide con el compromiso recalculado; si no, 404. Los datos de una
persona jurídica no son datos personales; los expedientes de donantes nunca se publican.

El navegador puede recomputar la huella con WebCrypto usando solo `commitment`:

```js
const c = profile.commitment;
const preimage = JSON.stringify([c.scheme, c.contractId, c.account, c.kind, c.revision, c.salt,
  JSON.stringify(c.fields)]);             // c.fields ya viene con claves ordenadas
const bytes = new TextEncoder().encode(preimage);   // UTF-8
const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
  .map((b) => b.toString(16).padStart(2, "0")).join("");
// hex === profile.onchain.dataHash
```

`revision` es un número JSON, `salt` es el texto hexadecimal de 64 caracteres usado tal cual y
el último elemento es la cadena JSON de los campos (claves ordenadas por unidades UTF-16).
`commitment.preimage` trae la cadena exacta para depurar.

Para corregir, la segunda fixture de cada tipo cambia únicamente el número del documento o el
NIT. El PUT conserva el ID y genera una revisión nueva, excepto cuando los campos repetidos son
idénticos. `DELETE /customer/{account}` elimina el expediente únicamente para su titular.
El borrado fuera de cadena se mantiene separado de la revocación on-chain.

El alcance admite cuentas clásicas fondeadas de testnet, firmantes Ed25519, expedientes de texto
e identificación por cuenta o ID del titular. Quedan fuera cuentas compartidas, memos, archivos,
OTP y callbacks. Es un perfil de demostración de SEP-10/12 con datos ficticios, sin pretensión
de conformidad completa de un anchor de producción.

## Render Free

La [guía de despliegue](../../docs/deploy-unified-demo.md#render-y-conexión-con-github)
registra el servicio público, la prueba externa y la vinculación pendiente con
GitHub. Para recrear el servicio en otro workspace:

1. Crea un PostgreSQL **Free** en la misma región que el Web Service **Free**. Usa el URL interno
   de PostgreSQL en `DATABASE_URL`. Conserva el plan gratuito y revisa sus límites.
2. En el repositorio que el equipo autorice, selecciona la carpeta que contenga este
   `package.json` como **Root Directory**. Runtime **Node**, build
   `npm ci --omit=dev --ignore-scripts` y start `npm start`. Render proporciona `PORT`.
3. Configura `PUBLIC_URL` con el origen HTTPS asignado, `TRUST_PROXY=1` para el despliegue directo
   tras el proxy de Render, `SEP10_SIGNING_SECRET`, `JWT_SECRET`, `EXPEDIENT_DATA_KEY`,
   `IDENTITY_REGISTRY_ID`, `STELLAR_READ_SOURCE` y, si el portal es otro origen,
   `CORS_ORIGINS` con sus orígenes exactos separados por comas. Mantén las tres claves de
   servicio separadas y estables entre reinicios. Deja ausentes `DEMO_DB_DIR` y `RABET_PROBE`.
   Para el verificador de demo, añade `DEMO_VERIFIER_SECRET` y `DEMO_JURY_CODE` (sección anterior).
4. Configura la comprobación HTTP con `/.well-known/stellar.toml`. Verifica que el TOML publique
   el dominio correcto, las URLs HTTPS y la tabla `[DOCUMENTATION]` (`ORG_URL` toma
   `PUBLIC_PORTAL_URL` si está definida). Prueba el flujo con los datos sintéticos.
5. Antes del pitch, abre el servicio con tiempo para que arranque tras la inactividad y prepara
   también la versión local. El almacenamiento del Web Service es efímero.
   [Límites de Render Free](https://render.com/docs/free)

`STELLAR_READ_SOURCE` es una dirección pública fondeada de testnet para las simulaciones. El
servicio no necesita la clave privada de esa cuenta ni la de los verificadores del equipo. La única
transacción que puede enviar es el `verify` del verificador de demo, si está configurado.

## Evidencia y ensayo en Testnet

La [guía de integración para Andrés](INTEGRACION-ANDRES.md) detalla las llamadas y los estados del
portal. El [registro de evidencia](evidence/README.md) documenta la firma SEP-10 con Rabet y la
prueba integral para donante y organización.

Para repetir la prueba integral desde esta carpeta:

```powershell
$env:RUN_TESTNET_E2E = '1'
node scripts/testnet-e2e.ts
Remove-Item Env:RUN_TESTNET_E2E
```

El ensayo fondea cuatro cuentas temporales con Friendbot y envía transacciones a una instancia
nueva de Testnet. Verifica que el WASM descargado coincide con el hash esperado, usa un
expediente ficticio por tipo y guarda evidencia pública en un archivo JSON nuevo. No reutiliza
llaves del equipo ni modifica el manifiesto de despliegue.

## Unidades de contribución para revisión

1. Runtime, configuración, migración y repositorio de datos.
2. SEP-1 y SEP-10 con consumo atómico del desafío y JWT.
3. SEP-12 con cifrado, idempotencia, separación por titular y fixtures.
4. Reconciliación con el registro y lectura privada para verificadores.
5. Pruebas de integración, persistencia, competencia por el desafío y sonda local de Rabet.
6. Instrucciones y configuración local/Render.

El backend usa el SDK oficial para XDR, Horizon y Soroban. Los tests HTTP usan firmas reales del
SDK con claves generadas en la prueba. El fixture de firmantes y las decisiones de Stellar que se
inyectan en los tests permiten probar casos deterministas sin enviar transacciones.

La [matriz de cumplimiento SEP](SEP-CUMPLIMIENTO.md) describe el perfil y la prueba con un cliente Python independiente.
