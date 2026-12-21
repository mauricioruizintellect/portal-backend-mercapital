FROM node:24.24.0-bookworm-slim AS build
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run typecheck \
    && npm run build \
    && npm prune --omit=dev \
    && node -e "require('argon2').hash('build-probe').catch(() => process.exit(1))"

FROM node:24.24.0-bookworm-slim AS runtime
ENV NODE_ENV=production \
    DEPLOYMENT_TARGET=docker \
    PORT=3000
WORKDIR /app
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY migrations/ ./migrations/
COPY docs/openapi.json ./docs/openapi.json
# El proveedor de correo local necesita un directorio privado escribible.
RUN install -d -m 0700 -o node -g node /app/.dev-mail
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/v1/health', {signal: AbortSignal.timeout(3000)}).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "dist/main.js"]
