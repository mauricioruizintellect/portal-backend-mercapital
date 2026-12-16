# Mi Asesor con catálogo y fotografía local

Ramas `feature/mi-asesor-local` y `feature/apex-rest-mi-asesor`. El propietario decidió administrar toda la ficha y fotografía en el backend. Salesforce únicamente identifica al asesor mediante el correo de Account.Owner. [Inventario del LWC](../../salesforce-docs/inventario-mi-asesor.md).

## Datos y vínculo

La migración `1797379200000_advisors.sql` crea `advisors`: UUID, email único, nombre, teléfono, celular, activo, foto binaria, MIME y fecha de actualización. El email se normaliza con trim y minúsculas en el catálogo y en la respuesta Salesforce; no se aplican coincidencias aproximadas. No se carga información real ni asesores de ejemplo automáticamente.

El wrapper `mc_MiAsesorRest` verifica cuenta explícita y visible en modo usuario, llama a `AsesorComercialController.getAsesorComercial(accountId)` y devuelve solamente `accountId` y `ownerEmail`. No modifica las clases existentes ni requiere campos Salesforce nuevos. Sus pruebas Apex están preparadas para el despliegue por el propietario.

Cada lectura NestJS requiere sesión y vínculo activo con la cuenta. Salesforce falla cerrado: un error no se reemplaza por el asesor almacenado. Si no existe Owner con correo o no hay coincidencia local activa, se devuelve `advisor: null`. No se utilizan como respaldo los datos de contacto Salesforce.

## Consulta del portal

- `GET /api/v1/accounts/:accountId/advisor`: `accountId` y `advisor` con `name`, `email`, `phone`, `mobile`, `photoUrl`, `whatsappUrl`. Los datos de la ficha son locales. La foto apunta a una ruta relativa de la API; no a Salesforce.
- `GET /api/v1/accounts/:accountId/advisor/photo`: PNG/JPEG binario, con no-store, nosniff y autorización de sesión/cuenta. Vuelve a obtener el Owner para resolver al asesor vigente. Asesor inactivo, sin match o sin foto devuelve 404 `ADVISOR_PHOTO_NOT_FOUND`.

El enlace WhatsApp utiliza el celular local o el teléfono si no hay celular, eliminando separadores. No agrega prefijo de país. Conviene registrar los números con código internacional. Sin dígitos no se devuelve enlace. La presentación conserva título, textos, tarjeta, iniciales y canales del LWC.

En un frontend separado, resolver photoUrl respecto al origen API. Usar cookies autorizadas o fetch con credenciales para obtener un Blob y una URL temporal de navegador; Android debe enviar su cabecera Bearer al descargar. No agregar tokens a los parámetros de imagen. Liberar la URL Blob al sustituir la imagen o desmontar la vista. Si falla la carga, mostrar iniciales como el LWC.

## Administración y carga de foto

El MVP dispone de CLI administrativa en el backend. No hay un panel web administrativo ni endpoints de carga accesibles desde una sesión de cliente. El operador usa credenciales de BD con escritura sobre advisors; la aplicación solo necesita lectura de esa tabla. Las operaciones dejan eventos de auditoría sin valores de contacto ni contenido de la imagen.

Primero compilar y aplicar la migración en el ambiente local autorizado:

```sh
npm run build
npm run migrate
```

Guardar fuera del repositorio un JSON del asesor. Ejemplo ficticio:

```json
{
  "email": "asesor@example.test",
  "name": "Asesor de demostración",
  "phone": null,
  "mobile": null,
  "active": true
}
```

```sh
npm run advisor -- save /ruta/asesor.json
npm run advisor -- photo asesor@example.test /ruta/foto.png
npm run advisor -- remove-photo asesor@example.test
npm run advisor -- deactivate asesor@example.test
```

`save` inserta o actualiza por correo y conserva la foto existente. Los campos omitidos phone/mobile quedan null y active toma true por defecto; enviar el JSON completo al actualizar. Para reactivar, guardar active true. Si cambia el correo del asesor, crear la ficha con el nuevo correo y desactivar la anterior según corresponda. La CLI acepta el email en argumentos, igual que la administración actual; ejecutar desde una cuenta de operador autorizada.

Se aceptan PNG o JPEG de hasta 2 MiB por foto. La carga verifica firma/contenedor básico y tamaño; no realiza transcodificación, decodificación completa ni eliminación de metadatos. El archivo debe ser una imagen válida preparada por el operador. No se aceptan SVG, HTML ni rutas de archivo suministradas por clientes del portal. La escritura de bytes y MIME es atómica y las fotos forman parte del respaldo PostgreSQL; no se necesitan carpetas públicas ni servicios externos de archivos.

## Verificación y pendientes

Aprobadas compilación, tipos y **63 pruebas del backend** con Node 24 y PostgreSQL local. Cubren migración, catálogo y match por correo, cambio de Owner, ausencia de coincidencia, desactivación, acceso de sesión/cuenta, foto binaria, pérdida de acceso al desactivar, conservación y retiro de foto, CLI completa, rechazo de formatos/tamaño/JSON, respuestas cruzadas e indisponibilidad Salesforce. OpenAPI validado. No se aplicó la migración a una BD compartida ni se cargaron datos reales.

El wrapper y las pruebas Apex pasan el parser de Prettier y los metadatos XML están validados. No se ejecutaron pruebas Apex desde el agente. El propietario confirmó el despliegue en UAT y se verificó la integración real. El manifiesto usado desde SFDX es:

```sh
sf project deploy start --target-org mercapitalUAT --manifest manifest/package-mi-asesor-rest.xml
```

Confirmar acceso del usuario técnico a la clase y a la cuenta. Aplicar la migración backend en el ambiente habitual autorizado y cargar el catálogo/fotos definitivos. La integración del nuevo REST y ambos GET del backend contra UAT ya se validaron con un catálogo temporal. Cotejo visual en escritorio/móvil y administración gráfica futuros pendientes.


## Validación real del backend con UAT

Tras el despliegue por el propietario, se levantó NestJS en loopback con Salesforce real, correo simulado y un esquema temporal PostgreSQL. Se completó invitación, contraseña, login y OTP para una identidad sintética vinculada a la misma cuenta previamente autorizada. No se modificó Salesforce ni el catálogo habitual.

Se contrastó el correo devuelto por el wrapper con una consulta directa de Account.Owner.Email, usando la identidad técnica: coincidencia tras normalización. Sin catálogo local, GET advisor respondió 200 con advisor null. Se cargó una ficha de prueba con nombre y celular sintéticos y el correo de correspondencia normalizado; el GET devolvió 200, los datos locales y el enlace WhatsApp esperado, sin tomar los contactos de Salesforce.

Sin foto se obtuvo 404. Tras cargar un PNG sintético en el esquema temporal, la ruta de imagen respondió 200, image/png, no-store y nosniff; los bytes coinciden con la imagen cargada. Se verificaron 401 sin sesión y 403 para una cuenta no vinculada en ambas rutas. Después de desactivar al asesor local, la ficha volvió a null y la foto a 404.

Los datos se procesaron en memoria y en el esquema temporal, eliminado al finalizar. No se registraron correo real, identificadores, imagen ni datos de cliente en esta documentación. La validación no supone que el catálogo del ambiente habitual ya esté migrado o cargado.
