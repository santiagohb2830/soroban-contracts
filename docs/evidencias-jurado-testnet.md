# Evidencias públicas para el jurado

Los dos ensayos usaron expedientes ficticios y contratos aislados en Stellar Testnet. Los enlaces de transacciones abren el JSON de Horizon sin iniciar sesión. Para ver una transacción en Stellar Expert, pega su hash en el [explorador de Testnet](https://stellar.expert/explorer/testnet).

## Expedientes KYC y KYB

El contrato del registro es CBNAXS6DSRZVFFOC67O4JNGHT6PWJ5IRWHS2EXYV732FLCKTIU5FZEPF

| Identidad | Dirección pública | Pendiente | Aprobada | Revocada |
|---|---|---|---|---|
| Donante (KYC) | GDEQ7TMZGREC2ZRBLSURO7SZKGS374XSSHDB4O5QFEQIUSXIH3KVJSY2 | [Envío](https://horizon-testnet.stellar.org/transactions/bcf4008fb2fc0c943853355a2d41daffdb87b93f5712ec98cd04db4e972a6242) | [Aprobación](https://horizon-testnet.stellar.org/transactions/c2b2ad45071329dc24f18ee3293a0004f8dd564dede66a36b0cf5ef34c154544) | [Revocación](https://horizon-testnet.stellar.org/transactions/9acda26836f6e6386bcb32db39818e4ad8ee5b579f2ac5033d0718f1e355d499) |
| Organización (KYB) | GCE3HAKX6HRWAUAWE32MZMFZ5UKF46PM2H4K3XV7O7DHTN2YXLKXOPGS | [Envío](https://horizon-testnet.stellar.org/transactions/bc0fc5a56c05999f3112810bcb5482abe36e21e870495a9d8e4aebe3bbd69104) | [Aprobación](https://horizon-testnet.stellar.org/transactions/99580ff0782db8f0edc5f37dbde481c52d9180865b446778917e50a4bc439d61) | [Revocación](https://horizon-testnet.stellar.org/transactions/2e0299ce789c0293316bf8462f215700e213e7cc8dae3c29ad99958c69a6ccd1) |

En Horizon comprueba que successful sea true y abre _links.operations.href para ver la operación. La aprobación y la revocación son hechos históricos. Para saber si una identidad sigue aprobada, consulta el registro. La consulta pública devolvió Revoked para las dos identidades, con última actualización en los ledgers 6080494 (donante) y 6080497 (organización).

### Estado actual sin wallet

Simula get_record con Stellar CLI. La dirección de origen es una cuenta pública existente de Testnet y sirve para construir la simulación. El comando no firma ni envía una transacción. Cambia la dirección de --addr para consultar la otra identidad.

```bash
stellar contract invoke --network testnet --send=no \
  --source-account GAI4LO4ZFLZDJJ3ZDEJWMNLKZDPNHSTQMI4HFUYPS6NAYPJAUTS7W7GJ \
  --id CBNAXS6DSRZVFFOC67O4JNGHT6PWJ5IRWHS2EXYV732FLCKTIU5FZEPF \
  -- get_record --addr GDEQ7TMZGREC2ZRBLSURO7SZKGS374XSSHDB4O5QFEQIUSXIH3KVJSY2
```

Comprueba kind, status, updated_ledger y verifier. Si el contrato o el registro ya no está disponible en Testnet, recurre a las pruebas históricas y repite el ensayo para obtener una instancia vigente. [Evidencia del registro](../services/sep12-kyc/evidence/testnet-atomic-registry.json)

## Donación condicionada

Este segundo ensayo usa el registro CAGGCY7IYL4J47XSH7XIV3RFHEBFRCIEYB3O5JE5MFTOC55TCJQWOGPW y la tesorería CC5R4V57GJ3XHIOAXIMW5ZI52NSQYEJCLHGJFZSBPRHLR7UAIJCSN4G6. El activo ficticio DEMO tiene emisor GAFTYV5PNC5SSFPC6FX3WBXRH6O7Y4LAEFHPUHJ2M3O3AX3AU63PLNEX.

| Paso | Evidencia | Saldos donante / organización |
|---|---|---|
| Antes de KYC | Simulación rechazada, código 2 | 10 / 0 DEMO |
| KYC aprobado y KYB pendiente | [Aprobación KYC](https://horizon-testnet.stellar.org/transactions/292e4012967fcfeaecf570c8a24b75103673b00e7edb228b8beafddb6881c8e9) y simulación rechazada, código 3 | 10 / 0 DEMO |
| KYC y KYB aprobados | [Aprobación KYB](https://horizon-testnet.stellar.org/transactions/a480950e10f8c68099f6ad0310231d9bca35709f4c731803014644c41c801f36) y [transferencia confirmada de 2,5 DEMO](https://horizon-testnet.stellar.org/transactions/60f40615206bd31e25e784036bd527f0f109d4e02c736b906d3fab4ed98809cb) | 7,5 / 2,5 DEMO |
| KYB revocado | [Revocación KYB](https://horizon-testnet.stellar.org/transactions/6a0d3d609e85b1ef5a51bac70ac3938b5d8ac8e70178dd82928b794e82f0224b) y simulación rechazada, código 3 | 7,5 / 2,5 DEMO |

La transferencia se confirmó en el ledger 6080505. Los rechazos quedaron registrados como simulaciones en el JSON del ensayo y no tienen hash de transacción. Los saldos de la tabla corresponden al momento de cada prueba. [Evidencia de donaciones](../services/sep12-kyc/evidence/testnet-verified-donations.json)

En Horizon, abre cada cuenta, busca balances y compara tanto asset_code como asset_issuer. La consulta pública confirmó 7,5000000 DEMO para el donante y 2,5000000 DEMO para la organización. [Saldo del donante](https://horizon-testnet.stellar.org/accounts/GCUQIM5ZT4MOGQ7G6IPWRFK2T2CZTNS6BN7KKOJHN6FAWC2LF6RRFVJL) · [Saldo de la organización](https://horizon-testnet.stellar.org/accounts/GCUIZJYMCL2N2WAVCKS7XSGATJJQJE4HURMGJVU3GAKDXSCTSDZCTLZQ)

## Información que debe mostrar el portal

- En la consulta pública, red, contrato, dirección de la identidad, tipo (donante KYC u organización KYB), estado actual y ledger de la última actualización. Si la consulta falla o no hay registro, muestra ese resultado de forma explícita.
- En el historial, envío, aprobación y revocación con su fecha o ledger y enlace al hash confirmado de cada evento disponible. Actualiza el estado desde el contrato al volver a consultar.
- En la donación, importe, activo y emisor, organización receptora y resultado. Tras confirmación, muestra hash y enlace público. Si el contrato rechaza la simulación, indica si falta KYC o KYB vigente y no muestres el intento como una transferencia.
- Mantén los expedientes, datos personales, tokens de sesión y documentos en el flujo autenticado. La consulta pública utiliza los datos del registro en cadena.

## Repetición desde un clon limpio

Se repitieron ambos ensayos sobre el código de main en 67073d0. El registro nuevo confirmó los seis eventos del ciclo de KYC y KYB, además del alta del verificador. La tesorería nueva confirmó otra transferencia de 2,5 DEMO. Las tres simulaciones de rechazo devolvieron los códigos 2, 3 y 3, con los mismos saldos antes y después de cada intento.

- Ensayo SEP · [Despliegue del registro](https://horizon-testnet.stellar.org/transactions/8776602ad5c7c02c168cd3d427d36cadecb1ddc82fa0f92affdd4d84ff328e15) · [Revocación KYC](https://horizon-testnet.stellar.org/transactions/980426a749203839b5edbd94a15ff526916438d6648cf77e92e73ecfc55357f0) · [Revocación KYB](https://horizon-testnet.stellar.org/transactions/36f2a46888cc2fcde689b447e9281484b105b9a84740a852247ae8b836041ea9).
- Ensayo de donación · [Transferencia](https://horizon-testnet.stellar.org/transactions/462d87a8c9ace125f8f854ace9c0774f244198b61b7f059ec7752edbdf93e2f9) · [Revocación de la organización receptora](https://horizon-testnet.stellar.org/transactions/a207aa4027e669d99f467072d4343e5a8129b86ae05b610bfb17876ae7c038f1).
