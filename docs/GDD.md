# CANONICAL GAME DESIGN DOCUMENT (GDD) — LEGACYX-GO
**Versión:** 2.0.0-CANONICAL  
**Estado:** VIGENTE / NORMA CANÓNICA  
**Subsistema Primario:** Core Headless Engine (`@legacyx/core`) & Render (`@legacyx/client`)

---

## 1. VISIÓN E IDENTIDAD DEL JUEGO

### 1.1 Concepto de Alto Nivel
**LegacyX-GO** es un simulador deportivo 2D multijugador competitivo de fútbol físico con vista cenital (*top-down*). El juego se fundamenta en la traslación cinemática, impulsos vectoriales elásticos entre discos rígidos (jugadores y balón), efecto Magnus dirigido y la deformación elástica subamortiguada de redes de portería.

```
       +-------------------------------------------------------+
       |                       CANCHA 2D                       |
[PORTERÍA A]  (D) Jugador A                     Jugador B (D)  [PORTERÍA B]
(Red Elástica)               (O) Balón                         (Red Elástica)
       |                                                       |
       +-------------------------------------------------------+
```

### 1.2 Experiencia Core y Pilares de Diseño
1. **Cero Fricción de Entrada:** Acceso instantáneo en navegadores modernos (y wrappers nativos Desktop Electron / Capacitor Android) mediante WebRTC DataChannels P2P (host autoritativo) respaldados por señalización HTTP/WebSocket en `@legacyx/server`.
2. **Determinismo y Fidelidad Mecánica:** Cada rebote, turbo, dash, tiro con comba (*Efecto Magnus dirigido*) y fricción se calcula a una tasa invariable de 60 Hz (`FIXED_DT = 1/60`). Dos instancias ejecutando la misma secuencia de inputs obtienen una simulación matemáticamente idéntica.
3. **Persistencia e Interoperabilidad Headless:** El motor físico (`@legacyx/core`) es 100% isomórfico y desacoplado del DOM/Canvas, ejecutándose en el hilo principal del cliente vía `SimulationTicker` y de forma nativa en Node.js (`DedicatedHost`) para salas headless 24/7.
4. **Respuesta Táctil y *Game Feel* Inmersivo:** Micro-animaciones, redes elásticas Verlet subamortiguadas, explosiones de gol, 8 temas visuales de cancha (`pitchDesigns.ts`) y screen shake sutil transmiten la energía cinemática de cada jugada sin comprometer la claridad competitiva.

---

## 2. MÁQUINA DE ESTADOS FINITA (`GameFSM` / `MatchPhase`)

El ciclo de vida de un partido se rige por `MatchPhase` (`packages/core/src/fsm/GameFSM.ts`), exportado también bajo el alias `MatchState = MatchPhase`.

### 2.1 Definición de las 11 Fases Canónicas (`MatchPhase`)

| Fase | ID Numérico | Nombre Enum | Descripción Operativa | Reglas de Física / Timers (60 Hz) |
| :--- | :---: | :--- | :--- | :--- |
| **STOP** | `0` | `MatchPhase.STOP` | Partida detenida o en sala de espera. | Física y cronómetro congelados (`isFrozenMatchPhase = true`). |
| **PRE_MATCH_VS** | `0.5` | `MatchPhase.PRE_MATCH_VS` | Pantalla de presentación previa al partido (VS). | Física congelada. Duración por defecto: `108` ticks (`1.8 s`). Transiciona a `START_COUNTDOWN`. |
| **START_COUNTDOWN** | `0.6` | `MatchPhase.START_COUNTDOWN` | Cuenta regresiva inicial 3-2-1 antes del saque. | Física congelada. Duración por defecto: `180` ticks (`3.0 s`). Transiciona a `KICKOFF`. |
| **KICKOFF** | `1` | `MatchPhase.KICKOFF` | Saque inicial tras comienzo o gol. | Balón en `(0, 0)` con barrera de medio campo hasta el primer toque del equipo sacador. |
| **PLAYING** | `2` | `MatchPhase.PLAYING` | Partido en juego activo continuo. | Simulación física completa, cómputo de posesión y avance del reloj reglamentario (`matchTimeMinutes = 3.0`, `scoreLimit = 3`, `goldenGoal = true`). |
| **PAUSE** | `2.1` | `MatchPhase.PAUSE` | Interrupción táctica solicitada por el host. | Física congelada; conserva `prePauseState` (`PLAYING` o `KICKOFF`). |
| **RESUME_COUNTDOWN** | `2.2` | `MatchPhase.RESUME_COUNTDOWN` | Cuenta regresiva al reanudar desde pausa. | Física congelada. Duración por defecto: `180` ticks (`3.0 s`). Regresa a `prePauseState`. |
| **GOAL** | `3` | `MatchPhase.GOAL` | Balón ha traspasado la línea de meta y se registra gol. | Celebración de gol con física de red y explosión de gol. Duración por defecto: `180` ticks (`3.0 s`). Transiciona a `GOAL_REPLAY`. |
| **GOAL_REPLAY** | `3.5` | `MatchPhase.GOAL_REPLAY` | Repetición instantánea del gol anotado. | Física en vivo congelada; reproduce el clip de replay. Duración por defecto: `240` ticks (`4.0 s`). Transiciona a `KICKOFF` (o `CELEBRATION` si ya hay ganador). |
| **CELEBRATION** | `4` | `MatchPhase.CELEBRATION` | Celebración de victoria al definir ganador (límite de goles, tiempo o Gol de Oro). | Duración por defecto: `300` ticks (`5.0 s`). Transiciona a `STATS`. |
| **STATS** | `5` | `MatchPhase.STATS` | Fin del partido y despliegue de estadísticas finales / MVP. | Física congelada. Emite `onMatchEnd` y permite reiniciar a `STOP`. |

* **Alias de compatibilidad en `MatchPhase`:** `STOPPED = 0`, `COUNTDOWN = 1`, `PAUSED = 2.1`, `GOAL_CELEBRATION = 3`, `VICTORY_CELEBRATION = 4`, `MATCH_ENDED = 5`.

### 2.2 Diagrama de Transición de Estados

```mermaid
stateDiagram-v2
    [*] --> STOP
    STOP --> PRE_MATCH_VS: startMatch(withIntro=true)
    STOP --> KICKOFF: startMatch(withIntro=false)
    PRE_MATCH_VS --> START_COUNTDOWN: 108 ticks (1.8s)
    START_COUNTDOWN --> KICKOFF: 180 ticks (3.0s)
    KICKOFF --> PLAYING: Primer toque / patada
    PLAYING --> PAUSE: Pausa del host
    KICKOFF --> PAUSE: Pausa del host
    PAUSE --> RESUME_COUNTDOWN: Reanudar
    RESUME_COUNTDOWN --> PLAYING: 180 ticks (si prePause=PLAYING)
    RESUME_COUNTDOWN --> KICKOFF: 180 ticks (si prePause=KICKOFF)
    PLAYING --> GOAL: Gol (sin definir partido)
    GOAL --> GOAL_REPLAY: 180 ticks (3.0s)
    GOAL_REPLAY --> KICKOFF: 240 ticks (4.0s)
    PLAYING --> CELEBRATION: Gol decisivo / Límite de goles / Tiempo con ventaja
    PLAYING --> STATS: Fin de tiempo en empate (sin Golden Goal)
    CELEBRATION --> STATS: 300 ticks (5.0s)
    STATS --> STOP: Reinicio a sala de espera
```

---

## 3. PARÁMETROS Y CONSTANTES FÍSICAS INVARIABLES

Toda unidad espacial se mide en **píxeles virtuales canónicos ($px$)** y el tiempo en **segundos ($s$)** (o ticks fijos a 60 Hz).

### 3.1 Paso Temporal Fijo (Fixed Timestep)
$$\Delta t = \frac{1}{60}\text{ s} \approx 0.016666667\text{ s} \quad (60\text{ Hz})$$
* **Regla Inquebrantable:** Queda terminantemente prohibido utilizar el `deltaTime` variable de `requestAnimationFrame` para la integración física. Toda actualización matemática responde al paso constante $\Delta t$.

### 3.2 Entidades Cinemáticas Base (`DEFAULT_GAMEPLAY_CONFIG`)

| Entidad | Radio ($r$) | Masa ($m$) | Fricción / Damping por tick ($\mu$) | Restitución / Rebote ($e$) | Velocidad / Notas |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Balón** | `10.0` px | `3.0` | `0.99` | `0.5` (`ballRestitution`) | Umbral power-shot en `Disc.ts`: `POWER_SHOT_SPEED_THRESHOLD = 950` px/s (y en `EngineInstance`: `>= baseKickCfg * 1.12`). |
| **Disco Jugador** | `15.0` px | `2.0` | `0.96` | `0.5` (cuerpo a cuerpo) | `playerMaxSpeed = 2.6` px/tick (~`156` px/s), escala `playerSpeed = 0.93`, Turbo `1.4`x, Dash `42.0` px. |
| **Postes de Arco** | `8` px (`9` px en `11v11`) | $\infty$ (estático) | N/A | `0.85` (`postBounciness`) | Estáticos; definidos por preset en `StadiumRegistry.ts`. |

### 3.3 Mecánica del Efecto Magnus Dirigido (`EngineInstance`)
A diferencia de un modelo pasivo de spin libre, la curvatura activa en producción está gobernada por `EngineInstance` (`packages/core/src/index.ts`):
* `PhysicsWorld` se instancia con `magnusCoefficient: 0` para que la fuerza lateral no se duplique fuera del controlador dirigido.
* Al patear el balón, `EngineInstance` asigna el control al pateador con:
  - `magnusControllerId = String(player.id)`
  - `magnusPressesRemaining = 2` (hasta 2 pulsaciones/cambios de dirección de curva por disparo)
  - `magnusTimer = 3.0` segundos de ventana activa
* Mientras `magnusEnabled !== false`, `magnusTimer > 0` y el pateador mantiene pulsado `magnusLeft` o `magnusRight`, `EngineInstance` calcula `kMagnus = magnusCurveStrength * 5.0` (con `DEFAULT_GAMEPLAY_CONFIG.magnusCurveStrength = 1.25`) y aplica la curvatura lateral mediante `ball.applyMagnusCurve(...)`.
* **Umbral de Power Shot:** `POWER_SHOT_SPEED_THRESHOLD = 950` (`packages/core/src/entities/Disc.ts`) define el umbral global de disparo potente; además, al ejecutar una patada en `EngineInstance`, `ball.isPowerShot` se activa cuando la velocidad resultante cumple `bSpeedAfterKick >= baseKickCfg * 1.12`.

### 3.4 Substepping y Continuous Collision Detection (CCD)
Para prevenir la tunelización del balón a velocidades altas:
1. `PhysicsWorld` soporta hasta `maxSubsteps: 10` sub-pasos por tick cuando el desplazamiento proyectado excede el radio seguro del balón.
2. En cada sub-paso se resuelven colisiones círculo-círculo y círculo-segmento (swept circle / raycast) contra postes, vallas y discos de jugadores (`ContinuousCollision.ts`).

### 3.5 Redes Elásticas de Portería (`GoalNet`)
La cortina trasera de cada portería (`packages/core/src/physics/GoalNet.ts`) es una cadena Verlet subamortiguada con 4 anclajes rígidos y buffers `Float32Array` prealocados (Zero-GC):
* `DEFAULT_NODE_COUNT = 15` partículas en la cortina trasera
* `DEFAULT_NODE_MASS = 0.4` (`invMass = 2.5`)
* `DEFAULT_K_SPRING = 0.14` (constante de resorte restaurador)
* `DEFAULT_DAMPING = 0.05` (amortiguamiento subamortiguado, $\zeta < 1$)
* Iteraciones de restricción Gauss-Seidel: `2` (elongación máxima `1.25`, anti-bucle `0.85`).

---

## 4. ESPECIFICACIÓN CANÓNICA DE ESTADIOS OFICIALES (`StadiumRegistry.ts`)

Todos los estadios tienen origen `(0, 0)` en el centro geométrico del campo. El estadio por defecto es **`DEFAULT_STADIUM_ID = 'mediano'`** (alias de `classic` / `STADIUM_CLASSIC`).

```
       (-W/2, -H/2) ---------------- (W/2, -H/2)
             |                             |
      [-Goal]|          (0,0)              |[+Goal]
             |                             |
       (-W/2,  H/2) ---------------- (W/2,  H/2)
```

| ID Canónico | Nombre | Ancho (`width`) | Alto (`height`) | Apertura Arco (`goalSize`) | Profundidad (`goalDepth`) | Radio Central (`kickOffRadius`) | Radio Postes (`postRadius`) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `individual` | Individual (1v1) | `800` | `380` | `162` | `35` | `70` | `8` |
| `small` | Pequeño (2v2) | `1000` | `460` | `176` | `35` | `75` | `8` |
| `classic` | Mediano (3v3 Clásico) | `1200` | `540` | `189` | `35` | `80` | `8` |
| `big` | Grande (4v4) | `1600` | `720` | `216` | `35` | `90` | `8` |
| `7v7` | Profesional (7v7) | `2100` | `940` | `245` | `40` | `105` | `8` |
| `11v11` | Mundialista (11v11) | `2700` | `1200` | `285` | `45` | `120` | `9` |
| `AF 3v3` | AF 3v3 Official | `840` | `400` | `176` | `35` | `75` | `8` |

* **Estadio por defecto:** `DEFAULT_STADIUM_ID = 'mediano'` (resuelve al preset `classic`, `1200×540`).
* **Física específica de `AF 3v3`:** Incluye overrides de `ballPhysics` (`radius: 5.8`, `bCoef: 0.412`, `invMass: 1.5`) y `playerPhysics` (`acceleration: 0.11`, `kickingAcceleration: 0.083`, `kickStrength: 4.545`, `bCoef: 0`).
* **Temas Visuales de Cancha:** En cliente, `packages/client/src/renderer/pitchDesigns.ts` escala 8 diseños cosméticos de cancha sobre cualquiera de los 7 estadios sin modificar geometría ni colisiones.

---

## 5. CATÁLOGO DE LOS 29 PARÁMETROS DE `GameplayConfig` (`GameConfig.ts`)

Configuración dinámica oficial exportada en `DEFAULT_GAMEPLAY_CONFIG` y acotada por `GAMEPLAY_CONFIG_LIMITS` (`packages/core/src/game/GameConfig.ts`):

| # | Clave (`GameplayConfig`) | Valor Default | Mínimo | Máximo | Unidad / Efecto Mecánico |
| :-: | :--- | :---: | :---: | :---: | :--- |
| **1** | `playerMaxSpeed` | `2.6` | `0.7` | `11.2` | `px/tick` — Velocidad terminal del jugador (`2.6` ≈ `156 px/s`). |
| **2** | `playerSpeed` | `0.93` | `0.25` | `4.0` | `x` — Multiplicador directo de velocidad máxima base. |
| **3** | `playerAcceleration` | `0.09` | `0.03` | `0.55` | Aceleración motriz base del jugador por tick. |
| **4** | `kickingAcceleration` | `0.09` | `0.02` | `0.55` | Aceleración al patear (sin penalización por defecto). |
| **5** | `kickStrength` | `3.5` | `0.9` | `18.2` | Escala de impulso cinemático de tiro (`~347 px/s` por defecto). |
| **6** | `kickMargin` | `4.0` | `0.0` | `15.0` | `px` — Margen extra de alcance para patear sobre contacto físico. |
| **7** | `playerRadius` | `15.0` | `8.0` | `30.0` | `px` — Radio físico de colisión y renderizado del jugador. |
| **8** | `ballRadius` | `10.0` | `3.0` | `16.0` | `px` — Radio geométrico del balón. |
| **9** | `ballRestitution` | `0.5` | `0.0` | `1.8` | Coeficiente de restitución elástica del balón (`bCoef`). |
| **10** | `boostMultiplier` | `1.4` | `1.1` | `4.0` | Multiplicador de velocidad y aceleración durante Turbo. |
| **11** | `turboStaminaDrain` | `15` | `5` | `100` | `%/s` — Consumo de estamina por segundo al mantener Turbo. |
| **12** | `dashDistance` | `42.0` | `3.75` | `112.5` | `px` — Desplazamiento continuo de Dash (~7 ticks). |
| **13** | `dashCooldown` | `1.25` | `0.0` | `5.0` | `s` — Tiempo mínimo de espera entre impulsos de Dash. |
| **14** | `dashStaminaCost` | `33` | `10` | `100` | `%` — Porcentaje de barra de estamina consumido por cada Dash. |
| **15** | `dashSlowdownDuration` | `2.0` | `0.0` | `4.0` | `s` — Duración de la penalización progresiva post-dash. |
| **16** | `dashSlowdownPercent` | `65` | `0` | `85` | `%` — Reducción inicial de velocidad máxima justo tras un Dash. |
| **17** | `staminaRechargeRate` | `30.0` | `5.0` | `100.0` | `%/s` — Tasa base de recuperación de estamina. |
| **18** | `staminaRechargeDelay` | `0.1` | `0.0` | `5.0` | `s` — Retardo antes de iniciar la recarga de estamina. |
| **19** | `staminaRegenMoving` | `true` | `false` | `true` | Booleano — Permite regenerar estamina mientras el jugador se mueve sin Turbo. |
| **20** | `staminaRegenMovingRate` | `25` | `0` | `200` | `%` — Porcentaje de tasa de recarga al moverse respecto al reposo. |
| **21** | `magnusCurveStrength` | `1.25` | `0.0` | `5.0` | Intensidad de curvatura lateral durante pulsación activa de Curva. |
| **22** | `ballMass` | `3.0` | `0.1` | `10.0` | Masa inercial del balón en choques y transferencias de momento. |
| **23** | `playerMass` | `2.0` | `0.1` | `10.0` | Masa inercial del jugador en colisiones cuerpo a cuerpo. |
| **24** | `playerFriction` | `0.96` | `0.8` | `0.999` | Factor de amortiguamiento/damping de jugadores por tick. |
| **25** | `ballFriction` | `0.99` | `0.8` | `0.999` | Factor de amortiguamiento/damping del balón por tick. |
| **26** | `turboEnabled` | `true` | `false` | `true` | Booleano — Habilita o deshabilita el sprint Turbo. |
| **27** | `dashEnabled` | `true` | `false` | `true` | Booleano — Habilita o deshabilita el impulso Dash. |
| **28** | `magnusEnabled` | `true` | `false` | `true` | Booleano — Habilita o deshabilita el efecto Magnus dirigido. |
| **29** | `dashesPerFullBar` | `3` | `1` | `6` | `dashes` — Cantidad de impulsos de Dash con el 100% de estamina. |

* **Capa de compatibilidad `PhysicsModifiers`:** `GameConfig.ts` mantiene `DEFAULT_PHYSICS_MODIFIERS` (19 campos derivados de `DEFAULT_GAMEPLAY_CONFIG` más parámetros de partido como `goalLimit = 3`, `matchTimeMinutes = 3.0`, `goldenGoalOvertime = true`, `goalCelebrationDuration = 3.0`) para compatibilidad con `EngineInstance` y `DedicatedHost`.

---

## 6. CONTROLES Y MAPEO DE INPUTS

### 6.1 Teclado y Ratón (Desktop)
* **Movimiento:** `WASD` o Flechas Direccionales ($\vec{d}_{\text{input}}$ normalizado a longitud $\le 1.0$).
* **Patear / Interacción Balón:** Barra Espaciadora o Clic Izquierdo del ratón.
* **Turbo / Sprint y Dash:** Teclas configurables (`Shift` / Clic Derecho / atajos personalizados).
* **Efecto Magnus Dirigido:** Pulsaciones de curva izquierda/derecha (`magnusLeft` / `magnusRight`) tras patear el balón.

### 6.2 Dispositivos Táctiles (Mobile / Capacitor Android)
* **Stick Virtual Izquierdo:** Joystick dinámico analógico flotante.
* **Botones de Acción Derechos:** Patada, Turbo, Dash y controles táctiles de curva con layout personalizable en el HUD Editor.
