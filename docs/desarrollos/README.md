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
