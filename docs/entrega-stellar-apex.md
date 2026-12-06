# Entrega de grupo_sueter en Legacy Ledger (Stellar Apex)

## Datos de la inscripción

- **Evento:** Legacy Ledger 2026.
- **Bounty:** KYC/KYB de Truway.
- **Equipo:** Andres ([Andres-devp](https://github.com/Andres-devp)), Santiago Hernandez ([santiagohb2830](https://github.com/santiagohb2830)) y Andrés Ortiz ([DresssOrtiz](https://github.com/DresssOrtiz)).
- **Repositorio:** [santiagohb2830/soroban-contracts](https://github.com/santiagohb2830/soroban-contracts).
- **Demo pública:** [https://truway-kyc-portal.onrender.com](https://truway-kyc-portal.onrender.com), con backend SEP en [https://truway-kyc-api.onrender.com](https://truway-kyc-api.onrender.com/.well-known/stellar.toml).
- **Contratos en Testnet:** registro `CBYP4E4WI77LUWM6H2PQD7KIFJGBA6A7TRHSERHMYTIOVAPYNIDDXFWB` y donaciones `CACGUSMGPL6K3AI6VH5HA7B7YA4RIAHKMGR5RLJB6IO3ZHU23DZEB4TW`. La fundación receptora es `GCJ7KGW4OB6TJOBBM5GHEPHRZCVMZOTHVERI7GVNCYFK53HGGPSJL3NP`.
- **Cómo probar:** sección “Pruébalo en 3 minutos” del [README](../README.md#pruébalo-en-3-minutos). En el paso 5, el código de jurado `JURADO-LEGACY-2026` aprueba al instante el KYC de donante con el verificador de demo `GDTGHLVGLFZ4NU4MP3CXDB7RS65IFELDUF65HIZOZBV7PYTKEDE3DZMO`. Guion del video en [guion-demo.md](guion-demo.md).

## Campos del formulario

Los límites se comprobaron contando caracteres Unicode. El texto entre las líneas `text` se pega tal cual.

### Nombre (≤ 120, usa 68)

```text
Truway KYC/KYB · Donaciones entre identidades verificadas en Stellar
```

### Tagline (≤ 160, usa 152)

```text
Donantes y fundaciones se verifican con SEP-10 y SEP-12 sin exponer datos, y Soroban solo transfiere si ambos siguen verificados en el momento de donar.
```

### Descripción (≤ 4000, usa 3606)

```text
¿Cómo sabe una fundación quién le dona, y cómo sabe un donante que la fundación es real? Truway responde las dos preguntas en Stellar sin publicar datos personales.

El donante inicia sesión con SEP-10, desde su wallet Rabet o con una cuenta temporal de Testnet creada en el navegador. El desafío es de un solo uso y respeta el umbral de firmas de la cuenta, incluida la multifirma. Después entrega su expediente por SEP-12, con campos SEP-9 y el consentimiento de la Ley 1581 de 2012. El servidor cifra el expediente con AES-256-GCM, ligado al contrato, la cuenta, el tipo y la revisión, y lo guarda en PostgreSQL. A la cadena solo llega una huella SHA-256 con sal de 32 bytes, que el titular firma en el contrato Soroban identity-registry.

Un verificador nombrado por el administrador revisa el expediente pendiente y aprueba, rechaza o revoca con su propia firma. El contrato le impide decidir sobre su propio registro. El servidor concilia cada estado SEP-12 (ACCEPTED, PROCESSING, NEEDS_INFO o REJECTED, con provided_fields) con el registro en cadena, y falla cerrado si el RPC no responde.

Para que el jurado complete el recorrido sin esperar a nadie, el portal ofrece una aprobación instantánea con el código público JURADO-LEGACY-2026. La firma un verificador de demo aparte, nombrado por el administrador del registro, que solo aprueba el KYC de donante pendiente de quien lo pide, después de comprobar el consentimiento y que el expediente cifrado coincide con la huella en Stellar. Cada aprobación queda en la bitácora y en la cadena como suya. Las fundaciones (KYB) siempre las revisa el verificador del equipo.

La confianza va en los dos sentidos. El KYB de una persona jurídica es público: el portal descarga el perfil de la fundación, recalcula la huella en el navegador con WebCrypto, la compara con la del contrato y valida el NIT con su dígito de verificación DIAN. El contrato verified-donations fija en su constructor el registro, la fundación receptora y el token, y el portal muestra esa configuración leída de la cadena. En cada donación, el contrato consulta en la misma invocación que el donante tenga KYC y la fundación KYB vigentes. Si alguno falta o fue revocado, la donación se rechaza y los saldos no cambian. Si todo está en orden, los XLM van directo a la fundación y el donante puede imprimir un certificado con el hash de la transacción.

El titular conserva el control de sus datos. Ve en el portal quién consultó su expediente y cuándo, en una bitácora encadenada por hash. Además, puede borrar su expediente con SEP-12 DELETE. Cualquier persona, sin wallet, puede consultar el estado y los eventos de una dirección.

Lo que el jurado puede comprobar:
- Recorrido completo en Testnet: despliegues, alta del verificador, envíos, aprobaciones, donación, revocación y tres rechazos simulados, con enlaces a Stellar Expert.
- stellar.toml con SEP-1 y sección DOCUMENTATION, y un cliente Python independiente que descubre el servidor y prueba SEP-10 con multifirma real.
- Pruebas automatizadas del registro, de las donaciones y del servidor SEP en CI, con lint, compilación WASM y escaneo de secretos.
- Modelo de amenazas con sus límites publicados: clave de datos única sin rotación, operador que puede descifrar, solo datos sintéticos, Testnet y verificador centralizado.

Stack: contratos Soroban en Rust; servidor Node.js y TypeScript con el SDK oficial de Stellar, Express y PostgreSQL; portal estático con CSP y SRI; despliegue en Render. Partimos del estándar Proof of Spend de Truway y le añadimos la capa de identidad que le faltaba: saber quién dona y a quién.
```

### Etapa

```text
testnet
```

### Categoría

```text
Social impact
```

### Etiquetas del stack (20, cada una ≤ 30)

```text
Soroban
Stellar
SEP-1
SEP-9
SEP-10
SEP-12
Rabet
Rust
TypeScript
Node.js
PostgreSQL
KYC
KYB
AES-256-GCM
WebCrypto
Python
Render
Testnet
Habeas Data
Donations
```

### Enlaces

| Campo | Valor |
|---|---|
| githubUrl | `https://github.com/santiagohb2830/soroban-contracts` |
| websiteUrl | `https://truway-kyc-portal.onrender.com` |
| demoUrl | `https://truway-kyc-portal.onrender.com` |
| blockchainContract | `CACGUSMGPL6K3AI6VH5HA7B7YA4RIAHKMGR5RLJB6IO3ZHU23DZEB4TW` (donaciones). Si el formulario admite un segundo contrato: `CBYP4E4WI77LUWM6H2PQD7KIFJGBA6A7TRHSERHMYTIOVAPYNIDDXFWB` (registro) |

## Aportes del equipo

| Integrante | Aporte | Commits de referencia |
|---|---|---|
| Andres ([Andres-devp](https://github.com/Andres-devp)) | Portal de identidad desde el Figma del equipo, selector de wallet Rabet con fondeo automático, decisiones `verify`, `reject` y `revoke`, consultas `is_verified` y `get_record`, envíos KYC y KYB con sus pruebas, consola de demo, fundación sintética con NIT válido según la DIAN, instancia final de Testnet y despliegue en Render | [Envíos](https://github.com/santiagohb2830/soroban-contracts/commit/10c256f) · [Decisiones](https://github.com/santiagohb2830/soroban-contracts/commit/1c2a5cc) · [Portal](https://github.com/santiagohb2830/soroban-contracts/commit/1f7933a) · [Selector de wallet](https://github.com/santiagohb2830/soroban-contracts/commit/3fb4bfa) · [NIT DIAN](https://github.com/santiagohb2830/soroban-contracts/commit/dbffc81) |
| Santiago Hernandez ([santiagohb2830](https://github.com/santiagohb2830)) | Base del registro (tipos, errores, almacenamiento, administrador, verificadores y pruebas), documentación KYC/KYB, página Rabet inicial e integración del portal con SEP-10 y SEP-12: sesión, expediente, revisión del verificador, donación, estado combinado, recuperación del expediente y eventos públicos | [Verificadores](https://github.com/santiagohb2830/soroban-contracts/commit/a75ba30) · [SEP-10 con Rabet](https://github.com/santiagohb2830/soroban-contracts/commit/bd71fae) · [Donación](https://github.com/santiagohb2830/soroban-contracts/commit/25ed0fc) · [Consulta pública](https://github.com/santiagohb2830/soroban-contracts/commit/efa21d0) |
| Andrés Ortiz ([DresssOrtiz](https://github.com/DresssOrtiz)) | Servidor SEP-1, SEP-10 y SEP-12 con cifrado y PostgreSQL, eventos del registro, reenvío tras rechazo o revocación, constructor atómico, contrato `verified-donations`, interoperabilidad Python con multifirma, pruebas de permisos y RPC, CI, Render y evidencias | [Backend](https://github.com/santiagohb2830/soroban-contracts/commit/c2d0422) · [Constructor](https://github.com/santiagohb2830/soroban-contracts/commit/fde8021) · [Donaciones verificadas](https://github.com/santiagohb2830/soroban-contracts/commit/3f8a2f2) · [Multifirma](https://github.com/santiagohb2830/soroban-contracts/commit/9ddc027) |

Las contribuciones de Emanuel Benavides y Jairo Amaya en el historial corresponden al proyecto base de Truway ([Proof of Spend](truway-upstream.md)).

## Referencias

[Rúbrica y evidencias](rubrica.md) ·
[Seguridad y privacidad](seguridad-privacidad.md) ·
[Matriz técnica KYC/KYB](kyc-kyb-evidence.md) ·
[Despliegue y ensayos](deploy-unified-demo.md) ·
[Matriz SEP](../services/sep12-kyc/SEP-CUMPLIMIENTO.md)
