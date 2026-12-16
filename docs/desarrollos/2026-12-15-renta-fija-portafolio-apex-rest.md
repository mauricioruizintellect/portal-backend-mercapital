# Renta Fija vía Apex REST

La rama `feature/portafolio-renta-fija` añade la pestaña Renta Fija de Mi Portafolio. Sigue el patrón de [Resumen](2026-12-15-resumen-portafolio-apex-rest.md) y se apila sobre su PR.

## Qué cambió

| Área | Comportamiento |
| --- | --- |
| Salesforce (`formularioMerca`, rama `feature/apex-rest-renta-fija-portafolio`) | `mc_PortafolioRentaFijaRest` delega en `PortafolioRentaFijaController.getDetalleRentaFija`, con prueba Apex, permission set y manifiesto. **No desplegado ni validado.** Solo se comprobó su sintaxis con `prettier-plugin-apex`. |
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

- La clase REST **no está en UAT**: el GET real no se ha probado. Los valores esperados son los del caso sintético.
- Las pruebas Apex no fijan `memoUrl` porque `Emisor__c.URL_Memo_Financieto__c` no está en el proyecto SFDX local.
- Misma advertencia de Resumen: el controlador de la comunidad lee en `without sharing` y la identidad temporal es administradora, así que la autorización por cuenta depende de NestJS.

## Siguiente paso

Autorizar `sf project deploy start --dry-run` con las pruebas de Renta Fija y Resumen. Luego desplegar, asignar el permission set, consultar la cuenta de prueba y comparar con la pestaña del LWC: columnas, orden, totales y rendimiento. Después, Renta Variable.
