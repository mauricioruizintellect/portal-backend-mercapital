# Inventario de la página Portafolio

La página de inicio de **Mi Portafolio** (`/miportafolio/s/`) contiene seis componentes personalizados repartidos en cinco pestañas. La ruta `Home` apunta a la vista `Portafolio` mediante `activeViewId`. **Resumen** ocupa el primer lugar en la configuración. El atributo `activeTab` está vacío. [Sitio](../force-app/main/default/experiences/Mi_Portafolio1.site-meta.xml) · [Ruta de inicio](../force-app/main/default/experiences/Mi_Portafolio1/routes/home.json) · [Vista Portafolio](../force-app/main/default/experiences/Mi_Portafolio1/views/portafolio.json)

## Componentes incrustados

| Pestaña en orden de aparición | Componentes en orden de aparición                             |
| ----------------------------- | ------------------------------------------------------------- |
| Resumen                       | `c:resumenPortafolio`                                         |
| Renta Fija                    | `c:detalleRentaFija`                                          |
| Renta Variable                | `c:resumenRentaVariable`, seguido de `c:detalleRentaVariable` |
| Liquidez                      | `c:detalleLiquidez`                                           |
| Vencimientos                  | `c:detalleVencimientos`                                       |

La vista usa `siteforce:sldsOneColLayout`. Su región de contenido aloja `forceCommunity:tabLayout`, que contiene los seis componentes. La región oculta incluye `forceCommunity:seoAssistant` con el título «Portafolio». Las regiones de cabecera y pie de la vista están vacías. [Definición de la vista](../force-app/main/default/experiences/Mi_Portafolio1/views/portafolio.json)

La cabecera se hereda del tema activo **Ember**, diseño `Inner`. Usa `siteforce:themeLayoutStarter` y `forceCommunity:themeHeaderStacked`, con menú de perfil (`forceCommunity:themeProfileMenu`), notificaciones habilitadas y navegación (`forceCommunity:multiLevelNavigationWrapper`, menú `Default_Navigation6`). El tema también configura `forceCommunity:themeSearch`, `forceCommunity:themeHeroStarter` y `forceCommunity:themeSearchHero`, con la búsqueda y la región hero desactivadas para este diseño. [Tema seleccionado](../force-app/main/default/experiences/Mi_Portafolio1/config/mainAppPage.json) · [Diseño y cabecera](../force-app/main/default/experiences/Mi_Portafolio1/themes/ember.json)

Los seis componentes son Lightning Web Components (LWC). Sus plantillas dibujan las tablas, los gráficos SVG y las barras con HTML. Usan `lightning-spinner` durante la carga y `lightning-icon` para avisos y enlaces a documentos. Los seis LWC son los únicos componentes personalizados incrustados en esta página.

## Cuenta, corte y objetos de origen

Cada LWC envía su `recordId` como `accountId`. La vista deja ese atributo sin configurar. Cuando llega vacío, cada controlador obtiene `User.AccountId` del usuario de la sesión. Con la cuenta efectiva, busca en `Portafolio_Corte__c` por `Cuenta__c`, ordena por `Corte__c DESC` y toma **un solo registro**. Si la cuenta tiene varios cortes con la misma fecha más reciente, la consulta carece de un segundo criterio de orden. Los detalles se limitan al `Id` del corte elegido. [Selección de cuenta y corte](ResumenPortafolioController.cls)

| Objeto Salesforce | Uso en la página |
| --- | --- |
| `User` y `Account` | `User.AccountId` identifica la cuenta en la comunidad. `Account` interviene como referencia en `Portafolio_Corte__c.Cuenta__c`. |
| `Portafolio_Corte__c` | `Id` vincula los detalles, `Corte__c` da la fecha y `Monto_Total__c` proporciona el capital invertido. |
| `Portafolio_EECC__c` | Posiciones del corte. Alimenta los cuatro gráficos de Resumen, el rendimiento ponderado y las tablas de renta fija y variable. |
| `Emisor__c` | Las posiciones y los vencimientos leen el nombre mediante `Emisor__r.Name`. Las posiciones también leen la URL del documento del emisor. |
| `Portafolio_Liquidez__c` | Movimientos, débitos, créditos y saldo inicial utilizados en Resumen y Liquidez. |
| `Portafolio_Vencimiento_Corte__c` | Fuente de los dos listados de vencimientos y de las tres barras mensuales. |

## Resumen

`c:resumenPortafolio` llama a `ResumenPortafolioController.getResumen`. La fecha del título y las cuatro tarjetas se obtienen así. [Plantilla](resumenPortafolio/resumenPortafolio.html) · [Apex](ResumenPortafolioController.cls)

| Elemento visible | Propiedad Apex | Campo o cálculo |
| --- | --- | --- |
| Fecha en «Resumen del Portafolio al …» | `fechaCorte` | `Portafolio_Corte__c.Corte__c`. |
| Total Capital Invertido (A) | `capitalInvertido` | `Portafolio_Corte__c.Monto_Total__c`. Suma los subtotales del corte `Monto_Total_Renta_Fija__c` y `Monto_Total_Renta_Variable__c`. |
| (+/-) Liquidez Disponible (B) | `liquidezDisponible` | En `Portafolio_Liquidez__c`, saldo anterior del primer movimiento + créditos del corte − débitos del corte. El orden y los campos se detallan en Liquidez. |
| Monto Total (A+B) | `montoTotal` | Apex suma el capital invertido y la liquidez disponible. Toma cero como capital si el campo del corte está vacío. |
| Rendimiento Ponderado Efectivo (renta fija) | `rendimientoPonderado` | En `Portafolio_EECC__c`, suma de `x_Rendimiento__c × Valor_Efectivo__c` dividida entre la suma de `Valor_Efectivo__c`. Solo renta fija con `PlazoVencer__c >= 0` y ambos operandos informados. Si la suma de pesos es cero, muestra «Sin datos». |

El subtotal de renta fija acumula `Portafolio_EECC__c.Monto_Total__c` para posiciones de renta fija con plazo por vencer mayor o igual a cero. El subtotal de renta variable acumula ese campo para las posiciones de renta variable. En cada posición, `Monto_Total__c` toma `x_ValorNominalTotal__c` para renta fija y `Valor_Efectivo__c` en los demás casos. [Fórmula del corte](../force-app/main/default/objects/Portafolio_Corte__c/fields/Monto_Total__c.field-meta.xml) · [Subtotal de renta fija](../force-app/main/default/objects/Portafolio_Corte__c/fields/Monto_Total_Renta_Fija__c.field-meta.xml) · [Subtotal de renta variable](../force-app/main/default/objects/Portafolio_Corte__c/fields/Monto_Total_Renta_Variable__c.field-meta.xml) · [Importe por posición](../force-app/main/default/objects/Portafolio_EECC__c/fields/Monto_Total__c.field-meta.xml)

### Cotejo con el bundle y la clase exportados

El bundle y la clase declaran API 66.0. El LWC invoca `getResumen` mediante `@wire` y pasa `recordId` como cuenta. El método es `@AuraEnabled(cacheable=true)` y la clase declara `without sharing`. El resultado incluye la fecha, cuatro métricas y cuatro listas de segmentos. Omite el identificador del corte, la cuenta y la moneda. El código permite confirmar cómo se construye Resumen en la comunidad. Para consumirlo desde NestJS queda por identificar una lectura autorizada que entregue esos resultados y garantice el alcance por cuenta. [Clase](ResumenPortafolioController.cls) · [Metadatos Apex](ResumenPortafolioController.cls-meta.xml)

| Aspecto | Comportamiento comprobado | Consecuencia para la réplica |
| --- | --- | --- |
| Capital y liquidez | Apex lee el capital del corte y delega la liquidez a `PortafolioLiquidezController.calcularLiquidezDisponible(corte.Id)`. Para sumar A+B trata el capital nulo como cero y conserva el nulo original en la propiedad A. | La clase de Liquidez confirma el cálculo de B. Para confirmar la composición de A quedan pendientes los metadatos de la fórmula y los subtotales del corte. |
| Rendimiento | La descripción del bundle menciona «mediana». El método ejecutado calcula una media ponderada por valor efectivo, aplica el filtro de renta fija vigente y devuelve nulo cuando la suma de pesos es cero. El LWC formatea el valor recibido con dos decimales y añade el signo de porcentaje, sin escalarlo por cien. | Conservar el valor y la unidad entregados por Apex. Cuando es nulo, la pantalla muestra «Sin datos». |
| Sin cuenta o sin corte | En ambos casos Apex devuelve un objeto con listas vacías. En el LWC, la existencia del objeto activa las tarjetas y el capital ausente activa también el aviso de corte vacío. El formateador muestra `$0` para importes ausentes. Esto también puede ocurrir con un corte existente cuyo capital sea nulo. | Determinar la existencia del corte a partir de la lectura autorizada. Un error del proveedor tiene su propio mensaje y estado. El cero financiero requiere un dato o una regla confirmada de la fuente. |
| Precisión de los gráficos | El LWC suma con el operador `+` de JavaScript. Con dos segmentos numéricos de 20 y 10 obtiene 30. Con los textos decimales `"20.00"` y `"10.00"`, la misma función concatena y pierde el total. | En React, asegurar la suma decimal exacta antes de formatear importes o calcular participaciones. Preservar el decimal de origen y el contrato de importes como cadenas en la API del portal. |

La referencia visual es una cuadrícula adaptable de cuatro tarjetas, con un ancho mínimo de 180 px por tarjeta. Los gráficos se distribuyen en dos grupos, primero tipo y plazo, luego emisor y sector, con un mínimo de 280 px por tarjeta. Cada anillo mide 180 × 180 px, muestra el total en el centro y lo repite al pie de la leyenda. El color sigue la posición por importe dentro de cada serie. La fecha se presenta como día/mes/año y los importes usan `es-EC` y USD en la presentación. Las capturas de una cuenta sintética permitirán cotejar el resultado con el tema y el ancho de pantalla efectivos. [Plantilla](resumenPortafolio/resumenPortafolio.html) · [Estilos](resumenPortafolio/resumenPortafolio.css) · [Presentación y estados](resumenPortafolio/resumenPortafolio.js) · [Metadatos del bundle](resumenPortafolio/resumenPortafolio.js-meta.xml)

### Referencia visual de escritorio

La captura compartida muestra **Portafolio** seleccionado en el menú principal y **Resumen** activo en la navegación interna. El título incluye la fecha del corte en formato día/mes/año. En la vista capturada, el título encabeza el contenido y la fecha se presenta como texto. [Plantilla de Resumen](resumenPortafolio/resumenPortafolio.html)

| Elemento | Disposición observada |
| --- | --- |
| Indicadores | Cuatro tarjetas en una fila. Capital invertido (A), liquidez disponible (B), monto total (A+B) y rendimiento ponderado efectivo. La nota «(renta fija)» queda debajo del rendimiento. |
| Gráficos | Dos columnas. Tipo y plazo en la primera fila. Emisor y sector en la segunda. Cada gráfico tiene su título, anillo centrado y una leyenda que alinea categoría, importe y participación. |
| Formato | Importes con símbolo `$`, punto de miles y coma decimal, por ejemplo `$1.234,56`. El rendimiento usa dos decimales con coma, como `6,80%`. La participación se muestra con un decimal y punto, como `66.7%`, en línea con el `toFixed(1)` del LWC. |
| Apariencia | Fondo gris claro, tarjetas blancas con borde suave, métricas en azul oscuro y pestaña activa subrayada. Los anillos combinan tonos azules y dorados según la serie. |

La captura confirma el estado activo y la disposición en el ancho mostrado. La pestaña de entrada en una sesión nueva, el diseño móvil y los estados de carga, vacío y error quedan por comprobar. Las cifras de la captura se excluyen de la ficha sintética. [Estilos](resumenPortafolio/resumenPortafolio.css) · [Formato de valores y porcentajes](resumenPortafolio/resumenPortafolio.js)

### Gráficos del resumen

Los cuatro gráficos suman `Portafolio_EECC__c.Monto_Total__c` por grupo. Apex omite importes nulos, etiquetas vacías y posiciones de renta fija con `PlazoVencer__c` nulo o negativo. El LWC recibe `etiqueta` y `valor`, ordena por importe descendente y muestra el total de los segmentos de **ese gráfico**. La participación es el importe del segmento dividido por dicho total, con un decimal. Si el total es cero o negativo, muestra 0 %. [Agrupaciones Apex](ResumenPortafolioController.cls) · [Porcentajes y leyendas](resumenPortafolio/resumenPortafolio.js)

| Gráfico | Propiedad Apex | Origen de la etiqueta en cada posición |
| --- | --- | --- |
| Portafolio por tipo | `porTipo[]` | `TipoValor__c`. |
| Portafolio por plazo | `porPlazo[]` | `TipoRenta__c` y `PlazoTotal__c`. Renta variable forma su propio grupo. Renta fija con plazo total informado menor de 360 días se clasifica como «Renta Fija Corto Plazo». Todos los casos restantes reciben «Renta Fija Largo Plazo», incluido un plazo total de 360 días o nulo. |
| Portafolio por emisor | `porEmisor[]` | Agrupa por `Emisor__r.Name`. La etiqueta añade entre paréntesis las siglas que Apex forma a partir del nombre, omitiendo artículos, conectores y sufijos societarios definidos en el controlador. |
| Portafolio por sector | `porSector[]` | `Sector__c`. |

## Renta Fija

`c:detalleRentaFija` llama a `PortafolioRentaFijaController.getDetalleRentaFija`. El título usa `fechaCorte` del corte elegido. La tabla recibe `inversiones[]` de **Portafolio_EECC__c**, con `Portafolio_Corte__c` igual al corte y `TipoRenta__c = 'Renta Fija'`. [Plantilla](../force-app/main/default/lwc/detalleRentaFija/detalleRentaFija.html) · [LWC](../force-app/main/default/lwc/detalleRentaFija/detalleRentaFija.js) · [Apex](../force-app/main/default/classes/PortafolioRentaFijaController.cls)

| Columna o total | Propiedad Apex | Campo o cálculo sobre las posiciones seleccionadas |
| --- | --- | --- |
| Emisor | `emisor` | `Emisor__r.Name` |
| Fec. Compra | `fechaCompra` | `FechaCompra__c` |
| Vencimiento | `fechaVencimiento` | `FechaVencimiento__c` |
| Tipo | `tipo` | `SiglasTipoValor__c` |
| Rendimiento | `rendimiento` | `x_Rendimiento__c` |
| Valor Nominal | `valorNominal` | `x_ValorNominalTotal__c` |
| Memo Financiero | `memoUrl` | `Emisor__r.URL_Memo_Financieto__c`. El icono enlaza al documento si existe una URL. |
| Valor Nominal Total Renta Fija | `totalValorNominal` | Suma de `x_ValorNominalTotal__c`. |
| Rendimiento Ponderado Efectivo | `rendimientoPonderado` | Suma de `x_Rendimiento__c × Valor_Efectivo__c` dividida entre la suma de `Valor_Efectivo__c`, para filas con ambos valores. Muestra «Sin datos» si la suma de pesos es cero o negativa. |

**Los importes y rendimientos de renta fija pueden diferir entre pestañas.** El detalle de Renta Fija incluye todas las posiciones de renta fija del corte, incluso las vencidas o sin plazo por vencer. Resumen exige `PlazoVencer__c >= 0` para sus importes y su rendimiento de renta fija. [Consulta del detalle](../force-app/main/default/classes/PortafolioRentaFijaController.cls) · [Regla de Resumen](ResumenPortafolioController.cls)

## Renta Variable

Los dos componentes consultan **Portafolio_EECC__c** con `Portafolio_Corte__c` igual al corte seleccionado y `TipoRenta__c = 'Renta Variable'`. Ambos muestran `fechaCorte` en el título y usan el campo del emisor `URL_Memo_Financieto__c` para «Boletín de la Acción». La grafía `Financieto` es la que aparece en las consultas Apex. [Controlador compartido](../force-app/main/default/classes/PortafolioRentaVariableController.cls)

### Resumen por emisor

`c:resumenRentaVariable` llama a `PortafolioRentaVariableController.getResumenPorEmisor`. Cada fila de `porEmisor[]` representa una combinación de nombre del emisor y URL de documento. [Plantilla](../force-app/main/default/lwc/resumenRentaVariable/resumenRentaVariable.html) · [LWC](../force-app/main/default/lwc/resumenRentaVariable/resumenRentaVariable.js)

| Columna o total | Propiedad Apex | Campo o cálculo |
| --- | --- | --- |
| Emisor | `emisor` | `Emisor__r.Name` |
| Precio Mercado | `precioMercadoMax` | Máximo de `Precio_Mercado__c` del grupo. |
| Valor Efectivo | `valorEfectivoTotal` | Suma de `Valor_Efectivo__c` del grupo. |
| Cantidad | `cantidadTotal` | Suma de `Cantidad__c` del grupo. |
| Boletín de la Acción | `memoUrl` | `Emisor__r.URL_Memo_Financieto__c` |
| Total de Valor Efectivo | `totalValorEfectivo` | Suma de los valores efectivos de todos los grupos. |

### Detalle de inversiones

`c:detalleRentaVariable` llama a `PortafolioRentaVariableController.getDetalleRentaVariable`. Cada fila de `inversiones[]` corresponde a una posición. [Plantilla](../force-app/main/default/lwc/detalleRentaVariable/detalleRentaVariable.html) · [LWC](../force-app/main/default/lwc/detalleRentaVariable/detalleRentaVariable.js)

| Columna o total | Propiedad Apex | Campo o cálculo |
| --- | --- | --- |
| Emisor | `emisor` | `Emisor__r.Name` |
| Fec. Compra | `fechaCompra` | `FechaCompra__c` |
| Tipo | `tipo` | `SiglasTipoValor__c` |
| Precio Compra | `precioCompra` | `Precio_Compra__c` |
| Precio Mercado | `precioMercado` | `Precio_Mercado__c` |
| Cantidad | `cantidad` | `Cantidad__c` |
| Valor Efectivo | `valorEfectivo` | `Valor_Efectivo__c` |
| Boletín de la Acción | `memoUrl` | `Emisor__r.URL_Memo_Financieto__c` |
| Valor Efectivo Total Renta Variable | `totalValorEfectivo` | Suma de `Valor_Efectivo__c` de las posiciones. |

## Liquidez

`c:detalleLiquidez` llama a `PortafolioLiquidezController.getDetalleLiquidez`. Muestra `fechaCorte` en el título y una fila por movimiento de **Portafolio_Liquidez__c** en `movimientos[]`. Apex filtra por `Portafolio_Corte__c` y ordena por `Fecha__c` y luego `CreatedDate`, ambos ascendentes. Ese orden determina el movimiento que aporta el saldo inicial. En los cálculos, los importes nulos valen cero. [Plantilla](../force-app/main/default/lwc/detalleLiquidez/detalleLiquidez.html) · [LWC](../force-app/main/default/lwc/detalleLiquidez/detalleLiquidez.js) · [Apex](PortafolioLiquidezController.cls)

| Columna o total | Propiedad Apex | Campo o cálculo |
| --- | --- | --- |
| Fecha | `fecha` | `Fecha__c` |
| Descripción | `descripcion` | `Descripcion__c` |
| Saldo Anterior | `saldoAnterior` | `Saldo_Anterior__c` |
| Débito | `debito` | `Debito__c` |
| Crédito | `credito` | `Credito__c` |
| Liquidez Disponible, por fila | `liquidezDisponible` | `Saldo_Anterior__c + Credito__c − Debito__c` del movimiento. |
| Total de Débito | `totalDebito` | Suma de `Debito__c` del corte. |
| Total de Crédito | `totalCredito` | Suma de `Credito__c` del corte. |
| Total de Liquidez Disponible | `totalLiquidezDisponible` | `Saldo_Anterior__c` del primer movimiento + total de créditos − total de débitos. La tarjeta B de Resumen aplica la misma regla mediante `calcularLiquidezDisponible`; un corte sin movimientos aporta cero. |

### Cotejo del saldo de cierre

La clase exportada confirma que la tarjeta B de Resumen y el total del detalle coinciden para el mismo corte y conjunto de movimientos. Ambas lecturas ordenan por `Fecha__c ASC, CreatedDate ASC`, toman el saldo anterior de la primera fila y acumulan los créditos menos los débitos. El saldo inicial vale cero si falta en la primera fila o si el corte carece de movimientos. El detalle conserva los importes de origen como nulos cuando corresponde. Para calcular saldos y totales, usa cero en su lugar. [Detalle del corte](PortafolioLiquidezController.cls#L39) · [Cálculo de cierre](PortafolioLiquidezController.cls#L70) · [Metadatos Apex](PortafolioLiquidezController.cls-meta.xml)

El saldo mostrado en una fila se calcula con su propio `Saldo_Anterior__c`. El último saldo por fila coincide con el cierre del corte cuando los saldos anteriores son coherentes con los movimientos previos. La clase no reconstruye ni valida esa secuencia. Si coincide la fecha y el instante de creación de las primeras filas, la consulta no especifica un tercer criterio para elegir el saldo inicial. [Cálculo por fila](PortafolioLiquidezController.cls#L46)

Cuando existe un corte vacío, el detalle incluye `fechaCorte`, lista vacía y totales en cero. Si falta la cuenta o el corte, el retorno temprano también trae lista vacía y totales en cero, con la fecha sin asignar. Conviene comprobar la existencia por el Id del corte y usar el mismo Id al comparar las lecturas. El detalle elige el último corte por cuenta de forma independiente y el DTO devuelve la fecha. [Selección de corte](PortafolioLiquidezController.cls#L20) · [Casos de conciliación](conciliacion-resumen-portafolio.md#conciliación-de-liquidez-con-dos-movimientos)

## Vencimientos

`c:detalleVencimientos` llama a `PortafolioVencimientosController.getDetalleVencimientos`. Las dos tablas y el gráfico comparten una consulta sobre **Portafolio_Vencimiento_Corte__c**, filtrada por `Portafolio_Corte__c`. La ventana de `Fecha_de_Pago__c` empieza el primer día del mes anterior al corte y termina al finalizar el mes siguiente. Por ejemplo, para un corte del 15 de junio se incluyen mayo, junio y julio completos. [Plantilla](../force-app/main/default/lwc/detalleVencimientos/detalleVencimientos.html) · [LWC](../force-app/main/default/lwc/detalleVencimientos/detalleVencimientos.js) · [Apex](../force-app/main/default/classes/PortafolioVencimientosController.cls)

| Columna o elemento | Propiedad Apex | Campo o cálculo |
| --- | --- | --- |
| Emisor | `emisor` | `Emisor__r.Name` |
| Transacción | `fechaPago` | `Fecha_de_Pago__c` |
| Capital | `capital` | `Vencimiento_Capital__c`, con cero si está vacío. |
| Interés | `interes` | `Vencimiento_Interes__c`, con cero si está vacío. |
| Mes de corte y anterior | `corteYAnterior[]` | Filas del mes anterior y del mes del corte. Los pies `totalCapitalCorteYAnterior` y `totalInteresCorteYAnterior` suman capital e interés por separado. |
| Próximo mes | `proximoMes[]` | Filas del mes siguiente al corte. Los pies `totalCapitalProximoMes` y `totalInteresProximoMes` suman capital e interés por separado. |
| Vencimientos Mensuales | `resumenMensual[]` | Apex crea tres períodos con `mes` y `anio` a partir de `Portafolio_Corte__c.Corte__c`. Acumula capital e interés en el mes de `Fecha_de_Pago__c`. El LWC dibuja ambos segmentos y muestra su suma sobre cada barra. Un mes sin pagos conserva sus importes en cero. |

## Integración propuesta para el backend NestJS

**Es viable reutilizar los cinco controladores.** Los seis métodos que consumen los LWC son `public static`, reciben `Id accountId` y devuelven datos estructurados. Una clase Apex REST puede invocarlos dentro de Salesforce y entregar JSON a NestJS. La comunidad ya declara esos métodos con `@AuraEnabled`. Para disponer de una dirección HTTP de integración hay que publicar una clase `@RestResource` con un método `@HttpGet`. Las rutas siguientes son una propuesta de solo lectura para el último corte. [Guía oficial de Apex REST](https://developer.salesforce.com/docs/platform/apex-dev/references/apex-dev/apex-rest-intro.html)

### Contrato entre NestJS y Salesforce

La primera ruta documentada expone Resumen con `GET /services/apexrest/mercapital/v1/portafolio/resumen?accountId={AccountId}`. NestJS la consume desde el servidor con su token OAuth. La tabla identifica los métodos existentes que podrían exponer las demás pestañas en etapas posteriores. [Plan de Apex REST](plan-apex-rest-resumen.md)

| Sección | Método Apex que aporta los datos |
| --- | --- |
| `resumen` | `ResumenPortafolioController.getResumen(accountId)` |
| `renta-fija` | `PortafolioRentaFijaController.getDetalleRentaFija(accountId)` |
| `renta-variable` | `PortafolioRentaVariableController.getResumenPorEmisor(accountId)` y `getDetalleRentaVariable(accountId)`, en bloques `resumen` y `detalle`. |
| `liquidez` | `PortafolioLiquidezController.getDetalleLiquidez(accountId)` |
| `vencimientos` | `PortafolioVencimientosController.getDetalleVencimientos(accountId)` |

La respuesta identifica la cuenta consultada y devuelve la fecha de negocio y el contenido calculado. Cada método existente selecciona el último corte de la cuenta. La selección de un corte histórico o el uso de un Id compartido entre pestañas requerirían un contrato adicional.

### Cuenta autorizada y permisos

1. **NestJS autoriza la cuenta antes de llamar a Salesforce.** En `Portalwebmc`, `src/authorization/accounts.ts` ya valida usuario activo, sesión vigente y vínculo activo en `account_links`. Reutilizar `Accounts.require()` en cada sección. Está pendiente confirmar si el identificador de ese vínculo ya es `Account.Id`. Si es una clave de negocio, resolverla en el servidor a una sola cuenta Salesforce autorizada.
2. **Apex REST exige un identificador de Account válido y explícito.** Rechazar valores vacíos o de otro tipo de objeto. Con OAuth Client Credentials, Salesforce ejecuta la petición como el usuario técnico. La asociación entre el cliente del portal y su cuenta la conoce NestJS. Reservar el acceso a la clase REST al usuario de integración mediante un permission set y limitar su acceso de lectura a los datos requeridos. [Usuario de integración y Client Credentials](https://developer.salesforce.com/blogs/2024/02/invoke-rest-apis-with-the-salesforce-integration-user-and-oauth-client-credentials)
3. **Verificar el alcance de las consultas existentes.** Las cinco clases descargadas están en API 66.0 y declaran `without sharing`. La nueva clase REST valida la autorización de cuenta y delega en el método existente. Las consultas internas conservan su modo de ejecución. Confirmar el alcance autorizado del resultado antes de habilitar el endpoint. [Seguridad de Apex](https://developer.salesforce.com/docs/platform/lwc/guide/apex-security)

### Encaje con el backend existente

| Punto en `Portalwebmc` | Trabajo para el agente NestJS |
| --- | --- |
| `src/salesforce/transport.ts` | Reutilizar `SalesforceTransport.authorize()` y añadir una operación para GET de Apex REST con origen fijo y sección permitida. El transporte actual procesa respuestas de Query SOQL, limita cada respuesta a 512 KiB y conserva los decimales desde su representación JSON original. Probar los volúmenes de las tablas de detalle. |
| `src/portfolio/controller.ts` y `src/portfolio/portfolio.ts` | Añadir lecturas por sección, por ejemplo `GET /api/v1/accounts/:accountId/portfolio/resumen`. Mantener el contrato actual de `GET /api/v1/accounts/:accountId/portfolio`, que ofrece historial y paginación. Los métodos Apex actuales solo aceptan cuenta y devuelven listas completas del último corte. |
| Fecha, dinero y presentación | `Corte__c` es una fecha de negocio. En las rutas nuevas devolverla como fecha. Exponer importes como cadenas decimales exactas con moneda explícita. Los LWC formatean en USD y los controladores no devuelven moneda por registro. Confirmar USD como moneda de origen o definir el tratamiento multidivisa. Mantener `null` para un rendimiento sin datos. |
| Sin corte, sin filas y fallo de origen | Para una cuenta autorizada, definir `404 PORTFOLIO_NO_DATA` si carece de corte, y `200` con listas vacías si existe corte sin movimientos o posiciones. Los controladores pueden devolver estructuras inicializadas en ambos casos. Usar la existencia del corte seleccionado para distinguirlos. El transporte debe conservar esa distinción al procesar estados HTTP y reportar por separado la indisponibilidad de Salesforce. |

**Validación en sandbox.** Comparar para una misma cuenta y un mismo corte las cuatro tarjetas y los segmentos de Resumen, el nominal de Renta Fija con una posición vencida, el máximo de precio por emisor en Renta Variable, el saldo de cierre de Liquidez y las tres barras de Vencimientos. Verificar además el rechazo de una cuenta ajena antes de la llamada a Salesforce, la precisión de importes con muchos dígitos y el caso de corte sin posiciones. La revisión es de código y metadatos locales. Publicar la clase REST requiere un despliegue de metadatos en Salesforce, aunque el consumo posterior sea de solo lectura.

## Qué podemos replicar con acceso de solo lectura

El inventario de producción describe la página que se quiere replicar. Para Resumen se cotejaron el controlador y el bundle exportados, además del código NestJS. Los enlaces a `force-app` corresponden a fuentes citadas en la extracción original que aún no están en este directorio. La presencia de los mismos campos, versiones de las clases y permisos efectivos en el sandbox sigue pendiente de cotejo.

| Dato que necesita la pantalla | Qué aporta el inventario | Decisión para la primera réplica |
| --- | --- | --- |
| Fecha y capital invertido (A) | La cabecera del corte aporta `Corte__c` y `Monto_Total__c`. El segundo campo ya incorpora la regla financiera de Salesforce. | Son los dos primeros valores que se pueden contrastar con una lectura de la cabecera de la cuenta. Etiquetar el importe como «Total Capital Invertido (A)». Confirmar la moneda antes de mostrarlo. |
| Liquidez (B), monto total (A+B) y rendimiento | Resumen recibe tres propiedades calculadas en Apex. El rendimiento admite «Sin datos». | Identificar una lectura existente y autorizada que entregue estos resultados por cuenta y corte. El campo de capital por sí solo es insuficiente para conciliar la tarjeta A+B. |
| Cuatro gráficos de Resumen | Apex entrega importes agrupados. El LWC ordena los segmentos y calcula el porcentaje sobre el total de cada gráfico. | Conciliar primero las etiquetas y los importes de cada serie. Después comparar orden, leyenda y redondeo visual. Un grupo sin etiqueta puede hacer que el total de un gráfico difiera del capital de la tarjeta A. |
| Tablas de renta fija y variable | Las filas individuales tienen campos y relaciones identificados. Los totales, promedios ponderados y agrupaciones por emisor tienen reglas propias. | Las filas son candidatas a lectura directa una vez confirmado el esquema. Los pies de tabla y el resumen por emisor requieren valores para el corte completo, incluso al paginar el detalle. |
| Liquidez y vencimientos | Cada pestaña lee un objeto hijo distinto. Hay saldo inicial dependiente del orden y períodos mensuales relativos al corte. | Tratarlas como secciones propias. Una posición genérica de categoría `cash` carece de los débitos, créditos y saldos de la pestaña Liquidez. |

### Tres diferencias que impiden activar el adaptador solo con configuración

1. **Identidad del corte.** El recorrido descrito es cuenta autorizada → `Portafolio_Corte__c.Id` → registros hijos de ese corte. El adaptador actual filtra la posición por cuenta y por un instante de corte en campos directos. El mapeo solo acepta nombres simples y el lector espera propiedades planas. Para seguir `Emisor__r.Name` o el vínculo al corte se necesita una lectura que conozca esas relaciones y compruebe la pertenencia del corte a la cuenta. [Mapeo](../src/salesforce/mapping.ts) · [Adaptador](../src/salesforce/real.ts)
2. **Fecha de negocio e historial.** La API publicada admite filtros UTC y pagina las fechas con `beforeCut`. La página descrita muestra el último corte y su fecha de negocio. Convertir esa fecha en medianoche UTC introduce un instante que el inventario no aporta. Dos cortes de la misma fecha también pueden quedar indistinguibles al navegar. Para la réplica, conservar la fecha de negocio y vincular todas las secciones al mismo identificador de corte. Antes de ofrecer un selector histórico, confirmar unicidad o la regla de desempate con negocio. [Contrato de portafolio](../src/portfolio/portfolio.ts)
3. **Origen de los resultados y de la moneda.** El contrato publicado ofrece un único `total` y una moneda por importe. En la página hay, como mínimo, capital, liquidez y monto total, además de un rendimiento con otra unidad. El formato visual USD aporta una pista de presentación. Se necesita evidencia de la moneda efectiva y del origen de cada resultado para exponerlos como datos financieros. La ruta Apex REST descrita anteriormente es una propuesta. Su disponibilidad debe confirmarse mediante el catálogo de lecturas autorizado del sandbox.

### Orden de comprobación en sandbox

1. **Reproducir Resumen con el perfil de cliente.** Usar la captura de escritorio como referencia de estructura y obtener las vistas de escritorio y móvil del mismo caso sintético que se concilie en sandbox. Comprobar la pestaña que abre una sesión nueva y el estado «Sin datos». El orden configurado de las pestañas y el atributo `activeTab` vacío dejan abierta la comprobación del estado inicial.
2. **Seguir una sola cuenta y un solo corte.** Comparar la tarjeta B con el total de la pestaña Liquidez para el mismo Id de corte. Para cerrar la trazabilidad de A faltan los metadatos de la fórmula y los subtotales del corte. Confirmar los tipos, las relaciones, la escala y la moneda de las posiciones y movimientos. Con el permiso de lectura del usuario técnico, identificar qué valores pueden consultarse por Query y qué resultados ya se publican por una interfaz autorizada. Si no existe una lectura del resultado financiero calculado, registrar el valor como pendiente de integración.
3. **Conciliar las tarjetas antes de maquetar el resto.** Una prueba sintética discriminante tendría una posición fija vigente de nominal 100, otra fija vencida de nominal 50, una posición variable de valor efectivo 200 y un movimiento con saldo anterior 10, crédito 5 y débito 2. Para una misma moneda y sin otras filas, el inventario predice capital **300**, liquidez **13**, monto total **313** y nominal total del detalle de renta fija **150**. Son expectativas de prueba derivadas del informe. Contrastar cada una con la comunidad y la lectura autorizada del mismo corte. Esta diferencia detecta tanto una tarjeta mal etiquetada como un filtro de vencimiento aplicado a la pestaña equivocada.
4. **Comprobar los estados que se parecen en pantalla.** Comparar un corte sin movimientos (liquidez cero según la regla documentada), un corte sin ponderación válida («Sin datos»), una cuenta autorizada sin corte y un fallo de lectura. Repetir la comprobación de acceso con dos cuentas sintéticas vinculadas a usuarios distintos. Registrar estado HTTP, sección y resultado esperado sin guardar credenciales ni datos de clientes.

El primer entregable verificable es **una captura de Resumen y una tabla de conciliación para el mismo corte sintético**. La ficha incluye expectativas para las cuatro tarjetas y las cuatro series, con columnas para registrar el valor observado y el valor leído. [Ficha de conciliación](conciliacion-resumen-portafolio.md)
