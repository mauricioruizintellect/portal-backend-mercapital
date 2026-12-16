# Renta Fija vía Apex REST

La rama `feature/portafolio-renta-fija` añade la pestaña Renta Fija de Mi Portafolio. Sigue el patrón de [Resumen](2026-12-15-resumen-portafolio-apex-rest.md) y se apila sobre su PR.

## Qué cambió

| Área | Comportamiento |
| --- | --- |
| Salesforce (`formularioMerca`, rama `feature/apex-rest-renta-fija-portafolio`) | `mc_PortafolioRentaFijaRest` delega en `PortafolioRentaFijaController.getDetalleRentaFija`, con prueba Apex, permission set y manifiesto. Desplegada en UAT por el equipo de Salesforce. |
| Ruta NestJS | `GET /api/v1/accounts/:accountId/portfolio/fixed-income`. Autoriza la cuenta antes de llamar a Salesforce. |
| Respuesta | `cutDate`, `investments[]` (`issuer`, `purchaseDate`, `maturityDate`, `type`, `yieldPercent`, `nominalValue`, `memoUrl`), `totalNominalValue` y `weightedYieldPercent`. Los nulos de origen se conservan. |
| Orden | El de Salesforce (fecha de compra descendente). El reordenamiento de la tabla es del cliente. |
| Vencidas | El detalle incluye posiciones vencidas, a diferencia de Resumen. Nominal 150,00 frente a capital 100,00 en el caso sintético. |
| Enlace de memo | Solo se publica si es https. Otro esquema o texto inválido se convierte en `null` sin fallar la respuesta. |
| Proveedor real | `read()` compartido con Resumen: un token, comprobación de cuenta y de Id de 15 y 18 caracteres. |

## Corrección incluida

La validación de `cutDate` lanzaba `RangeError` con fechas imposibles como `2026-13-40`, que habría salido como 500. Ahora es 503, y Resumen tiene la prueba. El fallo estaba en el PR de Resumen.

## Pruebas

`tsc` y `npm test`: **29 de 29**. Nuevas: ruta y orden, nulos y lista vacía, enlaces https, cuenta ajena, 404 de negocio y nueve formas de respuesta malformada. La prueba de integración comprueba el 403 de una cuenta no vinculada.

## Limitaciones

- Conciliado con la pestaña del LWC. Falta repetir en móvil y con casos vacíos.
- Entre filas con la misma fecha de compra el orden no es estable: la consulta del controlador no desempata y no se modifica (restricción del proyecto). El cliente debe ordenar con su propio desempate.
- Las pruebas Apex no fijan `memoUrl` porque `Emisor__c.URL_Memo_Financieto__c` no está en el proyecto SFDX local.
- Misma advertencia de Resumen: el controlador de la comunidad lee en `without sharing` y la identidad temporal es administradora, así que la autorización por cuenta depende de NestJS.

## Prueba en UAT

Cuenta con corte real, a través de NestJS: 200, fecha de corte, lista de posiciones con enlaces de memo https, nominal total y rendimiento ponderado. Comprobación cruzada con Resumen: el nominal total del detalle excede al importe de renta fija de Resumen exactamente en las dos posiciones vencidas, y el rendimiento ponderado del detalle difiere del de Resumen por incluirlas. Es lo que predice el inventario. **Conciliación con el LWC:** coinciden las 17 filas (emisor, fechas, tipo, rendimiento, nominal), qué filas llevan enlace de memo, el nominal total y el rendimiento ponderado. El LWC formatea el rendimiento con dos decimales (`7.0996` se ve `7,10%`). Única diferencia: el orden entre filas que comparten fecha de compra, que Apex no fija. No se guardan cifras ni emisores porque la cuenta parece real.

**Incidente.** El primer intento falló con `invalid_app_access`: el despliegue de la política de la External Client App reinició la preautorización de usuarios. Se repitió en Setup y el manifiesto de clases dejó de incluir la app.

## Siguiente paso

Renta Variable.
