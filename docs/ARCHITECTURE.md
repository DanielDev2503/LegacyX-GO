# TECHNICAL ARCHITECTURE SPECIFICATION — LEGACYX-GO
**Versión:** 2.0.0-CANONICAL  
**Estado:** VIGENTE / NORMA ARQUITECTÓNICA DE OBLIGADO CUMPLIMIENTO  
**Ámbito:** Todo el Monorepo (`@legacyx/core`, `@legacyx/client`, `@legacyx/server`, `@legacyx/desktop`, `supabase/migrations/`, Capacitor Android)

---

## 1. ARQUITECTURA DESACOPLADA DEL MONOREPO

LegacyX-GO se organiza en un monorepo de cuatro paquetes TypeScript, una capa de persistencia PostgreSQL en Supabase y empaquetadores de escritorio/móvil:

```
+-----------------------------------------------------------------------------------+
|                    CAPA 1: UI DECLARATIVA SVELTE 5 Y ENRUTADO                     |
|                         (@legacyx/client — packages/client/src/)                  |
|   - App.svelte (Router ligero: /, /play, /delete-account, SEO, /novedades, Legal) |
|   - PlayShell.svelte (carga diferida: Lobby, HUD, Modales, Chat, KitEditor)       |
|   - Exclusividad Runes: $state, $derived, $props, $effect + <style> encapsulado   |
+-----------------------------------------+-----------------------------------------+
                                          | Eventos de usuario / Estado UI
                                          v
+-----------------------------------------------------------------------------------+
|                      CAPA 2: RENDERIZADOR CANVAS 2D Y AUDIO                       |
|   - requestAnimationFrame desacoplado del tick físico (60 - 144+ FPS)             |
|   - Interpolación Lineal Continua (lerp con alpha de SimulationTicker)            |
|   - 8 temas de cancha (pitchDesigns.ts) escalados en 7 estadios + Game Feel       |
|   - Audio procedural Web Audio API (src/audio/) + 6 pistas MP3 en musica/         |
+-----------------------------------------+-----------------------------------------+
                                          | SimulationTicker (hilo principal)
                                          v
+-----------------------------------------------------------------------------------+
|                    CAPA 3: MOTOR MATEMÁTICO HEADLESS ISOMÓRFICO                   |
|                         (@legacyx/core — packages/core/src/)                      |
|   - TypeScript plano puro, cero dependencias de DOM/Browser APIs                  |
|   - Frecuencia temporal fija invariable: Delta t = 1/60s (60 Hz deterministas)    |
|   - Ejecutado en: hilo principal cliente (SimulationTicker) / Node.js (VPS 24/7)  |
+-----------------------------------------+-----------------------------------------+
                                          | WebRTC DataChannels + HTTP/WS Signaling
                                          v
+-----------------------------------------------------------------------------------+
|                 CAPA 4: BACKEND, SEÑALIZACIÓN, SSR Y PERSISTENCIA                 |
|                (@legacyx/server + supabase/migrations/ [22 SQL])                  |
|   - Signaling HTTP/WS, RoomRegistry, DedicatedHost headless                       |
|   - AuthService + RecaptchaService (reCAPTCHA v2), GlobalChat, Presence/Social    |
|   - SSR/SEO metadata (routeMetadata.ts) + PostgreSQL/Supabase (RLS + RPCs)        |
+-----------------------------------------------------------------------------------+
|  WRAPPERS DE PLATAFORMA: @legacyx/desktop (Electron) | Capacitor Android          |
+-----------------------------------------------------------------------------------+
```

---

### 1.1 Capa 1: Frontend Declarativo en Svelte 5 y Enrutado (`packages/client/src/`)
* **Router Ligero y Carga Diferida:** `packages/client/src/App.svelte` delega la resolución de rutas a `packages/client/src/routing/appRoutes.ts` (`/`, `/play`, `/delete-account`, `/eliminar-cuenta`, guías SEO, `/novedades`, páginas legales y de confianza) y carga de forma diferida `packages/client/src/ui/PlayShell.svelte`, evitando descargar el motor de juego y UI pesada en vistas editoriales o de aterrizaje.
* **Paradigma Reactivo Moderno:** Uso obligatorio y exclusivo de las Runes de Svelte 5:
  - `$state`: Para valores reactivos mutables locales o de componentes.
  - `$derived`: Para cálculos computados puros (evitar efectos colaterales).
  - `$props`: Para la interfaz de propiedades estrictamente tipadas en TypeScript.
  - `$effect`: Únicamente para sincronización con APIs externas (Web Audio, Canvas bindings, WebRTC events). Prohibido utilizar `$effect` para mutar otros estados reactivos.
  - **Prohibición:** Código legado de Svelte 3/4 (`export let`, reactividad `$:` o Svelte stores manuales innecesarios).
* **Encapsulamiento Estricto de Estilos:** Todo el diseño y CSS debe confinarse dentro de la etiqueta `<style>` del componente. Prohibido inyectar selectores globales que contaminen o reseteen otras vistas de la aplicación.
* **Servicios Web Auxiliares:** Integración de monetización (`AdManager.svelte.ts` para AdSense/AdMob), analítica GA4 (`packages/client/src/analytics/analytics.ts`), editor de kits en la nube (`KitEditor.svelte`) y grabación/reproducción de replays.

---

### 1.2 Capa 2: Motor Headless Isomórfico y Modelo de Hilos (`packages/core/` + `SimulationTicker`)
* **Aislamiento Total:** El núcleo matemático (`packages/core/src/`) no conoce la existencia del objeto `window`, `document`, `HTMLElement` ni ningún subsistema de renderizado.
* **Ejecución en Cliente (Hilo Principal impulsado por `SimulationTicker`):**
  - En producción, el cliente ejecuta `engine.step(...)` **en el hilo principal** dentro de `packages/client/src/ui/PlayShell.svelte`, orquestado por `SimulationTicker` (`packages/client/src/net/SimulationTicker.ts`).
  - `SimulationTicker` utiliza un acumulador de paso fijo (`FIXED_STEP_MS = 1000 / 60`, `MAX_ACCUMULATOR_MS = 100`, `MAX_STEPS_PER_FRAME = 4`) impulsado en primer plano por `pump()` y respaldado en segundo plano por un **Blob Worker temporizador ligero** (con fallback a `setInterval` cuando `Worker` no está disponible) que emite pulsos `TICK` al hilo principal cuando `document.hidden === true`. De este modo se evita el *throttling* severo de pestañas inactivas sin requerir serialización de estado completo entre hilos.
  - **Nota sobre workers heredados:** Los antiguos archivos de worker sin uso (`physics.worker.ts` y `ticker.worker.ts`) fueron eliminados; toda la simulación del cliente corre en el hilo principal mediante `SimulationTicker`.
* **Ejecución en Servidor (`@legacyx/server`):**
  - Se ejecuta de forma nativa en Node.js mediante `packages/server/src/headless/DedicatedHost.ts` para actuar como árbitro autoritativo en salas comunitarias headless 24/7 sin entorno gráfico.

---

### 1.3 Capa 3: Renderer Gráfico HTML5 Canvas 2D y Audio (`packages/client/src/renderer/`, `packages/client/src/audio/`, `musica/`)
* **Desacoplamiento Temporal e Interpolación (*Lerp*):**
  El ciclo de renderizado corre libremente en `requestAnimationFrame` al refresco del monitor (60 Hz, 120 Hz, 144 Hz o 240 Hz). Para erradicar el *stuttering* y saltos de fotogramas, la posición visual de cada entidad se interpola entre el estado físico previo y el estado actual usando `simTicker.getInterpolationAlpha(now)`:

  $$\vec{P}_{\text{render}} = \vec{P}_{\text{prev}} + (\vec{P}_{\text{curr}} - \vec{P}_{\text{prev}}) \cdot \alpha$$

  Donde $\alpha \in [0, 1]$ representa la fracción de tiempo acumulada desde el último tick físico:
  $$\alpha = \text{clamp}\left(\frac{t_{\text{acumulado}}}{\Delta t_{\text{físico}}}, 0, 1\right)$$
* **Cosméticos de Cancha:** `packages/client/src/renderer/pitchDesigns.ts` renderiza 8 temas visuales de cancha (`pitch_cyber_default`, `pitch_botanical_garden`, `pitch_urban_street`, `pitch_world_stadium`, `pitch_arctic_ice`, `pitch_volcanic_magma`, `pitch_imperial_gold`, `pitch_cosmic_galaxy`) escalados dinámicamente sobre los 7 estadios sin modificar físicas ni hitboxes.
* **Audio:** Efectos mecánicos sintetizados con Web Audio API en `packages/client/src/audio/` y 6 pistas musicales MP3 embarcadas en `musica/`.

---

### 1.4 Capa 4: Backend (`@legacyx/server`), Supabase (`supabase/migrations/`) y Wrappers de Plataforma
* **Servidor Node.js (`packages/server/src/`):**
  - `signalingServer.ts` & `rooms/RoomRegistry.ts`: Señalización HTTP/WebSocket para negociación WebRTC P2P, listado de salas y relays de control.
  - `auth/AuthService.ts` & `auth/RecaptchaService.ts`: Autenticación, sesiones verificadas, verificación reCAPTCHA v2 y validación de resultados ranked.
  - `chat/GlobalChatService.ts` & `social/PresenceAndSocialService.ts`: Chat global, moderación, presencia en línea, amigos, clubes y mensajes directos.
  - `headless/DedicatedHost.ts`: Salas headless 24/7 con bots y física autoritativa de `@legacyx/core`.
  - `seo/routeMetadata.ts`: Inyección SSR de metadatos y contenido pre-renderizado para landing, guías SEO, devlog y páginas de confianza.
  - `envValidation.ts`: Validación temprana de variables de entorno al arranque.
* **Persistencia Supabase (`supabase/migrations/`):**
  - 22 migraciones SQL versionadas que definen tablas, políticas RLS, triggers y RPCs para perfiles, roles, rankings, OAuth Google, bucket de replays, eliminación segura de cuentas (`/delete-account`), economía, cosméticos, diseños de cancha, temporadas, anuncios con recompensa, kits en la nube, bloqueos de usuarios, índices compuestos y sincronización del catálogo canónico (`npm run db:check-economy`).
* **Wrappers de Plataforma:**
  - **Desktop (`packages/desktop/`, `@legacyx/desktop`):** Aplicación Electron con script `preload` y soporte opcional de `steamworks.js`.
  - **Android (Capacitor):** Configurado en `packages/client/capacitor.config.ts` (`appId: 'com.legacyx.go'`, orientación `landscape`) y empaquetado mediante `npm run android:builds` (`scripts/build-android-packages.mjs`).

---

## 2. PRINCIPIO DE FÍSICAS CINEMÁTICAS SECUENCIALES

Cada tick de simulación física en `@legacyx/core` ($\Delta t = 1/60\text{ s}$) se ejecuta de forma estrictamente secuencial y determinista en 5 fases inalterables:

```mermaid
flowchart TD
    F1["1. Lectura y Normalización de Inputs"] --> F2["2. Integración de Velocidades, Turbo/Dash y Magnus Dirigido"]
    F2 --> F3["3. Continuous Collision Detection (CCD) y Substepping"]
    F3 --> F4["4. Deformación y Resolución de Malla de Redes (GoalNet)"]
    F4 --> F5["5. Evaluación de Gol y Transición GameFSM (MatchPhase)"]
```

### Detalle de las Fases del Tick Físico:
1. **Lectura y Normalización de Inputs:**
   - Consumo de paquetes de entrada del buffer (teclado, ratón o joystick virtual).
   - Normalización del vector de dirección ($\|\vec{v}_{\text{input}}\| \le 1.0$).
2. **Integración de Velocidades, Amortiguamiento y Magnus Dirigido:**
   - Aplicación de aceleración, Turbo, Dash (con estamina y penalización post-dash) y patada a los jugadores (`stepPlayerKinematics`).
   - Efecto Magnus dirigido gestionado por `EngineInstance` (`packages/core/src/game/EngineInstance.ts`, re-exportado por `packages/core/src/index.ts`): `PhysicsWorld` se inicializa con `magnusCoefficient: 0`, y tras cada patada el pateador dispone de una ventana activa (`magnusTimer = 3.0` s, `magnusPressesRemaining = 2`) para aplicar curvatura lateral escalada por `magnusCurveStrength * 5.0`.
   - Integración de Euler semi-implícita con amortiguamiento por tick (`playerFriction`, `ballFriction`).
3. **Continuous Collision Detection (CCD) y Substepping:**
   - Subdivisión automática del tick (hasta `maxSubsteps: 10`) con pruebas de barrido (*swept circles* / *raycasts*) contra postes, vallas y discos de jugadores para impedir tunelización a altas velocidades (`POWER_SHOT_SPEED_THRESHOLD = 950` px/s).
4. **Deformación y Resolución Elástica de Mallas de Arcos (`GoalNet`):**
   - Integración Verlet subamortiguada (`nodeCount = 15`, `nodeMass = 0.4`, `kSpring = 0.14`, `damping = 0.05`) con restricciones Gauss-Seidel en buffers `Float32Array` prealocados (Zero-GC).
5. **Evaluación de Intersección de Gol y Transición de la `GameFSM` (`MatchPhase`):**
   - Verificación del cruce del balón tras la línea de meta interior.
   - Si se confirma gol: registro de marcador y transición determinista a `MatchPhase.GOAL` (180 ticks = 3.0 s por defecto), seguido de `MatchPhase.GOAL_REPLAY` (240 ticks = 4.0 s) y retorno a `MatchPhase.KICKOFF`, o transición a `MatchPhase.CELEBRATION` (300 ticks = 5.0 s) y `MatchPhase.STATS` si se alcanza el límite de goles o Gol de Oro.

> [!CAUTION]
> **Prohibición Absoluta de Motores Externos:**
> Queda terminantemente prohibido importar motores físicos de terceros (como Matter.js, Box2D, Planck.js o Cannon.js). La física de LegacyX-GO debe ser TypeScript determinista plano con aritmética escalar y vectorial nativa, garantizando paridad matemática exacta en todas las plataformas y cero riesgos de licencias.

---

## 3. OPTIMIZACIÓN VISUAL, CSS Y CONTROL DE SOBREDIBUJADO (OVERDRAW)

Para asegurar 60-144 FPS estables en hardware modesto (tarjetas integradas Intel UHD, dispositivos móviles y laptops económicas):

1. **Alcance de Filtros Costosos (`backdrop-filter: blur`) y Radios Pill:**
   - **Prohibido en HUD sobre Canvas activo:** `backdrop-filter: blur(...)` está terminantemente prohibido en cualquier overlay, marcador o modal renderizado sobre el `<canvas>` en partida (alto coste de composición GPU en móviles y Safari).
   - **Pantallas sin Canvas (Landing, SEO, Devlog, Menús):** También se mantiene la política de cero `backdrop-filter: blur(...)` (verificada por la suite de tests en `packages/client/tests/`), utilizando superficies oscuras precalculadas (`rgba(10, 16, 26, 0.95)`, gradientes lineales estáticos y bordes neón).
   - **Radios de Borde (`packages/client/docs/design.md`):** Los paneles y modales principales emplean radios tácticos moderados (`0.5rem`–`0.75rem`), mientras que los radios pill (`border-radius: 999px` / `9999px`) están expresamente permitidos para badges, chips de estado, etiquetas de modo, pills del marcador y botones CTA redondeados.
2. **Optimización del Pipeline de Canvas 2D:**
   - **Cero Overdraw de Capas Vacías:** El bucle de renderizado solo emite órdenes de pintado para entidades activas en el viewport.
   - **Batching de Renderizado y Zero-`shadowBlur`:** Agrupamiento de trazos por estilo y prohibición de `shadowBlur` costoso por fotograma en el renderizado de cancha y discos.
   - **Gestión de Partículas:** Pool reutilizable de partículas para estelas de tiro/curva sin asignaciones continuas en el Garbage Collector.

---

## 4. PROTOCOLO DE CALIDAD TEMPRANA (SHIFT-LEFT TESTING)

La suite de pruebas automatizadas se ejecuta con Vitest (`npm run test`) abarcando `packages/core/tests/`, `packages/server/tests/`, `packages/client/tests/` y `packages/desktop/tests/`:

### 4.1 Benchmark de Invariabilidad Determinista (Golden Test)
* **Requisito:** `npm run test:bench` ejecuta `packages/core/tests/determinism.test.ts` durante **3,600 ticks** (60 segundos de partido a 60 Hz) con semilla e inputs fijos verificando invariabilidad matemática exacta en cualquier plataforma.

### 4.2 Pruebas de Resiliencia de Red, Economía y Doc-Drift
* **Netcode y JitterBuffer:** Validación de interpolación, predicción cliente/no-host y tolerancia a latencia, pérdida de paquetes y jitter.
* **Paridad Economía/SQL:** `packages/core/tests/economySqlParity.test.ts` certifica paridad byte-a-byte entre el catálogo de `@legacyx/core` y la migración SQL canónica.
* **Paridad Documentación/Código (Doc-Drift):** `packages/core/tests/docDrift.test.ts` verifica automáticamente en cada `npm run test` que `docs/GDD.md`, `docs/ARCHITECTURE.md`, `AGENTS.md` y `packages/client/docs/design.md` coincidan con los exports reales de `@legacyx/core` y las rutas del repositorio.

### 4.3 Robustez del Hilo Físico ante Desconexión o Pérdida de Foco
* Desconexión o reconexión en caliente de mandos/gamepads y limpieza de inputs en `blur`/`visibilitychange` o apertura de modales.
* Cambio de pestaña activa (`document.hidden = true`): el Blob Worker temporizador de `SimulationTicker` mantiene los pulsos `TICK` al hilo principal a 60 Hz efectivos para que la simulación del host no se congele para el resto de peers.

---

## 5. DIRECTIVAS DE CÓDIGO LIMPIO (YAGNI)

1. **Cero Abstracciones Prematuras:** No crear interfaces, fábricas o capas de mediación para casos hipotéticos. Solo se implementa el código requerido por las especificaciones activas del GDD.
2. **Prevalencia de Tipos Primitivos y Estructuras Planas:**
   - Empleo de `Float32Array` o tuplas numéricas para buffers de datos de alta frecuencia (`GoalNet`, snapshots binarios).
   - Evitar jerarquías profundas de clases orientadas a objetos; privilegiar composición y funciones puras siempre que sea posible.
3. **Auditoría de Cierre de Fase:** Antes de dar por concluida cualquier etapa de desarrollo, ejecutar el gate completo de CI (`npm run lint`, `npm run format:check`, `npm run check`, `npm run test`, `npm run build`) y eliminar código muerto o dependencias huérfanas.
