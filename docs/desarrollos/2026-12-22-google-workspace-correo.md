# Google Workspace como proveedor de correo

El panel administrativo permite configurar Google Workspace junto con Postmark y Resend. El correo de la cuenta es el usuario SMTP y el remitente. La contraseña de aplicación de 16 caracteres se guarda cifrada con AES-256-GCM y MAIL_CONFIG_ENCRYPTION_KEY; los espacios de separación se eliminan al guardarla. Puede conservarse al editar la configuración y no se devuelve en las respuestas.

Nodemailer establece conexión al host fijo smtp.gmail.com en el puerto 587, requiere STARTTLS y valida el certificado. Se verifica la conexión y autenticación antes de guardar. El botón de prueba solicita un destinatario y envía un mensaje concreto. Se reutilizan los mensajes transaccionales de invitación, recuperación y OTP.

La migración 1797638402000 amplía las restricciones de mail_connections y mail_delivery sin modificar sus filas. El selector mail_delivery admite solo un proveedor activo y las transacciones serializan los cambios. Las configuraciones de los otros proveedores se conservan; en desarrollo también se permite el buzón local simulado. El modo Google puede configurarse desde el panel o por GOOGLE_SMTP_USER y GOOGLE_SMTP_APP_PASSWORD al usar MAIL_PROVIDER=google.

El administrador Google Workspace debe permitir la contraseña de aplicación, que requiere verificación en dos pasos. El acceso SMTP del backend debe estar permitido hacia el puerto 587. La prueba final requiere una cuenta de envío autorizada y un buzón receptor de prueba.

Referencias: [Google Workspace SMTP](https://knowledge.workspace.google.com/admin/gmail/send-email-from-a-printer-scanner-or-app), [contraseñas de aplicación](https://support.google.com/accounts/answer/185833), [Nodemailer SMTP](https://nodemailer.com/smtp).

## Validación local

81 pruebas backend y 30 frontend aprobadas, TypeScript, lint y compilaciones. Verificado en navegador el guardado y la prueba de Google Workspace con datos sintéticos, la activación única, conservación de otras credenciales y navegación móvil. Se aplicó la migración en el entorno local tras respaldar PostgreSQL, conservando el volumen y la selección de Resend. Se comprobó la conectividad TCP y STARTTLS a smtp.gmail.com:587 sin autenticar ni enviar correos. Queda pendiente probar la autenticación y recepción real con una cuenta y contraseña de aplicación autorizadas.
