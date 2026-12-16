# Vencimientos vía Apex REST

La rama `feature/portafolio-vencimientos` prepara `GET /api/v1/accounts/:accountId/portfolio/maturities`. La autorización por sesión y cuenta precede a Salesforce. El adaptador entrega pagos, capital e interés de los tres meses completos alrededor del corte, conservando los valores calculados por el controlador existente.

En `formularioMerca`, rama `feature/apex-rest-vencimientos`, la clase nueva `mc_PortafolioVencimientosRest` llama una vez a `PortafolioVencimientosController.getDetalleVencimientos`. Incluye prueba Apex, metadatos, acceso en permission set, manifiesto y contrato. Las clases y LWC existentes se conservan.

## Pruebas

Compilación y verificación de tipos con Node 24. **40 de 40 pruebas locales** aprobadas con PostgreSQL. Los nuevos casos verifican la ventana diciembre–enero–febrero, meses inválidos, respuestas malformadas, fechas, decimales largos, datos vacíos, cuenta cruzada y autorización HTTP. La prueba Apex preparada verifica límites de meses, cambio de año, pagos fuera de ventana, capital nulo normalizado por Salesforce y paridad con la llamada del LWC.

Las dos clases nuevas pasan la comprobación de sintaxis de Prettier. Tras el despliegue del propietario, pasaron las cuatro pruebas Apex en UAT. El GET real con credenciales de integración respondió 200 y el adaptador de NestJS validó el contrato.

## Activación

La ruta ya está desplegada y responde con la identidad técnica configurada. Se verificaron 400 para una cuenta malformada, 401 sin token y la directiva no-store en la respuesta HTTP.

Con esta implementación local, el backend ofrece las cinco secciones de Portafolio. Vencimientos tiene pruebas Apex aprobadas y sus valores visibles fueron cotejados con la captura de escritorio. Quedan por cotejar nombres de emisor, vistas móviles y estados vacíos en pantalla. Los controladores eligen por separado su último corte y carecen de desempate. Un mismo día de corte puede corresponder a registros diferentes.


## Conciliación de la captura

Para la misma cuenta indicada por el propietario, coinciden la fecha de corte y los períodos de octubre, noviembre y diciembre de 2026. Las ocho filas de «Mes de corte y anterior» y las cuatro de «Próximo mes» coinciden en fecha, capital e interés, con orden ascendente de fecha. La comparación de filas admite variaciones entre pagos del mismo día, ya que el controlador carece de desempate.

Coinciden también los cuatro totales de las tablas y las tres sumas mensuales que aparecen sobre las barras. La comparación usó aritmética entera de centavos para los valores visibles y los datos se procesaron en memoria. Una comprobación inicial formateó cero como «.00» y se corrigió en el script de conciliación antes de confirmar los resultados.

La referencia visual dispone el gráfico sobre las dos tablas. Los períodos se muestran como mes abreviado/año, con interés azul y capital naranja. Cada tabla presenta Emisor, Transacción, Capital e Interés, orden inicial por Transacción ascendente y totales al pie. Los nombres de emisor, la altura geométrica de las barras y el comportamiento móvil requieren comprobación adicional.
