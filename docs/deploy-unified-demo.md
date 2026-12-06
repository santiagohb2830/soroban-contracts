# Instancia común y despliegue de la demo

## Instancia unificada de Stellar Testnet

La corrida usó el código de main en 511ed05. Los árboles de ambos contratos, del
paquete common y los archivos de bloqueo y toolchain coincidían con el build
limpio. El ensayo creó cuentas nuevas y desplegó ambos WASM con constructor.
El importe se transfirió en XLM de Testnet, que es el activo que muestra el portal.

| Dato | Valor |
|---|---|
| Registro y IDENTITY_REGISTRY_ID | CBTT5JDLWVPLRPQQWSTZU2I4AOXEWVQVDGN44RLQL7BGQIOTPJ3FPUS3 |
| Tesorería y parámetro donations | CD6VQVPK7GIT3CMNZ2QEZ2KMSOSOQ4MKHSO7FOTZYTKDIXAWMP3XCPDZ |
| Organización receptora y parámetro org | GBWCQYDJN2WVRNHF5OLZY47FAJVZDOWJL4GFIXTDWAEKIU77SIORLQV2 |
| Administrador y STELLAR_READ_SOURCE | GBJSZH7UJEALNQUOFTNMERA5XOAYHWQNEAEZBQQJWMWB6KIWUZL2DV2H |
| Verificador autorizado | GA6SB2S56LIPTPPIYH6BZAJAGQVYTNFEQF7FEQO5GSX6QMS7RU5HD77R |
| Donante de evidencia, actualmente revocado | GDBTAT2DARIFTDMF7CJFFLQNCJ34LW6CSS4MQ7NG3O4QJCGKLZTDMFQJ |
| XLM nativo de Testnet | CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC |
| Ledger de despliegue | 6101283 |

El back office para esta instancia es **el panel de verificación del propio portal**.
Inicia sesión ahí con una cuenta Rabet de Testnet autorizada en el registro.
La consola anterior en examples/kyc-demo aprovisiona su propio registro con la
ABI de init, así que queda fuera del recorrido de esta instancia.

La prueba pasó de NEEDS_INFO a PROCESSING y ACCEPTED en ambos expedientes.
El receptor ganó exactamente 2,5 XLM y el donante pagó además la comisión de
la transacción. Tras revocar al donante, SEP-12 devolvió NEEDS_INFO para él y
ACCEPTED para la organización. Los rechazos antes de KYC, antes de KYB y tras
revocar son simulaciones y conservaron ambos saldos. [JSON de evidencia](../services/sep12-kyc/evidence/unified-demo.json)

[Alta del verificador](https://horizon-testnet.stellar.org/transactions/09a9bae7d2b46e50451d781819cfe00bcae11e62aa8c7e6f528f63775058cea9) ·
[Aprobación KYC](https://horizon-testnet.stellar.org/transactions/8546981a052fa765501e3f5900b2c2604df5ac02e17c7a122a8a8b136f93de00) ·
[Aprobación KYB](https://horizon-testnet.stellar.org/transactions/1d1683e1675670ccb21faff07dc74f3349c4e0153f497ba37e6a9ea35c8775eb) ·
[Transferencia](https://horizon-testnet.stellar.org/transactions/de0f85987d5dbf329643165fde38a633a839a3df925073673fe68f9a68520e26) ·
[Revocación](https://horizon-testnet.stellar.org/transactions/2e28dcee5b1c96744ed1b088703ae010de56c109114f7991e668f4b53d7e85c1)

## Repetir el aprovisionamiento aislado

Compila ambos contratos con Stellar CLI desde la raíz. En PowerShell, desde
services/sep12-kyc, instala las dependencias y ejecuta:

```powershell
npm.cmd ci --ignore-scripts
$env:RUN_TESTNET_E2E = '1'
node scripts/testnet-unified.ts ../../target/wasm32v1-none/release/identity_registry.wasm ../../target/wasm32v1-none/release/verified_donations.wasm
```

Cada corrida crea contratos y cuentas nuevas. El script indica la ruta de su
evidencia y la de la copia protegida de los roles. Conserva ambos resultados
locales por separado. El JSON público no requiere ninguna clave para leerse.

## Render y conexión con GitHub

El despliegue inicial del Blueprint en Render usó el commit [643fba9](https://github.com/santiagohb2830/soroban-contracts/commit/643fba91a14cd07e58e5f78901f6fc2a49694e6c).
El [portal configurado](https://truway-portal-testnet.onrender.com/?api=https%3A%2F%2Ftruway-sep-testnet.onrender.com&contract=CBTT5JDLWVPLRPQQWSTZU2I4AOXEWVQVDGN44RLQL7BGQIOTPJ3FPUS3&donations=CD6VQVPK7GIT3CMNZ2QEZ2KMSOSOQ4MKHSO7FOTZYTKDIXAWMP3XCPDZ&org=GBWCQYDJN2WVRNHF5OLZY47FAJVZDOWJL4GFIXTDWAEKIU77SIORLQV2) apunta al [backend SEP](https://truway-sep-testnet.onrender.com/.well-known/stellar.toml)
y a los contratos de la tabla. La URL raíz del portal usa la configuración
anterior. La sonda externa pasó con una cuenta ficticia y la consulta pública
del donante de evidencia devolvió Revocada.

El origen Git público se usa temporalmente para despliegues manuales. El
despliegue por commit queda pendiente hasta que el propietario conceda acceso
a la integración GitHub de Render. Aplicar los pasos de conexión a los
recursos existentes y comprobar el siguiente push autorizado.

El despliegue usa un Static Site, un Web Service Node y PostgreSQL interno en
Render. Usa un workspace sin medio de pago y planes Free. Render puede suspender
o impedir builds al agotar cuotas. Su PostgreSQL Free expira a los 30 días y el
backend puede dormirse tras 15 minutos. Abre el backend antes de empezar el
ensayo o la evaluación y confirma que responde. Durante la evaluación, hasta el
13 de diciembre, un monitor externo (UptimeRobot) visita la API pública cada 5
minutos. Fuera de ese periodo, no configures pings periódicos.

Cloudflare Pages con Render para API y DB también funcionaría, con dos
integraciones que administrar. Workers con Hyperdrive requiere una base externa
y probar la adaptación del ciclo de vida del backend. Vercel admite Express
como función, con una base externa y validación del arranque y conexiones.
Neon Free es una alternativa para el almacenamiento si la caducidad de Render
es un problema. Para el plazo de la demo, los tres servicios en Render reducen
la configuración. [Planes gratuitos](https://render.com/docs/free) ·
[Despliegues por commit](https://render.com/docs/deploys) ·
[Cloudflare Pages](https://developers.cloudflare.com/pages/get-started/git-integration/) ·
[Vercel Express](https://vercel.com/docs/frameworks/backend/express) ·
[Planes Neon](https://neon.com/docs/introduction/plans)

El Blueprint render.yaml en main define los tres recursos. Para completar
la vinculación GitHub o reproducir el entorno en otro workspace:

1. Conectar GitHub a Render y conceder acceso al fork
   santiagohb2830/soroban-contracts. Seleccionar la integración GitHub en cada
   servicio. Una URL Git pública sola permite despliegue manual.
2. Crear PostgreSQL Free y un Static Site con rama main, comando de build true
   y directorio publicado examples/kyc-web.
3. Crear el Web Service Free en la misma región, con rama main, raíz
   services/sep12-kyc, build npm ci --ignore-scripts --omit=dev y arranque
   npm start. Usar Node 24.15.0 y la URL **interna** de PostgreSQL.
4. Usar **On Commit** en el portal y el backend. Mantener el webhook vinculado
   al repositorio. Tras un push autorizado de cualquier integrante, comprobar
   que los dos eventos de deploy muestran el SHA de main. GitHub Actions sirve
   para pruebas y no es una dependencia de este modo de despliegue.

| Variable del backend | Valor o procedencia |
|---|---|
| PUBLIC_URL | Origen HTTPS del Web Service, sin ruta |
| CORS_ORIGINS | Origen HTTPS del Static Site, sin ruta |
| IDENTITY_REGISTRY_ID, STELLAR_READ_SOURCE | Valores de la tabla Testnet |
| DATABASE_URL | Conexión interna de PostgreSQL |
| SEP10_SIGNING_SECRET, JWT_SECRET, EXPEDIENT_DATA_KEY | Valores privados de la copia protegida del ensayo |
| BIND_HOST, TRUST_PROXY | 0.0.0.0 y 1 |
| PORT | El puerto asignado por Render |
| DEMO_DB_DIR, RABET_PROBE | Ausentes en el despliegue público |

Render proporciona HTTPS en onrender.com. El backend publica SEP-1 en
/.well-known/stellar.toml a partir de PUBLIC_URL. En la base pública usa la
misma clave de cifrado del ensayo para importar los dos expedientes existentes
y conservar el vínculo con las huellas ya registradas. Mantén las claves
estables al reiniciar y guárdalas en los secretos del servicio.

La copia del ensayo está protegida por Windows DPAPI, bajo .data en el clon,
y solo la puede abrir el usuario de Windows que la creó. Para cargar los
expedientes en PostgreSQL externo, habilita temporalmente acceso desde un solo
origen autorizado, usa la URL externa con TLS en la variable privada
DATABASE_URL y ejecuta desde services/sep12-kyc:

```text
node scripts/copy-unified-dossiers.ts <directorio-local-postgres> <registro> <donante> <organizacion>
```

Cierra ese acceso después de importar. La operación copia solo los dos
expedientes cifrados, no copia desafíos ni JWT y detiene la transacción si
encuentra una versión diferente. La aplicación sigue usando la URL interna.
Si se autoriza el verificador de un compañero, comparte su dirección pública
y usa el administrador protegido para añadirla al nuevo registro. Evita
transferir semillas de cuentas por chat.

## Ensayo externo y entrega

Abrir en un navegador con Rabet en Testnet:

```text
<origen-del-portal>/?api=<origen-https-del-backend>&contract=<registro>&donations=<tesorería>&org=<organización>
```

Desde otro computador o red, ejecutar desde services/sep12-kyc:

```text
node scripts/check-deployment.ts <origen-api> <origen-portal>
```

Con RUN_TESTNET_E2E=1 y el registro como tercer argumento, el mismo script
fondea una cuenta ficticia nueva, firma un desafío, comprueba que reutilizarlo
falla, prueba SEP-12 y la coincidencia de registro, verifica el rechazo de
autorrevisión y borra su propio expediente. Para comprobar persistencia en
Render, repetir la consulta autorizada de la organización antes y después de
un reinicio o redeploy. Para el ensayo manual, usar Rabet con un donante nuevo,
el panel de verificación con la segunda cuenta y el comprobante público de la
donación. La organización de la tabla ya quedó aprobada en la prueba inicial.

Para comprobar la evidencia existente sin wallet ni transacciones nuevas, ejecuta desde services/sep12-kyc: node scripts/check-unified-evidence.ts. El índice RPC solo conserva eventos durante su ventana de retención. Los hashes de Horizon siguen siendo comprobantes históricos mientras Testnet los conserve.

## Validación independiente del backend público

La prueba usó Render, el registro compartido y tres cuentas ficticias nuevas.
Para evitar movimientos en la tesorería de la demo, desplegó otra tesorería
con el mismo WASM y una organización propia. No usó cuentas de Andrés.

- SEP-10 autenticó al donante, la organización y el verificador temporal.
- SEP-12 creó los dos expedientes y confirmó el cambio de NEEDS_INFO a
  PROCESSING, luego ACCEPTED. Tras revocar, el donante volvió a NEEDS_INFO
  y la organización conservó ACCEPTED.
- Las lecturas cruzadas por ID devolvieron 404 en ambos sentidos. El borrado
  ajeno devolvió 401 y la revisión sin permiso devolvió 403. Solo el verificador
  autorizado obtuvo los campos ficticios de los expedientes pendientes. Al
  retirar su rol, su sesión vigente recibió 403 en la ruta de revisión.
- Testnet confirmó la [donación de 2,5 XLM](https://horizon-testnet.stellar.org/transactions/c843ccde82de07ff3f0138d16bb2c2fa6260cdff8af679442457991da44fb231)
  y la [revocación](https://horizon-testnet.stellar.org/transactions/f5ef56a8238c18024cb2934f26605aef50f60e1c42a325180a6e4bb401754b4b).
  Los rechazos antes de KYC, antes de KYB y tras revocar fueron simulaciones
  con ambos saldos intactos. La prueba borró sus expedientes de Render y
  retiró el verificador temporal. [Hashes y saldos](../services/sep12-kyc/evidence/render-public-review.json).
- En una prueba separada se creó un expediente ficticio, se reinició el
  backend de Render y se volvió a leer el mismo ID, revisión, huella y
  contrato en PostgreSQL. Se eliminó el expediente al terminar.

La [regresión de configuración](../examples/kyc-web/config.test.mjs) comprueba
la raíz de Render, incluso con configuración antigua guardada, y el arranque
local con sus valores y parámetros existentes. Verificar la raíz en Render
después de desplegar esta versión. El recorrido de interfaz con firmas
Rabet sigue pendiente.
