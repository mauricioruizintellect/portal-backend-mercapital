# Integración de clientes

Todas las rutas de esta guía usan el prefijo `/api/v1`. Enviar los cuerpos POST como JSON. Los errores contienen `code` y `requestId`. Para soporte, conservar el identificador de la petición y el estado HTTP. El contrato formal incluye los cuerpos, parámetros y respuestas por operación. [OpenAPI](openapi.json)

## Perfiles y sesión propia

GET `/auth/me` devuelve `{userId, email, role}` tras completar OTP. role es `admin` o `client`; no es el parámetro client (`web`/`android`) del login. El frontend usa el perfil para su navegación, pero el servidor autoriza cada ruta. Las rutas financieras existentes requieren Cliente; Admin recibe 403 ROLE_FORBIDDEN. En fase 1 cada usuario local tiene como máximo una cuenta vinculada; GET accounts conserva su contrato de lista, con cero o una cuenta. No enviar role en login o aceptación: el DTO lo rechaza.

## Invitación y recuperación

La aplicación web debe implementar `/auth/invite` y `/auth/recover`. El enlace recibido contiene el token en el fragmento `#token=…`. Leerlo en memoria, retirarlo de la barra con `history.replaceState` y excluir estas pantallas de analítica y captura de sesiones. El usuario introduce su contraseña de 12 a 128 caracteres y confirma el formulario. Enviar `{token, password}` a `POST /auth/invitation/accept` o `POST /auth/password/reset` según la pantalla. Una respuesta 204 permite volver al login. Para solicitar recuperación, enviar `{email}` a `POST /auth/password/recover` y mostrar el mismo mensaje al recibir 202.

## React web

Alojar la web y la API en el mismo sitio HTTPS, en un origen compartido o en subdominios del mismo sitio. Registrar el origen exacto de React en `WEB_ORIGINS`. Su primer elemento determina el origen de los enlaces enviados por correo. Durante desarrollo usar el mismo nombre de host en ambas URLs o un proxy local HTTPS para que el navegador pueda enviar las cookies Secure.

```js
const api = '/api/v1';
async function post(path, body) {
  const response = await fetch(api + path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw await response.json();
  return response.status === 204 ? undefined : response.json();
}

const { challenge } = await post('/auth/login', { email, password, client: 'web' });
// Tras recibir el correo y recoger el código en la segunda pantalla:
await post('/auth/otp/verify', { challenge, code });
```

Mantener el desafío en memoria. `POST /auth/otp/resend` recibe `{challenge}` y devuelve un nuevo desafío. Sustituir el anterior. Tras verificar, el navegador recibe cookies `__Host-mc_access` y `__Host-mc_refresh`, ambas Secure, HttpOnly, SameSite=Strict, host-only y con Path=/. La aplicación usa `credentials: 'include'` también para las lecturas. Las credenciales de sesión web se conservan exclusivamente en esas cookies.

La prevención CSRF combina SameSite=Strict, validación exacta de Origin en escrituras con cookies, POST JSON y CORS con orígenes específicos. Las mutaciones con cookies requieren Origin incluso si la web y API comparten host. El navegador gestiona esta cabecera. Una topología cross-site requeriría aprobar el diseño alternativo, incluir protección CSRF mediante token y verificar políticas de cookies de terceros antes de cambiar SameSite. Para el diseño entregado se requiere mismo sitio.

Después de un 401 por caducidad, renovar con `POST /auth/refresh` y cuerpo `{}`. Coordinar una única renovación en curso también entre pestañas, por ejemplo con Web Locks. Con una segunda pestaña, comprobar primero si la otra ya renovó. Un refresh duplicado revoca la familia. Ante respuesta de renovación perdida, iniciar sesión de nuevo. Para salir, enviar `{}` a `POST /auth/logout` o `POST /auth/logout-all`.

## Android nativo

1. Enviar `POST /auth/login` con `{email, password, client: "android"}`. La respuesta contiene el desafío temporal.
2. Recoger el OTP como texto para preservar ceros iniciales. Enviar `{challenge, code}` a `POST /auth/otp/verify`. Solo después del 200 habrá `accessToken`, `refreshToken` y `expiresIn` en segundos.
3. Adjuntar `Authorization: Bearer <accessToken>` a las rutas protegidas. Mantener el access token en memoria y cifrar el refresh token con una clave no exportable de Android Keystore. Excluirlo de copias de seguridad y telemetría. [Android Keystore](https://developer.android.com/privacy-and-security/keystore)
4. Renovar con `POST /auth/refresh` y `{refreshToken}`. Serializar esta operación con un mutex en el repositorio de autenticación y sustituir ambos tokens antes de liberar a los consumidores. Tratar una respuesta perdida o un 401 en la renovación como motivo para pedir login. Borrar los secretos locales al cerrar sesión.
5. Para cambiar contraseña usar `POST /auth/password/change` con `{currentPassword, password}` y la sesión actual. Un 204 requiere un nuevo login en todos los dispositivos.

## Selección de cuenta y portafolio

Consultar `GET /accounts` para obtener los identificadores autorizados. Hay hasta 50 por página, con `after=nextAfter`. Luego consultar `GET /accounts/{accountId}/portfolio/summary`. No admite parámetros: Salesforce siempre devuelve el último corte.

```json
{
  "accountId": "DEMO-A",
  "cutDate": "2026-06-15",
  "capitalInvested": {"amount": "300.00", "currency": "USD"},
  "availableLiquidity": {"amount": "13.00", "currency": "USD"},
  "totalAmount": {"amount": "313.00", "currency": "USD"},
  "weightedYieldPercent": "6.80",
  "byType": [{"label": "Bono", "amount": {"amount": "100.00", "currency": "USD"}}],
  "byTerm": [], "byIssuer": [], "bySector": []
}
```

El ejemplo abrevia las series. `cutDate` es una fecha de negocio sin zona (`YYYY-MM-DD`): presentarla sin convertir husos horarios. Los importes son texto decimal: en Kotlin usar `BigDecimal(String)` y en React conservar el texto durante la presentación. `weightedYieldPercent` está en puntos porcentuales (`"6.80"` es 6,80 %), puede traer muchos decimales y es `null` si no existe: no mostrarlo como 0. Las cuatro series pueden llegar vacías y su orden no está garantizado. Ordenar por importe y calcular el total y las participaciones con la suma de **cada serie**: la de sector puede sumar menos que el capital invertido.

### Renta fija

`GET /accounts/{accountId}/portfolio/fixed-income` devuelve las posiciones de renta fija del último corte, sin parámetros.

```json
{
  "accountId": "DEMO-A",
  "cutDate": "2026-06-15",
  "investments": [{
    "issuer": "Emisor Alfa (EA)", "purchaseDate": "2026-03-10", "maturityDate": "2027-06-10",
    "type": "BON", "yieldPercent": "8.00",
    "nominalValue": {"amount": "60.00", "currency": "USD"}, "memoUrl": null
  }],
  "totalNominalValue": {"amount": "150.00", "currency": "USD"},
  "weightedYieldPercent": "9.0344827586206896551724137931034"
}
```

El ejemplo abrevia la lista. Las posiciones llegan por fecha de compra descendente, que es el orden inicial de la pestaña. Entre filas con la misma fecha el orden no es estable: desempatar en el cliente. La tabla permite reordenar. **Incluye las posiciones vencidas**, así que su nominal total puede diferir del capital de Resumen, que las excluye. `weightedYieldPercent` está en puntos porcentuales, puede traer muchos decimales y es `null` si ninguna fila lo permite calcular («Sin datos» en pantalla). Fechas, emisor, tipo, rendimiento y nominal por fila pueden ser `null`: no mostrarlos como cero. `memoUrl` solo llega si es https. Si existe, enlazarlo con `rel="noopener noreferrer"`.

| Respuesta | Comportamiento del cliente |
| --- | --- |
| 400 INVALID_REQUEST | Corregir el cuerpo o los filtros. |
| 401 UNAUTHORIZED | Solicitar credenciales válidas o renovar una vez, según la etapa. |
| 403 ACCOUNT_FORBIDDEN | Actualizar la selección de cuentas autorizadas. |
| 404 PORTFOLIO_NO_DATA | Mostrar que no hay corte disponible para la cuenta. |
| 429 RATE_LIMIT | Indicar que debe esperar antes de repetir la acción. |
| 503 SALESFORCE_UNAVAILABLE | Mostrar indisponibilidad temporal. Conservar el estado de error y el requestId. |
| 503 MAIL_UNAVAILABLE | Permitir iniciar de nuevo el paso de envío. |

## Renta Variable

Consultar `GET /accounts/{accountId}/portfolio/equity` con la sesión actual. Devuelve `accountId`, `cutDate`, `summary` (lista `byIssuer` y `totalEffectiveValue`) y `detail` (lista `investments` y `totalEffectiveValue`). Cada fila por emisor incluye `issuer`, `memoUrl`, `maxMarketPrice`, `totalEffectiveValue` y `totalQuantity`. Cada inversión incluye `issuer`, `purchaseDate`, `type`, `purchasePrice`, `marketPrice`, `quantity`, `effectiveValue` y `memoUrl`.

Los precios e importes incluyen moneda USD. Las cantidades son cadenas decimales sin moneda. Los nulos de origen se conservan. El precio de mercado del resumen es el máximo calculado por Salesforce para el grupo. Cada total procede de su propio método Apex. El detalle conserva el orden de fecha de compra descendente, con empates sin garantía. La agrupación sigue el nombre y la URL del emisor. Publicar boletín cuando `memoUrl` contenga un enlace https.

Un corte sin posiciones devuelve las dos listas vacías y los totales de origen. Una cuenta sin corte devuelve 404. Fechas distintas entre las dos lecturas o datos malformados se reportan como 503. Las dos llamadas Apex eligen independientemente su último corte. Los DTO solo permiten comparar fechas, por lo que un empate entre cortes con igual fecha requiere conciliación en UAT.

## Liquidez

Consultar `GET /accounts/{accountId}/portfolio/liquidity` con la sesión actual. La respuesta incluye `accountId`, `cutDate`, `movements`, `totalDebit`, `totalCredit` y `totalAvailableLiquidity`. Cada movimiento contiene `date`, `description`, `previousBalance`, `debit`, `credit` y `availableLiquidity`. Los importes usan cadenas decimales con moneda USD. Los campos opcionales de origen conservan sus nulos.

La API conserva el orden de Salesforce, por fecha y creación ascendentes, y los resultados calculados por el controlador. El saldo de cada fila usa su propio saldo anterior. El cierre usa el saldo anterior del primer movimiento más todos los créditos menos todos los débitos. Si los saldos de origen son inconsistentes, el último saldo por fila puede diferir del cierre. Mostrar el cierre de `totalAvailableLiquidity` en el pie de la tabla.

Un corte existente sin movimientos devuelve lista vacía y los totales cero calculados por Salesforce. Una cuenta sin corte devuelve 404. Una lectura fallida o inválida devuelve 503. Para conciliar con la tarjeta B de Resumen, comprobar que ambas respuestas corresponden al mismo corte. Las fechas iguales pueden identificar cortes distintos si existen duplicados en origen.

## Vencimientos

Consultar `GET /accounts/{accountId}/portfolio/maturities`. Devuelve fecha de corte, tres períodos en `monthlySummary`, las tablas `currentAndPrevious` y `nextMonth` y los cuatro totales de capital e interés. Cada pago incluye `issuer`, `paymentDate`, `capital` e `interest`. Cada período incluye `year`, `month`, `capital` e `interest`. Mes y año son enteros. Los importes son cadenas decimales exactas con USD.

La ventana comprende meses completos, el anterior, el del corte y el siguiente. La tabla `currentAndPrevious` incluye el mes anterior y el mes del corte, incluso los pagos posteriores al día de corte dentro de ese mes. `nextMonth` incluye el siguiente mes completo. Mantener el orden de fecha de pago ascendente de Salesforce, con empates sin garantía. Mostrar capital e interés en barras apiladas y los totales por tabla que aporta la fuente.

Un corte existente sin pagos conserva los tres períodos con ceros y las tablas vacías. El controlador convierte capital e interés nulos de origen a cero. Esos resultados calculados se conservan. Cuenta sin corte devuelve 404, cuenta no vinculada devuelve 403 y una lectura inválida devuelve 503.

## Estados de Cuenta

Consultar `GET /accounts/{accountId}/statements` con la sesión actual. La respuesta incluye `accountId` y hasta tres `cuts`, con `cutId`, `cutDate` y `files`. Cada PDF incluye `documentId` y `title`. Un corte puede tener varios archivos o ninguno. Una cuenta sin cortes devuelve una lista vacía. La indisponibilidad del proveedor devuelve 503.

Para descargar, solicitar `GET /accounts/{accountId}/statements/{documentId}/pdf` con las mismas credenciales. El backend vuelve a autorizar la cuenta y el vínculo documento–corte. La respuesta es PDF con `Content-Disposition: attachment` y `Cache-Control: no-store`. Los Id de los archivos se obtienen del listado. La API admite documentos PDF cuyo título empieza por «Estado de Cuenta», vinculados a los tres cortes de la cuenta. Un archivo ajeno, retirado o fuera de ese alcance devuelve 404.

Los tres cortes y su fecha reproducen el alcance observado en el controlador de la comunidad. El aviso para solicitar estados anteriores debe llevar al módulo Servicio al Cliente del portal. El límite de descarga es 8 MiB y el timeout remoto es quince segundos. Ante un fallo a mitad de transmisión, la descarga se interrumpe. El cliente debe mostrar error y permitir un reintento manual autenticado.

En React, descargar mediante fetch con `credentials: 'include'` o Authorization según el cliente. Verificar el estado HTTP antes de crear un Blob temporal y liberar su Object URL al terminar. En Kotlin, escribir el cuerpo por streaming a un archivo privado. La URL pertenece a la API autenticada del portal.

## Mis Compras-Ventas

Consultar `GET /accounts/{accountId}/transactions`. El listado recibe `type=Compra|Venta`, `from` y `to` como fechas inclusivas, `page` desde 1 y `pageSize` de 1 a 50 (25 por defecto). La ventana del controlador Salesforce es de 24 meses y su límite es 500 órdenes. `sourceLimitReached` indica que se alcanzaron esas 500 filas y puede existir más historial. Los filtros y la paginación se aplican sobre ese conjunto limitado. El orden de origen es fecha descendente, con empates sin garantía entre peticiones.

La respuesta incluye `orders`, `totalFilteredOrders`, `page`, `pageSize` y `sourceTotalNominalValue`. El total nominal se recibe de Salesforce y corresponde al conjunto de origen, antes de filtrar y paginar. Las filas contienen `orderId`, `code`, `orderDate`, `type`, `securityType`, `issuer` y `nominalValue`. Mostrar el número de orden como enlace que abre el modal.

Consultar `GET /accounts/{accountId}/transactions/{orderId}` al abrirlo. Devuelve los datos generales (fecha, tipo, mercado, emisor), financieros (cantidad, precio, rendimiento, tasa y vencimiento) y de liquidación (valor efectivo, total, factura y comisiones). Los importes financieros incluyen USD, cantidades y precio son texto decimal como los presenta el LWC. Porcentajes se expresan en puntos porcentuales. Las fechas de orden y vencimiento son fechas de negocio. La fecha del detalle conserva el instante y zona transmitidos por Salesforce. El LWC solo muestra su parte de fecha.

Conservar los nulos de origen, diferenciar 404 de una lista vacía y mostrar 503 como fallo de lectura. Las peticiones requieren la misma sesión y vínculo con la cuenta. Las rutas realizan lecturas. El total de operación y las comisiones son los resultados existentes en Salesforce.

## Servicio al cliente

El formulario consulta `GET /accounts/{accountId}/requests/options` y registra una solicitud con `POST /accounts/{accountId}/requests`, enviando `{requestType, detail, orderIds}` y una cabecera `Idempotency-Key` UUID v4. La respuesta conserva `requestId` como referencia interna de idempotencia y agrega `caseNumber`, `subject` y `status` para la confirmación. No reenviar una solicitud incierta con una clave nueva. `GET /accounts/{accountId}/requests` lista únicamente las referencias confirmadas que el backend registró para el usuario autenticado y su cuenta. Devuelve `{accountId, requests: [{requestId, caseNumber, subject, status, description}], nextAfter}` con hasta 50 registros; `after` sirve para continuar. El número, asunto, estado y descripción se consultan en modo solo lectura desde el objeto estándar `Case` para los IDs ya asociados a esa cuenta. El portal muestra `caseNumber`, no el ID interno de Salesforce; `description` se presenta solo en el historial.
