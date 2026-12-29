# DIRECTIVAS PERMANENTES Y PROTOCOLO OPERATIVO — LEGACYX-GO

Este documento rige la arquitectura, desarrollo, refactorización y pruebas en el monorepo **LegacyX-GO**.
El repositorio es un monorepo TypeScript/Node.js con cuatro paquetes de workspace (`packages/core`, `packages/client`, `packages/server`, `packages/desktop`), migraciones PostgreSQL en `supabase/migrations/` (22 archivos SQL), empaquetado móvil Capacitor Android (`packages/client/capacitor.config.ts`) y pistas musicales embarcadas en `musica/`.

---

## MAPA DEL MONOREPO Y COMANDOS VERIFICABLES

| Paquete / Directorio | Responsabilidad |
| :--- | :--- |
| `packages/core` (`@legacyx/core`) | Motor físico headless determinista a 60 Hz, `GameFSM` (`MatchPhase`), `StadiumRegistry`, `GameConfig`, protocolo binario y catálogo canónico de economía/progresión. |
| `packages/client` (`@legacyx/client`) | SPA Svelte 5 (Runes) + renderizador Canvas 2D + `SimulationTicker` en hilo principal + red WebRTC P2P + audio procedural + enrutado (`App.svelte` / `PlayShell.svelte`), anuncios/analítica y wrapper Capacitor Android. |
| `packages/server` (`@legacyx/server`) | Servidor HTTP/WebSocket de señalización (`signalingServer.ts`), registro de salas (`rooms/RoomRegistry.ts`), host dedicado headless (`headless/DedicatedHost.ts`), autenticación y reCAPTCHA v2 (`auth/AuthService.ts`, `auth/RecaptchaService.ts`), chat global (`chat/GlobalChatService.ts`), presencia/social (`social/PresenceAndSocialService.ts`) y SSR/SEO (`seo/routeMetadata.ts`). |
| `packages/desktop` (`@legacyx/desktop`) | Wrapper Electron de escritorio con soporte opcional para `steamworks.js`. |
| `supabase/migrations/` | 22 migraciones SQL canónicas (cuentas, roles, rankings, OAuth, bucket de replays, eliminación de cuenta, progresión/cosméticos, economía/clubes/chat, diseños de cancha, temporadas, anuncios con recompensa, kits en la nube, RLS, bloqueos, índices y sincronización de catálogo). |
| `musica/` | 6 pistas MP3 de banda sonora (`Chrome Echo.mp3`, `Electric Pulse.mp3`, `Hyper Nova.mp3`, `Midnight Surge.mp3`, `Solar Drift.mp3`, `Velvet Voltage.mp3`). |

### Comandos Oficiales del Repositorio (`package.json`)
* **Compilar core antes de typecheck/tests en un checkout limpio:** `npm run build -w @legacyx/core`
* **Verificación de tipos (todos los workspaces):** `npm run check`
* **Suite completa de tests unitarios y de paridad/doc-drift:** `npm run test`
* **Benchmark determinista de 3,600 ticks:** `npm run test:bench`
* **Linter y formato:** `npm run lint` y `npm run format:check`
* **Verificación de paridad SQL de economía:** `npm run db:check-economy`
* **Compilación completa del monorepo:** `npm run build`

---

## DIRECTIVAS POR SUBSISTEMA

### A. Motor Matemático (`packages/core/src/physics/`, `packages/core/src/fsm/`, `packages/core/src/stadiums/`, `packages/core/src/game/`)
* **Verificación:** `npm run check:core && npm run test -w @legacyx/core && npm run test:bench`
* **Reglas:**
  1. **Paso temporal estrictamente fijo:** Prohibido el uso de deltas variables en la simulación física ($\Delta t = 1/60\text{ s}$, 60 Hz).
  2. **CCD y Substepping:** Aplicar substepping y Continuous Collision Detection (CCD) tipo raycast/swept circle para evitar tunelización en velocidades altas (umbral `POWER_SHOT_SPEED_THRESHOLD = 950` px/s en `packages/core/src/entities/Disc.ts`).
  3. **YAGNI / Zero Third-Party Physics:** Prohibido importar motores físicos externos (Matter.js, Box2D, Planck, etc.). Toda la física debe ser TypeScript plano determinista sin efectos secundarios.
  4. **Paridad con Documentación:** Cualquier cambio en `MatchPhase`, `STADIUM_PRESETS`, `DEFAULT_STADIUM_ID`, `DEFAULT_GAMEPLAY_CONFIG` o constantes físicas debe reflejarse en `docs/GDD.md` y pasar `packages/core/tests/docDrift.test.ts`.

### B. Protocolo y Red WebRTC (`packages/core/src/protocol/` y `packages/client/src/net/`)
* **Verificación:** `npm run check:core && npm run check:client && npm run test`
* **Reglas:**
  1. **Autoridad Estricta del Host:** Los clientes únicamente transmiten inputs empaquetados; el host es la única autoridad del mundo físico, puntuación y eventos de gol.
  2. **Serialización Binaria:** Serialización compacta en `ArrayBuffer` y `DataView` con cuantización de coordenadas a enteros fijos (e.g., int16/uint16).
  3. **DataChannels en Tiempo Real:** Configuración de RTCDataChannels en modo no ordenado y no confiable (`ordered: false`, `maxRetransmits: 0`) para prevenir bloqueo Head-of-Line.
  4. **Hilo de Simulación en Cliente:** El stepping de `engine.step(...)` corre en el hilo principal impulsado por `SimulationTicker` (`packages/client/src/net/SimulationTicker.ts`, instanciado desde `packages/client/src/ui/PlayShell.svelte`), con un Blob Worker temporizador para evitar throttling en segundo plano. `packages/client/src/worker/physics.worker.ts` permanece sin uso en producción.

### C. Interfaz de Usuario y Enrutado (`packages/client/src/ui/` y `packages/client/src/routing/`)
* **Verificación:** `npm run check:client && npm run lint && npm run test`
* **Reglas:**
  1. **Exclusividad Svelte 5 Runes:** Usar únicamente `$state`, `$derived`, `$props`, `$effect`. Prohibida la sintaxis obsoleta de Svelte 3/4 (`export let`, `$:` reactivo, stores manuales redundantes).
  2. **Estilos Estrictamente Encapsulados:** Todo el diseño y CSS debe estar confinado al bloque `<style>` del componente. Prohibido contaminar estilos globales o resetear selectores que rompan otras vistas.
  3. **Reglas CSS y Sistema de Diseño (`packages/client/docs/design.md`):** Prohibido `backdrop-filter: blur(...)` en overlays de HUD sobre el Canvas activo (y evitado también en pantallas de aterrizaje/editoriales según los tests del cliente). Los radios pill (`border-radius: 999px` / `9999px`) están permitidos en badges, chips, pills de marcador y botones CTA, manteniendo `0.5rem`–`0.75rem` en paneles y modales.
  4. **Rutas y Servicios Web:** `packages/client/src/App.svelte` actúa como router ligero (`appRoutes.ts`: `/`, `/play`, `/delete-account`, `/eliminar-cuenta`, guías SEO, `/novedades`, páginas legales/confianza) con carga diferida de `PlayShell.svelte`, anuncios (`AdManager.svelte.ts`), analítica GA4 y editor de kits en la nube (`KitEditor.svelte`).

### D. Renderizador Canvas 2D (`packages/client/src/renderer/`)
* **Verificación:** `npm run check:client && npm run test`
* **Reglas:**
  1. **Desacoplamiento e Interpolación:** Desacoplar el loop de render del tick físico mediante interpolación lineal (lerp) calculada entre estados anteriores y actuales en `requestAnimationFrame`.
  2. **Game Feel y Dinamismo:** Screen shake sutil en colisiones con postes, estelas de partículas/neón para trayectorias curvas (efecto Magnus), textos flotantes efímeros y soporte para los 8 temas visuales de cancha (`packages/client/src/renderer/pitchDesigns.ts`) escalados sobre los 7 estadios sin alterar hitboxes ni físicas.

### E. Audio Procedural y Música Embarcada (`packages/client/src/audio/` y `musica/`)
* **Verificación:** `npm run check:client && npm run test`
* **Reglas:**
  1. **Web Audio API Procedural para SFX:** Emplear síntesis nativa con osciladores y nodos de ganancia para efectos mecánicos (rebotes, silbato, disparos), desconectando y limpiando nodos tras su ejecución para evitar fugas de memoria.
  2. **Pistas Musicales Embarcadas (`musica/`):** Mantener ligeras y organizadas las pistas MP3 de banda sonora en `musica/` sin añadir assets de efectos sonoros pesados innecesarios.

### F. Backend, Señalización, SSR y Persistencia (`packages/server/` y `supabase/migrations/`)
* **Verificación:** `npm run check:server && npm run test && npm run db:check-economy`
* **Reglas:**
  1. **Subsistemas del Servidor:** `packages/server/src/` concentra señalización HTTP/WS (`signalingServer.ts`), salas (`rooms/RoomRegistry.ts`), host dedicado headless (`headless/DedicatedHost.ts`), autenticación + reCAPTCHA v2 (`auth/AuthService.ts`, `auth/RecaptchaService.ts`), chat global (`chat/GlobalChatService.ts`), presencia/social (`social/PresenceAndSocialService.ts`), SSR/SEO (`seo/routeMetadata.ts`) y validación de variables de entorno (`envValidation.ts`).
  2. **Migraciones y Economía Canónica:** Toda evolución de esquema PostgreSQL, RLS o RPC se añade como migración versionada en `supabase/migrations/`. Tras cambios en el catálogo de cosméticos/progresión de `@legacyx/core`, sincronizar con `npm run db:sync-economy` y verificar con `npm run db:check-economy`.

### G. Empaquetado Desktop y Android (`packages/desktop/`, `packages/client/capacitor.config.ts`, `builds/android/`)
* **Desktop (`@legacyx/desktop`):** Wrapper Electron con integración opcional de `steamworks.js`. Validar con `npm run check:desktop && npm run build:desktop`.
* **Regla Permanente Android (`builds/android/`):** Cada vez que se aplique un cambio al juego (`packages/core`, `packages/client`, assets, configuración nativa Android en `packages/client/capacitor.config.ts` o `video intro`), ejecutar automáticamente **`npm run android:builds`** antes de cerrar la tarea para regenerar y sobrescribir:
  * `builds/android/LegacyX-GO-release.aab` (firmado para Google Play Console)
  * `builds/android/LegacyX-GO-release.apk` (firmado para instalación y pruebas directas)
  * `builds/android/LegacyX-GO-debug.apk` (depuración con IDs de prueba oficiales de AdMob)
* **Configuración de Red y Seguridad:** Embeber siempre `VITE_SIGNALING_URL=wss://www.legacyxgo.com` en builds Capacitor. **PROHIBIDO** hacer commit o exponer `builds/`, `release-keys/` o `keystore.properties`.

### H. Validación, Tests y Cierre de Tareas
* **Gate Pre-Merge Obligatorio (espejo de `.github/workflows/ci.yml`):**
  1. `npm run lint`
  2. `npm run format:check`
  3. `npm run build -w @legacyx/core`
  4. `npm run check`
  5. `npm run test` (incluye regresión determinista, paridad SQL de economía y verificación de doc-drift)
  6. `npm run build`
* **Higiene de Código (YAGNI):** Eliminar código muerto, tipos superfluos y capas de abstracción no requeridas antes de cerrar cualquier fase.
