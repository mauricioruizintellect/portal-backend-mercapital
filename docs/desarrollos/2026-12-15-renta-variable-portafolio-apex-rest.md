# Renta Variable vía Apex REST

La rama `feature/portafolio-renta-variable` prepara `GET /api/v1/accounts/:accountId/portfolio/equity`. Autoriza primero la sesión y cuenta y entrega dos bloques, resumen por emisor y detalle de inversiones, obtenidos de una sola llamada al wrapper nuevo de Salesforce.

Se eligió un wrapper para las dos secciones que muestra la pestaña. En `formularioMerca`, rama `feature/apex-rest-renta-variable-portafolio`, `mc_PortafolioRentaVariableRest` llama una vez a cada método de `PortafolioRentaVariableController`. Las clases y LWC existentes se preservan. El wrapper conserva nulos y serializa los decimales como texto. Incluye prueba, metadatos, acceso en permission set y manifiesto. El propietario realizó el despliegue en UAT y las pruebas posteriores verificaron la ruta.

El backend fija USD como moneda acordada, conserva cantidades como texto decimal, admite enlaces https y valida que ambas fechas de corte coincidan. Los métodos existentes seleccionan su corte de manera independiente. Una coincidencia de fechas no permite detectar Ids de corte diferentes con la misma fecha.

## Verificación

Node 24, compilación, verificación de tipos y suite local con PostgreSQL. **33 de 33 pruebas pasan**. Las nuevas cubren un GET con ambas secciones, precisión, cantidades, nulos, enlaces, listas vacías, respuesta malformada, cuenta cruzada, fechas incoherentes y autorización HTTP. El formateador Apex comprueba sintaxis de wrapper y prueba. Tras el despliegue realizado por el propietario, las cuatro pruebas Apex pasaron en UAT. Con las credenciales de integración locales, el GET devolvió 200 y el adaptador real de NestJS validó ambas secciones, primero con listas vacías y después con posiciones. Se verificaron además 400 para cuenta malformada y 401 sin token. La cuenta se seleccionó mediante lectura de identificadores y se procesó solo en memoria. Las capturas de escritorio se cotejaron con una respuesta de UAT que coincide en fecha de corte, conteos y totales. Véase el alcance de la comparación al final de esta ficha.

## Siguiente comprobación

Conciliar ambas secciones con una cuenta sintética, incluidos precios distintos para el mismo emisor y un corte sin posiciones. El PR de Renta Fija del proyecto SFDX sigue pendiente de la decisión de su propietario.

## Referencia de escritorio de las dos tablas

Las capturas compartidas muestran el resumen por emisor y el detalle con la misma fecha de corte. La estructura, las columnas y las flechas de orden coinciden con las plantillas y el JavaScript de los LWC revisados en el proyecto SFDX.

| Sección | Columnas en orden | Orden inicial |
| --- | --- | --- |
| Resumen por emisor | Emisor, Precio Mercado, Valor Efectivo, Cantidad, Boletín de la Acción | Emisor ascendente, con indicador ▲. |
| Detalle de inversiones | Emisor, Fec. Compra, Tipo, Precio Compra, Precio Mercado, Cantidad, Valor Efectivo, Boletín de la Acción | Fecha de compra descendente, con indicador ▼. |

El resumen incluye el aviso sobre los activos bajo la subcuenta de Mercapital y la gestión de consolidación con el custodio. El detalle incluye el aviso sobre dividendos en acciones contabilizados a valor nominal en Precio Compra. Sus textos completos están en las constantes de ambos LWC y deben acompañar la réplica. Las cabeceras permiten cambiar el orden en el cliente.

Los importes se alinean a la derecha, se presentan en USD con formato `es-EC` y las cantidades tienen dos decimales. Las fechas usan día/mes/año. El resumen presenta el total en una fila inferior resaltada. El detalle muestra su total debajo de la tabla. La celda de boletín muestra un icono PDF enlazado cuando existe URL. Las plantillas abren el enlace en otra pestaña con `noopener noreferrer`.

Las capturas sirven como evidencia visual de escritorio. La lectura inicial seleccionó otra cuenta mediante una consulta sin un identificador persistido. Para el cotejo se buscó la respuesta con la fecha, los conteos y los totales de las capturas. Los nombres e importes de las capturas se excluyen de los ejemplos versionados. Quedan pendientes la comparación de nombres de emisor y la vista móvil.


## Conciliación de las capturas con UAT

Se encontró una respuesta con el mismo corte de las capturas, siete grupos por emisor y veinte inversiones. Después se repitió el GET usando directamente el Id proporcionado por el propietario y se confirmaron la fecha, los conteos, los valores del resumen y ambos totales. El identificador queda excluido del documento versionado. Coinciden los precios de mercado, valores efectivos, cantidades, presencia de boletín y total del resumen. En el detalle coinciden las fechas de compra, tipos, precios de compra y mercado, cantidades, valores efectivos, presencia de boletín y total.

La comparación del detalle se realizó también como conjunto de filas. El orden exacto difiere y las compras con igual fecha carecen de desempate en el controlador. La prueba de valores se basó en el formato visible de dos decimales. Las cifras y los identificadores se procesaron en memoria. Los nombres de emisor y los destinos concretos de los enlaces quedan fuera de esta comprobación.
