# Plantillas transaccionales de MERCAPITAL

[Vistas previas aprobadas](vista-previa.html) con datos ficticios. Las plantillas utilizan el logotipo del frontend, los colores de su tema y las fuentes Manrope y DM Sans con Arial/Helvetica como alternativas. El HTML utiliza tablas de presentación, estilos en línea y un ancho fluido de hasta 600 px.

## Contenido y variables

| Archivo | Propósito interno | Variables | Vigencia |
| --- | --- | --- | --- |
| `invitation.html` | `invite` | `{{activationUrl}}`, `{{expirationMinutes}}`, `{{userEmail}}`, `{{firstName}}` | 30 minutos |
| `otp.html` | `otp` | `{{otpCode}}`, `{{expirationMinutes}}` | Máximo 5 minutos |
| `recovery.html` | `recover` | `{{recoveryUrl}}`, `{{expirationMinutes}}` | 30 minutos |
| `test.html` | `test` | Ninguna | Sin vencimiento |

Los enlaces conservan las rutas `/auth/invite#token=...` y `/auth/recover#token=...` con el origen configurado en `WEB_ORIGINS`. El token se codifica como componente de URL y las variables se escapan antes de insertarse en HTML. En la versión local revisada de invitación, `userEmail` contiene el destinatario y se omite el nombre del saludo cuando no existe un nombre verificado. El OTP es texto de seis dígitos y conserva ceros iniciales. La expiración y el consumo siguen gobernados por la autenticación existente en PostgreSQL. El reenvío de OTP puede tener una vigencia menor por el plazo del desafío original.

Cada proveedor recibe asunto, HTML, texto plano equivalente e imagen incorporada por Content-ID (`cid:mercapital-logo`). No se necesita alojamiento público para el logotipo. El nombre corporativo también figura como texto alternativo y en el pie de página. `npm run build` copia los recursos a `dist/mail/templates` para su inclusión en Docker. El buzón simulado privado conserva sus campos originales y agrega el contenido renderizado y la imagen en base64. No registrar ni compartir sus archivos con tokens reales.

## Administración del logotipo institucional

[Configuración del logotipo](administrador-logotipo.png) · [Configuración de correo](administrador-correo.png). En Administración → Configuración → Logotipo, puedes elegir una imagen PNG o JPEG de hasta 512 KB, ver su previsualización, guardar y restaurar el original incluido en el backend. Se recomienda una imagen horizontal con fondo blanco o transparente. El logotipo es la única imagen institucional compartida por las pantallas de acceso, la navegación del portal, el administrador y todos los proveedores. Se aplica a cada nuevo correo, incluido el correo de prueba. En superficies oscuras se muestra sobre fondo blanco para garantizar su legibilidad.

- `GET /api/v1/branding/logo` entrega públicamente solo los bytes PNG o JPEG, sin almacenar la imagen en caché. El portal usa esta ruta, incluso antes del inicio de sesión.
- `GET /api/v1/admin/mail/logo` devuelve `base64`, `type`, `custom` y `revision`.
- `POST /api/v1/admin/mail/logo` recibe `{ "base64": "...", "revision": "UUID" }`. `base64: null` restaura el original. Usa la revisión del último GET o guardado. Una revisión obsoleta devuelve 409.
- Las dos rutas administrativas requieren perfil Admin, sesión válida y las protecciones web existentes. El backend valida el tamaño, la codificación y la firma de la imagen. PostgreSQL persiste el archivo y registra el cambio en auditoría.
- Aplicar la migración `1797638403000_mail_branding.sql` antes de iniciar la nueva versión y conceder SELECT/UPDATE al rol runtime. El proxy debe permitir 700 KB de JSON en la ruta de carga.

## Seguimiento y pruebas

- Postmark envía `TrackOpens: false`, `TrackLinks: 'None'` y utiliza `data-pm-no-track` en los enlaces de autenticación. Verificar además que el seguimiento de aperturas del servidor esté desactivado, pues su configuración puede prevalecer. [Documentación de Postmark](https://postmarkapp.com/developer/user-guide/tracking-opens/tracking-opens-per-email).
- Resend controla ambas opciones por dominio. Desactivar Click Tracking y Open Tracking en su panel antes de activar correo transaccional. La clave Sending access permite enviar correos, pero no modificar la configuración de un dominio. [Documentación de Resend](https://resend.com/changelog/update-click-open-tracking-via-api).
- Google Workspace envía HTML y texto plano mediante SMTP/TLS con la imagen CID incorporada, sin agregar píxeles ni redirecciones. [Documentación de Nodemailer](https://nodemailer.com/message/embedded-images).

Las pruebas automatizadas sustituyen las llamadas a proveedores por simulaciones. La vista previa verifica la adaptación en navegador. La confirmación de recepción y representación específica en Gmail, Outlook y Apple Mail queda pendiente de una prueba autorizada en esos buzones.
