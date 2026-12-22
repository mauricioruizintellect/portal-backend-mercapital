# Configuración administrativa de Postmark

El administrador puede configurar el remitente, el Server API Token y el modo de correo en la pantalla Configuración correo. El backend verifica el token con GET /server de Postmark antes de guardar. La prueba de correo utiliza el mismo proveedor y el remitente guardado, pide un destinatario explícito y registra el evento de auditoría. El token se puede rotar o conservar al cambiar el remitente. El cambio se aplica a los siguientes envíos de invitación, recuperación y OTP sin reiniciar la API.

La migración 1797638400000 crea postmark_connection. El token se cifra en PostgreSQL mediante AES-256-GCM con una clave de 32 bytes independiente, MAIL_CONFIG_ENCRYPTION_KEY, y datos asociados de remitente y modo. La configuración se actualiza mediante revisión para evitar sobreescrituras concurrentes. Solo Admin puede consultar y guardar; el token completo nunca se devuelve. El modo mock es seleccionable en desarrollo. En producción el modo de envío es Postmark y una configuración ausente o inaccesible genera un error de correo. Los valores POSTMARK_TOKEN y MAIL_FROM del entorno se usan como bootstrap en ausencia de una fila guardada.

El GET de servidor valida la credencial. La confirmación de un remitente depende de su Sender Signature o dominio verificado en Postmark; la aceptación y recepción del mensaje de prueba deben comprobarse antes de activar el correo operativo. Un servidor Postmark Sandbox acepta mensajes sin entregarlos a un buzón real.

La clave debe aprovisionarse y conservarse fuera de Git e imágenes Docker, con respaldo privado. El rol de aplicación necesita SELECT/INSERT/UPDATE sobre postmark_connection e INSERT sobre audit_events. El entorno de desarrollo mantiene la opción de probar sin activar envíos operativos.

## Validación

77 pruebas backend y 28 frontend aprobadas, junto con tipos, compilación y verificación en Chrome del guardado, token enmascarado, prueba independiente, activación y navegación móvil. La migración se aplicó en el Compose local de revisión tras respaldar PostgreSQL y provisionar una clave privada en .env.admin-local, excluido de Git. Se conservó el volumen y la sesión existente, con el correo operativo simulado hasta que el administrador decida activarlo. El token real, el remitente autorizado y la recepción real aún requieren validación.
