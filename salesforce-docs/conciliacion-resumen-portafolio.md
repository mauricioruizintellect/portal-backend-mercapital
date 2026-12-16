# Conciliación de Resumen en sandbox

Esta ficha permite comparar la página **Mi Portafolio** y una lectura autorizada de Salesforce para la misma cuenta sintética y el mismo corte. Los valores esperados se derivan del inventario y del código exportado. La columna de observación se completa durante la prueba. [Inventario](inventario-portafolio-home.md#cotejo-con-el-bundle-y-la-clase-exportados)

> **Resultado en UAT (2026-12-15):** la lectura de NestJS coincide con la pantalla del LWC para una cuenta con corte real. Detalle sin cifras en la [ficha de entrega](../docs/desarrollos/2026-12-15-resumen-portafolio-apex-rest.md). La tabla siguiente sigue siendo la plantilla del caso sintético.

## Datos de prueba

Usar una cuenta sintética y un corte del **15/06/2026**, con moneda USD para todos los importes del caso. Confirmar que la comunidad selecciona ese corte. Registrar su identificador como referencia de la prueba si está disponible mediante lectura autorizada.

| Posición | Renta | Nominal | Valor efectivo | Rendimiento | Plazo total | Días por vencer | Emisor | Sector |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Bono A | Fija | 40,00 | 30,00 | 4,00 % | 359 | 0 | Emisor Alfa | Financiero |
| Bono B | Fija | 60,00 | 70,00 | 8,00 % | 360 | 10 | Emisor Alfa | Financiero |
| Bono C | Fija | 50,00 | 45,00 | 14,00 % | 180 | −1 | Emisor Alfa | Financiero |
| Acción D | Variable | — | 200,00 | — | — | — | Emisor Delta | Vacío |

En el caso de prueba, los tres bonos comparten el tipo «Bono» y la posición variable usa «Acción». El único movimiento de liquidez tiene saldo anterior de 10,00 USD, crédito de 5,00 USD y débito de 2,00 USD. El resultado esperado es 13,00 USD, de acuerdo con la regla verificada en la clase de Liquidez. [Apex de Resumen](ResumenPortafolioController.cls) · [Apex de Liquidez](PortafolioLiquidezController.cls#L70)

## Valores para comparar

Capturar la pantalla con el perfil de cliente y registrar los valores literales de la lectura autorizada. Para cada gráfico, comparar el importe de cada segmento, el orden, el total de la serie y el porcentaje mostrado.

| Elemento | Propiedad de origen | Esperado | Pantalla | Lectura autorizada |
| --- | --- | --- | --- | --- |
| Fecha del título | `fechaCorte` | 15/06/2026 en pantalla, `2026-06-15` como dato | Pendiente | Pendiente |
| Total Capital Invertido (A) | `capitalInvertido` | 300,00 USD | Pendiente | Pendiente |
| Liquidez Disponible (B) | `liquidezDisponible` | 13,00 USD | Pendiente | Pendiente |
| Monto Total (A+B) | `montoTotal` | 313,00 USD | Pendiente | Pendiente |
| Rendimiento Ponderado Efectivo | `rendimientoPonderado` | 6,80 %. Los pesos de 30 y 70 se aplican a las tasas de 4 y 8. | Pendiente | Pendiente |
| Portafolio por tipo | `porTipo` | Acción 200, Bono 100. Total 300 USD. | Pendiente | Pendiente |
| Portafolio por plazo | `porPlazo` | Renta Variable 200, Renta Fija Largo Plazo 60, Renta Fija Corto Plazo 40. Total 300 USD. | Pendiente | Pendiente |
| Portafolio por emisor | `porEmisor` | Emisor Delta (ED) 200, Emisor Alfa (EA) 100. Total 300 USD. | Pendiente | Pendiente |
| Portafolio por sector | `porSector` | Financiero 100. Total 100 USD y único segmento al 100 %. | Pendiente | Pendiente |
| Valor Nominal Total del detalle de Renta Fija | `totalValorNominal` | 150,00 USD según el inventario de esa pestaña, que incluye el bono vencido. | Pendiente | Pendiente |

### Estados adicionales

| Escenario sintético | Qué verificar |
| --- | --- |
| Corte con capital cero y sin movimientos | La fecha identifica un corte existente. Contrastar el cero de liquidez con la lectura de origen. |
| Corte sin pesos válidos | El rendimiento de Apex es nulo y el LWC presenta «Sin datos». |
| Cuenta autorizada sin corte | Comparar el aviso de la comunidad y el estado propuesto para la API, `404 PORTFOLIO_NO_DATA`. El inventario explica por qué el LWC puede dibujar tarjetas junto al aviso. |
| Cuenta vinculada a otro usuario | La API del portal debe devolver `403 ACCOUNT_FORBIDDEN` antes de consultar Salesforce. |
| Proveedor indisponible | La API del portal debe distinguir la indisponibilidad de un corte vacío y conservar el estado de error. |

## Conciliación de Liquidez con dos movimientos

Este caso complementa el escenario de 13,00 USD. Usar dos movimientos del mismo día con instantes de creación distintos. El segundo movimiento tiene deliberadamente un saldo anterior distinto del saldo calculado de la primera fila. Así se distingue el cálculo por fila del cierre que alimenta Resumen.

| Orden de creación | Saldo anterior (USD) | Crédito (USD) | Débito (USD) | Liquidez mostrada en la fila (USD) |
| --- | ---: | ---: | ---: | ---: |
| Primero | 10,00 | 5,00 | 2,00 | 13,00 |
| Segundo | 20,00 | Nulo | 4,00 | 16,00 |

Para ese corte, **la tarjeta B y el total de Liquidez deben mostrar 9,00 USD**. El total de créditos es 5,00 y el de débitos es 6,00. El detalle devuelve nulo como crédito de la segunda fila y lo trata como cero para calcular. Verificar también un corte existente sin movimientos y una cuenta autorizada sin corte. En ambos casos el detalle devuelve ceros iniciales. La fecha se asigna únicamente cuando encuentra un corte. [Consulta y cálculos](PortafolioLiquidezController.cls#L20)

## Evidencia por obtener

- Capturas de Resumen en escritorio y móvil con perfil de cliente y datos sintéticos.
- Metadatos de `Monto_Total__c`, `Monto_Total_Renta_Fija__c` y `Monto_Total_Renta_Variable__c` de `Portafolio_Corte__c` para confirmar la composición de A.
- Confirmación de la moneda efectiva y de la lectura autorizada disponible para los resultados calculados en Apex. Si el sandbox solo ofrece los campos de origen, registrar las métricas calculadas como pendientes de integración.
