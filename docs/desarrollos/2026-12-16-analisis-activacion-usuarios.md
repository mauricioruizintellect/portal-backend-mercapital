# Análisis de activación y vinculación de usuarios — fase 1

Rama `feature/analisis-activacion-cuentas`. Este documento conserva el diseño acordado. La [parte 1](2026-12-16-activacion-parte1-perfiles.md) ya implementa perfiles, auth/me y cuenta única en una rama de desarrollo; lotes e histórico ampliado siguen pendientes. No se aplicaron migraciones compartidas ni se enviaron invitaciones reales.

## Reglas confirmadas por el propietario

- Los perfiles se llaman **Admin** y **Cliente**; valores propuestos `admin` y `client`.
- Un usuario local puede tener **como máximo una cuenta Salesforce vinculada** en fase 1. El cliente pendiente puede no tener vínculo confirmado; el cliente activado accede a su única cuenta. Admin no recibe acceso financiero por su perfil.
- Admin selecciona una o varias cuentas Salesforce. Cada cuenta elegible genera su propia invitación: cinco cuentas válidas, con cinco destinatarios distintos y sin conflictos, generan cinco invitaciones.
- El destinatario se obtiene de Salesforce: Persona Natural usa `PersonEmail`; Persona Jurídica usa `mc_email__c`.
- Admin no introduce un correo alternativo. Si falta, es inválido o produce un conflicto, se revisa la fuente Salesforce; no se usa otro campo como fallback ni se generan alias de correo para crear usuarios adicionales.
- El usuario local sigue siendo único por correo normalizado. Dos cuentas distintas con el mismo correo no pueden asignarse al mismo usuario en esta fase.
- El alcance incluye un histórico persistente de login para auditoría de Admin y Cliente, con ingresos exitosos e intentos fallidos.
- No se ha confirmado si un representante de Persona Jurídica debe gestionar varias empresas. Esa capacidad queda fuera de fase 1, pendiente de una definición de negocio; no se habilita una excepción para PJ.

La selección múltiple es una herramienta de Admin para invitar a varios clientes; no otorga múltiples cuentas a un cliente.

## Situación comprobada antes de implementar la parte 1

| Componente | Comportamiento actual | Cambio necesario para fase 1 |
| --- | --- | --- |
| `src/admin.ts` | CLI invite recibe correo y una cuenta; no hay panel ni API con perfil Admin. | Selección administrativa por lote; correo resuelto desde Salesforce. Alinear la CLI con las mismas reglas. |
| `Passwords.invite` | Crea/reutiliza usuario pendiente, inserta account_links y envía el correo. No consulta Salesforce. | Validar tipo/correo y conflictos de asignación; reservar una sola cuenta y confirmar el vínculo al aceptar. |
| `password_tokens` | UNIQUE(user_id); reemisión reemplaza el token anterior. Invitación y recuperación comparten tabla. | Separar invitaciones para trazabilidad por cuenta/lote y no compartir su ciclo con recuperación. Una sola invitación pendiente por usuario, dirigida a su cuenta reservada. |
| `users` | Email único, contraseña y active; sin roles. | Perfil admin/client y asignación controlada; usuarios existentes migrados como clientes. |
| `account_links` | Clave compuesta usuario–cuenta; permite varias filas por usuario. | La estructura actual no impone fase 1: añadir unicidad de user_id y revisar datos previos antes de migrar. |
| `Sessions.authenticate` | Comprueba usuario y sesión; Identity no contiene perfil. | Consultar el perfil vigente desde PostgreSQL. |
| `Accounts.require` | Comprueba sesión, usuario activo y vínculo de cuenta. | Conservar la autorización por cuenta y combinarla con perfil Cliente. Admin no es lector global de portafolios. |
| `POST /auth/invitation/accept` | Token de un solo uso y primera contraseña; 204 sin sesión. | Consumir invitación, establecer primera contraseña y confirmar el único vínculo en la misma transacción. |
| Recuperación | Excluye usuarios sin password_hash al solicitar y al enviar. | Mantenerlo: recuperar contraseña no activa ni cambia cuentas. |
| Auditoría de autenticación | audit_events registra evento, user_id y fecha; existen login.denied, otp.issued/resent/denied y session.created, pero no IP, perfil, dispositivo ni correlación de petición/sesión. | Completar cobertura y contexto para un histórico de login consultable por Admin. |

El vínculo actual se registra antes de aceptar, pero el usuario pendiente no puede iniciar sesión sin contraseña. Para el flujo nuevo se propone registrar la reserva en la invitación y activar el vínculo al aceptarla. El email será validado en Salesforce por la regla confirmada; no se aceptará como dato editable del alta.

## Perfiles y permisos

| Acción | Admin | Cliente |
| --- | --- | --- |
| Login con contraseña y OTP | Sí | Sí |
| Buscar cuentas elegibles para invitar | Sí, con campos administrativos limitados | No |
| Crear lote y consultar resultados | Sí | No |
| Reenviar o cancelar invitaciones | Sí | No |
| Desactivar cliente o revocar su vínculo | Sí, con auditoría | No |
| Ver portafolio, estados, compras/ventas y asesor | No por el solo hecho de ser Admin | Solo su única cuenta vinculada |
| Crear solicitudes de servicio | No por el solo hecho de ser Admin | Solo su única cuenta vinculada |
| Consultar el histórico de login y sus eventos | Sí, solo lectura y con auditoría de consulta | No en fase 1 |
| Editar o borrar el histórico desde el portal | No | No |
| Promover perfiles desde una sesión normal | No | No |

Propuesta mínima: `users.role` con valores cerrados `admin` y `client`, sin tabla genérica de permisos. La invitación de cuentas siempre crea clientes; sus DTO no aceptan role. Si el destinatario ya corresponde a un Admin, se devuelve conflicto sin cambiar su perfil ni asignarle datos financieros.

El primer Admin y el mantenimiento de Admins se aprovisionan por CLI de confianza. No habrá contraseña fija ni endpoint público de promoción. El perfil se consulta en BD, no se deriva de User.Profile Salesforce. Un cambio de perfil o desactivación revoca sesiones.

`client: web/android` identifica el transporte de sesión, independientemente de `role: admin/client`. Ambos perfiles mantienen contraseña más OTP. GET `/auth/me` permitirá al frontend conocer el perfil; ocultar menús no sustituye el control de rutas en el servidor. La propuesta mantiene autorización por perfil y por cuenta en cada petición, siguiendo [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

## Salesforce: campos y tipos

Se consultaron metadatos de Account, Contact y AccountContactRelation. Una consulta sin registros con la identidad técnica verificó lectura de Id, IsPersonAccount, PersonEmail, mc_email__c y RecordType.DeveloperName: respuesta 200. No se consultaron valores de clientes para este análisis.

| Cuenta | Correo obligatorio | Identificación de tipo propuesta |
| --- | --- | --- |
| Persona Natural | Account.PersonEmail | IsPersonAccount=true. |
| Persona Jurídica | Account.mc_email__c | IsPersonAccount=false y RecordType de Persona Jurídica. En UAT existe DeveloperName `Business`, etiqueta «Persona Jurídica». |

UAT también contiene Compañía (`IndustriesBusiness`), Domicilio, Individuo e Institución. IsPersonAccount=false no es suficiente para clasificarlos todos como PJ. Confirmar otros tipos antes de habilitarlos; no elegir un correo arbitrario para tipos no soportados.

No se utilizarán otros campos de correo, contactos ni representantes como respaldo. Owner.Email identifica al asesor, no al destinatario de activación. La limitación de una cuenta por usuario aplica igual a PN y PJ.

La integración nueva proporcionará búsqueda paginada exclusiva de Admin y resolución acotada de AccountIds. Devolver solo id, nombre, tipo, correo oficial y motivo de inelegibilidad, sin datos financieros. Usar permisos del usuario técnico y parámetros SOQL ligados. Preparar un wrapper REST nuevo de lectura sin modificar controladores ni datos Salesforce. No se necesitan usuarios Experience Cloud para autenticarse en NestJS.

## Selección múltiple y conflictos de correo

El backend normaliza el correo con trim y minúsculas y comprueba cada fila contra la selección, las reservas pendientes y los vínculos existentes.

| Caso | Resultado propuesto |
| --- | --- |
| Cinco cuentas elegibles con cinco correos diferentes, sin asignaciones previas | Cinco invitaciones independientes, una por cuenta y destinatario. |
| Dos cuentas diferentes comparten correo en el mismo lote | Marcar conflicto en ambas filas. Admin debe corregir la selección o los datos de origen; no escoger la primera automáticamente. |
| El correo ya pertenece a un cliente vinculado a otra cuenta | Bloquear. No insertar segunda cuenta, sustituir vínculo ni crear otro usuario con el mismo correo. |
| Existe invitación pendiente de ese usuario para otra cuenta | Bloquear la reserva adicional, incluso si todavía no hay vínculo activo. |
| Existe invitación pendiente para la misma cuenta/destinatario | Gestionar mediante reenvío/cancelación, sin duplicar la invitación pendiente. |
| El cliente ya tiene esa misma cuenta activa | Mostrar «Ya activada»; no crear otra activación ni cambiar contraseña. |
| El destinatario es Admin o un usuario deshabilitado | Conflicto; no cambiar perfil ni reactivar automáticamente. |

La propuesta conserva validación completa del lote antes de prepararlo: si hay conflictos, mostrar los errores por fila y pedir corregir la selección, sin enviar parcialmente de forma inadvertida. La selección de cinco cuentas no garantiza cinco invitaciones si alguna incumple estas reglas.

No se deduce de esta fase que una cuenta Salesforce solo pueda tener un cliente local: esa restricción inversa no fue solicitada. No añadir UNIQUE(account_id) sin una decisión de negocio. Cada cliente local sí queda limitado a una sola cuenta.

## Flujo de Admin y envío

1. Admin inicia sesión con contraseña y OTP.
2. Busca y selecciona varias cuentas en un catálogo paginado.
3. La previsualización muestra una fila por cuenta, el correo oficial no editable y cualquier conflicto. Detecta también correos duplicados entre cuentas seleccionadas.
4. Confirma accountIds, huella de previsualización e Idempotency-Key; el servidor no acepta email ni role. Propuesta inicial: hasta 50 cuentas por lote, con IDs normalizados a 18 caracteres y sin duplicados.
5. El servidor vuelve a leer Salesforce y comprueba tipo, cuenta visible, correo y conflictos locales. La huella contiene la selección ordenada de id/tipo/correo y permite detectar cambios desde la previsualización. No sustituye autorización.
6. Una transacción registra lote, clientes pendientes nuevos, reserva de una única cuenta por usuario, invitación y tarea de correo por cuenta. No activa account_links todavía. Bloqueos de usuario y restricciones de BD evitan que dos lotes concurrentes reserven distintas cuentas para el mismo correo.
7. El worker PostgreSQL revalida el destinatario y envía mensajes individuales con Postmark. Cada invitación tiene su token y sus estados. Cinco filas válidas sin conflicto generan cinco invitaciones; no hay BCC ni token compartido.
8. La interfaz muestra preparadas, pendientes, envío aceptado y fallo/sin confirmación por invitación. La aceptación por Postmark no prueba entrega al buzón. Una respuesta incierta no se reintenta a ciegas: un reenvío explícito rota el token de esa invitación.

Repetir la misma petición idempotente devuelve el lote existente, sin nuevos mensajes. Reutilizar su clave con otro cuerpo produce conflicto. Corregir el destinatario requiere cambiar Salesforce y volver a previsualizar; no editar un correo reservado silenciosamente.

## Activación y cuenta única

El enlace conserva `/auth/invite#token=...`. El frontend lo maneja en memoria y retira el fragmento; no lo registra en analítica, logs ni almacenamiento persistente.

En el primer acceso, el cliente establece contraseña. El backend valida token, destinatario y correo oficial vigente, comprueba que no existe vínculo con otra cuenta y confirma en una transacción: consumo del token, contraseña Argon2id y único account_link. Responde 204 sin sesión; el cliente completa después login y OTP.

Una sesión autenticada no habilita aceptar una segunda cuenta. Si se contempla un cliente existente con contraseña pero sin su primer vínculo confirmado, la aceptación autenticada solo podrá confirmar su cuenta reservada, nunca agregar otra ni restablecer contraseña. Si el vínculo ya existía para esa misma cuenta, no se duplica. La readmisión tras una revocación requiere una acción administrativa explícita y una invitación nueva; no se reactiva mediante un token anterior.

Dos aceptaciones concurrentes no pueden asignar cuentas distintas al mismo usuario: bloquear usuario/invitación y comprobar unicidad en BD, además de validación de servicio. Si cambia el correo o Salesforce falla, no consumir token ni conceder vínculo desde un fallback.

Revocar un vínculo cancela sus invitaciones pendientes. Desactivar al usuario bloquea aceptación, recuperación, login y sesiones. Cancelar una invitación no elimina un vínculo ya autorizado. El cambio de la cuenta de un usuario no forma parte de la activación inicial y no se hará automáticamente.

Los tokens mantendrán aleatoriedad criptográfica, hash, expiración de 30 minutos desde emisión, uso único y límites de intentos. No se devuelven al panel Admin. El patrón es consistente con [OWASP para tokens por correo](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

## Histórico de login para auditoría

Se incluye en fase 1 para ambos perfiles. Se reutiliza `audit_events`, añadiendo contexto estructurado de autenticación, sin crear otro registro duplicado de los mismos hechos. Los logs HTTP actuales contienen requestId, estado y duración, pero no sustituyen un historial de accesos persistido y consultable.

### Eventos y significado

- **Ingreso exitoso:** únicamente después de validar contraseña y OTP y crear la sesión. Emitir la sesión y registrar el éxito comparten transacción; no emitir credenciales si no puede persistirse esa auditoría.
- **Contraseña rechazada:** registrar el intento incluso si el correo no corresponde a un usuario local; no revelar esa diferencia en la respuesta pública.
- **OTP emitido o reenviado:** registrar el paso, sin contarlo como login exitoso ni conservar el código.
- **OTP rechazado:** registrar el fallo y su etapa, incluido inválido/vencido o límite alcanzado cuando pueda determinarse internamente. Cubrir caminos que hoy devuelven error antes de llamar a audit.
- **Límite de intentos:** guardar el bloqueo temporal por rate limit de autenticación, sin generar un login exitoso.
- Mantener como eventos relacionados cierre de sesión, revocación, rotación y detección de reutilización de refresh. Una rotación no cuenta como un nuevo login. No inventar un evento de logout porque una sesión expire o el navegador se cierre sin avisar.

Un intento puede contener varios pasos; la consulta debe distinguir eventos de autenticación de ingresos completados. Usar un identificador de intento generado por el servidor para correlacionar contraseña y OTP si se presenta una vista agrupada; no utilizar el desafío ni un token como identificador de auditoría. No registrar un abandono como fallo si no se observó un resultado definitivo.

### Datos a conservar

| Dato | Regla |
| --- | --- |
| Fecha/hora | timestamptz del servidor/BD, guardado en UTC y convertido solo para presentación. |
| Usuario | UUID local cuando se conoce. Para usuarios inexistentes, null; si hace falta correlación del correo intentado, usar HMAC con propósito específico y secreto externo a la BD, no el correo en claro. |
| Perfil | admin/client en el momento del evento; puede ser null para intentos no identificados. No inferir el perfil actual para hechos históricos. |
| Resultado y etapa | Éxito, rechazo, bloqueo o paso intermedio; motivo interno mediante códigos controlados. No guardar excepciones completas ni replicar respuestas de proveedores. |
| Origen | IP observada por el backend según la configuración de proxies de confianza. No confiar directamente en X-Forwarded-For enviado por el cliente. |
| Canal y dispositivo declarado | web/android y User-Agent acotado y tratado como texto no confiable. No añadir geolocalización ni fingerprinting. |
| Correlación | requestId generado por el servidor y, cuando corresponda, UUID de intento y UUID interno de sesión. Este último no es access token ni refresh token. |
| Cuenta | Identificador de la cuenta vinculada al momento del ingreso si aplica al Cliente; null para Admin o ausencia de vínculo. No guardar saldos ni datos financieros. |

No persistir en el histórico contraseñas, OTP, cookies, cabeceras Authorization, tokens, hashes de credenciales, cuerpos de peticiones/correos ni URLs que contengan secretos. El UUID interno de sesión permite correlación, no autenticación. La captura de User-Agent debe limitar longitud y caracteres de control, y la interfaz lo presenta como texto, sin interpretar HTML.

### Consulta y conservación

Admin tendrá una pantalla de auditoría con filtros por rango de fechas, usuario, perfil, resultado y canal. Usará paginación estable por fecha e id; el Cliente no consulta históricos globales en fase 1. Registrar quién consulta la auditoría. No incluir edición, borrado o exportación masiva en esta entrega.

Los permisos de la aplicación permitirán insertar eventos y leerlos solo mediante la ruta Admin, sin UPDATE/DELETE sobre el historial. El almacenamiento no dependerá de que siga existiendo una sesión operativa, de que el usuario cierre sesión o de que después se desactive. Las migraciones y las tareas de retención tendrán permisos separados.

Queda por acordar con MERCAPITAL el periodo de conservación y el tratamiento de IP/User-Agent antes de producción; no se inventa un plazo legal ni se habilita borrado automático sin esa política. El respaldo y la restauración deben incluir el histórico. Ante fallos de auditoría, no registrar falsos éxitos ni perder fallos por lanzar una excepción que revierta su transacción; rechazos y bloqueos deben persistirse antes de responder cuando la BD esté disponible.

## Cambios de datos propuestos

| Elemento | Contenido y restricciones |
| --- | --- |
| users | role admin/client, default client para datos existentes. Email normalizado único; active administrativo; contraseña nula para pendiente. No inventar fechas de activación históricas. |
| invitation_batches | Admin creador, clave idempotente, hash de selección/previsualización y fechas. |
| account_invitations | Cuenta reservada, destinatario user_id/email de emisión, tipo PN/PJ y campo de correo usado, token hash, expiración, consumo/cancelación, creador y lote. A lo sumo una reserva pendiente por usuario; reenvío de su misma cuenta, nunca otra asignación paralela. |
| invitation_mail_queue | Una tarea por invitación, estados e intentos. Token generado al emitir: solo hash persistido y valor en memoria al enviar. Sin secretos en claro en la cola. |
| account_links | Añadir UNIQUE(user_id) para fase 1 y conservar la autorización por cuenta y su origen. Incluso vínculos inactivos de otra cuenta requieren revisión; no sustituirlos automáticamente. El historial de eventos se conserva en auditoría/invitaciones. |
| audit_events | Actor/objetivo, invitación/lote y cuenta para administración; contexto de autenticación para el histórico: resultado/etapa, perfil al ocurrir, IP, canal, User-Agent acotado, requestId e IDs internos de intento/sesión. Campos opcionales según evento, índices de consulta y permisos de solo inserción/lectura controlada. Sin secretos ni cuerpos de correo. |

Antes de crear la restricción, detectar usuarios existentes con varias filas de account_links, incluyendo vínculos inactivos. La migración no debe elegir una cuenta, borrar historial ni fusionar clientes automáticamente: detenerse y resolver mediante una decisión administrativa documentada. Revisar también reservas pendientes y IDs equivalentes de 15/18 caracteres. No basta con limitar la interfaz o contar filas antes de INSERT: la unicidad debe resistir concurrencia.

Las invitaciones se separan de password_tokens por sus estados, reserva de cuenta y trazabilidad del lote; no para habilitar varias cuentas por destinatario. La cola utiliza PostgreSQL, sin infraestructura adicional. Un timeout de Postmark no puede garantizar si el mensaje llegó: conservar estado sin confirmación y reenvío explícito con token rotado.

## Contratos HTTP propuestos

Todos bajo `/api/v1`. GET auth/me ya está implementado y en OpenAPI en la parte 1; los demás contratos de esta tabla siguen propuestos.

| Ruta | Perfil | Propósito |
| --- | --- | --- |
| GET /auth/me | Autenticado | Identidad y perfil vigente. |
| GET /admin/audit/logins | Admin | Histórico de login con filtros y paginación; sin credenciales y sin acceso Cliente. |
| GET /admin/salesforce/accounts | Admin | Búsqueda paginada y elegibilidad PN/PJ. |
| POST /admin/invitations/preview | Admin | Resolver correos y conflictos de cuenta única, incluida la selección completa. |
| POST /admin/invitation-batches | Admin | Confirmar selección idempotente y crear invitaciones sin conflictos. |
| GET /admin/invitation-batches/:id | Admin | Estados por cuenta/invitación. |
| POST /admin/invitations/:id/resend | Admin | Reemitir una invitación de su misma cuenta reservada. |
| POST /admin/invitations/:id/cancel | Admin | Cancelar una invitación pendiente. |
| POST /auth/invitation/inspect | Público con token | Contexto mínimo del flujo, sin consumir ni exponer datos financieros. |
| POST /auth/invitation/accept | Público con token | Primera contraseña y único vínculo, sin sesión automática. |
| POST /account-invitations/accept | Cliente autenticado | Solo confirmar su primer vínculo reservado si ya tenía contraseña; jamás añadir una segunda cuenta. |

Mantener revocación y desactivación administrativas auditadas y alinear CLI con las mismas validaciones. El perfil equivocado recibe 403 aunque manipule el frontend. No se ofrecen selector multicuenta ni endpoint para agregar otra empresa al cliente.

## Pruebas y etapas

1. **Perfiles:** migración a Cliente y bootstrap Admin; auth/me; OTP en ambos perfiles; rechazo cruzado de rutas y escalada por DTO. Admin no accede por defecto a datos financieros.
2. **Cuenta única:** restricción en BD, detección previa de datos incompatibles, rutas/CLI alineadas, reserva pendiente y aceptación concurrente. No reemplazar cuenta existente ni otorgar una segunda, incluso con link inactivo previo o dos lotes simultáneos.
3. **Salesforce:** PN PersonEmail, PJ mc_email__c, sin fallback; campos ausentes/invalidos, tipos no soportados, IDs equivalentes y cambios de correo tras preview o antes del envío/aceptación. Preparar Apex para despliegue por el propietario; no ejecutar sus pruebas desde el agente.
4. **Lotes:** cinco cuentas y correos distintos generan cinco invitaciones; dos cuentas con igual correo quedan bloqueadas. Email ya asignado a otra cuenta, Admin o usuario deshabilitado genera conflicto. Doble clic idempotente, estados de correo y reenvío/cancelación sin duplicación.
5. **Aceptación:** uso único, vencimiento, cancelación, destinatario incorrecto, cuenta revocada y fallos Salesforce. Cliente ya activo no cambia contraseña al confirmar su primer vínculo reservado ni puede aceptar otra cuenta. Login OTP y acceso solo a su cuenta.
6. **Histórico de login:** éxito solo tras OTP, correlación de sesión y transacción, fallos de contraseña/OTP/rate limit, usuario inexistente y ambos perfiles. Verificar contexto, exclusión de secretos, 403 para Cliente, filtros/paginación, inmutabilidad desde la aplicación y conservación al cerrar sesión/desactivar. Comprobar que un fallo de persistencia no emite una sesión sin auditar y que el rechazo no revierte el evento.
7. **Pantallas y UAT:** administración con selección múltiple, preview, seguimiento del lote, activación y consulta del histórico de login; portal Cliente de cuenta única. Casos sintéticos PN/PJ y correo de prueba controlado. No enviar invitaciones reales durante el análisis.

## Resultado y límites

La base de autenticación se reutiliza. La siguiente entrega incorpora Admin/Cliente, selección administrativa por lote, una invitación por cuenta elegible, correo PN/PJ desde Salesforce, una única cuenta por usuario local e histórico de login para auditoría de ambos perfiles. La estructura actual permite varias cuentas y debe restringirse para cumplir fase 1.

La gestión de varias empresas por una misma persona jurídica queda pendiente de confirmar con negocio. No se resuelve creando usuarios duplicados, alias de correo o excepciones ocultas. Tampoco se incluye reasignación automática de cuenta. Resta definir la elegibilidad de otros RecordTypes distintos de Persona Natural/Persona Jurídica antes de incluirlos.

Se revisó código, esquema y metadatos, y se comprobó acceso a campos con una consulta vacía. El análisis inicial no modificó código. El avance de implementación y sus pruebas se registra en la ficha de la parte 1; no se aplicaron restricciones en bases compartidas ni se ejecutaron pruebas Apex.
