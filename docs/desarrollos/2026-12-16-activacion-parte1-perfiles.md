# Activación — parte 1: perfiles y cuenta única

Implementado en `feature/activacion-parte1-perfiles`. Esta entrega prepara la autorización del plan de activación: Admin/Cliente, identidad de sesión, bootstrap de Admin por CLI y máximo una cuenta por usuario. [Plan completo](2026-12-16-analisis-activacion-usuarios.md).

## Comportamiento

`users.role` admite únicamente `admin` y `client`. La migración asigna Cliente a los usuarios existentes; no deduce administradores por correo, Account.Owner o User.Profile Salesforce. El transporte `client: web/android` del login permanece separado del perfil.

Ambos perfiles activan su contraseña con el enlace existente e inician sesión mediante contraseña y OTP. No se crea sesión antes de validar el código. GET `/api/v1/auth/me` devuelve únicamente userId, email y role, obtenido de BD para la sesión vigente; respuesta no-store.

Las rutas actuales de cuentas, portafolio, documentos, operaciones, solicitudes y asesor requieren Cliente. Un Admin recibe 403 ROLE_FORBIDDEN y no consulta datos financieros por su perfil. La autorización por vínculo sigue siendo obligatoria. Las operaciones de sesión y contraseña admiten ambos perfiles. Una ruta protegida nueva sin permisos declarados se deniega por defecto.

No hay alta pública de Admin ni un DTO que acepte role. La CLI `invite-admin` crea una identidad administrativa pendiente sin cuenta, envía la invitación y no promueve clientes existentes. Puede reemitir la invitación de un Admin pendiente; no cambia contraseñas de uno activado ni reactiva identidades deshabilitadas. El cambio de perfil desde una administración de BD autorizada revoca sesiones, refresh y desafíos mediante un trigger; no se agregó una operación web para cambiar perfiles.

## Una sola cuenta

La migración `1797379201000_profiles_single_account.sql` añade UNIQUE(user_id) a account_links. Incluye vínculos inactivos: no se sustituye una cuenta previa por otra. Una comprobación inicial detiene la migración si hay varias filas para el mismo usuario y no borra ni elige ninguna. La revisión y resolución de datos incompatibles debe hacerse antes de aplicar la migración en un ambiente compartido.

Los vínculos solo se permiten a Clientes. La BD impide vincular una cuenta a un Admin o convertir en Admin un usuario que tiene vínculo. Las operaciones de servicio bloquean primero la fila del usuario y la unicidad protege también bajo concurrencia.

`invite` y `link` rechazan una segunda cuenta con ACCOUNT_ALREADY_LINKED, sin modificar la original. Repetir la misma cuenta es idempotente. Una invitación no reactiva un vínculo revocado (ACCOUNT_LINK_INACTIVE); la CLI link puede reactivar explícitamente la misma cuenta, nunca otra. Los IDs Salesforce de 15/18 caracteres se comparan en su forma canónica para evitar conflictos falsos. Los vínculos previos no se reescriben automáticamente.

## Operación local

Compilar y migrar con las credenciales apropiadas, en un ambiente autorizado:

```sh
npm run build
npm run migrate
npm run admin -- invite-admin admin@example.test
```

El correo es ficticio: sustituirlo por un buzón autorizado para un alta real. El operador controla la CLI y el entorno de BD. La contraseña se establece desde el enlace, nunca por argumento de shell. Después se usa el login habitual y OTP; GET auth/me devuelve role admin. No existe usuario/contraseña administrativa predeterminada.

Para revisar conflictos antes de migrar, ejecutar con credenciales autorizadas de lectura:

```sql
SELECT user_id, count(*) AS links
FROM account_links
GROUP BY user_id
HAVING count(*) > 1;
```

Un error PHASE1_ACCOUNT_LINK_CONFLICT requiere revisar esos vínculos, incluidos los inactivos. No eliminar filas automáticamente para hacer pasar la migración. El código requiere la nueva columna role al iniciar; aplicar la migración antes de iniciar esta versión. Las nuevas funciones y triggers se crean con el rol propietario de migraciones y se ejecutan con los permisos del invocador; no introducen SECURITY DEFINER ni acceso global.

## Verificación

Compilación, tipos y **69 pruebas backend** aprobadas con Node 24 y PostgreSQL local. Cubren la migración ante datos incompatibles y posterior aplicación válida, perfiles y denegación por defecto, OTP, auth/me, bloqueo de todas las secciones financieras para Admin, rechazo de role en login, bootstrap por CLI, conflictos de promoción, revocación al cambiar perfil, IDs equivalentes y una invitación ganadora bajo concurrencia sin segundo vínculo ni correo adicional por la petición rechazada. El contrato OpenAPI está validado.

Se usaron esquemas locales temporales y correos/fichas sintéticos. No se migró la BD habitual ni se enviaron correos reales, no se modificó Salesforce y no se ejecutaron pruebas Apex.

## Límites y siguiente parte

La invitación de Cliente por CLI aún usa el flujo existente de un email y accountId suministrados por el operador; todavía no resuelve PersonEmail/mc_email__c en Salesforce ni reserva una invitación por lote. Ese flujo actual también inserta el vínculo al invitar, antes de aceptar, aunque el pendiente no pueda iniciar sesión sin contraseña. La concesión al aceptar, preview, lotes, cola e invitaciones administrativas quedan pendientes de las partes siguientes.

El histórico de login enriquecido y su consulta exclusiva de Admin forman parte del alcance y aún no se implementaron. Se conserva la auditoría existente. No hay pantalla administrativa de clientes/invitaciones en esta entrega ni se desplegó la API. Siguiente parte propuesta: histórico de login con contexto seguro y consulta Admin; posteriormente catálogo PN/PJ y lotes de activación.
