# Pendientes de integración

Registrar aquí decisiones y referencias a la bóveda de secretos. Entregar credenciales por el canal privado de operaciones. Usar únicamente registros sintéticos en pruebas y ejemplos.

## Salesforce

El [análisis del inventario de producción](salesforce-docs/inventario-portafolio-home.md#qué-podemos-replicar-con-acceso-de-solo-lectura) identifica la cabecera `Portafolio_Corte__c`, las posiciones `Portafolio_EECC__c` y las fuentes específicas de liquidez y vencimientos. Para la réplica de Resumen, el primer cotejo en sandbox debe confirmar la relación por Id de corte, la fecha de negocio, la moneda efectiva y el acceso de lectura a las propiedades calculadas por Apex. El [bundle y el controlador de Resumen ya se cotejaron](salesforce-docs/inventario-portafolio-home.md#cotejo-con-el-bundle-y-la-clase-exportados). El controlador de Liquidez confirma el cálculo de la tarjeta B. Para completar el origen del capital quedan los metadatos de la fórmula y los subtotales del corte. En sandbox queda comparar el cierre de Liquidez con la tarjeta B para el mismo Id de corte y verificar los casos vacíos. [Ficha de conciliación](salesforce-docs/conciliacion-resumen-portafolio.md#conciliación-de-liquidez-con-dos-movimientos) Para la comparación visual quedan pendientes capturas de escritorio y móvil de una cuenta sintética. La configuración descrita a continuación corresponde al adaptador genérico que ya existe.

| Entrega requerida del administrador | Uso y criterio de aceptación |
| --- | --- |
| My Domain del sandbox y producción, versión REST habilitada y app autorizada | Configurar `SF_ORIGIN`, `SF_API_VERSION` y `SALESFORCE_PROVIDER=real`. Comprobar acceso desde el host previsto. |
| Usuario de integración y permisos de objeto, registro y campo | Lectura mínima para portafolio. Probar dos cuentas con autorizaciones diferentes y una sin posiciones. Definir por separado el permiso de creación de solicitudes. |
| Método OAuth y política de rotación | Implementado Client Credentials con `SF_CLIENT_ID` y `SF_CLIENT_SECRET` y usuario de ejecución designado. Si la organización requiere JWT Bearer, proporcionar identificador, política y certificado público. La clave privada se custodia fuera del repositorio y ese flujo necesitará otro adaptador de autenticación. [Salesforce](https://developer.salesforce.com/blogs/2024/02/invoke-rest-apis-with-the-salesforce-integration-user-and-oauth-client-credentials) |
| Clave canónica de cuenta | Definir el identificador exacto guardado en `account_links.account_id`, longitud, mayúsculas y origen administrativo de altas/bajas. Acordar reconciliación cuando cambia la titularidad. |
| Resumen por cuenta y corte | Nombre API del objeto, campo directo de cuenta, fecha-hora de corte, importe total provisto y moneda ISO. Confirmar unicidad por cuenta y corte, múltiples divisas, zona de origen y escala decimal. |
| Posiciones e instrumentos | Objeto y campos directos de cuenta, fecha-hora de corte, nombre, identificador del instrumento, categoría, valor y moneda. Documentar relaciones necesarias y valores de renta fija, renta variable y liquidez. |
| Capacidad y cuotas | Validar filtros selectivos y orden por `Id`, volumen de posiciones/cortes, límites de la organización y política ante 429 o REQUEST_LIMIT_EXCEEDED. Probar precisión decimal y listas paginadas con datos sintéticos en sandbox. |

`SF_MAPPING` recibe un objeto JSON en una sola variable. Esta es la **estructura** que debe completar el administrador con nombres API verificados.

```text
summary   → object, account, cut, amount, currency
position  → object, account, cut, name, instrument, category, amount, currency
classes   → fixedIncome, equity, cash
```

Los valores de `classes` son las tres cadenas distintas de clasificación de origen. Los restantes valores son identificadores API de campos directos y objetos. La implementación asume una fila de resumen por cuenta/corte con un importe y moneda, y posiciones enlazadas por esa misma cuenta y fecha-hora. Si existen relaciones anidadas, cortes de tipo Date, saldos por varias monedas o un resumen con distinta granularidad, ajustar la consulta y el contrato con el ejemplo acordado antes de activar el proveedor. La API usa el recurso REST estándar Query y los localizadores devueltos por Salesforce. [Query](https://developer.salesforce.com/docs/platform/api-rest/guide/dome-query.html)

## Postmark y web

- Confirmar dominio y remitente autorizado (`MAIL_FROM`), servidor Postmark, stream transaccional `outbound`, token de servidor (`POSTMARK_TOKEN`) y `MAIL_PROVIDER=postmark`.
- Verificar el dominio en Postmark. Publicar el selector y valor DKIM indicados por Postmark. Verificar el CNAME del Return-Path personalizado y la alineación SPF/DMARC con el remitente. Postmark autentica SPF en el dominio de rebotes. Revisar el registro SPF existente y las indicaciones del panel antes de modificar DNS. Validar cabeceras de un envío de prueba y seguimiento desactivado. [Return-Path y alineación SPF](https://postmarkapp.com/support/article/910-how-do-i-add-a-custom-return-path)
- Confirmar dominios y certificados HTTPS de React y la API, lista `WEB_ORIGINS`, primera URL usada en enlaces y pantallas de invitación/recuperación. Verificar entrega, rebotes, caducidad y códigos con un buzón de prueba autorizado.
- Acordar custodia, acceso y rotación de `OTP_SECRET` (32 bytes aleatorios representados en hexadecimal), de credenciales de PostgreSQL y de proveedores. Rotar el secreto invalida desafíos pendientes y cambia los identificadores de rate limiting.

## Box4Data y controles locales

- Confirmar Ubuntu 24.04, arquitectura CPU, ruta de Node 24, PostgreSQL 17, 2 vCPU y 4 GB preliminares, capacidad/IOPS de disco, firewall, espacio de respaldos y acceso de salida HTTPS. Verificar carga concurrente de Argon2, latencia del proveedor y conexiones disponibles para la aplicación, operador y respaldos.
- Designar responsables de aplicación, parches, DNS, correo, alertas y recuperación. Box4Data provee la instancia e instala componentes base. MERCAPITAL debe asignar quién opera autenticación, copias y restauraciones.
- Acordar RPO, RTO, cifrado, destino externo de copias, retención y ensayo de restauración. Fijar retención, revisión y acceso al historial de auditoría. Confirmar procedimiento de revalidación de titulares después de una restauración.
- Cumplimiento y asesoría jurídica de MERCAPITAL deben revisar normativa ecuatoriana aplicable a protección de datos y mercado de valores, base de tratamiento, transferencias a proveedores, conservación, incidentes y suficiencia del método de verificación. Registrar aprobación y excepciones antes de producción.

## Segunda iteración

1. Validar primero portafolio y correo en sandbox frente a las fuentes reales. Conciliar por separado capital invertido, liquidez, monto total y rendimiento de Resumen para una misma cuenta y corte. Confirmar moneda, fecha de negocio y su correspondencia con el contrato UTC existente. Verificar aislamiento de cuentas, expiración y rotación de credenciales, y entrega de mensajes sin seguimiento.
2. **Estados de cuenta.** Obtener el vínculo cuenta → documento y la versión PDF autorizada. Listar los tres documentos existentes más recientes, con fecha e identificador interno. Descargar por identificador, después de consultar la pertenencia en Salesforce. Conectar el lector de `src/documents/pdf.ts` al flujo autorizado con timeout, límite de 8 MiB y cancelación. Enviar `Content-Disposition: attachment`, `application/pdf` y `Cache-Control: no-store`. Mantener privadas las URLs de origen.
3. **Compras y ventas.** Acordar objeto, cuenta, fecha, tipo, estado, moneda, importe y orden estable. Implementar lectura paginada por cuenta, con filtros de rango y operación. Validar los casos sin historial y de indisponibilidad.
4. **Servicio al cliente.** Acordar campos obligatorios, relación con el solicitante local y cuenta, estados y clave de correlación externa única. Conectar `Submissions` a la creación autorizada. La API futura recibirá `Idempotency-Key` UUID. Repetir el mismo cuerpo devuelve el identificador consolidado, y cambiarlo devuelve conflicto. Una reserva sin confirmación requiere buscar por correlación en Salesforce antes de resolverla. Listado y detalle requieren filtrar simultáneamente por cuenta y solicitante. El diseño excluye adjuntos y chat.
5. **Asesor.** Acordar relación vigente con la cuenta, visibilidad del nombre/cargo, foto y canales de contacto autorizados. Definir tratamiento de asignación o foto ausente.
