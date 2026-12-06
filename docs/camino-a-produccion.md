# Camino a producción con Truway

La demo corre en Stellar Testnet con datos ficticios. Este documento separa lo que ya funciona como en producción de lo que falta, y dice qué pieza se cambia en cada caso. La idea es que integrar con Truway sea cambiar proveedores y configuración, no reescribir el flujo.

## Lo que ya es real

| Pieza | Estado | Dónde |
|---|---|---|
| Contratos Soroban `identity-registry` y `verified-donations` | Desplegados, con pruebas unitarias y de integración. El dinero solo se mueve si donante y fundación están verificados en la misma invocación | [`contracts/`](../contracts) |
| SEP-10 | Desafío de un solo uso, umbral medio con multifirma y JWT con vencimiento. Lo prueba un cliente Python independiente | [`sep10.ts`](../services/sep12-kyc/src/sep10.ts), [`sep-interop.py`](../services/sep12-kyc/scripts/sep-interop.py) |
| SEP-12 | `GET`, `PUT` y `DELETE /customer`, estados conciliados con la cadena y `provided_fields` | [`sep12.ts`](../services/sep12-kyc/src/sep12.ts) |
| Privacidad | Cifrado AES-256-GCM ligado al contexto. En cadena solo queda una huella con sal. Bitácora de lecturas encadenada por hash. Consentimiento de la Ley 1581 y borrado | [modelo de amenazas](seguridad-privacidad.md) |
| Identidad de la fundación | KYB verificado en cadena, huella recalculada en el navegador, NIT con dígito DIAN y dominio propio enlazado con SEP-1 (`home_domain` ↔ `ACCOUNTS`) | [`app.js`](../examples/kyc-web/app.js), [sitio de la fundación](../examples/fundacion-demo) |
| Listas restrictivas | El filtro corre en cada revisión. Una posible coincidencia nunca se aprueba sola: decide una persona | [`screening.ts`](../services/sep12-kyc/src/screening.ts) |

## Lo que cambia para producción

| # | Hoy (demo) | En producción | Qué se toca |
|---|---|---|---|
| 1 | Solo se aceptan fichas sintéticas publicadas | Datos reales del titular, más documento y prueba de vida. Truway o un proveedor de KYC valida y responde por SEP-12 (`status` y callbacks) | Quitar la comprobación de `fixtures/synthetic.json` en `sep12.ts` y agregar los campos SEP-9 de archivos (`photo_id_front`, etc.) |
| 2 | Listas ficticias en `fixtures/watchlist.json` | Proveedor SARLAFT con listas ONU, OFAC SDN y PEP según el Decreto 830 de 2021, y nueva consulta periódica | Cambiar la implementación de `screen()`. Su interfaz (campos en la entrada, coincidencias en la salida) no cambia |
| 3 | Verificador de demo con código público para jurados | No existe. Se apaga quitando `DEMO_VERIFIER_SECRET` y `DEMO_JURY_CODE` del entorno, y el administrador lo retira del registro | Configuración, más un `remove_verifier` en cadena |
| 4 | Claves de verificador y administrador en archivos cifrados con DPAPI | Claves en HSM o KMS. Administrador con multifirma (umbral en la cuenta de Stellar) | Operación; los contratos ya validan la firma por `require_auth` |
| 5 | `EXPEDIENT_DATA_KEY` como variable de entorno | Clave en KMS con rotación. El ID de clave se guarda junto a cada sobre | `sep12.ts` (sobre cifrado) y `store.ts` |
| 6 | Plan gratuito de Render, que se duerme al no usarse | Plan pagado, PostgreSQL con copias de seguridad, monitoreo y límites de uso por cuenta además de por IP | Infraestructura |
| 7 | Testnet y XLM de prueba | Mainnet, con USDC o el activo que defina Truway, tras una auditoría de los contratos | Redespliegue. El contrato de donaciones ya recibe el token por constructor |
| 8 | Dominio de la fundación en `onrender.com` | Dominio propio de la fundación con HTTPS, y KYB contra RUES (Cámara de Comercio) y RUT de la DIAN | Datos del KYB y `home_domain` de la cuenta |
| 9 | Constancia de donación informativa | Certificado de donación según los artículos 125-2 y 125-3 del Estatuto Tributario, firmado por revisor fiscal o contador de la fundación | La fundación lo emite. El hash de la transacción sirve de soporte |
| 10 | Base de datos de la demo | Registro de la base de datos ante la SIC (RNBD), política de tratamiento publicada y plazos de conservación | Cumplimiento legal |

## Orden sugerido

1. Apagar el verificador de demo (punto 3) y conectar el proveedor de KYC de Truway (punto 1). El flujo SEP-12 ya está listo para recibir sus estados.
2. Conectar el proveedor de listas (punto 2).
3. Mover las claves a KMS y poner multifirma (puntos 4 y 5).
4. Auditar los contratos y desplegar en Mainnet (punto 7).
