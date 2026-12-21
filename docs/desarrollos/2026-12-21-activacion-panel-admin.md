# Activación de clientes — panel administrativo

Rama `feature/activacion-parte2-panel-admin`, basada en perfiles y cuenta única y en la adaptación Docker. El primer administrador conserva el alta mediante la CLI de confianza.

## Contrato

Las rutas `/api/v1/admin/accounts`, `/admin/invitations/preview`, `/admin/invitations` y las acciones `/admin/invitations/{id}/resend` y `/admin/invitations/{id}/cancel` requieren una sesión Admin válida. Consultar [OpenAPI](../openapi.json). El catálogo entrega solo AccountId, nombre, tipo, correo oficial y elegibilidad. El listado de invitaciones es paginado.

Admin selecciona hasta 50 cuentas, revisa la previsualización y confirma la huella e Idempotency-Key UUID v4. El servidor vuelve a resolver la selección en Salesforce y comprueba conflictos en PostgreSQL bajo bloqueo de las identidades. El lote y las reservas se registran en una única transacción. Ningún correo se acepta desde el cuerpo de la solicitud.

Cada invitación tiene su propia reserva y tarea persistente. El worker vuelve a consultar la fuente oficial antes del envío, genera un token individual de 30 minutos y almacena solamente su digest. Los estados son preparada, enviando, envío aceptado, envío sin confirmar, bloqueada, activada y cancelada. La aceptación consume el token y concede la cuenta en una sola transacción con la primera contraseña. El cliente debe completar OTP para obtener una sesión.

Un envío incierto exige reenvío explícito; cancelar retira la reserva sin conceder acceso. La desactivación o un cambio de perfil invalida las invitaciones pendientes. La CLI histórica de invitación de Cliente conserva su contrato para operación local, pero no puede asignar un vínculo si ese usuario tiene una reserva administrativa pendiente.

## Catálogo Salesforce

El adaptador real utiliza `GET /services/apexrest/mercapital/v1/activacion/cuentas`. Parámetros: `q` (búsqueda), `after` (cursor AccountId) o `ids` (hasta 50 IDs para resolución); los modos de búsqueda y resolución son excluyentes. El JSON contiene `accounts` y `nextAfter` (null cuando termina).

Cada fila contiene accountId de 18 caracteres, name, isPersonAccount booleano, recordType y officialEmail. PN usa PersonEmail y PJ exige RecordType.DeveloperName = Business y usa mc_email__c. Otros tipos quedan bloqueados.

Se incluye un [wrapper Apex candidato](../../salesforce-docs/mc_ActivacionCuentasRest.cls) con consultas enlazadas y AccessLevel.USER_MODE. El propietario debe revisar, compilar, probar y desplegar en UAT y autorizar la clase y los campos al usuario técnico. El adaptador propaga indisponibilidad de Salesforce y carece de fallback ficticio en producción. Las verificaciones actuales son con el proveedor local y respuestas simuladas en pruebas; ninguna consulta o modificación de Salesforce real se ejecutó.

## Operación

La migración `1797465600000_client_invitations.sql` agrega tablas de lotes e invitaciones y actualiza el trigger de invalidación. Aplicarla con el rol propietario antes de iniciar esta revisión. El runtime necesita SELECT/INSERT en activation_batches, SELECT/INSERT/UPDATE en client_invitations y los permisos de usuarios, vínculos y auditoría ya requeridos; revisar los grants del invocador del trigger. Mantener el rol de migraciones separado y evitar permisos DDL o DELETE sobre estos registros.

La pantalla del frontend funciona en modo API y reserva el acceso financiero para Cliente. El histórico de login enriquecido, los demás módulos administrativos y el permiso de lectura en Salesforce UAT siguen pendientes.

## Validación local

Node 24, PostgreSQL 17 y compilación del backend validados con 71 pruebas. El navegador verificó el alta de Admin, búsqueda y selección, bloqueo por email duplicado, lote de dos invitaciones, envío, aceptación de Cliente, cuenta vinculada, rechazo de rutas Admin para Cliente, reenvío, cancelación y layout móvil. La imagen Docker se reconstruyó y se aplicó la migración en el entorno local de revisión conservando su base y sus administradores existentes. Las pruebas destructibles se realizaron en otra base ficticia eliminada al concluir.
