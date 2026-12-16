# Alcance del MVP de Mi Portafolio

El MVP debe reproducir la experiencia de Mi Portafolio que ve un cliente en Experience Cloud. La referencia de aceptación es UAT con perfil de cliente, la misma cuenta sintética y los mismos datos disponibles. Resumen es la primera entrega de implementación. El MVP abarca las cinco pestañas de Portafolio y las cuatro secciones adicionales de la navegación principal.

## Portafolio

| Pestaña | Comportamiento que debe coincidir con Experience Cloud | Método Apex de referencia |
| --- | --- | --- |
| Resumen | Fecha de corte, cuatro tarjetas y gráficos por tipo, plazo, emisor y sector, con leyendas, importes y participaciones. | `ResumenPortafolioController.getResumen` |
| Renta Fija | Tabla con sus columnas, totales, rendimiento y enlace a memo financiero cuando corresponda. | `PortafolioRentaFijaController.getDetalleRentaFija` |
| Renta Variable | Resumen por emisor y tabla de inversiones, con cantidades, precios, valor efectivo y boletín cuando corresponda. | `PortafolioRentaVariableController.getResumenPorEmisor` y `getDetalleRentaVariable` |
| Liquidez | Movimientos en el mismo orden, importes por fila y saldo de cierre del corte, que coincide con la tarjeta B para el mismo conjunto de movimientos. | `PortafolioLiquidezController.getDetalleLiquidez` |
| Vencimientos | Listados del mes anterior y del corte, listado del mes siguiente y gráfico mensual de capital e interés. | `PortafolioVencimientosController.getDetalleVencimientos` |

Las clases REST nuevas delegan en los métodos existentes que llaman los LWC. Sus responsabilidades son validar, autorizar y serializar la lectura. Los controladores actuales y los LWC quedan intactos. Cada método conserva la selección de corte que ofrece a la comunidad. Para la prueba comparativa, usar una cuenta con un último corte inequívoco. [Inventario de Portafolio](inventario-portafolio-home.md) · [Plan Apex REST de Resumen](plan-apex-rest-resumen.md)

## Otras secciones de la navegación

| Sección | Alcance dentro del MVP | Evidencia pendiente en UAT |
| --- | --- | --- |
| Estados de Cuenta | Reproducir listado y descarga de los estados autorizados. | Vista de lista y detalle, acciones visibles, origen de los PDFs y permisos. |
| Mis Compras-Ventas | Reproducir la consulta del historial con sus columnas, filtros y orden visibles. | Ejemplos sintéticos de compra y venta y trazabilidad de los campos. |
| Servicio Al Cliente | Reproducir el formulario del LWC y el envío de solicitudes, sin historial ni detalle de casos propios. | Tipos e inversiones conciliados en UAT. Creación real y notificaciones pendientes de autorización explícita. |
| Mi Asesor | Reproducir la tarjeta del LWC con ficha y foto locales; el correo del Owner identifica al asesor. | [Implementación](../docs/desarrollos/2026-12-16-mi-asesor-local.md). REST y ambos GET del backend verificados contra UAT con datos locales temporales. Pendientes carga definitiva y cotejo visual. |

## Criterios de aceptación

- Revisar lado a lado Experience Cloud y el portal en escritorio y móvil. Comparar navegación, pestaña inicial, orden de secciones, etiquetas, columnas, filtros, leyendas y acciones observadas con perfil de cliente.
- Comparar fecha, moneda, precisión, contenido y totales para los mismos registros. Aplicar en React los formatos de presentación observados. Las métricas calculadas por Salesforce se consumen como resultados de origen.
- Probar los estados de carga, contenido, ausencia de datos, error y acceso denegado. Conservar la validación de sesión y cuenta del portal. Documentar como pendientes las diferencias que necesiten una decisión de negocio o evidencias adicionales.
- Cerrar la conciliación de cada pestaña y sección con evidencia sintética. La captura actual cubre Resumen de escritorio. Las demás vistas se cotejarán con el LWC y la sesión de cliente antes de dar cada entrega por aceptada. [Referencia de escritorio](inventario-portafolio-home.md#referencia-visual-de-escritorio) · [Ficha de conciliación de Resumen](conciliacion-resumen-portafolio.md)
