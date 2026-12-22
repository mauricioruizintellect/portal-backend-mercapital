# Catálogos Salesforce y administración de asesores

El catálogo de alta consulta Account mediante REST SOQL con permisos del usuario técnico, incluyendo el nombre del Owner. Se mantiene la regla de correo oficial PN/PJ y la confirmación de elegibilidad antes de crear invitaciones. La fuente REST utiliza paginación de 50 registros ordenados por Id, sin dependencia del despliegue del wrapper de catálogo previo. Los demás endpoints financieros Apex permanecen en uso.

El directorio de asesores consulta User propietario de al menos una Account accesible. Permite buscar por nombre y correo, mostrar el estado Salesforce y consultar la ficha local. Admin puede guardar nombre, teléfono, celular y visibilidad del perfil. Se vincula por correo normalizado obtenido directamente de Salesforce, verifica el propietario y evita guardar si hay dos propietarios con el mismo correo. Se reutiliza la tabla advisors y la relación de Mi Asesor por Owner.Email. Los cambios se guardan únicamente en PostgreSQL.

La fotografía se admite en PNG/JPEG hasta 2 MiB, se valida y almacena atómicamente en la tabla existente, y se puede retirar. Las rutas de administración requieren un Admin autenticado. La ruta cliente de foto mantiene la autorización de cuenta. La auditoría de las operaciones registra el administrador y el tipo de evento, sin contenido de la imagen ni datos de contacto.

## Operación

No hay migración nueva. El rol de ejecución requiere SELECT/INSERT/UPDATE de advisors e INSERT de audit_events. La vista usa la configuración OAuth ya guardada. En desarrollo, `SALESFORCE_ADMIN_PROVIDER=real` habilita solo los catálogos e invitaciones administrativas contra datos Salesforce mientras que `SALESFORCE_PROVIDER=mock` conserva las fuentes financieras y `MAIL_PROVIDER=mock` evita envíos reales. En producción ambos proveedores Salesforce deben ser reales.

El administrador accede a Alta de clientes y Asesores en el menú lateral. Al seleccionar un asesor, la ficha se crea automáticamente a partir de nombre, correo, teléfono, celular y estado de Salesforce mediante POST /admin/advisors/{salesforceId}/profile. La operación es idempotente y conserva los datos, la visibilidad y la foto si ya existe una ficha. Se puede cargar la fotografía inmediatamente, previa revisión de su miniatura. El correo de Salesforce identifica la ficha y se muestra como solo lectura. Un cambio de correo del propietario requiere configurar la ficha correspondiente al nuevo correo. Los datos de contacto y fotografías del portal se conservan localmente.

Se verificaron las consultas SOQL mínimas de Account y User utilizando la conexión OAuth del entorno local con respuesta HTTP 200 de ambas. Los datos personales y las credenciales se mantuvieron fuera de los registros de prueba.

## Validación

75 pruebas backend y 25 frontend aprobadas, incluyendo permisos de Admin, creación y desactivación de ficha, fotografía válida, formato rechazado y retiro de foto. TypeScript y las compilaciones frontend/backend también pasaron. Se comprobó en navegador con datos sintéticos la ficha, el avatar, la carga y retiro de foto y la navegación móvil. La primera página real de cuentas devolvió 50 registros y una segunda página de 50 sin duplicados. El directorio de propietarios devolvió 12 usuarios; se verificó búsqueda y resolución individual en la organización configurada.

El Compose local de revisión quedó con `SALESFORCE_ADMIN_PROVIDER=real` en su archivo privado `.env.admin-local`, conservando la configuración OAuth, el mismo contenedor y volumen PostgreSQL, el correo simulado y el proveedor financiero simulado. No se modificaron registros Salesforce ni se enviaron correos reales.
