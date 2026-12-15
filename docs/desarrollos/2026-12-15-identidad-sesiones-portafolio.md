# Primera entrega del portal de clientes

La rama `feature/base-seguridad-portafolio` incorpora la primera API del portal. El commit de implementación es `8be0ce4`. Un cliente invitado puede activar su acceso, verificar su correo y consultar el portafolio de una cuenta vinculada.

## Funciones entregadas

| Flujo | Comportamiento disponible |
| --- | --- |
| Alta y recuperación | El operador invita al cliente desde la CLI. El cliente establece o recupera su contraseña con un enlace temporal de un solo uso. Cambiarla o recuperarla revoca las sesiones activas. |
| Login | `POST /api/v1/auth/login` recibe correo, contraseña y `client` (`web` para el portal o `android` para la app). Devuelve un desafío. La sesión se abre al verificar el OTP enviado por correo. |
| Sesiones | El portal recibe cookies seguras y Android usa tokens Bearer. La renovación rota las credenciales. Reutilizar un refresh token revoca su familia. Hay cierre individual y global. |
| Portafolio | `GET /api/v1/accounts` lista las cuentas vinculadas. `GET /api/v1/accounts/:accountId/portfolio` comprueba la vinculación y devuelve cortes, posiciones paginadas e importes decimales con moneda. |

La rama incluye migraciones SQL, adaptadores de Postmark y Salesforce, proveedores simulados de activación explícita y plantillas operativas para Ubuntu. Los contratos y las instrucciones de ejecución están en la [guía de clientes](../clientes.md), el [contrato OpenAPI](../openapi.json) y la [guía de arranque local](../../README.md#arranque-local).

## Verificación del 15 de diciembre de 2026

Con Node.js 24.24.0 se ejecutaron `npm run typecheck` y `npm test`. La compilación terminó correctamente y pasaron **19 de 19 pruebas**. Las pruebas de integración usaron un esquema temporal de PostgreSQL. Las respuestas de Postmark y Salesforce se simularon.

- Dos verificaciones concurrentes del mismo OTP válido permitieron una sola sesión.
- Una cuenta ajena devolvió 403. Un fallo de Salesforce devolvió 503. La prueba de precisión conservó el importe decimal original.
- Se verificaron la rotación y la revocación de sesiones, las comprobaciones de origen para cookies web y la exclusión de credenciales de los logs.
- Se probaron la idempotencia de solicitudes y el límite de 8 MiB al leer un PDF. Ambos componentes están preparados para los futuros endpoints de servicio al cliente y estados de cuenta.

## Siguiente etapa

Validar un portafolio sintético en el sandbox de Salesforce y una invitación en un buzón autorizado de Postmark. Quedan pendientes los mapeos financieros, la verificación del dominio de correo, el ensayo operativo en Box4Data y las rutas de estados de cuenta, compras y ventas, servicio al cliente y asesor. [Pendientes de integración](../../PENDIENTES_INTEGRACION.md) · [Guía operativa](../../ops/OPERACION.md)
