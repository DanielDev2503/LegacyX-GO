# ==========================================
# STAGE 1: Builder
# ==========================================
FROM node:22-alpine AS builder

WORKDIR /app

# Asegurar que devDependencies (como TypeScript) se instalen sin descargar Electron
ENV NODE_ENV=development
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1

# Copiar manifiestos de workspaces y dependencias
COPY package.json package-lock.json* tsconfig.base.json vitest.shared.ts vitest.config.ts svelte.config.js ./
COPY packages/core/package.json ./packages/core/
COPY packages/server/package.json ./packages/server/
COPY packages/client/package.json ./packages/client/
COPY packages/desktop/package.json ./packages/desktop/

# Instalar todas las dependencias en la raíz del workspace
RUN npm ci

# Copiar código fuente completo y migraciones necesarias para tests
COPY packages/core ./packages/core
COPY packages/server ./packages/server
COPY packages/client ./packages/client
COPY packages/desktop ./packages/desktop
COPY scripts ./scripts
COPY supabase ./supabase
COPY Dockerfile railway.json AGENTS.md knip.json ./
COPY docs ./docs
COPY .github ./.github
COPY ["video intro", "./video intro"]
COPY ["musica", "./musica"]

# Build-time public client env vars injected by Railway
ARG VITE_API_URL
ARG VITE_SIGNALING_URL
ARG VITE_STUN_URLS
ARG VITE_ICE_STUN_URLS
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_RECAPTCHA_SITE_KEY
ARG VITE_GA4_MEASUREMENT_ID
ARG VITE_AD_TEST_MODE
ARG VITE_ADSENSE_CLIENT_ID
ARG VITE_ADSENSE_SIDEBAR_SLOT
ARG VITE_ADMOB_TEST_MODE
ARG VITE_ADMOB_ANDROID_INTERSTITIAL_ID
ARG VITE_ADMOB_ANDROID_REWARDED_ID

# Compilar core primero, validar arranque ESM, ejecutar typecheck y tests pre-despliegue, y luego compilar server y client
RUN npm run build -w @legacyx/core
RUN node -e "import('/app/packages/core/dist/index.js').then(() => console.log('CORE_ESM_OK'))"
RUN npm run check -w @legacyx/core && npm run check -w @legacyx/server && npm run check -w @legacyx/client
RUN NODE_ENV=test npm run test -w @legacyx/core && NODE_ENV=test npm run test -w @legacyx/server && NODE_ENV=test npm run test -w @legacyx/client
RUN npm run build -w @legacyx/server
RUN npm run build -w @legacyx/client

# Verificar físicamente que el archivo de salida exista antes de pasar a producción
RUN test -f /app/packages/server/dist/index.js || (echo "ERROR: packages/server/dist/index.js no fue generado" && exit 1)

# ==========================================
# STAGE 2: Runner
# ==========================================
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Instalar tini para manejo correcto de señales (PID 1) y limpieza de procesos zombi
RUN apk add --no-cache tini

# Copiar manifiestos y dependencias de producción
COPY package.json package-lock.json* ./
COPY packages/core/package.json ./packages/core/
COPY packages/server/package.json ./packages/server/
COPY packages/client/package.json ./packages/client/
COPY packages/desktop/package.json ./packages/desktop/

RUN npm ci --omit=dev --omit=optional

# Copiar los dist compilados preservando exactamente la estructura de carpetas
COPY --from=builder /app/packages/core/dist ./packages/core/dist
COPY --from=builder /app/packages/server/dist ./packages/server/dist
COPY --from=builder /app/packages/client/dist ./packages/client/dist

# Si server utiliza archivos de configuración json o estáticos adicionales, copiarlos:
COPY packages/server/room.config.json* ./packages/server/

# Configuración de usuario no-root para seguridad
USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "const port = process.env.PORT || 8080; fetch(`http://127.0.0.1:${port}/healthz`).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1));"]

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "packages/server/dist/index.js"]
