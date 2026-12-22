# Operación en Ubuntu 24.04

Las configuraciones de esta carpeta son plantillas para una ventana de despliegue autorizada. Las comprobaciones del repositorio se ejecutan en desarrollo local.

## Construir el artefacto fuera de producción

Usar un constructor Ubuntu 24.04 con la misma arquitectura y libc que Box4Data. Instalar la versión indicada en `.nvmrc`. Argon2 contiene código nativo. Conservar versión de npm, revisión Git y SHA-256 junto con cada release. Ejecutar la suite contra PostgreSQL 17 en el constructor y luego empaquetar en una ruta disponible.

```sh
npm ci
npm run typecheck
npm test
bash ops/build-release.sh /tmp/mercapital-api.tar.gz
sha256sum /tmp/mercapital-api.tar.gz
```

La prueba requiere `TEST_DATABASE_URL` apuntando a una base local dedicada al desarrollo. El script usa un directorio temporal, compila TypeScript, conserva dependencias operativas del lockfile, prueba la carga de Argon2 y fija orden, tiempos y propietarios en el archivo tar. El release contiene `dist`, `node_modules`, migraciones y contrato. Copiarlo únicamente tras verificar el checksum por un canal de confianza. Probar el mismo artefacto en preproducción.

## Proceso y base local

- Crear usuario de sistema `mercapital` sin shell interactivo. El operador controla los releases bajo `/opt/mercapital/releases/<revision>` y el enlace `/opt/mercapital/current`. Conceder al servicio lectura y ejecución. Reservar la escritura del release y la administración de usuarios para el operador.
- Guardar variables en `/etc/mercapital/api.env`, propiedad de root con modo 0600, para que systemd las cargue. Usar `NODE_ENV=production`, `PORT=3000`, `MAIL_PROVIDER=postmark`, `SALESFORCE_PROVIDER=real` y completar los valores del documento de pendientes. Para la CLI interactiva usar una identidad de operador y un archivo de entorno independiente. Evitar credenciales en argumentos de shell, logs o historial.
- PostgreSQL debe escuchar en `127.0.0.1`. Restringir `pg_hba.conf` a la base y los roles locales con `scram-sha-256`. Mantener TCP 5432 inaccesible en la red y reservar acceso administrativo local. En modo host, el validador de producción exige una URI local sin parámetros de conexión adicionales.
- Usar un rol propietario de migraciones y un rol de aplicación con LOGIN, sin privilegios DDL, superusuario ni creación de bases. El runtime requiere lectura de usuarios y actualización de `password_hash`, lectura de los enlaces y DML en desafíos, contraseñas temporales, cola, sesiones, refresh, límites y reservas idempotentes. Para auditoría, conceder INSERT y los permisos de secuencia necesarios. La CLI administrativa requiere adicionalmente alta de usuario, actualización de estado y edición de enlaces. Conservar esas facultades en el rol de operador. Mi Asesor y el directorio Admin requieren SELECT, INSERT y UPDATE sobre advisors para runtime, más INSERT en audit_events para las operaciones administrativas. La CLI de asesores conserva las mismas facultades. Las fotos se almacenan en PostgreSQL y quedan incluidas en sus respaldos.
- Aplicar las migraciones explícitamente desde el release con las credenciales del propietario. Ejemplo para el operador: `node --env-file=/etc/mercapital/migrate.env node_modules/node-pg-migrate/bin/node-pg-migrate.js up`. El servicio comprueba el esquema al iniciar.
- Instalar y revisar la unidad [mercapital.service](mercapital.service). Confirmar la ruta de Node en ExecStart. Validar la unidad con `systemd-analyze verify`. Activar en la ventana de despliegue autorizada. El proceso escucha en `127.0.0.1` y systemd lo reinicia al fallar.
- Adaptar [nginx.conf](nginx.conf), certificados y nombre del host. Validar con `nginx -t`. Nginx termina TLS y sobrescribe X-Forwarded-For con la dirección del par. En modo host, la aplicación confía exclusivamente en proxies loopback. Si se añade otro proxy, revisar primero la cadena de confianza y los límites por IP. Restringir el acceso a otras cuentas de sistema locales.
- Verificar `GET /api/v1/health` por loopback y HTTPS. Validar rechazo de una sesión revocada y acceso denegado a la especificación en producción. Para volver a un release anterior, confirmar primero su compatibilidad con el esquema vigente. Conservar las migraciones aplicadas.

## Límites y supervisión

El pool admite ocho conexiones por proceso, con dos segundos para conectar, treinta segundos para liberar conexiones ociosas, cinco segundos de statement timeout, tres de lock timeout y diez en transacción ociosa. El despliegue preliminar usa un proceso de aplicación. El número total de conexiones debe incluir CLI, respaldo y margen administrativo.

Los cuerpos JSON de entrada admiten 16 KiB. El transporte Salesforce limita cada respuesta JSON a 512 KiB. La emisión del token tiene tres segundos y la lectura del resumen Apex REST ocho. La lectura admite un reintento ante determinados fallos transitorios. Cada consulta de resumen emite un token nuevo. Salesforce debe permitir la IP de salida del servidor en la política de la External Client App. Para 429 respeta Retry-After hasta un segundo y devuelve 503 cuando la espera indicada es mayor. El lector preparado para PDF transmite chunks con backpressure y tope real de 8 MiB incluso si falta Content-Length. La descarga y la selección del documento se conectarán en la segunda etapa.

Consultar eventos estructurados con `journalctl -u mercapital`. Las peticiones registran requestId, estado y duración. Revisar tasas de 401, 429 y 503 y eventos de reutilización o de fallo de entrega en `audit_events`. Monitorizar espacio de PostgreSQL, latencia, cola de recuperación y copias. Programar limpieza de registros vencidos conforme a retención aprobada. Los hashes de refresh deben mantenerse hasta el vencimiento absoluto de la familia para poder detectar reutilización. Las reservas idempotentes requieren política de conciliación y retención antes de activar solicitudes.

## Respaldo y ensayo de restauración

Usar clientes PostgreSQL 17, un rol dedicado de respaldo con lectura de todas las tablas y credenciales en archivos de servicio/libpq de permisos 0600. Los dos perfiles de ejemplo son `portal_backup` y `portal_restore_test`. El segundo debe apuntar a una base **nueva y aislada**, sin procesos de API o correo. Crear previamente los roles y esquemas de destino según el plan aprobado. Ejemplo para un directorio de respaldo privado ya creado.

```sh
umask 077
dump_path="/var/backups/mercapital/portal-$(date -u +%Y%m%dT%H%M%SZ).dump"
PGSERVICE=portal_backup pg_dump --format=custom --no-owner --file="$dump_path"
pg_restore --list "$dump_path" > "$dump_path.list"
sha256sum "$dump_path" > "$dump_path.sha256"
sha256sum --check "$dump_path.sha256"
pg_restore --dbname='service=portal_restore_test' --single-transaction --exit-on-error --no-owner --no-acl "$dump_path"
```

Cifrar la copia, transferirla a almacenamiento independiente de la instancia y limitar acceso a los responsables de recuperación. Guardar también la definición de roles y permisos, configuración, referencias de secretos y artefactos según el plan de recuperación. Los secretos y claves de cifrado requieren custodia separada. Un `pg_dump` cubre una base. [PostgreSQL pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) · [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)

En el ensayo, comprobar conteos y última migración, restablecer permisos mínimos y medir tiempo de recuperación. Antes de poner una base restaurada en servicio, revocar todas sus sesiones, descartar desafíos OTP, tokens de contraseña y cola de recuperación restaurados. Reconciliar estado activo de usuarios, hashes de contraseña y vinculaciones con los cambios posteriores al respaldo. Exigir recuperación de contraseña si no se puede verificar su vigencia. Conciliar también las reservas de solicitudes con Salesforce para evitar repetir una escritura anterior. Probar autorización por cuenta y dejar constancia de RPO/RTO observados. Coordinar el cambio de tráfico únicamente tras la validación del operador.

## Catálogo de asesores

Aplicar la migración advisors antes de iniciar esta versión. Mantener el catálogo y cargar fotos mediante el panel Admin o la CLI descrita en [Mi Asesor local](../docs/desarrollos/2026-12-16-mi-asesor-local.md). Otorgar SELECT/INSERT/UPDATE de advisors al rol de ejecución del backend, sin DELETE ni DDL. Las imágenes PNG/JPEG tienen un máximo de 2 MiB y nunca se guardan en directorios públicos. El match requiere correo normalizado igual al Owner de la cuenta Salesforce.

## Perfiles y cuenta única — parte 1

Antes de iniciar esta versión, aplicar `1797379201000_profiles_single_account.sql` con el rol de migraciones. Revisar usuarios con varias filas en account_links, incluso inactivas: la migración no los resuelve automáticamente. Todos los existentes pasan a Cliente. La identidad de operador de sistema puede invitar al primer Admin mediante `invite-admin`, sin cuenta ni contraseña predeterminada; no usar usuarios reales en pruebas. La CLI requiere lectura de role y los permisos administrativos previos; el runtime requiere lectura de users.role. Los triggers de vínculos/perfiles necesitan acceso a users, account_links, sesiones y desafíos según sus operaciones y se ejecutan con los permisos del invocador. Conservar control de escritura de users.role en el rol de operación, no agregarlo a los privilegios de la aplicación. Consultar [ficha de implementación](../docs/desarrollos/2026-12-16-activacion-parte1-perfiles.md).

## Preparación del backend en Docker

La imagen multietapa utiliza Node.js 24.24.0 sobre Debian Bookworm, incluye Argon2, migraciones y las CLI operativas y ejecuta la API con el usuario `node`. El contexto de construcción permite exclusivamente los archivos necesarios. El arranque normal comprueba el esquema de PostgreSQL; la migración se ejecuta como comando independiente desde la misma imagen.

| Variable | Modo host (por defecto) | Modo Docker |
| --- | --- | --- |
| `DEPLOYMENT_TARGET` | `host` | `docker` |
| Dirección de escucha | `127.0.0.1` | `0.0.0.0` dentro del contenedor |
| Host de la BD en producción | Loopback | `database` |
| `TRUSTED_PROXY_IP` | Confianza en loopback | IP exacta del Nginx frontal, obligatoria en producción |

El futuro Compose de producción deberá dar al frontend una IP estable en la red web y configurarla en `TRUSTED_PROXY_IP`. El Nginx del host sobrescribe X-Forwarded-For, X-Forwarded-Proto y X-Forwarded-Host; el Nginx frontend conserva esos valores saneados al enviar al backend. Validar que el backend recibe la IP del cliente y rechaza la suplantación de cabeceras desde orígenes no autorizados. PostgreSQL permanecerá en una red de datos interna junto al backend. La red web dará al backend conectividad saliente hacia Salesforce y Postmark.

Ejecutar las migraciones desde la imagen que corresponde al release usando un rol propietario de migraciones y su propia URI. El runtime recibe únicamente las credenciales de aplicación, los secretos de OTP y los proveedores reales. Mantener un volumen externo estable y realizar una comprobación de respaldo, esquema y healthcheck antes de activar el release. El Compose local independiente se describe en el README; el Compose de producción, las credenciales y la distribución mediante GHCR forman parte de una etapa posterior.

## Activación de clientes por lotes

Para la revisión del panel Admin, aplicar la migración de activación antes de iniciar la API y actualizar los permisos de los roles conforme a la [ficha de entrega](../docs/desarrollos/2026-12-21-activacion-panel-admin.md). Una instancia del worker del backend procesa la cola transaccional; la selección con bloqueo y el identificador de despacho evitan que varios procesos reclamen la misma tarea. Revisar envíos bloqueados o sin confirmación desde el panel. El catálogo actualizado consulta Account y User mediante REST de lectura en modo usuario; comprobar los campos y permisos de la identidad técnica antes de habilitar invitaciones reales.

## Credenciales Salesforce administradas por el portal

Aplicar la migración de configuración y conceder SELECT/INSERT/UPDATE sobre salesforce_connection al rol runtime. Provisionar `SF_CONFIG_ENCRYPTION_KEY` en el archivo privado del servicio, independiente de OTP_SECRET, y custodiarla fuera de los respaldos de PostgreSQL. Su pérdida impide descifrar las credenciales guardadas. Consultar [la ficha de configuración](../docs/desarrollos/2026-12-21-configuracion-salesforce-admin.md).

## Configuración administrativa de Postmark

Aplicar las migraciones 1797638400000, 1797638401000, 1797638402000 y 1797638403000 antes de iniciar la imagen nueva. El rol runtime necesita SELECT/INSERT/UPDATE de mail_connections y mail_delivery, SELECT/UPDATE de mail_branding, más INSERT de auditoría. Provisionar MAIL_CONFIG_ENCRYPTION_KEY (32 bytes hexadecimales independientes de OTP_SECRET y SF_CONFIG_ENCRYPTION_KEY) en el archivo privado de variables y respaldarla de forma independiente de PostgreSQL. Las credenciales bootstrap POSTMARK_TOKEN y MAIL_FROM siguen disponibles si aún no hay fila guardada. En producción el proveedor es Postmark, Resend o Google Workspace; en desarrollo el administrador puede conservar el buzón simulado mientras configura credenciales y envía una prueba. RESEND_API_KEY y RESEND_FROM permiten bootstrap de Resend. Asegurar un remitente autorizado y revisar la recepción antes de activar envíos.

Las plantillas de correo se empaquetan en `dist/mail/templates`. El logotipo institucional compartido se sirve públicamente desde `GET /api/v1/branding/logo` y se administra exclusivamente desde el panel Configuración → Logotipo. La ruta `POST /api/v1/admin/mail/logo` admite imágenes PNG/JPEG de hasta 512 KB en base64. Configurar el límite de solicitud de 700 KB en esa ruta del proxy. Desactivar seguimiento de aperturas y enlaces en el servidor Postmark y en el dominio Resend antes de activar envíos de autenticación. Ver [plantillas](../docs/plantillas-correo/README.md).
