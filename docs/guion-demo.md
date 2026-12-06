# Guion del video de demo (3 minutos)

## Antes de grabar

- Abre `https://truway-kyc-api.onrender.com/.well-known/stellar.toml` 2 minutos antes, para que el backend esté despierto. Abre después el portal y comprueba que el aviso de arranque desapareció.
- **Ventana A (donante):** perfil de navegador limpio en `https://truway-kyc-portal.onrender.com`. Aquí se usa “Probar sin wallet”.
- **Ventana B (verificador):** perfil con Rabet en Testnet y la cuenta `GCY6QT7HKTSY6RDHS5Y3FOQL5IFTSBPZAWBPM3FTLLD2V3C2Y3KVOT2B` seleccionada, en `https://truway-kyc-portal.onrender.com`.
- Pestaña con Stellar Expert abierta en el contrato `CACGUSMGPL6K3AI6VH5HA7B7YA4RIAHKMGR5RLJB6IO3ZHU23DZEB4TW`.
- Zoom del navegador al 125 %, notificaciones apagadas y grabación a 1080p.

## Escenas

| Tiempo | Pantalla y clics | Qué decir |
|---|---|---|
| 0:00–0:12 | Ventana A. Escribe `https://truway-kyc-portal.onrender.com` en la barra y abre la URL corta. Se ve el aviso “despertando el servidor” o el portal ya listo. | “¿Cómo sabe una fundación quién le dona, y cómo sabe un donante que la fundación es real? Esto es Truway KYC/KYB, en Stellar Testnet, con datos ficticios. Basta con la URL corta.” |
| 0:12–0:30 | Pulsa **Probar sin wallet**. Se ve la cuenta fondeada y “Sesión SEP-10 iniciada”. Señala el botón **Conectar Rabet**. | “Sin instalar nada, el navegador crea una cuenta temporal de Testnet. El servidor emite un desafío SEP-10, la cuenta lo firma y recibimos un JWT que vive solo en memoria. Con Rabet es igual, pero firmas tú en la wallet.” |
| 0:30–0:52 | Elige **Donante (KYC)**, una ficha sintética, marca la casilla de **Ley 1581** y envía. Se ve `PROCESSING` y la huella de 32 bytes. | “El expediente viaja por SEP-12 con los campos de SEP-9. El servidor lo cifra con AES-256-GCM, ligado a esta cuenta y a este contrato, y guarda la fecha del consentimiento. A la cadena solo va esta huella con sal.” |
| 0:52–1:05 | Pulsa **Firmar y enviar**. Abre el enlace de `submit_kyc` en Stellar Expert. En el paso 5, con el estado `Pending`, pulsa **Donar**. Se ve el rechazo `DonorNotVerified` y los saldos sin cambio. | “Firmo `submit_kyc`: este es el hash en Stellar Expert. Si intento donar antes de la aprobación, el contrato lo rechaza y no se mueve un stroop.” |
| 1:05–1:25 | Ventana B. **Panel del verificador**, inicio de sesión con Rabet, pega la dirección del donante y abre el expediente pendiente. Pulsa **Verificar** y confirma en Rabet. | “El verificador entra con su propia sesión SEP-10. Solo ve expedientes pendientes, y cada lectura queda anotada. Aprueba con Rabet. El contrato comprueba su rol y le impide aprobarse a sí mismo.” |
| 1:25–1:32 | Ventana A. Actualiza el estado: `ACCEPTED` en SEP-12 y `Verified` en el contrato. | “El servidor concilia con la cadena: `ACCEPTED` solo si el registro está `Verified` y la huella coincide.” |
| 1:32–1:55 | Abre la **tarjeta de confianza de la fundación**. Señala “Huella recalculada en tu navegador = huella en el contrato”, el NIT con dígito DIAN válido y “Receptor fijado en el contrato”. | “Ahora, la otra mitad. El KYB de una fundación es público. El navegador descarga su perfil, recalcula la huella y la compara con la del registro. El destinatario se lee de la configuración on-chain del contrato de donaciones. Nadie puede cambiarlo.” |
| 1:55–2:10 | Dona 1 XLM. Se ve el hash de la transacción. Pulsa **Certificado** y muestra la vista de impresión. | “Con KYC y KYB verificados, la donación pasa directo a la fundación. Este es el certificado imprimible, con el hash para comprobarlo.” |
| 2:10–2:28 | Ventana B: **Revocar** al donante y confirma en Rabet. Ventana A: intenta donar otra vez. Rechazo #2, saldos iguales. | “Si el verificador revoca, la siguiente donación falla en el contrato. Los saldos no cambian. La confianza se comprueba en cada donación, no una sola vez.” |
| 2:28–2:38 | En otra pestaña sin wallet, abre **Consulta pública** y pega la dirección del donante. Se ven `Revoked` y los eventos con enlaces. | “Cualquiera puede consultar el estado y los eventos sin wallet y sin ver un solo dato personal.” |
| 2:38–2:48 | Ventana A: **Quién consultó mis datos**. Se ve la lectura del verificador, su hora y “cadena válida”. | “El titular ve quién leyó su expediente y cuándo. La bitácora está encadenada por hash: no se puede borrar una lectura sin que se note.” |
| 2:48–2:55 | Pulsa **Eliminar mis datos** y confirma. El estado vuelve a `NEEDS_INFO`. | “Y puede borrar su expediente con SEP-12 `DELETE`. En la cadena solo queda una huella que sin los datos no revela nada.” |
| 2:55–3:00 | Placa final con la tabla de abajo y la URL del repositorio. | “Todo el código, las pruebas y las transacciones están en el README.” |

### Escena alternativa: autoaprobación del jurado (15 segundos)

Puede reemplazar la escena 1:05–1:25 si no hay una segunda ventana con Rabet, o grabarse aparte. La revocación de 2:10–2:28 sigue necesitando la ventana B.

| Tiempo | Pantalla y clics | Qué decir |
|---|---|---|
| 0:00–0:15 | Ventana A, paso 5, con el estado `Pending`. En la tarjeta de estado, bajo **¿Eres jurado?**, escribe `JURADO-LEGACY-2026` en el campo del código y pulsa **Aprobar con el verificador de demo**. Se ven `Verified`, `ACCEPTED` y “Verificador autorizado: GDTGHL… (verificador de demo para jurados)”. | “Un jurado no tiene que esperar a nadie. Con el código público, un verificador de demo nombrado por el administrador comprueba que el expediente cifrado coincide con la huella en Stellar y firma la aprobación con su propia cuenta. Solo aprueba donantes: las fundaciones las revisa el equipo.” |

## Placa final

| Criterio | Lo que se vio |
|---|---|
| Demo en vivo (30 %) | URL corta, sin wallet y con Rabet, envío, aprobación (con Rabet o con el código de jurado), donación, revocación y rechazo en Testnet |
| SEP-12 y SEP-10 (25 %) | Desafío SEP-10 firmado, JWT en memoria, `PUT`, `GET` y `DELETE /customer`, estados conciliados con la cadena |
| Privacidad y seguridad (20 %) | Cifrado ligado al contexto, solo huella en cadena, consentimiento, bitácora encadenada, borrado, roles en el contrato |
| Confianza donante ↔ fundación (15 %) | Huella KYB recalculada en el navegador, receptor fijado en el contrato, certificado, revocación efectiva |
| Commits y equipo (10 %) | Historial en GitHub, CI en verde, tres integrantes con aportes separados |

`github.com/santiagohb2830/soroban-contracts`
