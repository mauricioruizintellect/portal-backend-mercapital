# Resend como proveedor de correo

La pantalla Configuración de correo ofrece Resend y Postmark. Cada proveedor conserva su remitente y API Key cifrada con MAIL_CONFIG_ENCRYPTION_KEY. Los envíos operativos consultan un selector único y usan el proveedor seleccionado, incluido el buzón simulado para desarrollo. La migración 1797638401000 renombra la tabla postmark_connection a mail_connections, conserva sus bytes cifrados y revisión, agrega el proveedor y una fecha de verificación. mail_delivery conserva la selección anterior o las variables de entorno cuando no hay selección guardada.

El backend utiliza POST https://api.resend.com/emails con Authorization Bearer y contenido de texto para invitación, recuperación y OTP. Se requiere una API Key con Sending access. Como las claves de envío no pueden acceder a endpoints de lectura, guardar una configuración Resend no valida su entrega. El botón explícito de correo de prueba verifica que el proveedor acepte el mensaje y actualiza la fecha de verificación de las credenciales probadas. El administrador puede mantener los envíos operativos simulados durante esta prueba. En caso de cambiar remitente o clave, se borra la fecha de prueba anterior.

Resend limita onboarding@resend.dev al correo de la cuenta para pruebas. En producción se rechaza un remitente @resend.dev para los envíos operativos. El dominio de envío debe verificarse con Resend para otros destinatarios. El resultado de la API indica aceptación y la recepción se comprueba en el buzón. No se almacenan los tokens en código ni se muestran al volver a consultar configuración.

El operador puede usar RESEND_API_KEY y RESEND_FROM como bootstrap con MAIL_PROVIDER=resend. Aplicar ambas migraciones de correo en orden y otorgar SELECT/INSERT/UPDATE para mail_connections y mail_delivery, además de INSERT en audit_events. La clave privada de cifrado existente sigue siendo válida.

## Validación local

79 pruebas backend y 29 frontend aprobadas, verificación de tipos y compilaciones. Pruebas de navegador con selección de Resend, guardado sin activar, prueba explícita, activación, conservación de Postmark y navegación móvil. Se aplicó la migración tras respaldar PostgreSQL y se comprobó la conservación de la configuración Postmark existente y su selección activa en el entorno local. Resend queda disponible para introducir la API Key real y hacer una prueba autorizada; las pruebas automatizadas no realizaron envíos reales.
