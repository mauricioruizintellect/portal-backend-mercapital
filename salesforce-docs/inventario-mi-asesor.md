# Mi Asesor: inventario y siguiente entrega

Evaluación de lectura en UAT del 16 de diciembre de 2026, rama `feature/analisis-mi-asesor`. La vista Experience Cloud `miAsesor.json` monta `c:miAsesorComercial` sin atributos configurados. El bundle y `AsesorComercialController` se consultaron mediante Tooling API. No se modificó Salesforce ni se ejecutaron pruebas Apex.

## Fuente y relación

El LWC invoca `AsesorComercialController.getAsesorComercial(accountId)` y dispone de `recordId`, inicialmente null. El método usa el accountId explícito o, si falta, `User.AccountId` del ejecutor. El backend deberá enviar siempre la cuenta autorizada, evitando resolver la identidad del cliente desde el usuario técnico.

El asesor es el **propietario de Account**, no un Contact ni un objeto de asesores. La clase es `without sharing`; el wrapper nuevo debe comprobar la visibilidad de Account en modo usuario antes de delegar. NestJS debe validar sesión activa y vínculo de cuenta en cada petición.

| Dato devuelto por Apex | Origen | Presentación del LWC |
| --- | --- | --- |
| `nombre` | `Owner.FirstName` y `Owner.LastName` | Nombre destacado. Si FirstName está vacío, solo LastName. |
| `correo` | `Owner.Email` | Texto, oculto si falta. No hay enlace mailto en el HTML. |
| `telefono` | `Owner.Phone` | Texto, oculto si falta. No hay enlace tel. |
| `celular` | `Owner.MobilePhone` | Enlace a WhatsApp, solo si existen celular y enlace. |
| `fotoUrl` | `Owner.SmallPhotoUrl` | Imagen circular; al fallar, iniciales. |
| `enlaceWhatsapp` | MobilePhone, o Phone cuando falta MobilePhone | Botón y enlace del celular. El controlador elimina todos los caracteres distintos de dígitos y antepone `https://wa.me/`. |

El controlador no agrega prefijo internacional ni valida longitud del número. No filtra por `User.IsActive`, cargo o rol del propietario. Para conservar la paridad no se deben introducir esas reglas ni agregar cargo, horario, agenda o mensajería dentro del portal.

El método devuelve null si no puede resolver la cuenta, no existe Account o no tiene propietario accesible para su consulta. No inventar un asesor alternativo. Un fallo de Salesforce debe tratarse como error, no como ausencia de asesor.

## Presentación y estados

- Encabezado: «¿Quién es mi asesor comercial?».
- Subtítulo: «¿Desea hacer alguna inversión o negociar títulos? Contacte directamente a su asesor.».
- Tarjeta centrada, fondo `#cfe8f7`, máximo 630 px de ancho, distribución vertical y bordes redondeados.
- Avatar de 144 × 144 px, circular, con borde blanco. Las iniciales toman la primera letra de las dos primeras palabras no vacías, en mayúsculas; no necesariamente nombre y apellido.
- Botón verde «Contactar por WhatsApp», visible solo cuando hay enlace. Abre pestaña nueva con `noopener noreferrer`.
- Celular visible únicamente con enlace WhatsApp. El botón puede aparecer a partir de Phone cuando no existe MobilePhone.
- Spinner durante carga; mensaje «No se pudo cargar la información de tu asesor comercial.» ante error; «No se encontró un asesor asignado a esta cuenta.» sin asesor.
- El CSS no incluye reglas de media query. La reproducción móvil requiere cotejo de pantalla, además de revisar el código.

## Comprobación con identidad técnica

Se consultaron los campos fuente de la cuenta previamente autorizada mediante REST y `WITH USER_MODE`. Respuesta 200; la cuenta y su propietario existen. Hay nombre, apellido, correo, celular y SmallPhotoUrl; Phone está vacío. La fuente de WhatsApp sería MobilePhone y contiene dígitos. No se almacenaron ni publicaron nombres, números, correos ni identificadores del asesor.

Esto valida acceso a los campos fuente, pero no constituye una prueba de un nuevo endpoint: todavía no hay wrapper ni ruta NestJS de Mi Asesor.

### Fotografía

SmallPhotoUrl devuelve una URL HTTPS en un origen Salesforce distinto del origen API configurado, con ruta de profilephoto. Se probó sin cookies ni Authorization y con redirecciones acotadas a dominios Salesforce: 302 → 302 → 200, con respuesta final `text/html`, no una imagen.

No se debe asumir que esa URL sirve una fotografía al usuario del portal externo. Tampoco se deben enviar tokens Salesforce al navegador o añadirlos a la URL. La evaluación inicial contemplaba verificar una vía autenticada para esta foto; la decisión posterior del propietario usa una fotografía local y elimina esa dependencia. Si se necesita un proxy, deberá autorizar por cuenta, resolver al propietario en servidor, aceptar únicamente destinos Salesforce explícitamente permitidos, limitar tamaño y tiempo, validar contenido de imagen y controlar las redirecciones sin reenviar credenciales a otros orígenes. No aceptar una URL de imagen proporcionada por el cliente.

La caída a iniciales reproduce el comportamiento de error del LWC, pero no confirma paridad de foto cuando la comunidad sí puede verla. Ese cotejo sigue pendiente.

## Implementación acordada con el propietario

La ficha completa y la fotografía se administran localmente. Salesforce solo aporta el correo de Account.Owner como clave de correspondencia normalizada. La imagen se sirve desde el backend, sin depender de SmallPhotoUrl.

Se prepararon la tabla advisors, una CLI para guardar ficha/cargar/retirar foto/desactivar, y GET advisor y photo con sesión y cuenta autorizada. Las imágenes PNG/JPEG de hasta 2 MiB se guardan en PostgreSQL. El backend retorna null si no hay un match local activo, sin utilizar la ficha Salesforce como respaldo. El wrapper nuevo llama al método original y expone solo el correo, sin modificar el controlador ni el LWC.

Compilación, tipos, OpenAPI y 63 pruebas backend aprobados. El propietario desplegó el REST y se probaron ambos GET del backend contra UAT con catálogo y foto sintéticos en un esquema temporal. Pendientes migración/catálogo definitivos y cotejo visual de la tarjeta. No se ejecutaron pruebas Apex desde el agente ni se cargó el catálogo real. [Implementación y comandos](../docs/desarrollos/2026-12-16-mi-asesor-local.md).
