# Registro de desarrollos

Cada ficha recoge el alcance de una entrega, las pruebas ejecutadas y los pendientes de integración. Para registrar la siguiente entrega, añade su ficha a esta carpeta y enlázala en la tabla.

| Fecha de verificación | Entrega | Rama |
| --- | --- | --- |
| 2026-12-15 | [Identidad, sesiones y portafolio](2026-12-15-identidad-sesiones-portafolio.md) | `feature/base-seguridad-portafolio` |
| 2026-12-15 | [Validación del esquema de portafolio en UAT](2026-12-15-validacion-portafolio-uat.md) | `feature/validacion-portafolio-uat` |
| 2026-12-15 | [Resumen de portafolio vía Apex REST](2026-12-15-resumen-portafolio-apex-rest.md) | `feature/portafolio-resumen-apex` |
| 2026-12-15 | [Renta Fija vía Apex REST](2026-12-15-renta-fija-portafolio-apex-rest.md) | `feature/portafolio-renta-fija` |
| 2026-12-15 | [Traspaso para continuar con Renta Variable](traspaso-renta-variable.md) | `feature/portafolio-renta-variable` |

[Renta Variable vía Apex REST](2026-12-15-renta-variable-portafolio-apex-rest.md) preparada en `feature/portafolio-renta-variable`, con validación en UAT pendiente.

[Liquidez vía Apex REST](2026-12-15-liquidez-portafolio-apex-rest.md) implementada en `feature/portafolio-liquidez`, con pruebas Apex y GET real verificados en UAT.

[Vencimientos vía Apex REST](2026-12-15-vencimientos-portafolio-apex-rest.md) implementado en `feature/portafolio-vencimientos`, con pruebas Apex y datos visibles de escritorio cotejados en UAT.

[Estados de Cuenta](2026-12-16-estados-de-cuenta.md) verificado en UAT con listado por cortes y descarga de dos PDF autorizados.

[Mis Compras-Ventas](2026-12-16-mis-compras-ventas.md) con listado, detalle, filtros y paginación verificados en UAT. Cotejo visual del modal pendiente.

[Servicio al Cliente](2026-12-16-servicio-al-cliente.md) preparado con identidad local, inversiones del LWC y creación idempotente. Desplegado por el propietario y formulario cotejado con UAT. Pendiente asignar el permission set al usuario técnico para la conciliación interna de envíos. El MVP replica formulario y envío, sin historial de casos.

[Evaluación de Mi Asesor](../../salesforce-docs/inventario-mi-asesor.md): relación Account.Owner y campos verificados en lectura. La decisión posterior usa ficha y fotografía locales.

[Mi Asesor con catálogo local](2026-12-16-mi-asesor-local.md): tabla advisors, CLI de carga y consulta protegida, con 63 pruebas backend aprobadas. Desplegado por el propietario y probado contra UAT con catálogo/foto temporales; carga definitiva y cotejo visual pendientes.

[Análisis de activación administrativa](2026-12-16-analisis-activacion-usuarios.md): perfiles Admin/Cliente, selección múltiple administrativa e invitación por cuenta con email PN/PJ. Fase 1 limita cada usuario local a una sola cuenta; correos compartidos entre cuentas se bloquean para revisión. Incluye histórico de login para auditoría con consulta exclusiva de Admin. Gestión multiempresa y política de retención pendientes de definición. Diseño acordado; perfiles y cuenta única implementados en la parte 1, con lotes e histórico ampliado pendientes.

[Activación parte 1: perfiles y cuenta única](2026-12-16-activacion-parte1-perfiles.md): Admin/Cliente, auth/me y bootstrap Admin por CLI, con 69 pruebas backend aprobadas. Migración compartida, histórico ampliado y lotes pendientes.

[Activación parte 2: panel administrativo](2026-12-21-activacion-panel-admin.md): catálogo PN/PJ, selección y previsualización, invitaciones idempotentes y cuenta vinculada al aceptar. Wrapper Salesforce de lectura pendiente de validación y despliegue autorizado en UAT.

[Configuración Salesforce desde Admin](2026-12-21-configuracion-salesforce-admin.md): credenciales cifradas, prueba OAuth antes de guardar y renovación efectiva de la conexión en el proveedor real.

[Administración de asesores y catálogos Salesforce](2026-12-21-administracion-asesores.md): catálogo de cuentas y propietarios mediante REST SOQL, ficha local editable y fotografías desde Admin.

[Configuración administrativa de Postmark](2026-12-22-configuracion-postmark-admin.md): credenciales cifradas, comprobación de token, modo operativo y prueba explícita desde Admin.

[Proveedor Resend](2026-12-22-resend-proveedor-correo.md): selección del proveedor, conservación de credenciales Postmark y prueba explícita de envío.

[Google Workspace SMTP](2026-12-22-google-workspace-correo.md): autenticación con contraseña de aplicación, TLS obligatorio y proveedor activo único.
