# API del portal de clientes MERCAPITAL

La primera entrega permite invitar a un usuario, completar la verificación por correo y consultar el resumen de portafolio de una cuenta vinculada. Incluye contratos para React y Kotlin, adaptadores de Postmark y Salesforce, migraciones SQL y pruebas con PostgreSQL real.

## Arranque local

Requisitos: Node.js de `.nvmrc`, npm y Docker Compose v2. Ejecutar desde la raíz. El inicializador genera claves aleatorias y escribe un archivo `.env` privado. Conserva un archivo existente. Compose levanta únicamente PostgreSQL 17 en `127.0.0.1:5434`.

```sh
nvm install
nvm use
node scripts/init-local.mjs
npm ci
docker compose up -d --wait
npm run migrate
npm run typecheck
npm test
npm start
```

Quien ya disponga de PostgreSQL 17 local puede omitir Compose, crear una base vacía y ajustar `DATABASE_URL` y `TEST_DATABASE_URL` en `.env`. Las pruebas crean, migran y eliminan su propio esquema aleatorio. El rol de pruebas necesita permiso para crear esquemas. `npm test` compila primero. Para compilar por separado, ejecutar `npm run build`.

En otra terminal, aprovisionar una identidad ficticia y comprobar disponibilidad.

```sh
npm run admin -- invite demo@example.test DEMO-A
curl --fail http://127.0.0.1:3000/api/v1/health
```

En modo de desarrollo, el proveedor de correo guarda cada mensaje ficticio en un archivo privado de `.dev-mail/` con destinatario, propósito, valor y las versiones HTML y texto plano, junto con el logotipo incorporado. Abrir el mensaje de invitación localmente y usar su valor con `POST /auth/invitation/accept`. Después, usar `POST /auth/login` y verificar el código del siguiente mensaje. `DEMO-A` dispone de un corte y tres posiciones ficticias. Una cuenta autorizada sin corte devuelve 404. El contrato descargable de desarrollo se encuentra en `http://127.0.0.1:3000/api/v1/openapi.json`.

## Backend en Docker (desarrollo local)

El Dockerfile compila con Node.js 24.24.0 y usa un runtime sin privilegios. La imagen contiene la API compilada, las dependencias de producción, las migraciones SQL y las CLI operativas. Usa un proyecto Compose separado del arranque local anterior, con PostgreSQL 17 en una red interna y la API disponible únicamente en loopback. Los proveedores son ficticios por defecto en este entorno.

Desde la raíz del backend:

```sh
node scripts/init-local.mjs
docker compose -f compose.backend.yaml build backend
docker compose -f compose.backend.yaml up -d --wait database
docker compose -f compose.backend.yaml run --rm --no-deps migrate
docker compose -f compose.backend.yaml up -d --wait backend
curl --fail http://127.0.0.1:3000/api/v1/health
```

El inicializador genera una contraseña PostgreSQL hexadecimal; el Compose local la utiliza para construir la URI interna. Usa `BACKEND_HOST_PORT` para cambiar el puerto publicado si 3000 está ocupado. Las migraciones se ejecutan como tarea explícita antes de iniciar una revisión del backend. El entorno local utiliza el rol de prueba de PostgreSQL; en producción se separarán los roles de ejecución, migración y operación.

Para invitar una identidad ficticia y consultar los mensajes generados por este entorno local:

```sh
docker compose -f compose.backend.yaml exec backend npm run admin -- invite demo@example.test DEMO-A
docker compose -f compose.backend.yaml exec backend ls .dev-mail
```

Los mensajes del proveedor simulado se guardan dentro del contenedor con permisos privados. Para detener los servicios conservando su base aislada, usa `docker compose -f compose.backend.yaml stop`.

Para probar envíos mediante Postmark, establecer `MAIL_PROVIDER=postmark`, `POSTMARK_TOKEN` (token privado del servidor) y `MAIL_FROM` (remitente confirmado) en el mismo archivo privado de variables utilizado por Compose. Recrear solo el backend, conservando PostgreSQL. El token especial `POSTMARK_API_TEST` verifica la solicitud sin entregar mensajes; un token de un servidor de envío real permite comprobar la recepción en un buzón autorizado. [Postmark: pruebas de API](https://postmarkapp.com/developer/user-guide/send-email-with-api/send-a-single-email).

Resend también está disponible mediante la pantalla de administración o como bootstrap con `MAIL_PROVIDER=resend`, `RESEND_API_KEY` y `RESEND_FROM`. Durante pruebas con `onboarding@resend.dev`, el destinatario debe corresponder al correo de la cuenta Resend. Para otros destinatarios, verificar el dominio remitente. La API Key solo necesita permisos de envío.

Google Workspace permite envío directo con `MAIL_PROVIDER=google`, `GOOGLE_SMTP_USER` y `GOOGLE_SMTP_APP_PASSWORD`, o desde Configuración de correo. Se usa el mismo correo como usuario y remitente, una contraseña de aplicación de 16 caracteres, SMTP `smtp.gmail.com:587` con STARTTLS obligatorio. Los tres proveedores conservan sus credenciales independientemente y se usa únicamente el que esté activo. El portal y las cuatro plantillas comparten el logotipo institucional configurable desde Administración → Configuración → Logotipo. Ver [plantillas y variables](docs/plantillas-correo/README.md).

Para la futura producción se utilizará `DEPLOYMENT_TARGET=docker`, `DATABASE_URL` con host `database`, un origen web HTTPS y `TRUSTED_PROXY_IP` con la dirección exacta del proxy frontal. El Dockerfile deja los secretos para la configuración en tiempo de ejecución. Consulta [la guía de operación](ops/OPERACION.md).

## Componentes y dependencias

| Componente | Función y decisión |
| --- | --- |
| NestJS 11, plataforma Express 5, RxJS y reflect-metadata | Controladores, inyección y guard global. Nest 11 requiere Node 20 o posterior. La versión fijada para este proyecto es Node 24 LTS. [Nest](https://docs.nestjs.com/migration-guide) · [Node](https://nodejs.org/en/download) |
| TypeScript y tipos de Node, Express y pg | Compilación estricta y comprobación sin emitir archivos. |
| class-validator y class-transformer | DTOs con rechazo de propiedades desconocidas y conversión explícita de la paginación. [ValidationPipe](https://docs.nestjs.com/techniques/validation) |
| pg y node-pg-migrate | Pool y SQL parametrizado, migraciones SQL versionadas con una CLI independiente. Se incluye el migrador en el artefacto para operar sin instalar paquetes en producción. [Pool](https://node-postgres.com/apis/pool) · [Migrador](https://github.com/salsita/node-pg-migrate) |
| argon2 | Implementación nativa de Argon2id, verificación y actualización de parámetros durante el login. [node-argon2](https://github.com/ranisalt/node-argon2) |
| Helmet | Cabeceras HTTP de seguridad sobre Express. [Helmet](https://helmetjs.github.io/) |
| Node estándar | HTTPS con fetch, aleatoriedad y HMAC con crypto, streams para PDFs, pruebas con node:test. La API HTTPS de Postmark permite verificar el estado HTTP y el código estructurado del proveedor, limitar el tiempo y controlar seguimiento por mensaje. [Postmark](https://postmarkapp.com/developer/api/email-api) |

## Seguridad y alcance

- El aprovisionamiento está restringido a la CLI del operador. `invite` puede renovar una invitación pendiente. `link`, `unlink` y `deactivate` administran autorizaciones por usuario. Ejemplo: `npm run admin -- unlink demo@example.test DEMO-A`.
- Las contraseñas usan Argon2id con 19 MiB, dos iteraciones y paralelismo uno. El hash se actualiza después de verificar una contraseña con parámetros antiguos. Medir latencia y memoria en el hardware de destino antes de ajustar. [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- OTP de seis dígitos, válido cinco minutos y con cinco intentos. El reenvío reemplaza código y desafío dentro de una ventana absoluta de quince minutos. El HMAC vincula cada código al desafío mediante un secreto externo. El consumo SQL y la emisión de sesión comparten transacción. El OTP por correo proporciona un segundo paso operativo. Carece de resistencia al phishing y por sí solo no acredita cumplimiento regulatorio. [NIST SP 800-63B](https://pages.nist.gov/800-63-4/sp800-63b.html)
- PostgreSQL limita por acción, IP y cuenta. En una ventana de una hora se permiten inicialmente seis peticiones por cuenta y treinta por IP. A partir del umbral, cada nueva petición admitida activa una espera creciente desde 15 segundos hasta 32 minutos. Las peticiones rechazadas durante la espera conservan el vencimiento.
- Invitación y recuperación usan tokens aleatorios de 256 bits, hash SHA-256, propósito específico y caducidad de treinta minutos. La recuperación responde 202 de manera uniforme y una cola de PostgreSQL desacopla el tiempo de envío. Un rechazo de Postmark genera un evento de auditoría de recuperación. El usuario puede iniciar una nueva solicitud. El login y la invitación confirman su transacción al aceptar Postmark el envío.
- Los access y refresh tokens son opacos y se guardan como hashes. El acceso dura diez minutos. La familia tiene una vida absoluta de treinta días. Cada rotación sustituye ambas credenciales. Se conserva el hash del refresh usado para detectar reutilización y revocar la familia. El cambio o recuperación de contraseña revoca todas las sesiones. Un trigger hace permanente esa revocación al desactivar un usuario, incluso si luego se reactiva.
- La API valida sesión y usuario en cada ruta protegida. El portafolio requiere además una vinculación vigente y filtra por la misma cuenta en origen. Salesforce (Apex REST) calcula fecha de corte, métricas y series. Los importes se exponen en USD, fijado en la API porque Salesforce no envía moneda. Las cifras se conservan como texto decimal, incluso si la fuente transmite un número JSON.
- Portafolio es el módulo financiero publicado. La entrega incluye la reserva idempotente de solicitudes y el lector acotado de PDF como componentes internos probados. Las rutas públicas de estados de cuenta, operaciones, solicitudes y asesor corresponden a la segunda iteración.

## Guías

- [Guía para iniciar backend, frontend y Docker](docs/GUIA_INICIO_LOCAL.md).
- [Registro de desarrollos por entrega](docs/desarrollos/README.md).
- [Contrato OpenAPI](docs/openapi.json) y [guía de integración React y Kotlin](docs/clientes.md).
- [Operación en Ubuntu, artefacto, respaldos y restauración](ops/OPERACION.md).
- [Configuración pendiente y criterios para la segunda entrega](PENDIENTES_INTEGRACION.md).

La ficha y fotografía de **Mi Asesor** se administran localmente; Salesforce identifica al asesor por correo del Owner. Consulta [la guía de carga y operación](docs/desarrollos/2026-12-16-mi-asesor-local.md).

La [parte 1 de activación](docs/desarrollos/2026-12-16-activacion-parte1-perfiles.md) incorpora perfiles Admin/Cliente y cuenta única. Aplicar la migración antes de iniciar esta versión; si hay usuarios con varios vínculos, la migración se detiene para revisión. Alta administrativa: `npm run admin -- invite-admin admin@example.test` (ejemplo ficticio). GET `/api/v1/auth/me` informa el perfil de la sesión después del OTP. Los lotes y el histórico de login ampliado siguen pendientes.

El [panel administrativo de alta de clientes](docs/desarrollos/2026-12-21-activacion-panel-admin.md) utiliza el perfil Admin, un catálogo PN/PJ e invitaciones por lote con vínculo de cuenta al aceptar. La migración de client_invitations debe aplicarse antes de arrancar esta revisión. El wrapper de catálogo Salesforce se validará y desplegará en UAT en una etapa autorizada.

El Compose de revisión utiliza Salesforce simulado por defecto. Para conectar los módulos de cliente con el sandbox configurado en la administración, establecer `SALESFORCE_PROVIDER=real` en el archivo privado del entorno de revisión y recrear únicamente el backend; las rutas financieras siguen autorizando cada cuenta y no recurren al proveedor simulado ante fallos de origen.
