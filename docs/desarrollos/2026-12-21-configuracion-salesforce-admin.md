# Configuración administrativa Salesforce

La pantalla administrativa permite consultar el dominio y el estado, ingresar Consumer Key y Consumer Secret, probar OAuth Client Credentials y guardar la conexión. Las rutas GET/POST `/api/v1/admin/salesforce` y POST `/api/v1/admin/salesforce/test` requieren una sesión Admin vigente. El contrato se encuentra en [OpenAPI](../openapi.json).

La migración `1797552000000_salesforce_connection.sql` agrega una configuración única. Se almacena el dominio y una pista de hasta cuatro caracteres del Consumer Key, y se cifran ambos valores de credenciales mediante AES-256-GCM con IV aleatorio y dominio asociado. La clave `SF_CONFIG_ENCRYPTION_KEY` debe ser hexadecimal de 32 bytes y mantenerse fuera de PostgreSQL y de las imágenes. Nunca se devuelve el secreto, la Consumer Key completa ni el token OAuth. Cada modificación registra un evento de auditoría.

Guardar requiere OAuth exitoso y una revisión vigente de la configuración, para evitar reemplazos por credenciales inválidas o cambios concurrentes. Se admite My Domain HTTPS de Salesforce (incluye dominios sandbox). La autorización obtenida conserva su dominio para todas las consultas que usan ese token. En modo real se fija el dominio de la organización asociada a este entorno; se permite establecerlo inicialmente y rotar las credenciales conservando la identidad. Una organización diferente exige un entorno de datos separado o una migración autorizada de sus vinculaciones.

Con `SALESFORCE_PROVIDER=real`, el backend lee esta configuración en cada nueva autorización; puede iniciar sin SF_ORIGIN, SF_CLIENT_ID ni SF_CLIENT_SECRET cuando se ha provisionado la clave de cifrado. Las tres variables tradicionales siguen siendo un bootstrap compatible si se proporcionan juntas. Las credenciales guardadas tienen prioridad, incluso si después se pierde la clave: la API falla de forma cerrada. En modo local mock, guardar o probar solicita OAuth real únicamente al pulsar el botón; los módulos financieros mantienen las fuentes ficticias. La prueba no ejecuta lecturas ni escrituras de datos en Salesforce.

## Operación

Generar una clave nueva una sola vez en el almacén privado de variables del servidor (independiente de OTP_SECRET) y conservarla con su respaldo seguro. Para un entorno local existente, agregar la variable al archivo privado de Compose sin rotar la OTP_SECRET. Ejecutar la migración antes de iniciar la imagen nueva. La aplicación necesita SELECT/INSERT/UPDATE en salesforce_connection y el INSERT operativo en audit_events. El rol runtime no necesita DELETE ni DDL sobre la configuración.

La prueba OAuth no verifica permisos de clases o de Account y tampoco sustituye el cotejo de la API en UAT. Revisar aún la External Client App, el usuario de integración, los permission sets y la IP de salida autorizada.

## Validación local

Aprobadas 73 pruebas backend y 24 frontend, comprobación de tipos y compilación. En navegador se verificaron acceso Admin, validación del dominio, guardado mediante OAuth controlado, persistencia, credenciales enmascaradas, rechazo de rotación inválida y navegación móvil. La migración aditiva se aplicó al entorno local de revisión preservando el volumen y los administradores existentes. El archivo privado `.env.admin-local` conserva las variables y el nombre del proyecto Compose local para reinicios (`docker compose --env-file .env.admin-local -f compose.backend.yaml up -d`). Su contenido está excluido de Git. No se utilizaron credenciales reales de Salesforce durante las pruebas.
