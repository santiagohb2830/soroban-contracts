# Evidencia SEP-10 / SEP-12

## Firma real con Rabet

DresssOrtiz confirmó con una wallet fondeada en Stellar Testnet que pudo conectar Rabet, firmar
el desafío SEP-10 y usar el JWT emitido para consultar el endpoint autenticado SEP-12.
La sonda mostró:

> SEP-10 confirmado con Rabet. El JWT dio acceso a SEP-12: NEEDS_INFO

El desafío se devolvió por HTTP. Esta comprobación no necesitó enviar una transacción Stellar.
La sonda no conserva el JWT ni el sobre firmado.

## Prueba integral en Stellar Testnet

El ensayo automatizado usó el SDK oficial para firmar con cuatro cuentas temporales fondeadas
con Friendbot. Se desplegó un contrato aislado a partir del mismo WASM configurado para la
demo, previa comprobación de su SHA-256. El servicio de prueba consultó firmantes de Horizon
y leyó estados y eventos desde Soroban RPC.

- Contrato del ensayo: [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CC2X6EHFLPSWCQDFRA54U7RRFWMHYPSDDVOAUFV3CK5ES6FGG4JEI4X3)
- Evidencia pública legible por herramientas: [testnet-sep-e2e.json](testnet-sep-e2e.json)
- Alcance: creación idempotente, huella exacta, revisión autorizada, consulta, revocación y
  aislamiento entre expedientes. Las llaves temporales y los JWT no se incluyen en la evidencia.

| Perfil | Huella registrada | Aprobación | Revocación |
|---|---|---|---|
| Donante (KYC) | [submit_kyc](https://stellar.expert/explorer/testnet/tx/f79892c3961e8492b070961fb087e85b584f35e9554d2ba3b4a9624be978f4ab) | [verify](https://stellar.expert/explorer/testnet/tx/f8ea9b6301003de90dec7073f1e5017dd5717c1781db380f3357c26269e4385b) | [revoke](https://stellar.expert/explorer/testnet/tx/ab57e2dde5bd2d1905c55e9c446e79c14d55013d8f1d778fcdfb13483aa3b518) |
| Organización (KYB) | [submit_kyb](https://stellar.expert/explorer/testnet/tx/12c1813e8551e219c0e6900a07efd97836c6ec3a933e88929b4073e91054506a) | [verify](https://stellar.expert/explorer/testnet/tx/073309e6bb9988cb5d926163ac4d7fb7f894679f625fa6ac0a011a0b217575c7) | [revoke](https://stellar.expert/explorer/testnet/tx/3a9d8033d800c3c470f34789115202398353b3613cb0956babc8ce2a714fd38f) |

En ambos casos, el expediente empezó en `NEEDS_INFO`, quedó `PROCESSING` con la huella
pendiente en Stellar, pasó a `ACCEPTED` tras la aprobación y volvió a `NEEDS_INFO` tras
la revocación. La consulta pública `is_verified` devolvió `false → true → false` para
el tipo correcto y `false` para el tipo incorrecto. El token de cada titular obtuvo `404`
al consultar el expediente de la otra cuenta.

Soroban RPC devolvió `verifier_added` y, para cada cuenta, `identity_submitted`,
`identity_verified` e `identity_revoked`. El ensayo comprobó sus transacciones,
direcciones, tipos y el contenido correspondiente de huella o verificador.
`identity_rejected` y `verifier_removed` quedan fuera de este recorrido de testnet.

## Ensayo competitivo

- [Constructor atómico y SEP sobre el nuevo WASM](testnet-atomic-registry.json).
- [Donación condicionada y saldos en Testnet](testnet-verified-donations.json).

Los comandos y comprobaciones están en la [guía de demo](../../../docs/demo-competitiva-testnet.md).
