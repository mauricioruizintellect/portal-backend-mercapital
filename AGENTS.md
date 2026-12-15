# AGENTS.md — Backend Portal de Clientes MERCAPITAL

## Propósito y estilo de código
Este repositorio contiene el backend en **NestJS + TypeScript + PostgreSQL (`pg`)** para el portal de clientes de MERCAPITAL.

Escribe código **simple, explícito y fácil de leer**:
- Prefiere funciones claras y directas antes que abstracciones genéricas, fábricas complejas o meta-programación.
- No crees capas, interfaces o patrones extra si solo tienen una implementación o no aportan claridad real.
- Mantén los archivos y funciones cortos y enfocados en una sola responsabilidad.
- Usa nombres descriptivos de dominio (`user_id`, `accountId`, `otpChallenge`, `portfolioSummary`) en lugar de abreviaturas crípticas.
- Escribe comentarios breves que expliquen el **porqué** de decisiones no obvias (seguridad, concurrencia, reglas de negocio), nunca comentarios obvios que repitan el código.
- Si algo es complejo por necesidad (por ejemplo, consumo atómico de OTP o rotación de *refresh tokens*), divídelo en pasos legibles y pruébalo con tests.

## Stack y reglas técnicas clave
- **Runtime y framework:** Node.js 24 LTS, NestJS con TypeScript estricto.
- **Base de datos:** PostgreSQL 17 con SQL parametrizado usando `pg` (sin ORM). Migraciones SQL explícitas y versionadas.
- **Correo:** Postmark vía interfaz intercambiable (proveedor real + *mock* explícito).
- **Fuente financiera:** Salesforce vía interfaz intercambiable (proveedor real + *mock* explícito, sin *fallback* silencioso a *mock* ante errores reales).
- **Sin infraestructura externa no solicitada:** No usar Supabase, Render, Firebase ni Redis salvo que se justifique y apruebe expresamente.

## Reglas de seguridad no negociables
1. **Autenticación en 2 pasos:** correo + contraseña (Argon2id) y luego código OTP enviado por correo. Nunca emitir sesión completa antes de validar el OTP.
2. **OTP seguro:** aleatorio criptográfico, vencimiento corto, límite de intentos, invalidación al reenviar, hash/HMAC con secreto externo a la BD y consumo atómico en SQL.
3. **Autorización por cuenta:** verificar siempre que el usuario autenticado esté activo, tenga sesión válida y tenga vinculación autorizada con el `accountId` solicitado. Denegar por defecto.
4. **Datos financieros:** exponer importes como cadenas decimales exactas con moneda explícita. Jamás devolver saldo `0` ni datos inventados si Salesforce falla. Nunca usar `localStorage` para credenciales de sesión web.
5. **Logs y secretos:** jamás registrar contraseñas, OTP, *tokens*, secretos ni cuerpos de correos de autenticación. Nunca incluir datos reales de clientes en ejemplos o prompts.

## Flujo de trabajo por etapas
1. Inspecciona el repositorio antes de editar o crear archivos.
2. Trabaja en etapas pequeñas y verificables.
3. Ejecuta compilación, *lint*/verificación de tipos y pruebas tras cada avance relevante.
4. Mantén actualizado `PENDIENTES_INTEGRACION.md` con credenciales, mapeos de Salesforce, configuración DNS/Postmark y datos del servidor Box4Data pendientes.
5. No apliques cambios en servidores reales ni ejecutes despliegues sin autorización explícita.
6. Al cerrar una etapa, indica qué se implementó, qué se probó, qué limitaciones quedan y cuál es el siguiente paso.
7. crea siempre una rama feature/funcionalidadOpaso

## Salesforce
1. tendremos accesos a un ambiente de desarrollo.
2. tambien tendremos un analisis de campos y mapeos obtenidos desde una comunidad , que es la que se va replicar.
3. Sobre salesforce el trabajo es de solo lectura.
4. Si necesitas algo pidemo para descargarlo.