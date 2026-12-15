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

Cada LWC envía su `recordId` como `accountId`. La vista deja ese atributo sin configurar. Cuando llega vacío, cada controlador obtiene `User.AccountId` del usuario de la sesión. Con la cuenta efectiva, busca en `Portafolio_Corte__c` por `Cuenta__c`, ordena por `Corte__c DESC` y toma **un solo registro**. Si la cuenta tiene varios cortes con la misma fecha más reciente, la consulta carece de un segundo criterio de orden. Los detalles se limitan al `Id` del corte elegido. [Selección de cuenta y corte](../force-app/main/default/classes/ResumenPortafolioController.cls)

| Objeto Salesforce | Uso en la página |
| --- | --- |
| `User` y `Account` | `User.AccountId` identifica la cuenta en la comunidad. `Account` interviene como referencia en `Portafolio_Corte__c.Cuenta__c`. |
| `Portafolio_Corte__c` | `Id` vincula los detalles, `Corte__c` da la fecha y `Monto_Total__c` proporciona el capital invertido. |
| `Portafolio_EECC__c` | Posiciones del corte. Alimenta los cuatro gráficos de Resumen, el rendimiento ponderado y las tablas de renta fija y variable. |
| `Emisor__c` | Las posiciones y los vencimientos leen el nombre mediante `Emisor__r.Name`. Las posiciones también leen la URL del documento del emisor. |
| `Portafolio_Liquidez__c` | Movimientos, débitos, créditos y saldo inicial utilizados en Resumen y Liquidez. |
| `Portafolio_Vencimiento_Corte__c` | Fuente de los dos listados de vencimientos y de las tres barras mensuales. |

## Resumen

`c:resumenPortafolio` llama a `ResumenPortafolioController.getResumen`. La fecha del título y las cuatro tarjetas se obtienen así. [Plantilla](../force-app/main/default/lwc/resumenPortafolio/resumenPortafolio.html) · [Apex](../force-app/main/default/classes/ResumenPortafolioController.cls)

| Elemento visible | Propiedad Apex | Campo o cálculo |
| --- | --- | --- |
| Fecha en «Resumen del Portafolio al …» | `fechaCorte` | `Portafolio_Corte__c.Corte__c`. |
| Total Capital Invertido (A) | `capitalInvertido` | `Portafolio_Corte__c.Monto_Total__c`. Suma los subtotales del corte `Monto_Total_Renta_Fija__c` y `Monto_Total_Renta_Variable__c`. |
| (+/-) Liquidez Disponible (B) | `liquidezDisponible` | En `Portafolio_Liquidez__c`, saldo anterior del primer movimiento + créditos del corte − débitos del corte. El orden y los campos se detallan en Liquidez. |
| Monto Total (A+B) | `montoTotal` | Apex suma el capital invertido y la liquidez disponible. Toma cero como capital si el campo del corte está vacío. |
| Rendimiento Ponderado Efectivo (renta fija) | `rendimientoPonderado` | En `Portafolio_EECC__c`, suma de `x_Rendimiento__c × Valor_Efectivo__c` dividida entre la suma de `Valor_Efectivo__c`. Solo renta fija con `PlazoVencer__c >= 0` y ambos operandos informados. Si la suma de pesos es cero, muestra «Sin datos». |

El subtotal de renta fija acumula `Portafolio_EECC__c.Monto_Total__c` para posiciones de renta fija con plazo por vencer mayor o igual a cero. El subtotal de renta variable acumula ese campo para las posiciones de renta variable. En cada posición, `Monto_Total__c` toma `x_ValorNominalTotal__c` para renta fija y `Valor_Efectivo__c` en los demás casos. [Fórmula del corte](../force-app/main/default/objects/Portafolio_Corte__c/fields/Monto_Total__c.field-meta.xml) · [Subtotal de renta fija](../force-app/main/default/objects/Portafolio_Corte__c/fields/Monto_Total_Renta_Fija__c.field-meta.xml) · [Subtotal de renta variable](../force-app/main/default/objects/Portafolio_Corte__c/fields/Monto_Total_Renta_Variable__c.field-meta.xml) · [Importe por posición](../force-app/main/default/objects/Portafolio_EECC__c/fields/Monto_Total__c.field-meta.xml)

### Gráficos del resumen

Los cuatro gráficos suman `Portafolio_EECC__c.Monto_Total__c` por grupo. Apex omite importes nulos, etiquetas vacías y posiciones de renta fija con `PlazoVencer__c` nulo o negativo. El LWC recibe `etiqueta` y `valor`, ordena por importe descendente y muestra el total de los segmentos de **ese gráfico**. La participación es el importe del segmento dividido por dicho total, con un decimal. Si el total es cero o negativo, muestra 0 %. [Agrupaciones Apex](../force-app/main/default/classes/ResumenPortafolioController.cls) · [Porcentajes y leyendas](../force-app/main/default/lwc/resumenPortafolio/resumenPortafolio.js)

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

**Los importes y rendimientos de renta fija pueden diferir entre pestañas.** El detalle de Renta Fija incluye todas las posiciones de renta fija del corte, incluso las vencidas o sin plazo por vencer. Resumen exige `PlazoVencer__c >= 0` para sus importes y su rendimiento de renta fija. [Consulta del detalle](../force-app/main/default/classes/PortafolioRentaFijaController.cls) · [Regla de Resumen](../force-app/main/default/classes/ResumenPortafolioController.cls)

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

`c:detalleLiquidez` llama a `PortafolioLiquidezController.getDetalleLiquidez`. Muestra `fechaCorte` en el título y una fila por movimiento de **Portafolio_Liquidez__c** en `movimientos[]`. Apex filtra por `Portafolio_Corte__c` y ordena por `Fecha__c` y luego `CreatedDate`, ambos ascendentes. Ese orden determina el movimiento que aporta el saldo inicial. En los cálculos, los importes nulos valen cero. [Plantilla](../force-app/main/default/lwc/detalleLiquidez/detalleLiquidez.html) · [LWC](../force-app/main/default/lwc/detalleLiquidez/detalleLiquidez.js) · [Apex](../force-app/main/default/classes/PortafolioLiquidezController.cls)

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
