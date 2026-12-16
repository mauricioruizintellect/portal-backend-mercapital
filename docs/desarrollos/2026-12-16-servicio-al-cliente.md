# Servicio al Cliente

Implementación en `feature/servicio-al-cliente` y `feature/apex-rest-servicio-cliente`. El inventario del LWC `solicitudServicioCliente` y `SolicitudServicioClienteController` se consultó en UAT mediante Tooling API. El wrapper llama a los métodos existentes; no modifica las clases ni el LWC de la comunidad.

## Paridad del formulario

Se conservan los seis tipos de requerimiento del LWC. Certificados, consulta de dividendos y otras solicitudes ocultan la selección de inversiones; el backend exige lista vacía para esos tipos. El detalle admite texto vacío. Las inversiones proceden de `getOrdenesRecientes`: últimos seis meses, estado 395, orden descendente por registro y máximo 200. `sourceLimitReached` avisa al alcanzar el tope. Los importes son cadenas decimales con USD y se conservan los nulos.

El REST verifica cuenta visible y que todas las inversiones seleccionadas pertenezcan al conjunto autorizado antes de invocar `crearSolicitud`. El controlador existente sigue aplicando su asignación, descripción y notificaciones habituales. No se agregan adjuntos ni chat.

## Identidad y autorización

Decisión del propietario: registrar el usuario local en campos de trazabilidad del caso y dejar `ContactId` vacío. NestJS obtiene el UUID de la sesión; no acepta `userId` en el cuerpo. Cuenta, sesión y vínculo activo se validan en cada ruta.

Campos nuevos en Case: `mc_PortalUserId__c` (UUID local), `mc_PortalRequestKey__c` (SHA-256 de cuenta, usuario y clave; único y external ID) y `mc_PortalPayloadHash__c` (SHA-256 del contenido canónico). No se almacenan correo, contraseña ni credenciales en esos campos. El REST rechaza un usuario técnico con ContactId antes de invocar el controlador, pues este resuelve el contacto del ejecutor.

El alcance replica el formulario del LWC: opciones y envío. No se ofrecen listado ni detalle de casos propios. La conciliación interna de un envío ambiguo filtra por cuenta, UUID local y clave idempotente en modo usuario Salesforce. La identidad técnica necesita lectura de Case y de la trazabilidad, además de visibilidad del caso después de asignarse a asesor o cola. El permission set concede esas lecturas sin acceso global a registros. La creación y actualización de la traza se ejecutan en Apex como el controlador existente.

## Rutas NestJS

Base `/api/v1/accounts/:accountId/requests`:

- `GET /options`: tipos e inversiones recientes.
- `POST /`: crea el caso; cuerpo `requestType`, `detail`, `orderIds`; cabecera obligatoria `Idempotency-Key` UUID v4. Devuelve 201 y `requestId`.
Las respuestas son `no-store`. La conciliación solo la invoca el backend al repetir un envío pendiente; no existe ruta pública de historial ni detalle de solicitudes.

## Idempotencia

PostgreSQL reserva la combinación usuario–cuenta–clave antes de escribir. Repetir el mismo cuerpo devuelve el identificador confirmado; cambiarlo devuelve 409. Se normalizan los IDs a 18 caracteres y se ordenan antes del hash. Salesforce serializa las creaciones de una cuenta mediante bloqueo de Account y persiste la clave única junto con el caso en la misma transacción.

El POST a Salesforce tiene timeout y nunca se reintenta automáticamente. Si no se confirma, se devuelve 503 `SUBMISSION_UNCONFIRMED`. Un reenvío con la misma clave y cuerpo busca por correlación y hash en Salesforce: recupera el caso confirmado o devuelve 409 `SUBMISSION_PENDING`; no vuelve a crear. Ante un pendiente sin caso, un operador debe conciliar y resolver la reserva antes de autorizar una nueva creación. No generar otra clave a ciegas. Una selección inválida detectada localmente antes del POST libera la reserva.

## Verificación y despliegue pendiente

Aprobadas compilación, tipos y **58 pruebas del backend** con Node 24 y PostgreSQL local. Las nuevas pruebas cubren creación HTTP simulada, DTO estricto, selección, rechazo de rutas de historial y detalle, aislamiento idempotente entre usuarios de la misma cuenta, idempotencia, conciliación, precisión y rechazo de respuestas cruzadas. Se validó OpenAPI. Las clases Apex nuevas pasan el parser de Prettier; se prepararon pruebas Apex, pero **el agente no ejecutó pruebas ni despliegues Apex**. El propietario confirmó el despliegue en UAT.

No se ha invocado la creación real: el método envía notificaciones y correo. La lectura de options ya se verificó con la identidad técnica. La conciliación interna requiere asignar el permission set al usuario técnico. Acordar una creación sintética autorizada para confirmar asignación, ContactId vacío, trazabilidad, notificaciones y repetición idempotente. La captura del formulario de escritorio quedó conciliada; la vista móvil sigue pendiente.

Desde el repositorio SFDX, desplegar el manifiesto completo, que incluye clase, prueba, tres campos y permission set:

```sh
sf project deploy start --target-org mercapitalUAT --manifest manifest/package-servicio-cliente-rest.xml
```

La política de pruebas del despliegue queda a cargo del propietario. No desplegar solo las clases: dependen de los campos nuevos. Confirmar asignación del permission set, lectura de los campos de Case y visibilidad del caso tras la asignación.


## Cotejo de escritorio y backend en UAT

Se levantó el backend en loopback con Salesforce real, correo simulado y un esquema temporal de PostgreSQL. Se completó invitación, contraseña, login y OTP con un usuario sintético vinculado a la cuenta autorizada. El esquema se eliminó al terminar y los datos financieros se procesaron en memoria.

GET options respondió 200 y no-store: ocho inversiones, seis tipos y sin alcanzar el límite de origen. Coinciden las ocho filas con la captura en código, orden, fecha de registro, importe visible, emisor y tipo. Los códigos repetidos corresponden a inversiones distintas y no deben deduplicarse por código. En las primeras cuatro filas, emisor y tipo son null; el LWC los presenta como undefined. El backend conserva null. Los importes corresponden al monto de este formulario, no al nominal del tab Compras-Ventas.

Se verificaron 401 sin sesión y 403 con cuenta no vinculada. No se crearon solicitudes ni se ejecutaron pruebas Apex.

La conciliación interna requiere permisos de lectura sobre los tres campos de trazabilidad. La configuración consultada confirmó que mc_PortafolioResumenApi contiene esos permisos, pero no está asignado al usuario técnico. Pendiente asignarlo y comprobar la conciliación y la visibilidad de un caso después de asignarse a asesor o cola. La prueba de creación real sigue pendiente porque el método genera notificaciones.

El propietario confirmó el despliegue previo. La versión del PR retira las acciones de listado y detalle para mantener el alcance del LWC, por lo que requiere volver a desplegar el manifiesto. No se ejecutaron pruebas Apex desde el agente.
