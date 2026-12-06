# Integración SEP-10 / SEP-12 para Andrés

Este documento describe cómo conectar el portal institucional al backend aislado.
El OpenAPI de referencia está en [openapi.json](openapi.json) y las
instrucciones de arranque están en [README.md](README.md).

## Variables del portal

| Variable | Uso |
|---|---|
| `KYC_API_ORIGIN` | Origen de la API. En local, `http://127.0.0.1:8787`. En la demo publicada, el origen HTTPS que se configure. |
| Red Stellar | Testnet. El desafío debe anunciar la passphrase de testnet y el envío Soroban usa la misma red. |
| ID del contrato | El `contractId` de la respuesta de compromiso debe coincidir con el contrato activo del portal antes de firmar. |

Cuando el portal esté en otro origen, incluirlo en `CORS_ORIGINS` en el backend. En producción
reemplazar los ejemplos locales por los orígenes HTTPS aprobados.

## Recorrido del titular

1. **Conectar cuenta.** `rabet.connect()` devuelve `publicKey`. Si cambia, borrar de memoria el
   token, el ID del expediente y el estado de la cuenta anterior.
2. **Autenticar.** Leer el TOML para conocer `SIGNING_KEY` y `WEB_AUTH_ENDPOINT`. Pedir
   `GET /auth?account=<publicKey>`. Con el SDK de Stellar validar la red, la firma del servidor,
   el dominio, las operaciones del desafío y la cuenta del cliente. Pedir
   `rabet.sign(transaction, "testnet")` y devolver `{ "transaction": "<XDR firmado>" }` por
   `POST /auth`. El desafío de autenticación vuelve a la API por HTTP.
3. **Consultar requisitos.** Con `Authorization: Bearer <token>`, pedir
   `GET /customer?type=donor` o `GET /customer?type=organization`. Mantener el token en
   memoria. Un `401` requiere una sesión nueva. Si la persona cancela la firma, conservar la
   sesión sin autenticar.
4. **Crear o corregir el expediente.** Enviar `PUT /customer` con `type` y los campos SEP-9 de
   [la fixture del tipo elegido](fixtures/synthetic.json). Para editar, mandar además el `id`
   recibido. El backend responde `202 { "id": "…" }`. Para la demo, ofrecer ambas fixtures
   como datos prellenados.
5. **Pedir la huella para firmar.** Consultar `GET /demo/customer/commitment?id=<id>`.
   Confirmar `account`, `type`, `contractId`, `hashVersion` y `revision`. Convertir
   `dataHash` de hex a 32 bytes para llamar a `submit_kyc` o `submit_kyb`. Esta es
   una transacción Soroban separada que sí se firma y se envía a Stellar.
6. **Consultar el resultado.** Tras la confirmación en testnet, pedir nuevamente
   `GET /customer?id=<id>` y el compromiso. Mostrar la decisión con ambos datos.

## Estados en la interfaz

| Resultado | Texto sugerido |
|---|---|
| `NEEDS_INFO` sin registro enlazado | Completa el expediente. |
| `PROCESSING` y `linked: false` | Expediente guardado. Falta confirmar el registro en Stellar. |
| `PROCESSING`, `linked: true` y `chainStatus: Pending` | Solicitud pendiente de verificación. |
| `ACCEPTED` y `chainStatus: Verified` | Identidad verificada. |
| `REJECTED` y `chainStatus: Revoked` o `Rejected` | Revocada o rechazada (`message` lo indica). Corrige el expediente y vuelve a enviarlo con `PUT /customer`. |
| `409` o huella distinta para un registro activo | La revisión o el contrato no coincide. Recarga antes de pedir una firma. |
| `503` | No pudimos comprobar Stellar. Reintenta sin inferir que la solicitud está verificada. |

La consulta pública del portal puede seguir leyendo Stellar. Los campos privados se leen
siempre por la API autenticada. Si el portal muestra una transacción concreta, el enlace debe
usar su hash confirmado por RPC.

## Recorrido del verificador

1. Conectar la wallet verificadora e iniciar **su propia** sesión SEP-10.
2. Consultar `GET /demo/reviews/{account}` con su JWT. El backend comprueba que siga
   autorizado en Stellar y que la revisión coincida con una solicitud pendiente.
3. Antes de pedir la firma, refrescar la revisión. El verificador firma `verify` o `reject`
   en el contrato del compromiso. Para revocar un registro ya verificado, usar el flujo
   Soroban existente y volver a consultar el estado después de confirmar la transacción.
4. Ocultar el expediente al cerrar sesión o cambiar de cuenta. Si una revisión deja de
   coincidir, solicitar otra consulta antes de firmar. El contrato existente autoriza las
   decisiones por cuenta verificadora y no recibe un ID de revisión como argumento.

## Ensayo rápido

- **Login real con Rabet:** la [sonda local](http://127.0.0.1:8787/probe/) ya mostró a
  DresssOrtiz «SEP-10 confirmado con Rabet. El JWT dio acceso a SEP-12: NEEDS_INFO».
- **Prueba de integración:** `scripts/testnet-e2e.ts` usa el SDK oficial para firmar con
  cuentas temporales y recorre SEP-12 → huella → aprobación → revocación en Testnet.
  Su salida distingue esa firma automatizada de la prueba de la extensión.
- El [registro de evidencia de Testnet](evidence/README.md) reúne los resultados y los enlaces a
  las transacciones. La instancia del ensayo es desechable y sus llaves no se conservaron.
