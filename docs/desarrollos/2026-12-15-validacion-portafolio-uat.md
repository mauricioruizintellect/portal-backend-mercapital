# Validación de Mi Portafolio en UAT

El alias `mercapitalUAT` respondió a Salesforce CLI y la consulta a `Organization.IsSandbox` devolvió `true`. El 15 de diciembre de 2026 se consultaron el esquema y las clases Apex. Las comprobaciones usaron los permisos del usuario de la sesión CLI. El usuario de integración y el perfil de cliente requieren sus propias pruebas.

| Comprobación | Resultado |
| --- | --- |
| Corte | `Portafolio_Corte__c` admite consultas. `Cuenta__c` referencia a `Account` y `Corte__c` es `Date`. |
| Capital invertido (A) | `Monto_Total__c` es una fórmula de moneda con precisión 18 y escala 2 que suma los subtotales fijo y variable. Los XML locales del proyecto SFDX aclaran que ambos subtotales acumulan `Portafolio_EECC__c.Monto_Total__c`. Renta fija incluye las posiciones con `PlazoVencer__c >= 0`. |
| Posiciones y liquidez | Los dos objetos admiten consultas en UAT y cada uno referencia a `Portafolio_Corte__c` mediante un campo de relación. Los importes inspeccionados tienen escala 2. |
| Moneda | El esquema visible de los tres objetos carece de `CurrencyIsoCode`. Confirmar la moneda efectiva con el administrador. La configuración visual USD del LWC describe la presentación. |
| Apex | El cuerpo de `ResumenPortafolioController` y `PortafolioLiquidezController` coincide con el SFDX local tras normalizar espacios al final de línea. Ninguna de las 42 clases visibles que contienen «Portafolio» o «Liquidez» en el nombre declara `@RestResource`. La búsqueda tiene ese alcance. Queda confirmar el catálogo de rutas con el responsable de Salesforce. |

## Avance de la integración

1. La primera lectura directa puede obtener el Id, la fecha de negocio y el capital de un corte para una cuenta sintética. Usar el Id del corte para leer los hijos, conservando la vinculación con la cuenta autorizada. El adaptador genérico de NestJS necesita entender esas relaciones y la fecha de negocio antes de usar ese esquema.
2. Restan por conciliar los resultados que ya calcula Apex. El equipo de Salesforce puede confirmar una ruta REST existente o aprobar en UAT una ruta de lectura de Resumen que reutilice la lógica del LWC. La ruta propuesta delega en el método que usa el LWC y devuelve la cuenta, la fecha del último corte, la moneda, las cuatro métricas y los segmentos. La integración debe comprobar permisos efectivos sobre cuenta, registros y campos.
3. Comparar Experience Cloud y la lectura disponible para la misma cuenta sintética y el mismo corte. La ficha incluye los valores esperados y los casos vacíos. [Ficha de conciliación](../../salesforce-docs/conciliacion-resumen-portafolio.md)

La evidencia de esta etapa proviene de consultas de metadatos en UAT y de XML locales del proyecto SFDX. La conciliación con registros sintéticos, la validación visual y la autorización del usuario técnico siguen pendientes.

La implementación de la ruta de Resumen tiene un encargo separado para el agente que trabaje en el proyecto SFDX. [Plan de Apex REST](../../salesforce-docs/plan-apex-rest-resumen.md)
