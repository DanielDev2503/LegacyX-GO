# LegacyX-GO

Multiplayer 2D physics soccer game built as a TypeScript monorepo with a deterministic headless core, WebRTC + WebSocket signaling server, and a Svelte 5 + Canvas 2D client.

## Prerequisites

- **Node.js 22+** (matches `Dockerfile`, `.github/workflows/ci.yml`, and Vitest 5 / Concurrently 10 engine requirements)
- **npm 10+**

## Monorepo Workspace Layout

```text
LegacyX-GO/
├── packages/
│   ├── core/       # @legacyx/core — Deterministic 60 Hz physics engine, FSM, protocol, Supabase types
│   ├── server/     # @legacyx/server — HTTP + WebSocket signaling server, auth, matchmaking, static/SSR serving
│   ├── client/     # @legacyx/client — Vite + Svelte 5 (runes) UI, Canvas 2D renderer, WebRTC client, Capacitor Android
│   └── desktop/    # @legacyx/desktop — Electron desktop wrapper
├── supabase/       # Database migrations and RPC definitions
├── scripts/        # Utility scripts (Supabase type generation, Android builds)
├── Dockerfile      # Multi-stage production container build (builder with check/test gates + slim runner)
└── railway.json    # Railway deployment configuration
```

## Local Setup

1. **Install dependencies**

   ```bash
   npm ci
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and fill in your local values. In `NODE_ENV=development`, the server logs guidance if Supabase or `MATCH_TOKEN_SECRET` are unset so you can inspect local startup without hardcoded credentials. In `NODE_ENV=production`, missing or placeholder values for `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_ANON_KEY`), and `MATCH_TOKEN_SECRET` fail startup immediately.

3. **Build `@legacyx/core` (optional for first-time `tsc` checks)**

   ```bash
   npm run build -w @legacyx/core
   ```

## Development Commands

| Command              | Description                                               |
| -------------------- | --------------------------------------------------------- |
| `npm run dev`        | Runs `@legacyx/server` and `@legacyx/client` concurrently |
| `npm run dev:server` | Starts the signaling/API server with `tsx watch`          |
| `npm run dev:client` | Starts the Vite dev server for the Svelte 5 client        |

## Verification Commands

Run the full verification suite locally before opening a pull request (matching `.github/workflows/ci.yml`):

| Command                | Description                                                               |
| ---------------------- | ------------------------------------------------------------------------- |
| `npm run lint`         | Runs ESLint 9 across all TypeScript, JavaScript, and Svelte 5 files       |
| `npm run lint:fix`     | Auto-fixes fixable ESLint issues                                          |
| `npm run format`       | Formats the repository with Prettier                                      |
| `npm run format:check` | Verifies formatting without modifying files                               |
| `npm run check`        | Runs TypeScript (`tsc --noEmit`) and `svelte-check` across all workspaces |
| `npm run test`         | Runs Vitest unit tests across all workspaces                              |
| `npm run build`        | Builds `@legacyx/core`, `@legacyx/server`, and `@legacyx/client`          |

### Pre-commit Hooks

`husky` and `lint-staged` are configured automatically on `npm install` / `npm ci`. Before every commit, staged `.ts`, `.js`, `.mjs`, `.cjs`, `.svelte`, and `.json` files are linted and formatted automatically.

## Environment Variables

See `.env.example` for the complete template. Key variables include:

### Server (Required in Production)

| Variable                   | Description                                                |
| -------------------------- | ---------------------------------------------------------- |
| `SUPABASE_URL`             | Supabase project URL (`https://<project-ref>.supabase.co`) |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable API key (or set `SUPABASE_ANON_KEY`)  |
| `MATCH_TOKEN_SECRET`       | Strong random HMAC secret used to sign ranked match tokens |

### Server (Optional / Runtime)

| Variable                                                                           | Description                                                                       |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `PORT`                                                                             | HTTP/WebSocket listen port (default `8080`, auto-injected by Railway)             |
| `NODE_ENV`                                                                         | `development`, `test`, or `production`                                            |
| `SHUTDOWN_TIMEOUT_MS`                                                              | Graceful shutdown drain timeout in ms (default `10000`)                           |
| `PUBLIC_SIGNALING_URL`                                                             | Public `wss://` signaling URL advertised to clients and dedicated hosts           |
| `SIGNALING_URL`                                                                    | Fallback signaling URL for headless `DedicatedHost`                               |
| `SUPABASE_SERVICE_ROLE_KEY`                                                        | Backend-only Supabase service role key (never expose to client)                   |
| `SUPABASE_HEALTH_CACHE_TTL_MS` / `SUPABASE_HEALTH_TIMEOUT_MS`                      | Supabase health check cache TTL and timeout                                       |
| `LEADERBOARD_CACHE_TTL_MS`                                                         | Server leaderboard cache TTL in ms                                                |
| `SUPERADMIN_IDENTIFIERS`                                                           | Comma-separated usernames/emails granted superadmin role                          |
| `DEDICATED_ROOM_SECRET`                                                            | Shared secret allowing headless dedicated hosts to bypass reCAPTCHA in production |
| `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET_KEY`                                      | Google reCAPTCHA v2 keys for room creation protection                             |
| `BREVO_API_KEY` / `RESEND_API_KEY` / `VERIFICATION_FROM_EMAIL`                     | Transactional email providers for 6-digit verification codes                      |
| `METERED_DOMAIN` / `METERED_API_KEY`                                               | Metered.ca dynamic WebRTC TURN relay credentials                                  |
| `METERED_ICE_TTL_MS` / `METERED_ICE_FAILURE_BACKOFF_MS` / `METERED_ICE_TIMEOUT_MS` | Metered TURN cache TTL, failure backoff, and HTTP timeout                         |
| `UPSTREAM_HTTP_TIMEOUT_MS` / `EMAIL_HTTP_TIMEOUT_MS` / `RECAPTCHA_HTTP_TIMEOUT_MS` | Upstream HTTP request timeouts in ms                                              |

### Client (`VITE_*` Build-Time Variables)

Public variables embedded into the Vite client bundle (also passed as `ARG`s in `Dockerfile` during Railway builds):

- `VITE_API_URL`, `VITE_SIGNALING_URL`, `VITE_ICE_STUN_URLS`
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_RECAPTCHA_SITE_KEY`
- `VITE_GA4_MEASUREMENT_ID`, `VITE_GA4_DEBUG`
- `VITE_AD_TEST_MODE`, `VITE_ADSENSE_CLIENT_ID`, `VITE_ADSENSE_SIDEBAR_SLOT`
- `VITE_ADMOB_TEST_MODE`, `VITE_ADMOB_ANDROID_INTERSTITIAL_ID`, `VITE_ADMOB_ANDROID_REWARDED_ID`

## Railway Deployment

Production deployments are managed by `railway.json` using the multi-stage `Dockerfile`:

1. **Builder stage (`node:22-alpine`)**:
   - Installs all workspace dependencies (`npm ci`)
   - Builds `@legacyx/core` and verifies ESM output
   - Runs pre-deployment quality gates (`npm run check` and `npm run test` for `@legacyx/core`, `@legacyx/server`, and `@legacyx/client`) — any type or test failure aborts the Railway build
   - Builds `@legacyx/server` and `@legacyx/client`
2. **Runner stage (`node:22-alpine`)**:
   - Installs production dependencies only (`npm ci --omit=dev` — no ESLint, Prettier, or Husky shipped)
   - Copies compiled `dist/` bundles and media assets
   - Runs as non-root `node` user under `tini`
   - Exposes `/healthz` (Docker `HEALTHCHECK`) and `/readyz` (Railway `healthcheckPath` in `railway.json`)
