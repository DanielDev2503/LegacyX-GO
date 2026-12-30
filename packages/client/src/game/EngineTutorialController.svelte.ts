import {
  EngineInstance,
  INPUT_FLAG_MAGNUS_LEFT,
  INPUT_FLAG_MAGNUS_RIGHT,
  INPUT_FLAG_DASH,
  INPUT_FLAG_KICK,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_TURBO,
  MatchPhase,
  Segment,
  type PlayerInput
} from '@legacyx/core';
import type { GameRenderer, TutorialWorldOverlay } from '../renderer/GameRenderer.js';
import { soundFX } from '../audio/SoundFX.js';
import {
  createEmptyCompletedStages,
  hasDismissedTutorialWelcome,
  markTutorialWelcomeDismissed,
  readPersistedTutorialProgress,
  resetTutorialWelcomeSessionFlag,
  writePersistedTutorialProgress
} from './tutorialProgressStorage.js';

export interface TutorialStageDef {
  index: number;
  id: 'move' | 'kick' | 'turbo' | 'dash' | 'magnus';
  shortLabel: string;
  title: string;
  objectiveLabel: string;
}

export const ENGINE_TUTORIAL_STAGES: readonly TutorialStageDef[] = [
  {
    index: 0,
    id: 'move',
    shortLabel: 'Mover',
    title: 'Control y Desplazamiento',
    objectiveLabel: 'Pasa por los 3 aros en orden'
  },
  {
    index: 1,
    id: 'kick',
    shortLabel: 'Patear',
    title: 'Disparo Directo',
    objectiveLabel: 'Anota pateando (no empujando)'
  },
  {
    index: 2,
    id: 'turbo',
    shortLabel: 'Turbo',
    title: 'Sprint y Estamina',
    objectiveLabel: 'Mantén Turbo y cruza antes que el bot'
  },
  {
    index: 3,
    id: 'dash',
    shortLabel: 'Dash',
    title: 'Regate con Impulso',
    objectiveLabel: 'Usa Dash para rebasar al bot defensor'
  },
  {
    index: 4,
    id: 'magnus',
    shortLabel: 'Magnus',
    title: 'Curva Magnus y Gol (1 Toque)',
    objectiveLabel: 'Rodea el muro con Curva + Patear en 1 solo toque'
  }
] as const;

const STAGE_0_RINGS: ReadonlyArray<{ x: number; y: number; radius: number }> = [
  { x: -175, y: -95, radius: 34 },
  { x: 75, y: 110, radius: 34 },
  { x: 240, y: -55, radius: 34 }
];

const BARRIER_X = 200;
const BARRIER_HALF_H = 82;

export {
  TUTORIAL_PROGRESS_STORAGE_KEY,
  TUTORIAL_WELCOME_DISMISSED_STORAGE_KEY,
  type PersistedTutorialProgress
} from './tutorialProgressStorage.js';

class EngineTutorialController {
  public active = $state<boolean>(false);
  public stageIndex = $state<number>(0);
  public completedStages = $state<boolean[]>(
    createEmptyCompletedStages(ENGINE_TUTORIAL_STAGES.length)
  );
  public isFinished = $state<boolean>(false);
  public completedAt = $state<string | null>(null);
  public retryFeedback = $state<string | null>(null);
  public stageSuccessBanner = $state<string | null>(null);

  private persistedFinished = false;
  private engine: EngineInstance | null = null;
  private renderer: GameRenderer | null = null;
  private localPlayerId = 1;
  private botId = 201;

  // Per-stage runtime tracking (anti-cheese)
  private checkpointIdx = 0;
  private kickedBall = false;
  private postActionTimer = 0;
  private turboStaminaUsed = 0;
  private dashActivated = false;
  private touchCount = 0;
  private prevTouchActive = false;
  private ticksSinceTouch = 99;
  private usedMagnusKick = false;
  private waitingAdvanceTimer = 0;
  private pendingAdvanceTo = -1;
  private feedbackTimer = 0;
  private pulseTime = 0;

  constructor() {
    this.hydrateFromStorage();
  }

  public get completedCount(): number {
    return this.completedStages.filter(Boolean).length;
  }

  public get hasSavedCompletion(): boolean {
    return (
      this.isFinished ||
      this.persistedFinished ||
      Boolean(this.completedAt) ||
      this.completedStages.every(Boolean)
    );
  }

  public hydrateFromStorage(): void {
    const saved = readPersistedTutorialProgress(ENGINE_TUTORIAL_STAGES.length);
    this.completedStages = saved.completedStages;
    this.completedAt = saved.completedAt;
    this.persistedFinished = saved.isFinished;
    this.isFinished = saved.isFinished;
  }

  private persistProgress(): void {
    const finished =
      this.isFinished || this.persistedFinished || this.completedStages.every(Boolean);
    if (finished) {
      this.persistedFinished = true;
      this.completedAt ??= new Date().toISOString();
    }
    writePersistedTutorialProgress({
      completedStages: [...this.completedStages],
      isFinished: finished,
      completedAt: this.completedAt
    });
  }

  public hasDismissedWelcomePrompt(): boolean {
    return hasDismissedTutorialWelcome();
  }

  public markWelcomePromptDismissed(): void {
    markTutorialWelcomeDismissed();
  }

  public shouldShowFirstVisitPrompt(): boolean {
    return !this.hasSavedCompletion && !this.hasDismissedWelcomePrompt();
  }

  public resetSessionStateForTests(): void {
    resetTutorialWelcomeSessionFlag();
    this.hydrateFromStorage();
  }

  public start(
    engine: EngineInstance,
    renderer: GameRenderer | null,
    localPlayerId: number = 1
  ): void {
    this.engine = engine;
    this.renderer = renderer;
    this.localPlayerId = localPlayerId;
    this.active = true;
    this.isFinished = false;
    this.retryFeedback = null;
    this.stageSuccessBanner = null;
    this.markWelcomePromptDismissed();
    this.loadStage(0);
  }

  public stop(): void {
    this.active = false;
    this.waitingAdvanceTimer = 0;
    this.pendingAdvanceTo = -1;
    this.retryFeedback = null;
    this.stageSuccessBanner = null;
    if (this.engine) {
      this.engine.clearTutorialSegments();
      this.removeTutorialBot();
    }
    if (this.renderer) {
      this.renderer.tutorialOverlay = null;
    }
    this.engine = null;
    this.renderer = null;
  }

  public setRenderer(renderer: GameRenderer | null): void {
    this.renderer = renderer;
    this.syncOverlay();
  }

  public repeatStage(): void {
    if (!this.engine) return;
    soundFX.playUIClick();
    this.isFinished = false;
    this.loadStage(this.stageIndex);
  }

  public skipStage(): void {
    if (!this.engine) return;
    soundFX.playUIClick();
    const next = [...this.completedStages];
    next[this.stageIndex] = true;
    this.completedStages = next;
    if (this.stageIndex < ENGINE_TUTORIAL_STAGES.length - 1) {
      this.persistProgress();
      this.loadStage(this.stageIndex + 1);
    } else {
      this.isFinished = true;
      this.persistProgress();
    }
  }

  public selectStage(index: number): void {
    if (!this.engine || index < 0 || index >= ENGINE_TUTORIAL_STAGES.length) return;
    soundFX.playUIClick();
    this.isFinished = false;
    this.loadStage(index);
  }

  public loadStage(index: number): void {
    const engine = this.engine;
    if (!engine) return;
    const safe = Math.max(0, Math.min(ENGINE_TUTORIAL_STAGES.length - 1, index));
    this.stageIndex = safe;
    this.checkpointIdx = 0;
    this.kickedBall = false;
    this.postActionTimer = 0;
    this.turboStaminaUsed = 0;
    this.dashActivated = false;
    this.touchCount = 0;
    this.prevTouchActive = false;
    this.ticksSinceTouch = 99;
    this.usedMagnusKick = false;
    this.waitingAdvanceTimer = 0;
    this.pendingAdvanceTo = -1;
    this.stageSuccessBanner = null;

    engine.clearTutorialSegments();
    this.removeTutorialBot();
    engine.isPracticeMode = true;
    engine.fsm.startMatch(false);
    engine.fsm.startPlaying();

    const p = engine.players.get(this.localPlayerId);
    if (p) {
      p.vel.set(0, 0);
      p.stamina = 100;
      engine.resetPlayerDashState(this.localPlayerId);
    }

    engine.ball.vel.set(0, 0);
    engine.ball.spin = 0;
    engine.ball.isCurving = false;

    if (safe === 0) {
      p?.pos.set(-340, 0);
      engine.ball.pos.set(-9999, -9999);
    } else if (safe === 1) {
      p?.pos.set(-240, 0);
      engine.ball.pos.set(-20, 0);
    } else if (safe === 2) {
      p?.pos.set(-340, -65);
      engine.ball.pos.set(-9999, -9999);
      const bot = engine.addPlayer(this.botId, 'blue');
      engine.playerNames.set(this.botId, 'Bot Turbo');
      bot.pos.set(-340, 65);
      bot.vel.set(0, 0);
      bot.stamina = 100;
    } else if (safe === 3) {
      p?.pos.set(-280, 0);
      engine.ball.pos.set(-9999, -9999);
      const bot = engine.addPlayer(this.botId, 'blue');
      engine.playerNames.set(this.botId, 'Bot Defensa');
      bot.pos.set(-10, 0);
      bot.vel.set(0, 0);
      bot.stamina = 100;
    } else {
      p?.pos.set(-230, -35);
      engine.ball.pos.set(10, 0);
      engine.setTutorialSegments([
        new Segment({
          id: 9001,
          x0: BARRIER_X,
          y0: -BARRIER_HALF_H,
          x1: BARRIER_X,
          y1: BARRIER_HALF_H,
          bounciness: 0.78,
          color: '#fb923c',
          visible: true
        })
      ]);
    }

    this.syncOverlay();
  }

  public isTutorialNpc(id: number): boolean {
    return this.active && id === this.botId;
  }

  private removeTutorialBot(): void {
    const engine = this.engine;
    if (!engine) return;
    if (engine.players.has(this.botId)) {
      engine.removePlayer(this.botId);
    }
    engine.playerNames.delete(this.botId);
    engine.botConfigs.delete(this.botId);
  }

  private triggerRetry(reason: string): void {
    this.retryFeedback = reason;
    this.feedbackTimer = 2.8;
    soundFX.playBounce();
    this.loadStage(this.stageIndex);
  }

  private markStageComplete(banner: string): void {
    if (this.waitingAdvanceTimer > 0 || this.isFinished) return;
    soundFX.playGoalWhistle();
    const next = [...this.completedStages];
    next[this.stageIndex] = true;
    this.completedStages = next;
    this.stageSuccessBanner = banner;
    this.retryFeedback = null;
    if (this.stageIndex < ENGINE_TUTORIAL_STAGES.length - 1) {
      this.persistProgress();
      this.pendingAdvanceTo = this.stageIndex + 1;
      this.waitingAdvanceTimer = 1.05;
    } else {
      this.persistedFinished = true;
      this.persistProgress();
      this.pendingAdvanceTo = -1;
      this.waitingAdvanceTimer = 0.85;
    }
  }

  public beforePhysicsTick(inputs: Map<number, PlayerInput>, localId: number): void {
    if (!this.active || !this.engine) return;
    this.localPlayerId = localId;
    const engine = this.engine;
    const localInput = inputs.get(localId);
    const mask = localInput?.inputMask ?? 0;

    // Ensure ball stays parked off-field during pure movement/turbo/dash stages
    if (this.stageIndex === 0 || this.stageIndex === 2 || this.stageIndex === 3) {
      engine.ball.pos.set(-9999, -9999);
      engine.ball.vel.set(0, 0);
    }

    // Track kick + Magnus curve intent on kick tick and during early flight
    const p = engine.players.get(localId);
    if (p && (mask & INPUT_FLAG_KICK) !== 0) {
      const distToBall = Math.hypot(engine.ball.pos.x - p.pos.x, engine.ball.pos.y - p.pos.y);
      const kickReach = p.radius + engine.ball.radius + engine.world.kickMargin + 12;
      if (distToBall <= kickReach) {
        if (this.stageIndex === 1) {
          this.kickedBall = true;
        } else if (this.stageIndex === 4) {
          const hasCurve =
            (mask & INPUT_FLAG_MAGNUS_LEFT) !== 0 || (mask & INPUT_FLAG_MAGNUS_RIGHT) !== 0;
          if (hasCurve) {
            this.usedMagnusKick = true;
          }
        }
      }
    }

    if (
      this.stageIndex === 4 &&
      this.touchCount >= 1 &&
      ((mask & INPUT_FLAG_MAGNUS_LEFT) !== 0 || (mask & INPUT_FLAG_MAGNUS_RIGHT) !== 0)
    ) {
      this.usedMagnusKick = true;
    }

    if (this.stageIndex === 2 && (mask & INPUT_FLAG_TURBO) !== 0 && p && p.stamina > 1) {
      const spd = Math.hypot(p.vel.x, p.vel.y);
      if (spd > 60) {
        this.turboStaminaUsed += 0.25;
      }
    }

    // Drive tutorial bots deterministically without running regular match BotAI
    if (this.stageIndex === 2 && engine.players.has(this.botId)) {
      // Base speed sprint toward finish gate (faster than walking without turbo, slower than Turbo)
      inputs.set(this.botId, { inputMask: INPUT_FLAG_RIGHT });
    } else if (this.stageIndex === 3 && engine.players.has(this.botId)) {
      const bot = engine.players.get(this.botId)!;
      if (p) {
        // Track player Y firmly along the midline so casual walk-past attempts are blocked without Dash
        const dy = p.pos.y - bot.pos.y;
        bot.vel.y = Math.max(-135, Math.min(135, dy * 3.2));
        bot.vel.x = (-10 - bot.pos.x) * 2.5;
      }
      inputs.set(this.botId, { inputMask: 0 });
    }
  }

  public afterPhysicsTick(dtSec: number = 1 / 60): void {
    if (!this.active || !this.engine) return;
    const engine = this.engine;
    this.pulseTime += dtSec;

    if (this.feedbackTimer > 0) {
      this.feedbackTimer -= dtSec;
      if (this.feedbackTimer <= 0) {
        this.retryFeedback = null;
      }
    }

    if (this.waitingAdvanceTimer > 0) {
      this.waitingAdvanceTimer -= dtSec;
      if (this.waitingAdvanceTimer <= 0) {
        if (this.pendingAdvanceTo >= 0) {
          this.loadStage(this.pendingAdvanceTo);
        } else {
          this.isFinished = true;
          this.persistProgress();
          this.syncOverlay();
        }
      } else {
        this.syncOverlay();
      }
      return;
    }

    const p = engine.players.get(this.localPlayerId);
    if (!p) return;

    // Force immediate replay-free evaluation in stages 1 & 4 if GOAL FSM triggers
    const scoredRightGoal =
      engine.fsm.state === MatchPhase.GOAL ||
      engine.fsm.state === MatchPhase.GOAL_REPLAY ||
      (engine.ball.pos.x >= engine.stadium.halfWidth - 2 &&
        Math.abs(engine.ball.pos.y) <= engine.stadium.goalHalfHeight);

    if (this.stageIndex === 0) {
      const target = STAGE_0_RINGS[this.checkpointIdx]!;
      if (Math.hypot(p.pos.x - target.x, p.pos.y - target.y) <= target.radius + p.radius * 0.45) {
        soundFX.playUIClick();
        if (this.checkpointIdx < STAGE_0_RINGS.length - 1) {
          this.checkpointIdx++;
        } else {
          this.markStageComplete('¡Control dominado!');
        }
      }
    } else if (this.stageIndex === 1) {
      if (this.kickedBall) {
        this.postActionTimer += dtSec;
      }
      if (scoredRightGoal) {
        if (this.kickedBall || engine.lastGoalDetails?.wasKicked) {
          this.markStageComplete('¡Disparo al arco!');
        } else {
          this.triggerRetry('Debes usar el botón Patear para disparar (no empujes el balón).');
        }
      } else if (this.kickedBall && this.postActionTimer >= 2.5) {
        this.triggerRetry('El tiro no entró a la portería. Inténtalo de nuevo.');
      } else if (
        engine.ball.pos.x > engine.stadium.halfWidth - 18 &&
        Math.abs(engine.ball.pos.y) > engine.stadium.goalHalfHeight
      ) {
        this.triggerRetry('El balón se fue desviado. Apunta entre los postes.');
      }
    } else if (this.stageIndex === 2) {
      const bot = engine.players.get(this.botId);
      const botCrossed = bot ? bot.pos.x >= 260 : false;
      const playerCrossed = p.pos.x >= 260 && Math.abs(p.pos.y) <= 135;

      if (botCrossed && !playerCrossed) {
        this.triggerRetry('El bot cruzó primero: mantén Turbo presionado para superarlo.');
      } else if (playerCrossed) {
        if (this.turboStaminaUsed >= 6) {
          this.markStageComplete('¡Turbo dominado!');
        } else {
          this.triggerRetry('Debes mantener Turbo activo durante la carrera.');
        }
      }
    } else if (this.stageIndex === 3) {
      if (engine.isPlayerDashing(this.localPlayerId)) {
        this.dashActivated = true;
      }
      if (p.pos.x >= 240 && Math.abs(p.pos.y) <= 135) {
        if (this.dashActivated) {
          this.markStageComplete('¡Regate con Dash!');
        } else {
          this.triggerRetry('Debes activar Dash para desbordar al defensor.');
        }
      }
    } else if (this.stageIndex === 4) {
      const dist = Math.hypot(engine.ball.pos.x - p.pos.x, engine.ball.pos.y - p.pos.y);
      const inTouch = dist <= p.radius + engine.ball.radius + 3.5;
      if (inTouch && !this.prevTouchActive && this.ticksSinceTouch > 4) {
        this.touchCount++;
        this.ticksSinceTouch = 0;
        if (Math.abs(engine.ball.spin) > 0.01) {
          this.usedMagnusKick = true;
        }
      } else {
        this.ticksSinceTouch++;
      }
      this.prevTouchActive = inTouch;

      if (this.touchCount > 1) {
        this.triggerRetry(
          'Solo 1 toque permitido: apunta y dispara con Curva Magnus en un solo remate.'
        );
        return;
      }

      if (this.touchCount >= 1) {
        this.postActionTimer += dtSec;
        if (Math.abs(engine.ball.spin) > 0.01) {
          this.usedMagnusKick = true;
        }
      }

      if (scoredRightGoal) {
        if (
          this.usedMagnusKick ||
          Math.abs(engine.ball.spin) > 0.01 ||
          engine.lastGoalDetails?.isCurve
        ) {
          this.markStageComplete('¡Curva Magnus perfecta!');
        } else {
          this.triggerRetry('Debes aplicar Curva (izq/der) al disparar para doblar el tiro.');
        }
      } else if (this.touchCount >= 1 && !this.usedMagnusKick && this.postActionTimer >= 1.1) {
        this.triggerRetry('Mantén Curva izquierda o derecha para aplicar efecto Magnus.');
      } else if (this.touchCount >= 1 && this.postActionTimer >= 2.8) {
        this.triggerRetry('El balón no entró tras rodear el muro. Intenta de nuevo.');
      } else if (
        this.touchCount >= 1 &&
        engine.ball.pos.x > BARRIER_X - 20 &&
        engine.ball.pos.x < BARRIER_X + 20 &&
        Math.abs(engine.ball.pos.y) <= BARRIER_HALF_H + 6 &&
        engine.ball.vel.x < -15
      ) {
        this.triggerRetry('El balón chocó con el muro. Usa Curva Magnus para rodearlo.');
      }
    }

    this.syncOverlay();
  }

  private syncOverlay(): void {
    if (!this.renderer || !this.active) return;

    const overlay: TutorialWorldOverlay = {
      pulseTime: this.pulseTime,
      highlightRightGoal: this.stageIndex === 1 || this.stageIndex === 4
    };

    if (this.stageIndex === 0) {
      overlay.rings = STAGE_0_RINGS.map((cp, idx) => ({
        x: cp.x,
        y: cp.y,
        radius: cp.radius,
        label: String(idx + 1),
        state: idx < this.checkpointIdx ? 'done' : idx === this.checkpointIdx ? 'active' : 'pending'
      }));
    } else if (this.stageIndex === 2) {
      overlay.gate = { x: 260, y: -135, w: 68, h: 270, label: 'META' };
    } else if (this.stageIndex === 3) {
      overlay.gate = { x: 240, y: -135, w: 68, h: 270, label: 'META' };
    } else if (this.stageIndex === 4) {
      overlay.barriers = [
        { x1: BARRIER_X, y1: -BARRIER_HALF_H, x2: BARRIER_X, y2: BARRIER_HALF_H }
      ];
      overlay.curveArrow = { x1: 15, y1: 0, cx: 195, cy: -145, x2: 590, y2: 0 };
    }

    this.renderer.tutorialOverlay = overlay;
  }
}

export const engineTutorialController = new EngineTutorialController();
