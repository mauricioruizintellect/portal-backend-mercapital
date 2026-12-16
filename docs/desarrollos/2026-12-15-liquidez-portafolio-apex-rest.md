# Liquidez vía Apex REST

La rama `feature/portafolio-liquidez` incorpora `GET /api/v1/accounts/:accountId/portfolio/liquidity`, con validación de sesión y cuenta antes de la consulta al proveedor. Entrega movimientos ordenados por Salesforce y totales de débito, crédito y cierre, conservando nulos de origen e importes exactos en USD.

En `formularioMerca`, la rama `feature/apex-rest-liquidez-integracion` recupera la clase, prueba y contrato preparados en el commit `556b555`. Agrega el acceso a la clase nueva al permission set de integración y añade wrapper y prueba al manifiesto. La ruta delega directamente en `PortafolioLiquidezController.getDetalleLiquidez(accountId)`.

## Verificación

Compilación, verificación de tipos y **37 de 37 pruebas locales** aprobadas con Node 24 y PostgreSQL. Se verifican autorización HTTP por cuenta, cabecera privada, orden, nulos, precisión, corte vacío, respuestas inválidas y errores de proveedor. La prueba discriminante entrega saldos por fila de 13,00 y 16,00 USD y conserva el cierre de 9,00 calculado por Salesforce. El proveedor simulado habitual mantiene el caso de un movimiento y cierre de 13,00 para conciliar con Resumen.

La sintaxis de las dos clases Apex pasó la comprobación de Prettier en SFDX. El propietario desplegó las clases en UAT. Pasaron las cinco pruebas Apex y el GET real con las credenciales de integración devolvió 200 con movimientos. El adaptador real de NestJS validó los datos y se comprobó que el cierre coincide con la tarjeta B de Resumen para la misma cuenta y corte. Los importes se compararon en memoria. Para revisar el contrato de origen, consultar `docs/contrato-apex-rest-liquidez.md` en el repositorio Salesforce.

## Comprobación en UAT

La ruta devolvió 400 para una cuenta malformada y 401 sin token. La respuesta HTTP de Salesforce incluye `no-cache,must-revalidate,max-age=0,no-store,private`. La comprobación inicial de igualdad exacta con `no-store` dio falso, pero la inspección de directivas confirmó que contiene `no-store`. La captura de escritorio de Experience Cloud se cotejó con la misma cuenta indicada por el propietario. La vista móvil y el comportamiento de empates de fecha/creación requieren su propia comprobación.


## Conciliación de escritorio

La captura muestra un movimiento. Coinciden con el GET real la fecha del corte, la fecha del movimiento, el saldo anterior, el débito, el crédito, la liquidez por fila y los tres totales. El cierre coincide además con la tarjeta B de Resumen para ese corte. La comparación usa el formato visible de dos decimales, incluido el formato cero del LWC para un importe nulo. Se procesaron los valores en memoria. El cotejo literal de la descripción queda pendiente.

La réplica debe mostrar las columnas Fecha, Descripción, Saldo Anterior, Débito, Crédito y Liquidez Disponible, en ese orden. Fecha inicia ascendente con indicador ▲ y las cabeceras permiten ordenar desde el cliente. Los importes se alinean a la derecha. El pie muestra totales de débito, crédito y liquidez y deja vacía la celda de saldo anterior.

El título incorpora la fecha de corte en formato día/mes/año. El aviso de la plantilla dice «En caso de tener un saldo a favor, éste será acreditado a su cuenta bancaria o reinvertido según sus instrucciones.». La plantilla y el JavaScript del bundle detalleLiquidez del proyecto SFDX confirman esas etiquetas y comportamiento. Quedan pendientes el cotejo de la descripción, los casos vacíos en pantalla y la vista móvil.
