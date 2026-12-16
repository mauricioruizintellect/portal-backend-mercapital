# Traspaso: continuar con Renta Variable

Hoja para el agente que implementa la pestaña Renta Variable de Mi Portafolio. Léela entera, luego `AGENTS.md` y [el alcance del MVP](../../salesforce-docs/alcance-mvp-mi-portafolio.md). Estado al 15 de diciembre de 2026.

## Contexto

- **Objetivo:** reproducir en un portal propio (NestJS + React) la experiencia de Mi Portafolio de Experience Cloud. Salesforce se consume en solo lectura mediante wrappers Apex REST que delegan en los controladores que ya usan los LWC. Salesforce calcula y NestJS no recalcula negocio.
- **Dos repositorios locales:**
  - `Portalwebmc`, este backend NestJS. `AGENTS.md` pide una rama por etapa, código simple y explícito y `PENDIENTES_INTEGRACION.md` al día.
  - `formularioMerca`, hermano de este en la misma carpeta: proyecto SFDX con las clases Apex y los LWC. Alias de la organización: `mercapitalUAT`.
- **Reglas que no se pueden saltar:**
  - Salesforce es solo lectura.
  - No desplegar, validar ni asignar permisos sin autorización explícita del propietario del proyecto.
  - No modificar los controladores Apex existentes ni los LWC.
  - No escribir datos reales de clientes en el repositorio, en ejemplos ni en prompts.

## Estado de las pestañas

| Pestaña | NestJS | Apex REST | UAT |
| --- | --- | --- | --- |
| Resumen | Fusionado | `mc_PortafolioResumenRest`, desplegada | Conciliada con el LWC |
| Renta Fija | Fusionado | `mc_PortafolioRentaFijaRest`, desplegada | Conciliada con el LWC |
| Liquidez | Sin hacer | Wrapper listo en la rama `feature/apex-rest-liquidez-portafolio` de `formularioMerca` (commit `556b555`), sin permission set ni manifiesto | No desplegada |
| Renta Variable | Implementada localmente en `feature/portafolio-renta-variable` | Wrapper con ambas secciones preparado en `feature/apex-rest-renta-variable-portafolio` | Desplegada por el propietario, pruebas Apex y GET real verificados. Valores visibles cotejados con capturas de escritorio |
| Vencimientos | Sin hacer | Sin hacer | Sin hacer |

**Pendiente de decisión del propietario:** el PR de `formularioMerca` (`feature/apex-rest-renta-fija-portafolio`). Tiene push, pero contra `main` mostraría 108 archivos y unas 7.200 líneas porque su historial incluye la exportación de la comunidad y Resumen, que nunca llegaron a `main`. Opciones: abrirlo tal cual (recomendado como borrador), dividirlo o dejarlo.

## Patrón a replicar

Copia el trabajo de Renta Fija, el más reciente: [su ficha](2026-12-15-renta-fija-portafolio-apex-rest.md).

**En `formularioMerca`:**
- Clase `mc_PortafolioRentaFijaRest` y prueba `mc_PortafolioRentaFijaRestTest` en `force-app/main/default/classes/`.
- La clase valida `accountId` (rechaza `cutId`), comprueba la cuenta con `WITH USER_MODE`, llama una sola vez al controlador existente, y responde 404 `PORTFOLIO_NO_DATA` si `fechaCorte` es nulo. Serializa decimales como texto, conserva los nulos y envía `Cache-Control: no-store`.
- Añade la clase al permission set `mc_PortafolioResumenApi` y al manifiesto `manifest/package-portafolio-resumen-rest.xml`.
- Escribe el contrato en `docs/contrato-apex-rest-<pestaña>.md`.
- Formatea y comprueba la sintaxis con `node_modules/.bin/prettier --check` desde `force-app/main/default/classes`.

**En `Portalwebmc`:**
- Modelo y tipos en `src/portfolio/portfolio.ts`.
- Ruta nueva en `src/portfolio/controller.ts`: primero `Accounts.require()`, después Salesforce.
- Mapeo y validación en `src/salesforce/real.ts`. El método privado `read(account, path)` ya hace el token, la comprobación del Id y que la cuenta devuelta coincida.
- Caso sintético en `src/salesforce/mock.ts`.
- Pruebas en `test/providers.test.cjs` y `test/portal.test.cjs`.
- Ruta y esquemas en `docs/openapi.json`, sección en `docs/clientes.md`, fila en `PENDIENTES_INTEGRACION.md` y ficha en `docs/desarrollos/`.

## Renta Variable: qué hay que hacer

Son **dos** métodos de `PortafolioRentaVariableController`, que lee `Portafolio_EECC__c` con `TipoRenta__c = 'Renta Variable'` del último corte. Referencia: sección «Renta Variable» de [el inventario](../../salesforce-docs/inventario-portafolio-home.md).

| Método | Qué entrega | Orden |
| --- | --- | --- |
| `getResumenPorEmisor(accountId)` | `porEmisor[]` con `emisor`, `precioMercadoMax` (máximo de `Precio_Mercado__c` del grupo), `valorEfectivoTotal`, `cantidadTotal` y `memoUrl`, más `totalValorEfectivo` | `ORDER BY Emisor__r.Name` |
| `getDetalleRentaVariable(accountId)` | `inversiones[]` con `emisor`, `fechaCompra`, `tipo`, `precioCompra`, `precioMercado`, `cantidad`, `valorEfectivo`, y totales | `ORDER BY FechaCompra__c DESC`, sin desempate |

**Decisión implementada:** un wrapper, `mc_PortafolioRentaVariableRest`, devuelve ambas secciones de la pestaña. Llama una vez a cada uno de los dos métodos existentes. Lee antes `detalleRentaVariable` y `resumenRentaVariable` en `force-app/main/default/lwc/` de `formularioMerca` para fijar columnas, totales y formatos.

## Lecciones aprendidas

1. **Orden.** Si la consulta no desempata (como `ORDER BY FechaCompra__c DESC`), el orden entre filas iguales no es estable. Documéntalo en el contrato como no garantizado.
2. **Posiciones vencidas.** Los detalles incluyen filas que Resumen excluye (`PlazoVencer__c >= 0`). Comprobación cruzada útil: la diferencia entre pestañas debe ser exactamente esas filas.
3. **Nulos.** Un importe ausente nunca es cero: se conserva `null`. NestJS valida los tipos y, si recibe algo inesperado, responde 503, nunca un cero.
4. **Enlaces.** `memoUrl` y el «Boletín de la Acción» salen de datos escritos a mano (`Emisor__r.URL_Memo_Financieto__c`, con esa grafía). NestJS solo los publica si empiezan por `https`. El campo existe en UAT pero no está versionado en SFDX.
5. **Fechas.** `new Date(...).toISOString()` lanza `RangeError` con fechas imposibles. Reutiliza `cutDate()` de `src/salesforce/real.ts`.
6. **Redespliegues.** **Nunca** desplegar la External Client App ni su política junto con las clases: reinició la preautorización de usuarios y el token falló con `invalid_app_access` hasta repetirla a mano en Setup. El manifiesto de clases ya no la incluye. La app tiene el suyo, `manifest/package-portafolio-nest-eca.xml`.
7. **Apex sin compilar localmente.** `prettier-plugin-apex` solo comprueba la sintaxis. Compilar y ejecutar pruebas exige una validación autorizada:
   ```sh
   sf project deploy start --dry-run --target-org mercapitalUAT \
     --manifest manifest/package-portafolio-resumen-rest.xml \
     --test-level RunSpecifiedTests --tests <pruebas>
   ```
8. **Git.** `git checkout <archivo>` descarta cambios locales sin commit. Revisa `git status` antes de tocar archivos ajenos.
9. **Secretos.** Nunca imprimas tokens ni credenciales de `.env`.

## Cómo probar contra UAT

- La configuración vive en el `.env` de este repositorio (ignorado por Git): `SALESFORCE_PROVIDER=real` y las variables `SF_*`. La identidad técnica actual es un usuario administrador temporal, así que la autorización por cuenta depende solo de NestJS.
- El flujo manual (invitar, activar, login, OTP y consulta) está en la sección «Arranque local» del [README](../../README.md). Usa el cliente `android` para obtener un token Bearer y probar con `curl`. Conviene hacerlo contra un esquema temporal de PostgreSQL para no ensuciar la base de desarrollo.
- Pruebas: `node node_modules/typescript/bin/tsc` y `node --test test/*.test.cjs`. Las de integración requieren `TEST_DATABASE_URL`; el contenedor se llama `portalwebmc-db-1` (puerto 5434).
- **Cuenta de prueba:** pide al propietario un `AccountId` de UAT con corte. Las cuentas con datos reales no se guardan en el repositorio. El caso sintético del repositorio es `DEMO-A`.

## Siguiente paso

El backend y el wrapper único ya están preparados, con pruebas locales, permission set, manifiesto y contrato. Se eligió una respuesta con ambos bloques porque la pestaña los presenta juntos. [Ficha de implementación](2026-12-15-renta-variable-portafolio-apex-rest.md)

1. Completar la comparación de nombres de emisor, destinos de enlaces y vista móvil. La compilación Apex, sus pruebas y el GET real ya se verificaron en UAT.
2. Resolver con el propietario el PR de Renta Fija de `formularioMerca`. Continuar con Liquidez y Vencimientos.
