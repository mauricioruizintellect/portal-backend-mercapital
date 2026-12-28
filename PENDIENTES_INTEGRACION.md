# Pendientes de integración

Registrar aquí decisiones y referencias a la bóveda de secretos. Entregar credenciales por el canal privado de operaciones. Usar únicamente registros sintéticos en pruebas y ejemplos.

## Salesforce

`mercapitalUAT` ya publica la clase `mc_PortafolioResumenRest` y la External Client App `mc_NestPortafolio` (Client Credentials, alcance `api`). NestJS consume `GET /services/apexrest/mercapital/v1/portafolio/resumen` en `GET /api/v1/accounts/:accountId/portfolio/summary`. Se eliminó la lectura SOQL genérica y con ella `SF_API_VERSION` y `SF_MAPPING`. [Verificación en UAT](docs/desarrollos/2026-12-15-validacion-portafolio-uat.md) · [Entrega del resumen](docs/desarrollos/2026-12-15-resumen-portafolio-apex-rest.md)

| Entrega requerida | Uso y criterio de aceptación |
| --- | --- |
| Consumer Key y Secret de `mc_NestPortafolio` | Cargar `SF_CLIENT_ID` y `SF_CLIENT_SECRET` en el almacén de secretos, junto con `SF_ORIGIN=https://mercapital--uat.sandbox.my.salesforce.com` y `SALESFORCE_PROVIDER=real`. Nunca en el repositorio ni en chats. |
| IP de salida del servidor | La app tiene restricciones de IP activas. Permitir el host que ejecute NestJS o la emisión del token fallará. |
| `AccountId` sintético con corte | Id de Account (15 o 18 caracteres) con corte reciente, vinculado en `account_links`. Probar además una cuenta autorizada sin corte (404) y una no vinculada (403 sin llamar a Salesforce). |
| Clave canónica de cuenta | `account_links.account_id` debe guardar el `AccountId` de Salesforce (15 o 18). NestJS compara ambos formatos, pero es sensible a mayúsculas. |
| Identidad técnica dedicada | El usuario temporal es administrador y lee todas las cuentas. Antes de producción: usuario de integración, preautorizado en la app, con `mc_PortafolioResumenApi`, cuentas compartidas y tokens anteriores revocados. Hasta entonces la autorización por cuenta depende solo de NestJS. |
| Resumen aceptado en UAT | Conciliado con la pantalla del LWC (fecha, métricas y series) el 15/12/2026. Falta repetirlo con el perfil de cliente real en móvil y con los casos vacíos (corte sin posiciones y cuenta sin corte). |
| Moneda | Salesforce no envía moneda. NestJS fija `USD` (`portfolioCurrency`). Pendiente que negocio confirme que toda la cartera está en USD. |
| Renta Fija aceptada en UAT | Conciliada con la pestaña del LWC el 15/12/2026 (17 filas, columnas, enlaces, total y rendimiento). El nominal total supera al de Resumen exactamente en las posiciones vencidas. Falta repetirlo con perfil de cliente en móvil y con una cuenta sin posiciones de renta fija. |
| Despliegue de la External Client App | Redesplegar la política `mc_NestPortafolioUat` reinicia la preautorización de usuarios (`invalid_app_access`). Las clases se despliegan con `package-portafolio-resumen-rest.xml`, que ya no la incluye. La app tiene su manifiesto aparte. |
| Renta Fija: campo del memo financiero | `Emisor__c.URL_Memo_Financieto__c` existe en UAT y devuelve enlaces https, pero no está versionado en el proyecto SFDX. Traerlo con `sf project retrieve start`. |
| Liquidez | Wrapper preparado en `formularioMerca` (rama `feature/apex-rest-liquidez-portafolio`, commit `556b555`), sin permission set ni manifiesto y sin lado NestJS. |
| Fecha de corte | `cutDate` llega como `YYYY-MM-DD` sin zona. La versión anterior entregaba instantes UTC. |
| Cuota y latencia | Cada consulta emite un token y ejecuta Apex (resumen y liquidez). Medir latencia con datos reales, valorar caché de token y límites de la organización. |
| Servicio al cliente: datos de caso | NestJS consulta `Case.CaseNumber`, `Case.Subject`, `Case.Status` y `Case.Description` con SOQL de solo lectura por los IDs ya vinculados a la cuenta/sesión en `request_submissions`. El usuario de integración debe tener permiso de lectura sobre Case y esos campos. Confirmar esos permisos en UAT; el portal no muestra el ID de Salesforce como número de caso. |

## Postmark y web

- Confirmar dominio y remitente autorizado (`MAIL_FROM`), servidor Postmark, stream transaccional `outbound`, token de servidor (`POSTMARK_TOKEN`) y `MAIL_PROVIDER=postmark`.
- Verificar el dominio en Postmark. Publicar el selector y valor DKIM indicados por Postmark. Verificar el CNAME del Return-Path personalizado y la alineación SPF/DMARC con el remitente. Postmark autentica SPF en el dominio de rebotes. Revisar el registro SPF existente y las indicaciones del panel antes de modificar DNS. Validar cabeceras de un envío de prueba y seguimiento desactivado. [Return-Path y alineación SPF](https://postmarkapp.com/support/article/910-how-do-i-add-a-custom-return-path)
- Confirmar dominios y certificados HTTPS de React y la API, lista `WEB_ORIGINS`, primera URL usada en enlaces y pantallas de invitación/recuperación. Verificar entrega, rebotes, caducidad y códigos con un buzón de prueba autorizado.
- Acordar custodia, acceso y rotación de `OTP_SECRET` (32 bytes aleatorios representados en hexadecimal), de credenciales de PostgreSQL y de proveedores. Rotar el secreto invalida desafíos pendientes y cambia los identificadores de rate limiting.

## Box4Data y controles locales

- Confirmar Ubuntu 24.04, arquitectura CPU, ruta de Node 24, PostgreSQL 17, 2 vCPU y 4 GB preliminares, capacidad/IOPS de disco, firewall, espacio de respaldos y acceso de salida HTTPS. Verificar carga concurrente de Argon2, latencia del proveedor y conexiones disponibles para la aplicación, operador y respaldos.
- Designar responsables de aplicación, parches, DNS, correo, alertas y recuperación. Box4Data provee la instancia e instala componentes base. MERCAPITAL debe asignar quién opera autenticación, copias y restauraciones.
- Acordar RPO, RTO, cifrado, destino externo de copias, retención y ensayo de restauración. Fijar retención, revisión y acceso al historial de auditoría. Confirmar procedimiento de revalidación de titulares después de una restauración.
- Cumplimiento y asesoría jurídica de MERCAPITAL deben revisar normativa ecuatoriana aplicable a protección de datos y mercado de valores, base de tratamiento, transferencias a proveedores, conservación, incidentes y suficiencia del método de verificación. Registrar aprobación y excepciones antes de producción.

## Segunda iteración

Las etapas siguientes completan la paridad del MVP con Experience Cloud. Resumen es el primer corte de trabajo. Queda por inventariar en UAT la presentación y los flujos de las demás vistas. [Alcance del MVP](salesforce-docs/alcance-mvp-mi-portafolio.md)

1. Validar primero portafolio y correo en sandbox frente a las fuentes reales. Criterios: total y moneda idénticos al origen, aislamiento de cuentas, cortes UTC, expiración/rotación y mensajes entregados sin seguimiento.
2. **Estados de cuenta.** Obtener el vínculo cuenta → documento y la versión PDF autorizada. Listar los tres documentos existentes más recientes, con fecha e identificador interno. Descargar por identificador, después de consultar la pertenencia en Salesforce. Conectar el lector de `src/documents/pdf.ts` al flujo autorizado con timeout, límite de 8 MiB y cancelación. Enviar `Content-Disposition: attachment`, `application/pdf` y `Cache-Control: no-store`. Mantener privadas las URLs de origen.
3. **Compras y ventas.** Acordar objeto, cuenta, fecha, tipo, estado, moneda, importe y orden estable. Implementar lectura paginada por cuenta, con filtros de rango y operación. Validar los casos sin historial y de indisponibilidad.
4. **Servicio al cliente.** Acordar campos obligatorios, relación con el solicitante local y cuenta, estados y clave de correlación externa única. Conectar `Submissions` a la creación autorizada. La API futura recibirá `Idempotency-Key` UUID. Repetir el mismo cuerpo devuelve el identificador consolidado, y cambiarlo devuelve conflicto. Una reserva sin confirmación requiere buscar por correlación en Salesforce antes de resolverla. Listado y detalle requieren filtrar simultáneamente por cuenta y solicitante. El diseño excluye adjuntos y chat.
5. **Asesor.** Ficha y foto locales, vinculadas al correo del Owner Salesforce. Wrapper y backend preparados; pendientes despliegue, migración, carga administrativa y cotejo real. Ver ficha de Mi Asesor local.

## Renta Variable verificada en UAT

Backend y wrapper de ambas secciones implementados. El propietario desplegó Apex en UAT. Pasaron sus cuatro pruebas y la lectura con las credenciales de integración. Se cotejaron los valores visibles de ambas tablas con las capturas. Quedan pendientes los nombres de emisor, los destinos concretos de los enlaces y la vista móvil. [Ficha de entrega](docs/desarrollos/2026-12-15-renta-variable-portafolio-apex-rest.md)

## Liquidez verificada en UAT

Backend, pruebas y OpenAPI preparados. El wrapper existente se incorporó a `feature/apex-rest-liquidez-integracion` de Salesforce, con acceso en permission set y manifiesto. Desplegada por el propietario. Cinco pruebas Apex aprobadas y GET real verificado con credenciales de integración. El cierre coincide con Resumen para la misma cuenta y corte. Fecha e importes de la fila y los totales conciliados con la captura de escritorio. Pendientes descripción literal, casos vacíos en pantalla y vista móvil. [Ficha de Liquidez](docs/desarrollos/2026-12-15-liquidez-portafolio-apex-rest.md)

## Vencimientos verificados en UAT

Backend y wrapper con prueba, acceso y manifiesto preparados. Desplegado por el propietario. Cuatro pruebas Apex aprobadas y GET real validado. Fechas, importes y totales de las dos tablas y tres sumas mensuales conciliados con la captura de escritorio. Pendientes nombres de emisor, geometría de barras, estados vacíos y vista móvil. [Ficha de Vencimientos](docs/desarrollos/2026-12-15-vencimientos-portafolio-apex-rest.md)

## Estados de Cuenta preparados

Listar los últimos tres cortes con PDF y descargar por documento autorizado. El wrapper fue desplegado por el propietario y sus dos pruebas Apex pasaron. La lectura real devuelve tres cortes con dos PDF en la cuenta indicada. Ambos archivos se descargaron con la identidad técnica y se verificaron firma PDF y tamaño. Pendiente cotejo visual del listado y móvil. El propietario autorizó la descarga binaria por streaming. Confirmar visualmente el agrupamiento de cortes y archivos, incluidos los cortes sin PDF. [Ficha de Estados de Cuenta](docs/desarrollos/2026-12-16-estados-de-cuenta.md)

## Mis Compras-Ventas verificado en UAT

Listado y detalle implementados en backend y wrapper. El origen limita a 500 órdenes de 24 meses. Validar volumen y permisos del usuario técnico sobre Orden_de_Negociacion__c y conciliar el modal con UAT. Desplegado por el propietario. Dos pruebas Apex aprobadas y GET real de listado y detalle validado. Fechas, tipos y nominales de las 14 filas y total cotejados con la captura. Pendientes campos de texto, modal y móvil. [Ficha de implementación](docs/desarrollos/2026-12-16-mis-compras-ventas.md)

## Servicio al Cliente preparado

Backend y wrapper REST con seis tipos, inversiones recientes y envío idempotente del LWC. UUID local en trazabilidad y ContactId vacío; manifiesto con tres campos nuevos de Case. Compilación, tipos, OpenAPI y 58 pruebas del backend aprobados. GET options real y las ocho inversiones de la captura quedaron conciliados. No hay historial ni detalle de solicitudes en el MVP. El PR ajusta el wrapper al alcance final y requiere volver a desplegarlo. Pendiente asignar mc_PortafolioResumenApi al usuario técnico para la conciliación interna, comprobar visibilidad tras la asignación a asesor o cola, y autorizar una creación sintética que genera notificaciones. No se ejecutaron pruebas Apex ni creación real. Vista móvil pendiente. [Ficha de implementación](docs/desarrollos/2026-12-16-servicio-al-cliente.md)

## Mi Asesor con catálogo local preparado

Decisión del propietario: toda la ficha y foto en advisors local; Salesforce solo aporta el correo del Owner para match exacto normalizado. Migración y CLI de alta/actualización, carga PNG/JPEG hasta 2 MiB, retiro y desactivación preparados. Fotos en PostgreSQL, sin carpeta pública ni dependencia de imágenes Salesforce. GET advisor y photo requieren sesión y cuenta. Compilación, tipos, OpenAPI y 63 pruebas backend aprobados. El propietario desplegó el wrapper; ambos GET del backend quedaron verificados contra UAT con ficha y foto sintéticas en un esquema temporal eliminado al terminar. Verificados match contra Owner.Email, estado vacío, foto binaria, sesión/cuenta y desactivación. Pendientes aplicar migración en el ambiente habitual autorizado, permisos SELECT de advisors para runtime y DML para operador, cargar catálogo/fotos y cotejo visual. No se ejecutaron pruebas Apex desde el agente ni se cargó el catálogo real. Panel administrativo web fuera de esta entrega; se dispone de CLI. [Ficha y comandos](docs/desarrollos/2026-12-16-mi-asesor-local.md)

## Activación administrativa por cuenta: análisis

Reglas confirmadas: perfiles Admin/Cliente, selección administrativa de varias cuentas con una invitación por cuenta elegible y correo oficial Salesforce (PN PersonEmail; PJ mc_email__c). Fase 1: máximo una cuenta vinculada por usuario local y correo normalizado único. Bloquear correos compartidos entre cuentas, reservas/vínculos con otra cuenta y perfiles incompatibles; no reasignar ni generar usuarios/alias duplicados. Cinco cuentas con correos distintos y sin conflictos generan cinco invitaciones. La BD actual permite múltiples vínculos: revisar datos existentes antes de proponer UNIQUE(user_id), sin resolver conflictos automáticamente. Se incluye histórico persistente de login de Admin/Cliente: éxitos tras OTP, rechazos y bloqueos, contexto seguro y consulta paginada exclusiva de Admin. Reutilizar/enriquecer audit_events sin secretos; pendiente acordar retención e IP/User-Agent. Pendientes implementación y confirmación de otros RecordTypes; gestión de varias empresas por un mismo usuario queda fuera de fase 1 hasta validación de negocio. Solo documentación: sin envíos ni cambios de código, BD o Salesforce. [Análisis completo](docs/desarrollos/2026-12-16-analisis-activacion-usuarios.md)


## Activación parte 1 preparada

Perfiles admin/client, auth/me, autorización financiera exclusiva de Cliente, invite-admin por CLI y restricción de cuenta única implementados en `feature/activacion-parte1-perfiles`. Compilación, tipos, OpenAPI y 69 pruebas backend aprobados. La migración se detiene ante múltiples vínculos; no aplicar a la BD habitual sin revisar los conflictos y permisos del rol invocador de los triggers. Pendientes migración del ambiente habitual, bootstrap de Admin con buzón autorizado, histórico de login enriquecido y consulta Admin, y catálogo/lotes con fuente de correo PN/PJ. La CLI Cliente todavía utiliza el email/accountId manuales del flujo previo y registra el vínculo al invitar; la concesión al aceptar corresponde a una parte posterior. No se modificó Salesforce ni se ejecutaron pruebas Apex. [Ficha de entrega](docs/desarrollos/2026-12-16-activacion-parte1-perfiles.md)

## Fase 1 — preparación para Docker

Imagen del backend preparada en la rama `feature/docker-backend` con Node 24.24.0, NestJS y PostgreSQL 17. El modo host conserva loopback; el modo Docker reserva el nombre interno `database` para PostgreSQL en producción y exige una IP de proxy exacta. El Compose local independiente permite verificar el arranque con proveedores ficticios y ejecutar migraciones de forma explícita. Verificados tipos, las 69 pruebas con PostgreSQL aislado, imagen Linux ARM64, ejecución sin privilegios, cuatro migraciones repetibles, healthcheck, invitación, OTP, cookies, aislamiento de cuenta y cierre de sesión. También se comprobó el arranque en modo producción usando credenciales ficticias sin consultas externas.

Pendientes de infraestructura Box4Data: confirmar arquitectura CPU, versión de Docker/Compose y disponibilidad de HTTPS saliente a GHCR, Salesforce y Postmark; reservar la red web y la IP estable del Nginx frontal; definir roles, volumen externo, respaldos y rutas privadas de secretos. La configuración de producción, CI/publicación de imágenes y script de despliegue por pull se prepararán en las siguientes etapas.

## Activación parte 2 — panel administrativo de clientes

Catálogo, previsualización, lotes idempotentes, reserva de cuenta hasta aceptar, cola persistente, reenvío y cancelación preparados en `feature/activacion-parte2-panel-admin`. Requiere aplicar la migración 1797465600000 en un ambiente autorizado y conceder permisos operativos acotados de activation_batches/client_invitations al rol de ejecución. El frontend conserva repositorio propio y rama `feature/panel-admin-clientes`. Validadas 71 pruebas backend, 24 pruebas frontend y flujo de navegador con alta, conflicto de correo duplicado, lote, aceptación, reenvío y cancelación. La migración se aplicó en el Compose local de revisión y en una base de prueba aislada. Las credenciales y el volumen local existente se conservaron.

Pendientes: revisar y desplegar el wrapper de lectura `mc_ActivacionCuentasRest` en Salesforce UAT, conceder acceso a la clase y campos Id, Name, IsPersonAccount, RecordType.DeveloperName, PersonEmail y mc_email__c al usuario técnico, validar búsqueda PN/PJ con registros sintéticos e IP de salida, y autorizar cualquier envío Postmark real por separado. El histórico ampliado de login y las demás acciones de administración se mantienen pendientes. [Ficha](docs/desarrollos/2026-12-21-activacion-panel-admin.md).

## Configuración administrativa de Salesforce

Preparada la pantalla de My Domain, Consumer Key y Consumer Secret en `feature/configuracion-salesforce-admin`. Se requiere aplicar la migración 1797552000000 y aprovisionar `SF_CONFIG_ENCRYPTION_KEY` (32 bytes hexadecimales, independiente de OTP_SECRET) con respaldo privado y estable. La configuración se cifra en PostgreSQL. En modo real reemplaza las variables bootstrap de Salesforce después de una autenticación OAuth correcta; en local mock mantiene los proveedores ficticios. Verificadas 73 pruebas backend, 24 frontend y flujo de navegador con OAuth controlado. Migración aplicada al Compose local de revisión, con volumen y administradores conservados; variables persistidas en `.env.admin-local`, excluido de Git. Pendientes la clave de producción, permisos de la nueva tabla y auditoría, validación de OAuth real, permisos de clases y conectividad desde Box4Data. [Ficha](docs/desarrollos/2026-12-21-configuracion-salesforce-admin.md).

## Administración de asesores y catálogos Salesforce

El catálogo administrativo usa REST SOQL de lectura con `WITH USER_MODE` sobre Account y User. Incluye propietarios de cuentas, búsqueda y paginación; el catálogo de altas conserva su criterio PN/PJ. El panel Asesores prepara automáticamente la ficha al seleccionar un propietario, conserva las fichas existentes y permite previsualizar y guardar la foto de inmediato. Las fichas y fotos residen en la tabla advisors existente, con autorización exclusiva Admin y auditoría. `SALESFORCE_ADMIN_PROVIDER=real` en desarrollo permite revisar datos reales con correo y portafolio simulados. Se verificaron consultas reales con OAuth previamente guardado (dos páginas de 50 cuentas y un directorio de 12 propietarios), 75 pruebas backend y 25 frontend. El Compose local de revisión quedó con el catálogo administrativo real y el volumen PostgreSQL existente. Queda pendiente la aprobación de producción, los permisos operativos SELECT/INSERT/UPDATE de advisors y el cotejo de Mi Asesor en el frontend Cliente cuando se integre su API. [Ficha](docs/desarrollos/2026-12-21-administracion-asesores.md).

## Búsqueda de cuentas por palabras

El catálogo de alta admite términos no consecutivos y en cualquier orden dentro del nombre (todos deben coincidir); conserva búsqueda por correo oficial e ID de cuenta, paginación y reglas de elegibilidad. Verificada una coincidencia de cuenta real mediante consulta de lectura sin mostrar datos personales.

## Prueba de Postmark local

Se verificó la API de Postmark y el adaptador del backend para invitación y OTP con el token oficial POSTMARK_API_TEST; los mensajes fueron aceptados para validación sin entrega. El Compose de revisión permite seleccionar el proveedor Postmark mediante variables privadas MAIL_PROVIDER, POSTMARK_TOKEN y MAIL_FROM, y mantiene correo simulado por defecto. Pendientes token real del servidor, confirmación del remitente y prueba autorizada de recepción.

## Configuración administrativa de Postmark

Se prepara la administración desde el panel mediante las rutas /api/v1/admin/postmark y /api/v1/admin/postmark/test. Se almacena el token cifrado con AES-256-GCM y clave independiente MAIL_CONFIG_ENCRYPTION_KEY. El remitente y el modo de entrega se pueden editar, con comprobación GET /server antes de guardar. El envío de prueba es explícito y reutiliza la configuración guardada incluso con correo operativo simulado. Aplicar la migración 1797638400000, conceder SELECT/INSERT/UPDATE sobre postmark_connection e INSERT de auditoría, y provisionar la clave privada. Verificadas 77 pruebas backend y 28 frontend, y flujo de navegador completo. La migración y clave privada se aplicaron al entorno local existente, con modo simulado conservado. Pendientes el token real, el remitente autorizado y la recepción real en un buzón de prueba.

## Proveedor de correo Resend

Se incorpora Resend como proveedor seleccionable en Configuración de correo, conservando Postmark y el modo simulado. Migración 1797638401000 conserva la fila Postmark cifrada y agrega configuración por proveedor y selector operativo único. Credenciales con permisos Sending access, envío por REST y prueba explícita. El remitente onboarding@resend.dev queda limitado a pruebas de la cuenta Resend; producción requiere dominio verificado. Verificadas 79 pruebas backend y 29 frontend, compilación y navegador. Migración aplicada en el entorno de revisión conservando la configuración Postmark activa. Pendientes API Key real de Resend y recepción efectiva en el buzón autorizado.

## Correo directo por Google Workspace

Google Workspace se agrega como tercer proveedor seleccionable. La configuración utiliza el correo completo como usuario SMTP y remitente, y una contraseña de aplicación cifrada. El adaptador Nodemailer conecta exclusivamente a smtp.gmail.com:587 con STARTTLS obligatorio y validación de certificado. Se verifica autenticación antes de guardar y el envío de prueba es explícito. La migración 1797638402000 amplía los valores permitidos del proveedor único conservando las configuraciones previas. Verificadas 81 pruebas backend y 30 frontend, compilaciones, navegador y conectividad STARTTLS real sin autenticación. La migración se aplicó localmente y preservó el proveedor activo. Pendientes contraseña de aplicación autorizada y recepción real.

## Plantillas transaccionales de correo

Diseño de activación, OTP, recuperación y prueba aprobado. Plantillas reutilizables en `src/mail/templates/` con logotipo corporativo, estilos en línea, versiones HTML y texto plano, variables escapadas y contenido CID para Postmark, Resend y Google Workspace. El OTP conserva su vigencia máxima de 5 minutos y los enlaces conservan 30 minutos. Se incorpora el logotipo institucional administrable, persistido en PostgreSQL, con vista previa, reemplazo y restauración del original. El portal utiliza la ruta pública `/api/v1/branding/logo` para la misma imagen en navegación y acceso. El administrador organiza Correo y Logotipo en secciones de Configuración. [Vista previa](docs/plantillas-correo/vista-previa.html) y [documentación](docs/plantillas-correo/README.md).

Verificadas 86 pruebas backend y 31 frontend, incluidas las tres integraciones simuladas, seguridad de autenticación, revisión del logotipo y carga/restauración desde el administrador. Compilación y tipos satisfactorios en ambos repositorios. Linters frontend sin errores, con nueve advertencias existentes. Flujo de selección, guardado y restauración verificado en navegador con API simulada.

La migración `1797638403000_mail_branding.sql` se aplicó en la base de revisión local y se reconstruyó únicamente su backend conservando sus variables existentes. La ruta pública del logotipo devuelve HTTP 200 y los bytes del original; la ruta de edición devuelve 401 sin sesión.

Pendientes de integración en producción: aplicar la migración `1797638403000_mail_branding.sql`, conceder SELECT/UPDATE sobre `mail_branding`, y permitir 700 KB de cuerpo JSON en la ruta `/api/v1/admin/mail/logo` del proxy. Confirmar que el servidor Postmark y el dominio Resend tengan seguimiento de aperturas y enlaces desactivado antes de activar correos de autenticación. Validar recepción efectiva y visualización de las cuatro plantillas en Gmail, Outlook y Apple Mail en buzones autorizados. Se conservan los pendientes anteriores de credenciales, DNS y servidor.

## Portal de clientes con sesión API

Se habilita el acceso autenticado con rol Cliente a Mi portafolio (resumen, renta fija, renta variable, liquidez y vencimientos), Estados de cuenta (PDF autorizado), Mis compras y ventas (filtros, paginación y detalle), Servicio al cliente (opciones, envío idempotente y referencias confirmadas locales) y Mi asesor. La cuenta proviene exclusivamente de `/accounts`. Las vistas API no utilizan los datos financieros de demostración. Los estados vacíos y fallos Salesforce se presentan sin importes inventados.

Verificadas 86 pruebas backend y 34 frontend, tipos, compilaciones, navegación de todos los módulos y reintento idempotente en navegador con respuestas ficticias. Se confirmó que la conexión Salesforce guardada en revisión apunta a un sandbox. El Compose permite seleccionar `SALESFORCE_PROVIDER` y el backend local quedó saludable con modo `real`, sin modificar los vínculos ni las credenciales existentes. No se ejecutaron escrituras Salesforce ni se consultaron datos financieros reales en las pruebas del agente. Pendiente comprobar la información y los permisos de los módulos con la cuenta cliente autorizada en el sandbox y la recepción real de correos en buzones autorizados. El listado de solicitudes muestra referencias confirmadas locales, no el estado de los casos en Salesforce.
