# Seguridad y privacidad: modelo de amenazas

Alcance: el portal [`examples/kyc-web`](../examples/kyc-web), el servidor SEP
[`services/sep12-kyc`](../services/sep12-kyc) con PostgreSQL y los contratos
[`identity-registry`](../contracts/identity-registry) y
[`verified-donations`](../contracts/verified-donations) en Stellar Testnet. Todo usa
datos ficticios.

## Actores

| Actor | Qué puede hacer |
|---|---|
| Donante (titular KYC) | Iniciar sesión con SEP-10, crear, leer, corregir y borrar su expediente, firmar `submit_kyc` y `donate`, ver quién leyó sus datos. |
| Fundación (titular KYB) | Lo mismo con `submit_kyb`. Su perfil KYB verificado es público. |
| Verificador | Cuenta nombrada en el registro. Lee expedientes pendientes y firma `verify`, `reject` o `revoke`. |
| Verificador de demo para jurados | Cuenta verificadora aparte cuya clave guarda el servidor. Solo firma `verify` sobre el KYC de donante pendiente de quien presenta el código de jurado con su propio JWT. Ver [la sección dedicada](#verificador-de-demo-para-jurados). |
| Administrador del registro | Nombra y retira verificadores. No decide expedientes. |
| Operador del servidor | El equipo. Controla el despliegue, las variables de entorno y la base de datos. |
| Lector público | Cualquiera. Lee el registro, los eventos y el perfil de una fundación verificada. |
| Atacante | Otro usuario autenticado, alguien en la red, alguien con una copia de la base de datos o del JWT. |

## Activos

1. Campos del expediente: nombre, documento, correo; razón social, NIT, matrícula y dirección.
2. Huella en cadena (`data_hash`) y su sal.
3. Secretos del servidor: `EXPEDIENT_DATA_KEY`, `SEP10_SIGNING_SECRET` y `JWT_SECRET`, distintos entre sí y validados al arrancar.
4. Claves del administrador y de los verificadores, incluida `DEMO_VERIFIER_SECRET` del verificador de demo.
5. Saldo del donante y destino de la donación.
6. Integridad del estado de identidad y de la bitácora de accesos.

## Amenazas y mitigaciones

| Amenaza | Mitigación | Dónde |
|---|---|---|
| Publicar datos personales en la cadena | Solo se publica un SHA-256 de 32 bytes sobre los campos, una sal aleatoria de 32 bytes, el contrato, la cuenta, el tipo y la revisión. Sin la sal no hay ataque de diccionario sobre documentos o NIT. | [`sep12.ts`](../services/sep12-kyc/src/sep12.ts), [`submission.rs`](../contracts/identity-registry/src/submission.rs) |
| Robo de la base de datos | Expediente cifrado con AES-256-GCM e IV aleatorio. La clave vive fuera de la base. | [`sep12.ts`](../services/sep12-kyc/src/sep12.ts) |
| Mover o alterar un expediente cifrado | El sobre GCM usa como datos asociados el contrato, la cuenta, el ID, el tipo y la revisión. Al descifrar se recalcula la huella y se compara con la de Stellar. Un texto cifrado manipulado no hereda una aprobación. | [`sep12.ts`](../services/sep12-kyc/src/sep12.ts), prueba “Ciphertext tampering…” |
| Suplantar a un titular | SEP-10: desafío firmado por el servidor, secuencia 0, 5 minutos de validez, firmas que alcanzan el umbral medio de Horizon (incluida la multifirma). | [`sep10.ts`](../services/sep12-kyc/src/sep10.ts) |
| Reutilizar un desafío | Consumo atómico en PostgreSQL antes de emitir el JWT. Peticiones simultáneas con el mismo desafío obtienen un solo token. | [`store.ts`](../services/sep12-kyc/src/store.ts), prueba “only issues one token…” |
| Robo del JWT | Vence a los 15 minutos, tiene emisor, audiencia y sujeto, y el portal lo guarda solo en memoria. No se usa `localStorage` para el token. | [`sep10.ts`](../services/sep12-kyc/src/sep10.ts), [`api.js`](../examples/kyc-web/api.js) |
| Leer el expediente de otro | Las consultas se filtran por la cuenta del JWT. Un ID ajeno devuelve 404 y un borrado ajeno, 401. | Pruebas SEP-12 de aislamiento |
| Verificador que lee de más | Solo recibe expedientes **pendientes**. Su rol se comprueba en el contrato en cada lectura: al retirarlo, su sesión vigente recibe 403. Cada lectura se anota antes de entregar los datos. Si la anotación falla, no hay datos. | [`audit.ts`](../services/sep12-kyc/src/audit.ts) |
| Ocultar o reescribir lecturas | La bitácora es de solo inserción y cada entrada incluye el hash de la anterior (`sha256(prevHash + {account, at, contractId, verifier})`). El titular ve sus entradas y el resultado `chainValid` en `GET /demo/audit`. | [`audit.ts`](../services/sep12-kyc/src/audit.ts), [migración 002](../services/sep12-kyc/migrations/002-consent-audit.sql) |
| Verificador que se aprueba a sí mismo | El contrato devuelve `SelfVerification` y el servidor rechaza la autorrevisión. | [`verification.rs`](../contracts/identity-registry/src/verification.rs) |
| Tomar el control del registro | El administrador se fija en el constructor y debe firmarlo. No hay `init` que alguien pueda adelantar. | [ADR 0004](adr/0004-atomic-identity-registry-admin.md) |
| Enviar la donación a otra cuenta | Registro, fundación y token quedan fijados en el constructor de `verified-donations`, que firma la fundación. El portal lee esa configuración en cadena y la muestra. | [ADR 0005](adr/0005-kyc-gated-demo-donations.md) |
| Fundación falsa | El perfil KYB público solo se sirve si el registro dice `Verified` y la huella se recalcula. El navegador vuelve a calcularla con WebCrypto y valida el dígito de verificación DIAN del NIT. | `GET /organizations/:account` |
| Donar a quien perdió la verificación | `donate` consulta `is_verified` del donante y de la fundación en la misma invocación. Tras una revocación falla con #2 o #3 y los saldos no cambian. | [`lib.rs`](../contracts/verified-donations/src/lib.rs) |
| RPC caído o respuesta falsa | Errores, respuestas inválidas o entradas archivadas devuelven 503. Nunca se usa una aprobación previa en caché. | [`stellar-registry.ts`](../services/sep12-kyc/src/stellar-registry.ts) |
| Script externo comprometido | CSP restrictiva en el portal y SRI (`sha384`) con versión fija en el SDK de Stellar. Todas las respuestas de la API llevan `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store` y, en HTTPS, `Strict-Transport-Security`. | [`index.html`](../examples/kyc-web/index.html), [`app.ts`](../services/sep12-kyc/src/app.ts) |
| Secretos en Git | Job de gitleaks en CI sobre todo el historial. `.env` y `.data` están en `.gitignore`. | [`ci.yml`](../.github/workflows/ci.yml) |

## Verificador de demo para jurados

Para que un jurado complete el recorrido solo, el servidor puede firmar `verify` con una cuenta verificadora propia: [`GDTGHLVGLFZ4NU4MP3CXDB7RS65IFELDUF65HIZOZBV7PYTKEDE3DZMO`](https://stellar.expert/explorer/testnet/account/GDTGHLVGLFZ4NU4MP3CXDB7RS65IFELDUF65HIZOZBV7PYTKEDE3DZMO). El administrador del registro la nombró con `add_verifier` ([tx](https://stellar.expert/explorer/testnet/tx/8f272be4b9b005a4eb7c85239098f55e44fe1a31d8eb5dd19a867a89a6cb1577)). El código de jurado `JURADO-LEGACY-2026` es público a propósito y está en el README.

`POST /demo/jury/approve` ([`jury.ts`](../services/sep12-kyc/src/jury.ts)) exige el JWT SEP-10 del titular y el código, y solo actúa sobre la cuenta de ese JWT. Antes de firmar comprueba que:

1. El expediente guardado es de donante. Una organización recibe 403.
2. El consentimiento de la Ley 1581 está registrado.
3. El registro en Stellar es de esa cuenta, está `Pending` y su huella coincide con la del expediente.
4. El expediente cifrado se descifra y su huella recalculada es la de la cadena.

5. El expediente no coincide con las listas restrictivas (sanciones y PEP).

Si falla 2, 3, 4 o 5, responde 409; en el caso 5, con el código `SCREENING_HIT`. Un código incorrecto da 403 y un fallo del RPC, 503. La aprobación se anota en la bitácora encadenada por hash antes de firmar; si no se puede anotar, no se firma. El titular la ve en “Quién consultó mis datos” y el portal muestra al verificador como “(verificador de demo para jurados)”.

Límites y decisiones:

- **En producción no existiría.** El administrador no la nombraría, o la retiraría con `remove_verifier`. Solo existe para que los jurados terminen el flujo en Testnet con datos sintéticos.
- **Solo donantes.** Nunca aprueba organizaciones, así que la confianza en el KYB de la fundación no depende de ella. Las organizaciones las revisa el verificador del equipo.
- **El contrato de donaciones acepta a cualquier verificador nombrado.** Un donante aprobado por el verificador de demo puede donar. Es lo que buscamos en la demo.
- **El servidor guarda una clave de firma.** `DEMO_VERIFIER_SECRET` es un secreto más del operador. Si se filtra, el administrador retira la cuenta y sus aprobaciones siguen visibles en cadena como suyas.

## Listas restrictivas y dominio de la fundación

- **Filtro de sanciones y PEP.** [`screening.ts`](../services/sep12-kyc/src/screening.ts) compara el nombre y el documento del expediente, sin tildes, mayúsculas ni signos, contra listas **ficticias** al estilo ONU / OFAC SDN y PEP del Decreto 830 de 2021 ([`watchlist.json`](../services/sep12-kyc/fixtures/watchlist.json)). El verificador ve el resultado junto al expediente. Una posible coincidencia nunca se aprueba de forma automática: decide una persona. El perfil público de una fundación dice si está limpia, sin publicar las listas ni las coincidencias.
- **Dominio de la fundación (SEP-1).** La cuenta que recibe las donaciones declara `home_domain`, y ese dominio publica la cuenta en `ACCOUNTS` de su `stellar.toml`. El portal comprueba los dos lados desde el navegador. Así, para suplantar a la fundación haría falta controlar a la vez su cuenta de Stellar y su sitio web.

## Derechos del titular (Ley 1581 de 2012)

- **Consentimiento.** El portal muestra una casilla de autorización de tratamiento. Al enviarla, el servidor guarda `consent_at` fuera del expediente cifrado y fuera de la huella, así que no cambia el hash ya registrado.
- **Acceso.** El titular lee su expediente y su bitácora de accesos.
- **Supresión.** “Eliminar mis datos” llama a `DELETE /customer/:account`. Se borra el expediente cifrado. La huella y los eventos en cadena permanecen, porque la cadena no se puede editar, pero sin la sal y los campos no revelan nada. Para retirar la aprobación hace falta además una revocación en cadena.

## Límites conocidos

Los publicamos para que nadie tenga que descubrirlos en el código.

- **Una sola clave de datos, sin rotación.** `EXPEDIENT_DATA_KEY` cifra todos los expedientes. No hay KMS, cifrado por titular ni rotación. Si se filtra, se exponen todos los expedientes.
- **El operador puede descifrar.** Quien controla el servidor y sus variables de entorno puede leer los expedientes. La bitácora registra las lecturas hechas por la API, no un acceso directo del operador a la base.
- **Solo datos sintéticos.** El servidor acepta únicamente las fichas publicadas en [`synthetic.json`](../services/sep12-kyc/fixtures/synthetic.json). No hay comprobación documental ni biometría, y las listas restrictivas son ficticias: en producción se consulta un proveedor de SARLAFT. Ver el [camino a producción](camino-a-produccion.md).
- **Solo Testnet.** Testnet se reinicia periódicamente y sus cuentas no tienen valor. No hay auditoría independiente de los contratos.
- **Plan gratuito de Render.** El backend se duerme tras 15 minutos sin tráfico y tarda hasta un minuto en despertar. PostgreSQL Free expira a los 30 días. Hasta el 13 de diciembre de 2026, un monitor externo (UptimeRobot) visita la API cada 5 minutos. El workflow `keep-warm.yml` es solo un respaldo, porque GitHub no ejecuta workflows programados en un fork hasta que el propietario los activa.
- **Verificador centralizado.** Un único administrador nombra a los verificadores. No hay quórum, timelock ni rotación del administrador. La decisión no queda ligada a una revisión concreta del expediente, así que el servidor vuelve a leer el registro antes y después de cada decisión.
- **Cuenta temporal del modo “Probar sin wallet”.** La clave se genera en el navegador, se guarda en `localStorage` de ese navegador (sobrevive al cierre de la pestaña; “Olvidar cuenta” la borra) y nunca se envía ni se muestra. No tiene la protección de una wallet: un script que corra en el origen del portal podría leerla. Solo sirve para la demo.
- **La huella es pública y estable.** Quien obtenga los campos **y** la sal de un expediente puede confirmar que corresponden a esa cuenta. La sal nunca sale del sobre cifrado, salvo en el perfil público de una fundación verificada, donde la publicamos a propósito para que cualquiera recalcule el KYB.
- **Perfil SEP parcial.** No hay cuentas `M`, memos, `client_domain`, archivos, callbacks ni SEP-45. Ver la [matriz SEP](../services/sep12-kyc/SEP-CUMPLIMIENTO.md).
