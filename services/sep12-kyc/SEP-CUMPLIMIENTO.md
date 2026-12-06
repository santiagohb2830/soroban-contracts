# Interoperabilidad y alcance SEP

Esta matriz describe el perfil de demostración con cuentas clásicas y datos ficticios en Stellar Testnet. La API del portal conserva sus rutas, códigos y campos actuales. El idioma de consulta se amplía de manera opcional.

| Especificación | Alcance comprobado | Límites |
|---|---|---|
| [SEP-1](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0001.md) | Descubrimiento en /.well-known/stellar.toml. El archivo anuncia passphrase, clave pública, WEB_AUTH_ENDPOINT, KYC_SERVER y `[DOCUMENTATION]` (ORG_NAME, ORG_URL, ORG_DESCRIPTION), con `Access-Control-Allow-Origin: *`. La sonda Python lee TOML, comprueba CORS y valida red y origen. | La sonda Python usa loopback para el backend. La sonda de despliegue comprobó HTTPS y los orígenes anunciados en Render. |
| [SEP-9](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0009.md) | Los nombres y tipos de campos anunciados para donantes y organizaciones coinciden con el vocabulario SEP-9 del subconjunto admitido. Las pruebas comparan los nombres declarados con los datos de prueba. | Los campos son de texto y solo se aceptan los fixtures publicados. |
| [SEP-10](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0010.md) | Desafío con secuencia cero, tiempo limitado, dominios y firma del servidor. Firma del cliente conforme al umbral de Horizon, consumo atómico y JWT con emisor, audiencia, sujeto y vencimiento. La prueba Python verifica la firma del servidor y demuestra umbral 2 y bloqueo de reutilización. | Cuentas G financiadas y firmas Ed25519. Quedan fuera cuentas M, memos, client_domain y cuentas sin financiar. |
| [SEP-12](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0012.md) | GET, PUT y DELETE autenticados. Consulta de requisitos, envíos idempotentes, estados conciliados con el registro y 404 para expedientes ajenos. GET admite lang=en o lang=es. Los nombres y tipos se conservan al traducir descripciones y mensajes de estado. Estados NEEDS_INFO, PROCESSING, ACCEPTED y REJECTED (registro rechazado o revocado, con `message`). `fields` declara `optional` y `choices`; `provided_fields` informa ACCEPTED, PROCESSING o REJECTED con `error`, sin valores. Campo opcional `consent_ley_1581` (Ley 1581 de 2012) con `consent_at` fuera del compromiso. | Quedan fuera SEP-45, cuentas agrupadas, transaction_id, callbacks, archivos y códigos de confirmación. Las rutas /demo son extensiones de Truway. |

Extensiones de Truway, fuera de los SEP:

| Ruta | Autenticación | Qué hace |
|---|---|---|
| `GET /` | Ninguna | Enlaces en JSON (`service`, `stellar_toml`, `portal`) en lugar de un 404. |
| `GET /demo/audit` | JWT SEP-10 | Bitácora encadenada por hash de las lecturas y aprobaciones del verificador. |
| `GET /organizations/{account}` | Ninguna | Perfil KYB verificado con todo lo necesario para recomputar la huella on-chain en el navegador. |
| `GET /demo/jury` | Ninguna | `{enabled, verifier, kinds}` del verificador de demo para jurados. `kinds` es `["donor"]` cuando está activo. |
| `POST /demo/jury/approve` | JWT SEP-10 del titular, cuerpo `{code}` | El verificador de demo firma `verify` sobre el KYC de donante `Pending` de la cuenta del JWT, tras comprobar consentimiento y huella. Código incorrecto u organización, 403; estado, consentimiento o huella que no cuadran, 409; RPC caído, 503. |

El verificador de demo se configura con `DEMO_VERIFIER_SECRET` (secreto, opcional) y `DEMO_JURY_CODE` (al menos 6 caracteres, obligatorio si hay secreto). La cuenta se crea y se nombra con `node scripts/instance-admin.ts demo-verifier <roles.dpapi> <registro C…> <archivo de salida>`. Detalles en el [README](README.md#verificador-de-demo-para-jurados).

Todas las respuestas llevan `nosniff`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store` y, en HTTPS, HSTS.

El cliente Python usa exclusivamente los endpoints descubiertos y acepta el estado PROCESSING tras crear un expediente. Ese estado indica que el servidor recibió los datos. La aprobación requiere el flujo separado del registro y del verificador. En una lectura que requiera restaurar entradas archivadas, un timeout o una respuesta inválida del RPC, la API devuelve 503 y evita usar una aprobación previa.

## Reproducción

Desde services/sep12-kyc con Node 24 y Python 3.11 o superior:

```bash
npm ci --ignore-scripts
python -m venv .venv
source .venv/bin/activate
python -m pip install -r scripts/requirements-interop.txt
python scripts/sep-interop.py --offline
python scripts/sep-interop.py --testnet --evidence evidence/testnet-python-interop-new.json
```

En PowerShell, usa `.venv\Scripts\python.exe` para los comandos posteriores a la creación del entorno. El modo offline ejecuta el backend en loopback y usa una política de firmas y lecturas simuladas, como en CI. El modo Testnet fondea dos cuentas nuevas, configura multifirma de manera real en la del donante y usa el registro descartable de la prueba del constructor para lecturas. Las claves y los JWT permanecen en memoria. Conserva solo el JSON de prueba público revisado.

[Resultado Python en Testnet](evidence/testnet-python-interop.json)

## GitHub Actions

El job SEP ejecuta typecheck, pruebas HTTP y la interoperabilidad Python en modo offline. No usa Friendbot, tokens ni RPC de Testnet. El build WASM especifica Bash para propagar el fallo del compilador a través de la tubería que guarda los tamaños.

El workflow completó Lint, Test, SEP backend y Build WASM en [la ejecución de 643fba9](https://github.com/santiagohb2830/soroban-contracts/actions/runs/47615191007), el commit desplegado inicialmente en Render. La [guía de despliegue](../../docs/deploy-unified-demo.md#render-y-conexión-con-github) documenta la vinculación pendiente para desplegar por cada push.
