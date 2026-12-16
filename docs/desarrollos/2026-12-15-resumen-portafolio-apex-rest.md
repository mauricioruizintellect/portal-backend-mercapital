# Resumen de portafolio vía Apex REST

La rama `feature/portafolio-resumen-apex` conecta NestJS con la clase `mc_PortafolioResumenRest` de `mercapitalUAT`. Sustituye la lectura SOQL genérica, porque Apex ya calcula fecha de corte, métricas y series.

## Qué cambió

| Área | Comportamiento |
| --- | --- |
| Ruta | `GET /api/v1/accounts/:accountId/portfolio/summary`. Comprueba la vinculación con `Accounts.require()` **antes** de llamar a Salesforce y envía solo el `AccountId` autorizado. |
| Transporte | `SalesforceTransport.apexGet()`: lectura con 8 s de margen, un reintento ante 429/502/503/504 o fallo de red, sin redirecciones. |
| Errores | `404 PORTFOLIO_NO_DATA` de Apex se conserva. Cualquier otro fallo (400, 401, 403, 500, cuerpo inválido) se devuelve como `503 SALESFORCE_UNAVAILABLE` sin detalles. |
| Validación | El `accountId` de la respuesta debe coincidir con el pedido (se normaliza 15 → 18). Fecha `YYYY-MM-DD` válida, importes decimales en texto, series bien formadas. Si no, 503. |
| Moneda | Salesforce no la envía. NestJS fija `USD` y lo documenta como pendiente de confirmación. |
| Eliminado | Lectura SOQL, `SF_MAPPING`, `SF_API_VERSION`, paginación de posiciones y cortes. |

## Pruebas

`tsc` y `npm test`: **25 de 25** pasan (PostgreSQL local con esquema temporal y Salesforce simulado). Cubren conservación decimal, rendimiento `null`, 404 de negocio frente a 404 de plataforma, ocultación de 400/401/403/500, reintento ante 429, cuenta ajena, respuesta malformada, Id inválido sin llamada y 403 de cuenta no vinculada.

## Conciliación con Experience Cloud (UAT)

El 15 de diciembre de 2026 se comparó la respuesta de NestJS con la pantalla de Resumen del LWC en `mercapitalUAT`, para una cuenta con corte al 16/11/2026. **Coinciden** la fecha, las cuatro métricas y los importes de los 4, 3, 14 y 8 segmentos de las series por tipo, plazo, emisor y sector. Las participaciones recalculadas sobre el total de cada serie coinciden con las mostradas. Las cuatro series suman el capital invertido y este más la liquidez suma el monto total. El rendimiento llega con decimales largos y la pantalla lo redondea a dos (8,12 %).

La cuenta parece contener datos reales, por lo que ni su Id, ni las cifras, ni la captura se guardan en el repositorio. La evidencia sintética de 300,00 / 13,00 / 313,00 / 6,80 sigue siendo la del caso de prueba.

Para la presentación en React: la pantalla usa punto de miles y coma decimal en importes y rendimiento, punto decimal en las participaciones, ordena las series de mayor a menor importe y rotula el rendimiento «(renta fija)» como texto fijo.

## Limitaciones

- No se probó contra `mercapitalUAT`: faltan credenciales, IP permitida y un `AccountId` con corte. Detalle en [pendientes](../../PENDIENTES_INTEGRACION.md).
- La autorización por cuenta depende solo de NestJS mientras la integración use un usuario administrador.
- Se emite un token por consulta.

## Siguiente paso

Prueba de aceptación en UAT: token, GET sin `accountId` (400), cuenta de prueba (200) y comparación con Experience Cloud. Después, los wrappers de Renta Fija, Renta Variable, Liquidez y Vencimientos.
