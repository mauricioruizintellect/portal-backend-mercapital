# Plan para implementar Apex REST de Resumen

> **Estado (2026-12-15):** la clase REST ya está publicada en UAT y NestJS la consume. La respuesta **no incluye `moneda`** (NestJS fija USD). Prevalece la [ficha de entrega](../docs/desarrollos/2026-12-15-resumen-portafolio-apex-rest.md) y `docs/conexion-nest-salesforce-uat.md` del proyecto SFDX. Este plan se conserva como registro del encargo.

## Encargo para el agente

Este encargo cubre la primera entrega de Apex REST. Las cinco pestañas de Portafolio y las demás secciones de la navegación forman parte del MVP. [Alcance y criterios de aceptación del MVP](alcance-mvp-mi-portafolio.md)

Implementa en `/Users/borisruiz/Documents/Trabajos adicionales/formularioMerca` un **GET autenticado de solo lectura** que entregue Resumen de Mi Portafolio a NestJS. Usa `mercapitalUAT` como sandbox objetivo. Inspecciona primero el estado de Git y las instrucciones del proyecto. Conserva los cambios locales existentes y crea la rama acordada para la implementación. Prepara el código, las pruebas y el manifiesto. El despliegue y la asignación del permission set requieren autorización explícita.

En UAT, `Corte__c` es `Date`, `Cuenta__c` referencia a `Account` y las posiciones y movimientos son hijos de `Portafolio_Corte__c`. Las clases de Resumen y Liquidez exportadas fueron cotejadas con UAT. Usa como referencia la [verificación en UAT](../docs/desarrollos/2026-12-15-validacion-portafolio-uat.md) y la [ficha de conciliación sintética](conciliacion-resumen-portafolio.md).

**Restricción de implementación.** Agrega una clase REST nueva que llame directamente a `ResumenPortafolioController.getResumen(accountId)`, el mismo método que usa el LWC. Las clases Apex existentes y los LWC quedan intactos. El wrapper se limita a validar la solicitud, autorizar el acceso y serializar la respuesta. Todo cálculo de negocio permanece en los métodos actuales.

## Contrato propuesto

```http
GET /services/apexrest/mercapital/v1/portafolio/resumen?accountId={AccountId}
Accept: application/json
Authorization: Bearer <token del usuario de integración>
```

- `accountId` es el único parámetro admitido y debe ser un Id de `Account`. Léelo con `RestContext.request` desde un `@HttpGet` sin argumentos. La selección del último corte queda a cargo del método existente. El contrato representa únicamente esa lectura. [Referencia de Apex REST](https://developer.salesforce.com/docs/platform/apex-dev/references/apex-dev/apex-rest-methods.html)
- La respuesta devuelve `accountId`, `fechaCorte` como `YYYY-MM-DD`, la moneda confirmada, las cuatro métricas y las cuatro listas de segmentos. El DTO de Apex entrega la fecha de corte. Serializa importes y rendimiento como cadenas decimales, conservando los nulos. El rendimiento mantiene la unidad entregada por Apex. Usa `RestContext.response` para fijar estado, JSON y `Cache-Control: no-store`.
- Confirma con el propietario cuál es la moneda efectiva. En UAT, `CurrencyIsoCode` quedó ausente en el esquema visible de los tres objetos. Si se confirma una moneda única, usa una configuración explícita del lado Salesforce. A continuación, USD corresponde al caso sintético.

```json
{
  "accountId": "<Id de Account de prueba>",
  "fechaCorte": "2026-06-15",
  "moneda": "USD",
  "capitalInvertido": "300.00",
  "liquidezDisponible": "13.00",
  "montoTotal": "313.00",
  "rendimientoPonderado": "6.80",
  "porTipo": [{"etiqueta":"Acción","valor":"200.00"},{"etiqueta":"Bono","valor":"100.00"}],
  "porPlazo": [{"etiqueta":"Renta Variable","valor":"200.00"},{"etiqueta":"Renta Fija Largo Plazo","valor":"60.00"},{"etiqueta":"Renta Fija Corto Plazo","valor":"40.00"}],
  "porEmisor": [{"etiqueta":"Emisor Delta (ED)","valor":"200.00"},{"etiqueta":"Emisor Alfa (EA)","valor":"100.00"}],
  "porSector": [{"etiqueta":"Financiero","valor":"100.00"}]
}
```

| Estado | Criterio |
| --- | --- |
| 200 | Corte autorizado. Listas vacías si el corte existe y carece de posiciones. Un rendimiento ausente se expresa como `null`. |
| 400 | Falta `accountId`, el Id es inválido o se recibió un parámetro ajeno al contrato. |
| 401 / 403 | Salesforce valida la sesión y el acceso a la clase. Permisos insuficientes para las lecturas requeridas devuelven un error sin datos financieros. |
| 404 | Cuenta fuera del alcance autorizado o cuenta autorizada sin corte. Solo en el segundo caso confirmado, devolver `PORTFOLIO_NO_DATA`. |
| 500 | Fallo interno. Devuelve un código estable de error sin detalles de consultas, credenciales ni datos del cliente. |

### Datos que consume la vista Resumen

La captura de escritorio confirma que la vista presenta las cuatro métricas por separado y cuatro gráficos, por tipo, plazo, emisor y sector. Mantén ese contrato de datos. [Referencia visual de escritorio](inventario-portafolio-home.md#referencia-visual-de-escritorio)

- Cada serie entrega todos sus segmentos con `etiqueta` y `valor` decimal. React ordena por importe y obtiene el total y la participación a partir de **su propia serie**. El caso sintético incluye una posición sin sector para comprobar que el total por sector puede diferir del capital invertido.
- REST entrega fecha e importes sin formato de pantalla. Por ejemplo, React presenta `2026-06-15` como `15/06/2026`, el rendimiento `"6.80"` como `6,80%` y una participación calculada como `66.7%`. El diseño de la cuadrícula, la paleta y las leyendas corresponden a la interfaz.

## Implementación

1. Crea `MercapitalPortafolioResumenRest` o usa el nombre acordado en SFDX. Tras validar y autorizar `accountId`, llama a `ResumenPortafolioController.getResumen(accountId)` una sola vez y devuelve sus métricas y segmentos. Detecta la ausencia de corte a partir de `fechaCorte`. El método de Resumen ya llama internamente al controlador de Liquidez. Si se habilita esa pestaña en otro paso, su wrapper debe llamar a `PortafolioLiquidezController.getDetalleLiquidez(accountId)`. [Registro de anotaciones REST](https://developer.salesforce.com/docs/platform/apex-dev/references/apex-dev/apex-classes-annotation-rest-resource.html)
2. Restringe el acceso a la clase REST con un permission set dedicado al usuario de integración. Antes de invocar el controlador, comprueba en el wrapper el acceso a la cuenta mediante una lectura en modo usuario y el alcance acordado para la integración. NestJS comprueba por su parte `account_links` antes de cualquier llamada.
3. Verifica en UAT los permisos efectivos sobre los objetos, campos y registros que intervienen en el resumen. Los controladores existentes declaran `without sharing` en API 66.0. El `with sharing` del wrapper y la lectura en modo usuario de la cuenta cubren sus propias operaciones. Las consultas internas conservan el modo de su clase. Si el alcance autorizado de los datos devueltos no puede garantizarse con los controles del wrapper y la configuración de la integración, deja el código listo para revisión y registra el impedimento antes de habilitar el acceso. [Seguridad de Apex](https://developer.salesforce.com/docs/platform/lwc/guide/apex-security)

## Pruebas y entrega

- Pruebas Apex con registros sintéticos y `SeeAllData=false`. Cubrir el último corte devuelto por el controlador, la cuenta fuera del alcance, la ausencia de permisos, los Id inválidos, la cuenta sin corte, el corte vacío y el rendimiento nulo. Añadir una comprobación de paridad que compare la respuesta REST con la llamada directa al método que usa el LWC. Usar `System.runAs` con usuarios de permisos representativos y complementar en UAT con el usuario real de integración cuando exista.
- Replicar el caso de conciliación de 300,00 de capital, 13,00 de liquidez, 313,00 de total y 6,80 % de rendimiento. Verificar los cuatro grupos y la serialización como texto. Para la serie por sector, verificar que los segmentos entregados suman 100,00 en el caso sintético. Mantener las pruebas de la comunidad y comprobar que solo se realizan lecturas en tiempo de ejecución.
- Entregar la clase REST nueva, sus metadatos, sus pruebas, el permission set de integración, el manifiesto acotado, el contrato y una respuesta sintética. Comprobar en el diff que las clases Apex y los LWC existentes permanecen intactos. Si la organización permite una validación de metadatos, coordina una validación dirigida a `mercapitalUAT` con las pruebas correspondientes. Tras recibir permiso para desplegar y asignar el acceso, comprobar el GET con el usuario de integración y comparar el JSON con Experience Cloud sobre la misma cuenta y corte.
- El agente entrega a NestJS la ruta publicada o candidata, la respuesta de ejemplo, la moneda confirmada o pendiente, el perfil de acceso y los resultados de cada prueba. Si todavía no hay autorización para desplegar, informa qué se verificó localmente y qué queda pendiente en UAT.
