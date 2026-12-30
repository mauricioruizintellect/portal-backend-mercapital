# Guía para iniciar el portal local

Esta guía levanta el frontend React con Vite y el backend NestJS. Se recomienda ejecutar el backend y PostgreSQL en Docker y el frontend en modo desarrollo. El entorno usa proveedores simulados por defecto y datos ficticios.

## Requisitos

- Node.js 24.24.0 para el backend (`nvm install && nvm use` desde su repositorio).
- npm.
- Docker Desktop con Docker Compose v2.
- Repositorios `Portalwebmc` (backend) y `FrontedPortal/pixel-to-app-playground` (frontend).

## Opción recomendada: backend y base de datos en Docker

### Reutilizar la base de datos Docker existente

Si ya estás usando la base local que corre en el proyecto Compose `mercapital-auth-check-5654ba79`, inicia el backend con los mismos argumentos que se usaron al crearla. Así Compose conecta el backend al contenedor y al volumen existentes, sin crear otra base:

```sh
docker compose --env-file .env.admin-local -p mercapital-auth-check-5654ba79 -f compose.backend.yaml ps
docker compose --env-file .env.admin-local -p mercapital-auth-check-5654ba79 -f compose.backend.yaml build backend
docker compose --env-file .env.admin-local -p mercapital-auth-check-5654ba79 -f compose.backend.yaml run --rm --no-deps migrate
docker compose --env-file .env.admin-local -p mercapital-auth-check-5654ba79 -f compose.backend.yaml up -d backend
curl --fail http://127.0.0.1:18084/api/v1/health
```

En el frontend, configura el proxy hacia ese puerto:

```sh
cd ../FrontedPortal/pixel-to-app-playground
PORTAL_API_PROXY_TARGET=http://127.0.0.1:18084 VITE_PORTAL_AUTH_MODE=api npm run dev -- --host localhost --port 5187 --strictPort
```

No inicies este entorno con el nombre de proyecto predeterminado de Compose: Docker lo trataría como otro stack y podría crear un volumen de base de datos distinto. Mantén privado `.env.admin-local`; no compartas su contenido.

### Crear un entorno Docker aislado

Abre una terminal en la raíz de `Portalwebmc`:

```sh
node scripts/init-local.mjs
docker compose -f compose.backend.yaml build backend
docker compose -f compose.backend.yaml up -d --wait database
docker compose -f compose.backend.yaml run --rm --no-deps migrate
WEB_ORIGINS=http://localhost:5187 docker compose -f compose.backend.yaml up -d --wait backend
curl --fail http://127.0.0.1:3000/api/v1/health
```

`init-local.mjs` crea `.env` con claves locales si todavía no existe. No reemplaza el archivo existente. El servicio `database` usa PostgreSQL 17 dentro de Docker; `backend` publica la API en `127.0.0.1:3000`. Las migraciones se ejecutan explícitamente antes de iniciar la API.

En otra terminal, inicia el frontend:

```sh
cd ../FrontedPortal/pixel-to-app-playground
npm ci
VITE_PORTAL_AUTH_MODE=api npm run dev -- --host localhost --port 5187 --strictPort
```

Abre <http://localhost:5187>. Vite envía las solicitudes `/api/v1` a `http://127.0.0.1:3000`. `WEB_ORIGINS` del backend debe coincidir exactamente con el origen del navegador, incluido el puerto.

### Diagrama

```mermaid
flowchart LR
  Browser[ Navegador :5187 ] --> Vite[ Frontend Vite ]
  Vite -->|/api/v1| API[ Backend NestJS :3000 ]
  API --> DB[(PostgreSQL 17)]
```

## Puertos alternativos

Si el puerto `3000` está ocupado, publica el backend en `18084` y ajusta el destino del proxy de Vite:

```sh
BACKEND_HOST_PORT=18084 WEB_ORIGINS=http://localhost:5187 docker compose -f compose.backend.yaml up -d --wait backend
curl --fail http://127.0.0.1:18084/api/v1/health
```

En la terminal del frontend:

```sh
PORTAL_API_PROXY_TARGET=http://127.0.0.1:18084 VITE_PORTAL_AUTH_MODE=api npm run dev -- --host localhost --port 5187 --strictPort
```

Si el puerto `5187` está ocupado, elige otro puerto y usa ese mismo origen en `WEB_ORIGINS`. Vite usa `5173` como puerto predeterminado, pero los comandos anteriores fijan `5187`.

Para abrir solo la demo visual del frontend, sin autenticar ni llamar al backend, ejecuta el comando de Vite sin `VITE_PORTAL_AUTH_MODE=api`:

```sh
npm run dev -- --host localhost --port 5187 --strictPort
```

## Crear una identidad ficticia

Con el backend Docker activo, crea un usuario de prueba asociado a la cuenta ficticia `DEMO-A`:

```sh
docker compose -f compose.backend.yaml exec backend npm run admin -- invite demo@example.test DEMO-A
docker compose -f compose.backend.yaml exec backend ls -la .dev-mail
```

Abre el archivo de invitación que aparece en `.dev-mail` y usa el enlace en `http://localhost:5187/auth/invite`. Después de crear la contraseña, inicia sesión. El código OTP también se guarda como correo simulado en `.dev-mail`. Estos mensajes contienen tokens de prueba; mantenlos en el entorno local y no los publiques.

## Alternativa: backend ejecutado fuera de Docker

Esta opción usa `compose.yaml` solo para PostgreSQL, publicado en `127.0.0.1:5434`, y ejecuta NestJS con Node en el host. No la combines con el backend Docker en el puerto `3000`.

Desde `Portalwebmc`:

```sh
node scripts/init-local.mjs
npm ci
docker compose up -d --wait
npm run migrate
npm run build
WEB_ORIGINS=http://localhost:5187 npm start
```

El frontend se inicia con los mismos comandos de la sección recomendada. En esta alternativa, Vite apunta por defecto a la API del host en `127.0.0.1:3000`.

## Estado, logs y apagado

Desde `Portalwebmc`, para revisar los servicios y seguir los logs del backend:

```sh
docker compose -f compose.backend.yaml ps
docker compose -f compose.backend.yaml logs -f backend
```

Para detener los contenedores conservando la base de datos:

```sh
docker compose -f compose.backend.yaml stop
```

Para volver a iniciarlos:

```sh
docker compose -f compose.backend.yaml start
```

`docker compose -f compose.backend.yaml down` elimina los contenedores y la red, pero conserva el volumen de PostgreSQL. `down -v` también elimina el volumen y borra los datos locales; úsalo solo cuando quieras reiniciar la base desde cero.

## Proveedores y pruebas

El Compose local usa `MAIL_PROVIDER=mock` y `SALESFORCE_PROVIDER=mock` por defecto. No requiere credenciales externas. Para conectar Salesforce real, configura primero el proveedor y sus credenciales en un entorno autorizado; no agregues secretos a esta guía ni al repositorio.

Las pruebas backend requieren PostgreSQL local y `TEST_DATABASE_URL` configurado en `.env`. `npm test` crea un esquema temporal aleatorio, ejecuta las pruebas y lo elimina al terminar.
