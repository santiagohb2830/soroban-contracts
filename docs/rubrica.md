# Rúbrica KYC/KYB: criterio → evidencia

Cada fila apunta a código, endpoints, transacciones o pruebas que el jurado puede abrir.
La instancia de Testnet de la demo está listada en el
[README](../README.md#evidencia-en-stellar-testnet).

## Pruebas automatizadas

| Suite | Comando | Pruebas | Qué cubre |
|---|---|---:|---|
| `identity-registry` | `cargo test -p identity-registry` | 34 | Constructor y administrador (3), envíos y reenvíos (9), decisiones del verificador (12), eventos (6), integración con un contrato de donación (4) |
| `verified-donations` | `cargo test -p verified-donations` | 4 | Transferencia solo con ambas identidades, revocación, autorización del donante, montos no positivos y saldos intactos |
| `budget-treasury` (base Truway) | `cargo test -p budget-treasury` | 27 | Proof of Spend, fuera del alcance KYC |
| Contratos heredados | `cargo test --workspace` | 45 | `fund-tracker`, `expense-anchor`, `sbt-badge` |
| Servidor SEP | `cd services/sep12-kyc && npm test` | 22 | Pruebas HTTP de extremo a extremo con firmas reales del SDK y PostgreSQL embebido, incluido el verificador de demo para jurados |
| Interoperabilidad | `python scripts/sep-interop.py --offline` | 1 recorrido | Cliente Python independiente: SEP-1, SEP-10 con umbral, SEP-12 de donante y organización |
| Configuración del portal | `cd examples/kyc-web && node --test` | 4 | Marcadores sin configurar, valores por defecto, parámetros de URL y cambio de registro |

Los conteos son funciones `#[test]` y llamadas `test(` en el código al 6 de diciembre de 2026.
CI ejecuta las suites de Rust, del servidor SEP y de interoperabilidad en cada push a `main`
y en cada pull request ([workflow](../.github/workflows/ci.yml)), además de lint (`rustfmt`,
`clippy -D warnings`), compilación WASM y escaneo de secretos con gitleaks. La prueba de
configuración del portal se ejecuta a mano.

## 1. Demo de punta a punta en vivo (30 %)

| Evidencia | Dónde |
|---|---|
| Portal en la URL corta | [https://truway-kyc-portal.onrender.com](https://truway-kyc-portal.onrender.com), código en [`examples/kyc-web`](../examples/kyc-web) |
| Dos modos de entrada | “Probar sin wallet” (cuenta temporal en el navegador, [`api.js`](../examples/kyc-web/api.js)) y Rabet |
| Autoaprobación del jurado | En el paso 5, con el estado `Pending`, la tarjeta de estado muestra “¿Eres jurado?”. Con el código `JURADO-LEGACY-2026` y el botón **Aprobar con el verificador de demo**, el verificador de demo ([`GDTGHL…DZMO`](https://stellar.expert/explorer/testnet/account/GDTGHLVGLFZ4NU4MP3CXDB7RS65IFELDUF65HIZOZBV7PYTKEDE3DZMO), [tx de `add_verifier`](https://stellar.expert/explorer/testnet/tx/8f272be4b9b005a4eb7c85239098f55e44fe1a31d8eb5dd19a867a89a6cb1577)) firma `verify` y el jurado sigue solo hasta la donación. Código en [`jury.ts`](../services/sep12-kyc/src/jury.ts). Prueba “Demo verifier approves only the caller's own consented, pending donor KYC with the jury code” |
| Revisión humana alternativa | “Pide la aprobación en GitHub” abre el [formulario de issue](../.github/ISSUE_TEMPLATE/aprobar-kyc.yml) con la dirección pública ya escrita. Aprueba el verificador del equipo con Rabet |
| Aviso de arranque en frío | El portal avisa mientras despierta el backend. Hasta el 13 de diciembre, un monitor externo (UptimeRobot) visita la API cada 5 minutos. [`keep-warm.yml`](../.github/workflows/keep-warm.yml) es solo un respaldo: GitHub no ejecuta workflows programados en un fork hasta que el propietario los activa |
| Recorrido completo en Testnet | Filas 1 a 12 de la [tabla de evidencias](../README.md#evidencia-en-stellar-testnet): despliegues, alta del verificador, envíos, aprobaciones, donación, revocación y tres rechazos simulados |
| Ensayo reproducible | [`scripts/testnet-unified.ts`](../services/sep12-kyc/scripts/testnet-unified.ts) crea cuentas, contratos y evidencia nuevos. [`check-deployment.ts`](../services/sep12-kyc/scripts/check-deployment.ts) prueba el despliegue público |
| Evidencia previa | [`unified-demo.json`](../services/sep12-kyc/evidence/unified-demo.json), [`render-public-review.json`](../services/sep12-kyc/evidence/render-public-review.json), [evidencias del 4 de diciembre](evidencias-jurado-testnet.md) |
| Grabación y guion | GIF del recorrido en el [README](../README.md#pruébalo-en-3-minutos) y [guion del video de 3 minutos](guion-demo.md). El video aún no está publicado |

## 2. Uso de SEP-12 y SEP-10 (25 %)

| Evidencia | Dónde |
|---|---|
| SEP-1 | `GET https://truway-kyc-api.onrender.com/.well-known/stellar.toml` con `WEB_AUTH_ENDPOINT`, `KYC_SERVER`, `SIGNING_KEY`, `NETWORK_PASSPHRASE` y `[DOCUMENTATION]` ([`app.ts`](../services/sep12-kyc/src/app.ts)) |
| SEP-10 | `GET /auth` y `POST /auth` en [`sep10.ts`](../services/sep12-kyc/src/sep10.ts): secuencia 0, 5 minutos, firma del servidor, umbral medio de Horizon, consumo atómico y JWT de 15 minutos |
| SEP-10 con multifirma real | [Configuración multifirma en Testnet](https://horizon-testnet.stellar.org/transactions/29ee7761c0607cdd42bdc471999e082a9b6eecef592d9c34c018ff17b1fdb18a): umbral 2, rechazo con una firma, aceptación con dos y rechazo de reutilización ([JSON](../services/sep12-kyc/evidence/testnet-python-interop.json)) |
| SEP-12 | `GET`, `PUT` y `DELETE /customer` en [`sep12.ts`](../services/sep12-kyc/src/sep12.ts). Estados `NEEDS_INFO`, `PROCESSING`, `ACCEPTED` y `REJECTED`, con `provided_fields` por campo y sin devolver valores |
| SEP-9 | Campos de persona natural (`first_name`, `id_number`…) y `organization.*` (`organization.VAT_number` para el NIT) |
| Conciliación con la cadena | `ACCEPTED` exige registro `Verified` con la misma cuenta, tipo y huella. Rechazo o revocación dan `REJECTED` |
| Cliente independiente | [`sep-interop.py`](../services/sep12-kyc/scripts/sep-interop.py) usa solo los endpoints descubiertos por SEP-1 |
| Pruebas | Las cinco pruebas SEP-10, las de SEP-12 de aislamiento, transportes, `lang`, `REJECTED` y `provided_fields` en [`backend.test.ts`](../services/sep12-kyc/test/backend.test.ts) |
| Extensiones con SEP-10 | `GET /demo/jury` (público) y `POST /demo/jury/approve` (JWT SEP-10 del titular y `{code}`). Solo actúan sobre la cuenta del JWT |
| Contrato HTTP y alcance | [`openapi.json`](../services/sep12-kyc/openapi.json), [`SEP-CUMPLIMIENTO.md`](../services/sep12-kyc/SEP-CUMPLIMIENTO.md) |

## 3. Privacidad y seguridad (20 %)

| Evidencia | Dónde |
|---|---|
| Modelo de amenazas y límites | [seguridad-privacidad.md](seguridad-privacidad.md) |
| Solo la huella en cadena | `submit_kyc` y `submit_kyb` reciben `BytesN<32>` ([`submission.rs`](../contracts/identity-registry/src/submission.rs)). La huella lleva sal de 32 bytes |
| Cifrado ligado al contexto | AES-256-GCM con datos asociados de contrato, cuenta, ID, tipo y revisión. Prueba “Ciphertext tampering cannot inherit an otherwise verified ledger record” |
| Aislamiento y roles | Pruebas “isolates customer operations” y “Only the assigned verifier receives pending fields”. En cadena: `only_a_verifier_can_decide`, `a_verifier_cannot_verify_itself`, `the_verifier_must_sign`, `only_the_owner_can_submit`, `verifier_changes_need_the_admin_signature` |
| Fallos cerrados | Prueba “RPC outages, invalid replies and archived reads cannot return an approved identity” |
| Consentimiento Ley 1581 | Casilla en el portal, `consent_at` fuera de la huella ([migración 002](../services/sep12-kyc/migrations/002-consent-audit.sql)). Prueba “Habeas Data consent…” |
| Quién consultó mis datos | `GET /demo/audit`, bitácora encadenada por hash ([`audit.ts`](../services/sep12-kyc/src/audit.ts)). Prueba “Verifier reads append a hash-chained access log…” |
| Eliminar mis datos | `DELETE /customer/:account`, solo para el titular |
| Verificador de demo acotado | Solo aprueba el KYC de donante `Pending` de quien llama, con consentimiento y huella recalculada; nunca organizaciones. Cada aprobación queda en la bitácora y en Stellar como suya. Errores: código incorrecto 403, organización 403, sin consentimiento o huella distinta 409, RPC caído 503. Límites en el [modelo de amenazas](seguridad-privacidad.md#verificador-de-demo-para-jurados) |
| Navegador | CSP en [`index.html`](../examples/kyc-web/index.html) y SRI `sha384` del SDK con versión fija. JWT solo en memoria |
| Cabeceras de la API | Todas las respuestas llevan `nosniff`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store` y HSTS en HTTPS ([`app.ts`](../services/sep12-kyc/src/app.ts)). `GET /` devuelve enlaces en JSON. Prueba “Without a demo verifier the jury endpoints stay closed, and the API sends hardening headers” |
| Secretos | Job `Secret scan` (gitleaks) en [CI](../.github/workflows/ci.yml) |

## 4. Confianza entre donante y fundación (15 %)

| Evidencia | Dónde |
|---|---|
| Doble verificación en cada donación | `donate` consulta `is_verified(donante, Donor)` e `is_verified(fundación, Org)` antes de transferir ([`lib.rs`](../contracts/verified-donations/src/lib.rs), [ADR 0005](adr/0005-kyc-gated-demo-donations.md)) |
| Destinatario fijado | El constructor guarda registro, fundación y token. La fundación lo firma. La tarjeta de confianza del portal lee ese `Config` de la cadena |
| KYB recalculable | `GET /organizations/:account` publica el perfil y la preimagen de la huella solo si la fundación está `Verified` y la huella coincide. El navegador la recalcula con WebCrypto y valida el NIT con el dígito de verificación DIAN. Prueba “Public organization profile…” |
| Certificado | El portal genera un certificado imprimible de la donación con el hash de la transacción |
| Revocación efectiva | [Revocación](https://stellar.expert/explorer/testnet/tx/5e82bff801c6b8e8332c1316d9b26031ca6edeb13c550baf9655ab690c11464d) seguida del rechazo #2 simulado con saldos iguales. Pruebas `revoked_donor_cannot_transfer_to_a_verified_recipient` y `revoking_an_org_stops_new_donations` |
| Consulta pública | El portal lee `get_record` y los eventos de cualquier dirección sin wallet |

## 5. Commits y trabajo en equipo (10 %)

| Evidencia | Dónde |
|---|---|
| Historial | [Commits en main](https://github.com/santiagohb2830/soroban-contracts/commits/main), `git shortlog -sn` |
| Reparto | [Tabla de equipo](../README.md#equipo) y [entrega](entrega-stellar-apex.md) |
| Convenciones | Conventional Commits con alcance por paquete, decisiones en [ADR](adr/), [CONTRIBUTING](../CONTRIBUTING.md) |
| Calidad | [CI](../.github/workflows/ci.yml): lint, pruebas Rust, backend SEP con interoperabilidad Python, WASM y gitleaks |
