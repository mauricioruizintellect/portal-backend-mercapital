# Estados de Cuenta

La rama `feature/estados-de-cuenta` incorpora listado y descarga privada de PDF. La vista Experience Cloud usa `portafolioUltimosCortes` y `PortafolioCorteArchivosController`. El controlador se leyó en UAT mediante Tooling API porque su fuente falta en el checkout SFDX.

## Contrato y decisiones

- `GET /api/v1/accounts/:accountId/statements` devuelve los tres cortes más recientes de la cuenta y sus archivos PDF. Reproduce el agrupamiento por cortes del LWC. El requerimiento inicial de tres documentos se concretó como tres cortes para mantener la réplica del MVP. Un corte admite varios archivos o ninguno.
- El nuevo wrapper `mc_EstadosCuentaRest`, preparado en la rama `feature/apex-rest-estados-cuenta` de Salesforce, consulta cuenta y vínculos en modo usuario. El método del LWC recibe un Id de Portafolio o resuelve la cuenta desde la sesión de comunidad. Por ello, la API nueva requiere una consulta explícita por cuenta. Las clases y LWC existentes se conservan.
- Se reutiliza el filtro de título «Estado de Cuenta%» y se admiten archivos PDF. El listado se acota a sesenta vínculos en los tres cortes. Si el volumen supera ese límite, el proveedor informa un error controlado y se evita un listado parcial.
- El propietario autorizó usar la API binaria de Salesforce para descargar por streaming. Antes de pedir el Blob, el wrapper vuelve a validar el vínculo cuenta–corte–documento y devuelve el Id de la última versión PDF y su tamaño. El backend usa una ruta fija de ContentVersion y admite hasta 8 MiB, con timeout de quince segundos.
- La descarga HTTP vuelve a comprobar sesión y cuenta, fija un nombre de archivo generado, no-store y application/pdf. Se cancelan las lecturas si el cliente abandona. Un fallo después de iniciar el stream interrumpe la conexión y requiere reintento del cliente.

## Pruebas

Compilación, tipos y **47 de 47 pruebas locales** aprobadas contra PostgreSQL, con Salesforce simulado. Se cubren listado vacío y acotado, cuenta ajena, documento ajeno, versión inválida, PDF demasiado grande, cuerpo vacío, longitud truncada y cancelación antes del consumo. Los tests Apex preparados crean cuentas, cortes y un PDF sintético para verificar el vínculo, el límite de tres cortes y el rechazo de un documento de otra cuenta.

## Verificación en UAT y pendiente de descarga

El propietario desplegó el wrapper. Pasaron las dos pruebas Apex. El GET real con credenciales de integración devolvió 200 y no-store, con tres cortes sin archivos PDF elegibles para la cuenta autorizada. El adaptador de NestJS validó ese listado. También se verificaron 401 sin token, 400 con cuenta malformada y 404 para un Id sintético no vinculado.

La descarga binaria real queda pendiente de un PDF sintético existente en una cuenta autorizada. El intento de buscar y descargar un PDF de otra cuenta fue rechazado por la revisión automática por su alcance sobre datos financieros sensibles. Los PDF sintéticos y las pruebas locales sí verifican transmisión, límite, truncamiento y cancelación. Conciliar además el listado con la captura de Estados de Cuenta. Los PRs se preparan como borradores mientras se completa la descarga real.

Durante el primer despliegue, Apex rechazó el nombre de la excepción InvalidParameter. Se corrigió a InvalidParameterException y el despliegue posterior y sus pruebas confirmaron la compilación.
