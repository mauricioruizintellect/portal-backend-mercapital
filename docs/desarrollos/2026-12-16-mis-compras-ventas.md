# Mis Compras-Ventas

Las ramas `feature/mis-compras-ventas` de NestJS y `feature/apex-rest-compras-ventas` de SFDX preparan el tercer tab principal del portal. La vista de Experience Cloud usa el LWC misComprasVentas, cuyo código se consultó mediante Tooling API en UAT junto con MisComprasVentasController.

## Funciones

El LWC muestra órdenes de los últimos 24 meses, orden inicial por fecha descendente, con número de orden, fecha, tipo, tipo de valor, emisor y nominal. Cada número abre un modal de datos generales, financieros y liquidación/comisiones. El controlador entrega hasta 500 órdenes y su total nominal.

El wrapper nuevo mc_MisComprasVentasRest llama a getResumenOrdenes para el listado y a getDetalleOrden para el modal. La cuenta se exige explícitamente y se comprueba en modo usuario. El detalle comprueba la pertenencia y visibilidad de la orden antes de llamar al controlador existente. Las clases y LWC existentes se conservan.

NestJS ofrece GET /api/v1/accounts/:accountId/transactions y GET /api/v1/accounts/:accountId/transactions/:orderId. Ambas rutas autorizan cuenta y sesión antes de consultar. El listado tiene filtros inclusivos de fecha y Compra/Venta y paginación de 25 filas por defecto, máximo 50. Esas operaciones se aplican al conjunto máximo de 500 recibido del controlador. El total sourceTotalNominalValue procede de Salesforce y conserva su alcance previo a los filtros. sourceLimitReached avisa si se llegó al límite del controlador.

Los importes y comisiones incluyen USD, y cantidades, precio y porcentajes se conservan como cadenas decimales exactas. Se validan cuenta y orden devueltas y los nulos, fechas y decimales de origen. La respuesta es no-store. El caso simulado tiene una compra y una venta con detalle.

## Verificación y limitaciones

Compilación, tipos y **52 de 52 pruebas locales** aprobadas con Node 24 y PostgreSQL. Cubren filtros, rango inválido, paginación, límite, vacío, nulos, precisión, respuesta ajena o malformada y control de acceso HTTP. El wrapper y su prueba pasan la comprobación de sintaxis de Prettier.

El controlador existente opera without sharing. La identidad técnica configurada pudo consultar el listado y un detalle en UAT. El listado puede excluir órdenes antiguas dentro de los 24 meses si se supera el límite de 500, y los empates de fecha carecen de orden estable entre consultas. La paginación por posición refleja ese comportamiento de origen y debe revalidarse si cambia el historial.

El propietario desplegó las clases. Pasaron las dos pruebas Apex con datos sintéticos, que comprueban paridad de totales, detalle propio, rechazo de cuenta ajena y lista vacía. El GET real devolvió 200 y no-store con las credenciales de integración. El detalle de una orden también fue validado por el adaptador real de NestJS. Queda pendiente la conciliación visual del modal y de los campos de texto del listado.


## Cotejo de escritorio con UAT

Para la cuenta indicada por el propietario, coinciden las 14 filas en fecha, tipo Compra/Venta y nominal, además del total de origen. La comparación usa los centavos visibles y admite cambios entre filas de igual fecha. La prueba confirmó orden descendente de fecha y que la cuenta queda por debajo del límite de 500. Se verificaron el filtro con cuatro ventas y una segunda página de cinco filas, conservando el total de origen.

El listado admite códigos repetidos en filas distintas y usa orderId como identidad de cada registro. La captura confirma las seis columnas y el enlace en el número de orden. Los importes se alinean a la derecha y la nota indica 24 meses de historial. Se verificaron también 401 sin token y 400 con cuenta malformada.

Los datos se procesaron en memoria y los identificadores de cuenta, emisores y valores reales se excluyen de la ficha. Los números de orden, los nombres de emisor, los tipos de valor y el contenido visible del modal requieren su propio cotejo visual. La vista móvil y los casos vacíos en pantalla siguen pendientes.


## Prueba HTTP del backend con Salesforce UAT

Se levantó NestJS en loopback con un esquema temporal de PostgreSQL, correo simulado y Salesforce real. Se completó invitación, contraseña, login y OTP de una identidad sintética vinculada únicamente a la cuenta autorizada.

El listado y detalle respondieron 200 a través de las rutas del backend. Se verificaron las 14 filas del listado, filtro de ventas, segunda página, rango inclusivo de fechas y no-store. Las respuestas de control fueron 401 sin sesión, 403 para cuenta no vinculada, 400 para fecha imposible o tamaño de página excesivo y 404 para una orden sintética inexistente del mismo tipo de objeto.

El esquema de prueba se eliminó al finalizar. Se ejecutaron además las 52 pruebas locales, compilación y tipos. Esta comprobación se limitó al backend y a lecturas de UAT.
