# Entrega de grupo_sueter en Stellar Apex

## Datos de la inscripción

- **Evento** Legacy Ledger 2026.
- **Bounty** KYC/KYB.
- **Proyecto** Truway · Portal de identidad KYC/KYB para donaciones verificadas.
- **Repositorio** [santiagohb2830/soroban-contracts](https://github.com/santiagohb2830/soroban-contracts).
- **Versión desplegada en Render** [643fba9](https://github.com/santiagohb2830/soroban-contracts/commit/643fba91a14cd07e58e5f78901f6fc2a49694e6c).
- **Demo pública** [Portal de la instancia común](https://truway-portal-testnet.onrender.com/?api=https%3A%2F%2Ftruway-sep-testnet.onrender.com&contract=CBTT5JDLWVPLRPQQWSTZU2I4AOXEWVQVDGN44RLQL7BGQIOTPJ3FPUS3&donations=CD6VQVPK7GIT3CMNZ2QEZ2KMSOSOQ4MKHSO7FOTZYTKDIXAWMP3XCPDZ&org=GBWCQYDJN2WVRNHF5OLZY47FAJVZDOWJL4GFIXTDWAEKIU77SIORLQV2). La consulta pública y la sonda HTTP pasaron. El ensayo completo con Rabet desde esta URL sigue pendiente.
- **Inscripción** Pendiente. Confirmar la lista de integrantes y el responsable que hará el envío.

## Descripción para pegar

Truway verifica donantes y fundaciones antes de permitir una donación. Rabet
firma el inicio de sesión SEP-10 y el expediente ficticio viaja por SEP-12.
El expediente se guarda cifrado en PostgreSQL y Stellar Testnet recibe una
huella, el estado de la identidad y los eventos de revisión. La tesorería
consulta ambos estados antes de transferir XLM. Probamos que el donante puede
transferir tras la aprobación de las dos partes y que una revocación bloquea
nuevos intentos sin cambiar los saldos. El jurado puede comprobar los estados,
los eventos y la transferencia con sus enlaces públicos. Un cliente Python
independiente prueba el descubrimiento SEP-1, la autenticación multifirma y la
creación y consulta de expedientes.

## Aportes verificables en main

| Autor que figura en Git | Aporte para la demo | Evidencia |
|---|---|---|
| Andres | Portal de identidad, integración con Rabet y consola inicial del verificador | [Selector de wallet](https://github.com/santiagohb2830/soroban-contracts/commit/3fb4bfa) · [Consola](https://github.com/santiagohb2830/soroban-contracts/commit/68019d6) |
| Santiago Hernandez | Integración del portal con SEP, recuperación del expediente, revisión, donación y consulta pública de eventos | [SEP-10 con Rabet](https://github.com/santiagohb2830/soroban-contracts/commit/bd71fae) · [Donación](https://github.com/santiagohb2830/soroban-contracts/commit/25ed0fc) · [Consulta pública](https://github.com/santiagohb2830/soroban-contracts/commit/efa21d0) |
| DresssOrtiz | Backend SEP, interoperabilidad Python, pruebas de permisos y RPC, tesorería y evidencias | [Backend](https://github.com/santiagohb2830/soroban-contracts/commit/c2d0422) · [Multifirma](https://github.com/santiagohb2830/soroban-contracts/commit/9ddc027) · [Donaciones verificadas](https://github.com/santiagohb2830/soroban-contracts/commit/3f8a2f2) |

El historial también muestra contribuciones anteriores de Emanuel y Jairo a
documentación e infraestructura de Truway. El responsable de la entrega debe
confirmar quiénes integran el equipo inscrito y revisar cualquier aporte que
todavía esté en otra rama.

## Guion

1. Abrir el portal desde otro computador, en Testnet. Mostrar la red y el
   registro configurado. El donante inicia sesión con Rabet y envía su expediente.
2. El verificador abre el panel con su wallet. Se ve el rechazo antes de la
   verificación y se aprueba el expediente. La evidencia muestra cómo se
   aprobaron ambas identidades de la instancia común.
3. Confirmar una donación y abrir su comprobante. Revocar al donante y comprobar
   que un nuevo intento falla y ambos saldos se mantienen.
4. Abrir la consulta pública sin wallet. Si hace falta demostrar SEP fuera del
   portal, usar la prueba Python y mostrar su transacción de configuración
   multifirma.

[Configuración y evidencia de la instancia](deploy-unified-demo.md) ·
[Guía de demo y prueba de clon limpio](demo-competitiva-testnet.md) ·
[Prueba multifirma Python](https://github.com/santiagohb2830/soroban-contracts/blob/6732910/services/sep12-kyc/evidence/testnet-python-interop.json) ·
[CI de la versión revisada](https://github.com/santiagohb2830/soroban-contracts/actions/runs/47612864837)
