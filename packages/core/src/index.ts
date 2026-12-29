import { Vec2 } from './math/Vec2.js';
import {
  clamp,
  lerp,
  closestPointOnSegment,
  quantizeCoord,
  dequantizeCoord,
  normalizeAngle
} from './math/MathUtils.js';
import {
  Disc,
  DiscOptions,
  COLLISION_GROUP_BALL,
  COLLISION_GROUP_RED,
  COLLISION_GROUP_BLUE,
  COLLISION_GROUP_WALL,
  COLLISION_GROUP_RED_GOAL,
  COLLISION_GROUP_BLUE_GOAL,
  COLLISION_GROUP_ALL,
  POWER_SHOT_SPEED_THRESHOLD,
  copyDiscPrimitives
} from './entities/Disc.js';
import { Segment, SegmentOptions } from './entities/Segment.js';
import { Plane, PlaneOptions } from './entities/Plane.js';
import { PhysicsWorld, PhysicsWorldConfig } from './physics/PhysicsWorld.js';
import {
  resolveDiscDiscCollision,
  resolveDiscSegmentCollision,
  resolveGoalAndPitchBoundaries,
  resolvePredictivePlayerCollision,
  resolvePredictiveBallCollision,
  applyPredictiveRenderSeparation,
  clampDiscToGoalAwareBounds,
  sweptCircleCircle,
  CollisionEvent,
  KickoffPhysicsContext,
  StadiumBoundariesConfig
} from './physics/ContinuousCollision.js';
import {
  stepPlayerKinematics,
  type KinematicsConfig,
  type PlayerKinematicsInput,
  type PlayerKinematicsState,
  type StepKinematicsOptions
} from './physics/PlayerKinematics.js';
import {
  computeBotInput,
  type BotConfig,
  type BotDifficulty,
  type BotWorldPlayer,
  type BotDecisionContext
} from './game/BotAI.js';
import { PhysicsTicker } from './physics/PhysicsTicker.js';
import { GoalNet, GoalNetOptions, NetBall } from './physics/GoalNet.js';
import {
  Stadium,
  StadiumOptions,
  GoalDefinition,
  StadiumBallPhysics,
  StadiumPlayerPhysics
} from './stadiums/Stadium.js';
import {
  StadiumId,
  StadiumPreset,
  StadiumRegistryMap,
  STADIUM_PRESETS,
  StadiumRegistry,
  DEFAULT_STADIUM_ID,
  createStadium
} from './stadiums/StadiumRegistry.js';
import {
  GameFSM,
  MatchPhase,
  MatchState,
  isFrozenMatchPhase,
  isPausedOrStoppedPhase
} from './fsm/GameFSM.js';
import {
  GameFSM as GameMatchFSM,
  MatchPhase as GameMatchPhase,
  MatchState as GameMatchState,
  toMatchPhase
} from './game/GameFSM.js';
import {
  Player,
  PlayerData,
  TeamType,
  getDashStaminaCost,
  DASH_STAMINA_COST,
  DASH_TICKS,
  DEFAULT_DASH_DISTANCE,
  INPUT_UP,
  INPUT_DOWN,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_KICK,
  INPUT_TURBO,
  INPUT_DASH,
  INPUT_MAGNUS_LEFT,
  INPUT_MAGNUS_RIGHT,
  INPUT_TYPING,
  INPUT_MOUSE_AIM
} from './game/Player.js';
import {
  GameSnapshot,
  DiscSnapshot,
  TouchHistoryEntry,
  PlayerMatchStats,
  GoalInfo,
  KickoffState,
  MatchConfig
} from './game/GameState.js';
import {
  GameEngine,
  SHOT_ON_GOAL_COOLDOWN_TICKS,
  COMPLETED_PASS_COOLDOWN_TICKS,
  MIN_PASS_DISTANCE_PX,
  SAVE_COOLDOWN_TICKS,
  MIN_SHOT_SPEED_PX_SEC,
  MIN_PASS_SPEED_PX_SEC,
  SHOT_STALE_TICKS,
  MIN_SAVE_SHOT_FLIGHT_PX,
  MIN_SAVE_BALL_SPEED_PX_SEC,
  ASSIST_WINDOW_TICKS,
  isBallOnGoalCorridor
} from './game/GameEngine.js';
import {
  BinaryProtocol,
  PlayerInput,
  CompactDiscState,
  GameStateSnapshot,
  EventType,
  SoundEvent,
  OP_INPUT,
  OP_INPUT_BUNDLE,
  OP_SNAPSHOT,
  OP_CHAT,
  OP_EVENT,
  OP_PING,
  OP_PONG,
  OP_KEEPALIVE,
  SOUND_KICK,
  SOUND_POST_HIT,
  SOUND_GOAL,
  SOUND_MASK_BITS,
  SNAPSHOT_FLAG_KICKOFF_ACTIVE,
  SNAPSHOT_FLAG_GOLDEN_GOAL,
  SNAPSHOT_FLAG_NEUTRAL_KICKOFF,
  SNAPSHOT_FLAG_KICKOFF_BLUE,
  INPUT_FLAG_UP,
  INPUT_FLAG_DOWN,
  INPUT_FLAG_LEFT,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_KICK,
  INPUT_FLAG_TURBO,
  INPUT_FLAG_DASH,
  INPUT_FLAG_MAGNUS_LEFT,
  INPUT_FLAG_MAGNUS_RIGHT,
  INPUT_FLAG_TYPING,
  INPUT_FLAG_MOUSE_AIM,
  INPUT_FLAG_MOUSE_ACTIVE,
  AIM_ANGLE_BYTE_NONE,
  encodeAimAngleByte,
  decodeAimAngleByte
} from './protocol/BinaryProtocol.js';
import { InputPacket, InputData } from './protocol/InputPacket.js';
import { SnapshotPacket, ActiveRadiusConfig } from './protocol/SnapshotPacket.js';
import {
  ScoreEventCategory,
  GoalExplosionPhysicsType,
  PlayerCosmeticLoadout
} from './protocol/ControlMessages.js';
import {
  DEFAULT_GOAL_EXPLOSION_DURATION_TICKS,
  GoalExplosionState,
  createInitialGoalExplosionState,
  resetGoalExplosionState,
  triggerGoalExplosionState,
  stepGoalExplosionImpulse
} from './physics/GoalExplosionPhysics.js';
import {
  PhysicsModifiers,
  DEFAULT_PHYSICS_MODIFIERS,
  GameConfig,
  DEFAULT_GAME_CONFIG,
  GameplayConfig,
  DEFAULT_GAMEPLAY_CONFIG,
  GAMEPLAY_CONFIG_LIMITS,
  GAMEPLAY_PRESETS,
  ConfigLimits,
  GameplayPreset,
  GameplayPresetId,
  sanitizeGameplayConfig,
  defaultStadium,
  PlayerPosition,
  PLAYER_POSITIONS
} from './game/GameConfig.js';

export * from './protocol/DomainDtos.js';
export * from './protocol/Signaling.js';
export type * from './protocol/HttpApi.js';
export type * from './protocol/ControlMessages.js';
export {
  JitterBuffer,
  hermite,
  type BufferedSnapshot,
  type AnySnapshot,
  type InterpolationMode
} from './protocol/JitterBuffer.js';

export const CORE_TICK_RATE = 60;
export const CORE_DT = 1 / 60;

export function createClassicStadium(): Stadium {
  return createStadium('classic');
}

export function pingCore(): string {
  return 'LegacyX Core Engine ready (60 Hz tick-rate)';
}

export type GameEvent =
  | 'goal'
  | 'goal_replay_explosion'
  | 'kick'
  | 'post_hit'
  | 'wall_hit'
  | 'countdown_tick'
  | 'whistle'
  | 'victory_celebration'
  | 'state_change'
  | 'match_end'
  | 'score_event';

export interface ScoreEventEmitPayload {
  playerId: string;
  playerName: string;
  team: 'red' | 'blue' | 'spec';
  text: string;
  points: number;
  x: number;
  y: number;
  color?: string;
  category: ScoreEventCategory;
}

export interface TouchPlayerRecord {
  id: number;
  name: string;
  team: 'red' | 'blue';
  tick: number;
  wasCurve?: boolean;
  wasPower?: boolean;
}

export interface GoalBannerDetails {
  scoringTeam: 'red' | 'blue';
  scorerName: string;
  assisterName: string | null;
  isOwnGoal: boolean;
  speedKmh: number;
  isPower: boolean;
  isCurve: boolean;
  goalX?: number;
  goalY?: number;
  goalExplosionId?: string;
  goalExplosionPhysics?: GoalExplosionPhysicsType;
  wasKicked?: boolean;
}

interface EngineDashState {
  ticksRemaining: number;
  cooldownTimer: number;
  slowdownTimer: number;
  dirX: number;
  dirY: number;
  prevDashDown: boolean;
  staminaIdleTimer: number;
  staminaRegenUnlocked: boolean;
  kickConsumed: boolean;
  lastShotTick: number;
  lastPassTick: number;
  lastTouchTick: number;
  lastSaveTick: number;
  lastProcessedInputSeq: number;
  activeInputMask: number;
  activeAimAngleByte: number;
}

export class EngineInstance {
  public world: PhysicsWorld;
  public fsm: GameFSM;
  public stadium: Stadium;
  public ball: Disc;
  public players: Map<number, Disc> = new Map();
  public playerTeams: Map<number, 'red' | 'blue' | 'spec'> = new Map();
  public playerNames: Map<number, string> = new Map();
  public playerPositions: Map<number, PlayerPosition> = new Map();
  public botConfigs: Map<number, BotConfig> = new Map();
  public playerLoadouts: Map<number, PlayerCosmeticLoadout> = new Map();
  public goalExplosion: GoalExplosionState = createInitialGoalExplosionState();
  public matchStats: Map<number, PlayerMatchStats> = new Map();
  private playerRuntime: Map<number, EngineDashState> = new Map();
  private readonly seenPlayerIds: Set<number> = new Set();
  private readonly stalePlayerIds: number[] = [];
  private touchHistory: Array<{
    playerId: number;
    team: 'red' | 'blue';
    tick: number;
    isKick: boolean;
    ballX: number;
    ballY: number;
    wasCurve: boolean;
    wasPower: boolean;
  }> = [];
  private pendingShot: {
    shooterId: number;
    shooterTeam: 'red' | 'blue';
    tick: number;
    originX: number;
    originY: number;
  } | null = null;
  private lastPassPair: { pairKey: string; count: number } | null = null;
  private preNetCrossingSpeed: number = 0;
  private preNetIsPower: boolean = false;
  private preNetIsCurve: boolean = false;
  public lastTouchPlayer: TouchPlayerRecord | null = null;
  public previousTouchPlayer: TouchPlayerRecord | null = null;
  public lastGoalDetails: GoalBannerDetails | null = null;
  public lastGoalScorerId: number | null = null;
  private preGoalRingBuffer: GameStateSnapshot[] = [];
  private goalReplayClip: GameStateSnapshot[] = [];
  private goalReplayCursor: number = 0;
  private goalReplayPostTicksRemaining: number = 0;
  private goalReplayGoalFrameIndex: number = -1;
  private goalReplayExplosionMeta: {
    goalX: number;
    goalY: number;
    goalExplosionId: string;
    goalExplosionPhysics: GoalExplosionPhysicsType;
    scorerId: number | null;
    isOwnGoal: boolean;
  } | null = null;
  private tutorialSegments: Segment[] = [];
  private replayPrevBallX: number | null = null;
  private replayPrevBallY: number | null = null;
  private replayNetBall: NetBall = {
    pos: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    radius: DEFAULT_GAMEPLAY_CONFIG.ballRadius
  };
  private frozenVictoryStats: PlayerMatchStats[] | null = null;
  private frozenVictoryMvp: PlayerMatchStats | null = null;
  private lastWallSoundTick: number = -10;
  public modifiers: PhysicsModifiers;
  public currentTick: number = 0;
  public soundMask: number = 0;
  public kickoffPossessingTeam: 'red' | 'blue' = 'red';
  public isNeutralKickoff: boolean = true;
  public isPracticeMode: boolean = false;
  private silentStepActive: boolean = false;

  private eventListeners: Map<string, Array<(payload: any) => void>> = new Map();

  constructor(stadiumIdOrStadium?: string | Stadium, config?: Partial<GameConfig>) {
    this.modifiers = { ...DEFAULT_PHYSICS_MODIFIERS, ...(config?.modifiers ?? {}) };
    if (typeof stadiumIdOrStadium === 'object' && stadiumIdOrStadium !== null) {
      this.stadium = stadiumIdOrStadium;
    } else {
      const selectedStadium = stadiumIdOrStadium ?? config?.stadiumId ?? DEFAULT_STADIUM_ID;
      this.stadium = createStadium(selectedStadium);
    }

    this.world = new PhysicsWorld({
      fixedDt: CORE_DT,
      maxSubsteps: 10,
      kickMargin: (this.modifiers as any).kickMargin ?? 4.0,
      magnusCoefficient: 0
    });

    this.fsm = new GameFSM({
      goalCelebrationTicks: Math.round(this.modifiers.goalCelebrationDuration * 60),
      matchTimeMinutes: this.modifiers.matchTimeMinutes,
      scoreLimit: this.modifiers.goalLimit,
      goldenGoal: this.modifiers.goldenGoalOvertime
    });

    this.ball = new Disc({
      id: 0,
      x: 0,
      y: 0,
      radius: this.modifiers.ballRadius,
      mass: this.modifiers.ballMass,
      damping:
        (this.modifiers as any).ballFriction ??
        this.modifiers.pitchFriction ??
        DEFAULT_GAMEPLAY_CONFIG.ballFriction,
      bounciness:
        (this.modifiers as any).ballRestitution ?? DEFAULT_GAMEPLAY_CONFIG.ballRestitution,
      cGroup: COLLISION_GROUP_BALL,
      cMask: COLLISION_GROUP_ALL,
      isBall: true,
      color: '#ffffff'
    });

    this.world.addDisc(this.ball);
    this.world.loadStadium(this.stadium);
    this.world.onSubstep = () => {
      this.enforceEngineKickoffBarriers();
    };

    this.world.onCollision = (e) => {
      const isCompetitivePhase =
        this.fsm.state === MatchPhase.PLAYING || this.fsm.state === MatchPhase.KICKOFF;
      if (e.type === 'disc-disc') {
        if (e.discA.isBall || e.discB?.isBall) {
          const other = e.discA.isBall ? e.discB : e.discA;
          if (other && other.id !== this.ball.lastKickerDiscId) {
            this.ball.resetCurve();
          }
          if (other?.isPost) {
            if (!this.silentStepActive) {
              this.pendingShot = null;
              this.soundMask |= SOUND_POST_HIT;
              this.emit('post_hit', { ball: this.ball, post: other });
            }
          } else if (other && !other.isBall) {
            if (this.fsm.state === MatchPhase.KICKOFF) {
              if (this.silentStepActive) {
                this.fsm.currentState = MatchPhase.PLAYING;
              } else {
                this.fsm.startPlaying();
              }
            }
            if (!this.silentStepActive && isCompetitivePhase) {
              this.recordTouch(other.id, false, e.preBallVx, e.preBallVy);
            }
          }
        }
      } else if (e.type === 'disc-segment' && e.discA.isBall) {
        this.ball.resetCurve();
        if (!this.silentStepActive) {
          this.pendingShot = null;
          const bSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.y);
          if (bSpeed > 25 && this.currentTick - this.lastWallSoundTick >= 4) {
            this.lastWallSoundTick = this.currentTick;
            this.emit('wall_hit', { ball: this.ball, speed: bSpeed });
          }
        }
      }
    };

    this.fsm.onGoalScored = (team, redScore, blueScore) => {
      this.soundMask |= SOUND_GOAL;
      const details = this.lastGoalDetails;
      this.emit('goal', {
        scoringTeam: team,
        redScore,
        blueScore,
        scorerPlayerId: this.lastGoalScorerId,
        scorerName: details?.scorerName ?? (team === 'red' ? 'Equipo Rojo' : 'Equipo Azul'),
        assisterName: details?.assisterName ?? null,
        isOwnGoal: details?.isOwnGoal ?? false,
        speedKmh: details?.speedKmh ?? 1,
        isPower: details?.isPower ?? false,
        isCurve: details?.isCurve ?? false,
        goalX: details?.goalX ?? this.ball.pos.x,
        goalY: details?.goalY ?? this.ball.pos.y,
        goalExplosionId: details?.goalExplosionId ?? 'explosion_cyber_wave',
        goalExplosionPhysics: details?.goalExplosionPhysics ?? 'radial_push'
      });
    };

    this.fsm.onVictoryCelebrationStart = (winner, redScore, blueScore) => {
      this.frozenVictoryStats = this.getMatchStats().map((s) => ({ ...s }));
      const mvp = this.getMVP();
      this.frozenVictoryMvp = mvp ? { ...mvp } : null;
      this.emit('victory_celebration', {
        winner,
        redScore,
        blueScore,
        stats: this.frozenVictoryStats,
        mvp: this.frozenVictoryMvp,
        lastGoal: this.lastGoalDetails
      });
    };

    this.fsm.onCountdownTick = (count, isResume) => {
      this.emit('countdown_tick', { count, isResume });
      if (count === 0) {
        this.emit('whistle', { kind: isResume ? 'resume' : 'kickoff' });
      }
    };

    this.fsm.onStateChange = (newState, prevState) => {
      if (newState === MatchPhase.GOAL_REPLAY) {
        this.goalReplayCursor = 0;
        this.replayPrevBallX = null;
        this.replayPrevBallY = null;
        this.world.resetNets(false);
        if (this.goalReplayClip.length > 0) {
          this.applyReplayFrame(this.goalReplayClip[0]!, true);
        }
      } else if (
        newState === MatchPhase.KICKOFF &&
        (prevState === MatchPhase.GOAL || prevState === MatchPhase.GOAL_REPLAY)
      ) {
        this.resetPositions();
      }
      this.emit('state_change', { newState, prevState });
      if (newState === MatchPhase.KICKOFF) {
        this.reconcileKickoffPossession();
      }
    };

    this.fsm.onMatchEnd = (winner) => {
      this.emit('match_end', {
        winner,
        stats: this.frozenVictoryStats ?? this.getMatchStats(),
        mvp: this.frozenVictoryMvp ?? this.getMVP()
      });
    };
  }

  public on<E extends GameEvent>(event: E, callback: (payload: any) => void): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event)!.push(callback);
  }

  private emit(event: string, payload: any): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      for (let i = 0; i < listeners.length; i++) {
        listeners[i](payload);
      }
    }
  }

  private emitScoreEvent(payload: ScoreEventEmitPayload): void {
    this.emit('score_event', payload);
  }

  private emitPlayerScoreEvent(
    id: number,
    text: string,
    points: number,
    x: number,
    y: number,
    color: string,
    category: ScoreEventCategory
  ): void {
    const playerName = this.playerNames.get(id) || `Jugador ${id}`;
    const team = this.playerTeams.get(id) ?? 'spec';
    this.emitScoreEvent({
      playerId: String(id),
      playerName,
      team,
      text,
      points,
      x,
      y,
      color,
      category
    });
  }

  private enforceKickoffBarrierForPlayer(id: number, player: Disc): void {
    const team = this.playerTeams.get(id);
    if (team !== 'red' && team !== 'blue') return;
    const centerR = this.stadium.centerRadius ?? 80;

    if (this.isNeutralKickoff) {
      this.world.enforceMidfieldBarrier(player, team);
      return;
    }

    if (team === this.kickoffPossessingTeam) {
      this.world.enforceKickoffPossessionBarrier(player, team, centerR);
      return;
    }

    const r = player.radius;
    if (team === 'red') {
      if (player.pos.x > -r) {
        player.pos.x = -r;
        if (player.vel.x > 0) player.vel.x = 0;
      }
    } else {
      if (player.pos.x < r) {
        player.pos.x = r;
        if (player.vel.x < 0) player.vel.x = 0;
      }
    }

    const limitR = centerR + r;
    const px = player.pos.x;
    const py = player.pos.y;
    const distSq = px * px + py * py;
    if (distSq < limitR * limitR) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-6) {
        const nx = px / dist;
        const ny = py / dist;
        player.pos.x = nx * limitR;
        player.pos.y = ny * limitR;
        const vDotN = player.vel.x * nx + player.vel.y * ny;
        if (vDotN < 0) {
          player.vel.x -= vDotN * nx;
          player.vel.y -= vDotN * ny;
        }
      } else {
        const dirX = team === 'red' ? -1 : 1;
        player.pos.x = dirX * limitR;
        player.pos.y = 0;
      }
      if (team === 'red' && player.pos.x > -r) {
        player.pos.x = -r;
        if (player.vel.x > 0) player.vel.x = 0;
      } else if (team === 'blue' && player.pos.x < r) {
        player.pos.x = r;
        if (player.vel.x < 0) player.vel.x = 0;
      }
    }
  }

  private readonly scratchKickoffContext = {
    active: true,
    possessingTeam: 'red' as 'red' | 'blue' | null,
    centerRadius: 80
  };
  private readonly scratchKinematicsState: PlayerKinematicsState = {
    pos: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    radius: 15,
    stamina: 100,
    staminaIdleTimer: 0,
    staminaRegenUnlocked: false,
    isDashing: false,
    dashTicksRemaining: 0,
    dashCooldownTimer: 0,
    dashSlowdownTimer: 0,
    dashDirX: 0,
    dashDirY: 0,
    isTurbo: false,
    kicking: false,
    prevDashState: false,
    team: 'spec'
  };
  private readonly scratchKinematicsInput = {
    inputMask: 0,
    aimAngle: null as number | null | undefined,
    aimThrottle: 0 as number | undefined
  };
  private static readonly SKIP_SUBSTEPS_OPTIONS = { skipSubsteps: true };
  private static readonly SKIP_SUBSTEPS_EXPLOSION_OPTIONS = {
    skipSubsteps: true,
    suppressSpeedClamp: true
  };

  private enforceEngineKickoffBarriers(): void {
    if (this.fsm.state !== MatchPhase.KICKOFF || this.shouldBypassKickoffBarriers()) {
      this.world.kickoffContext = null;
      return;
    }
    if (this.isNeutralKickoff) {
      this.world.kickoffContext = null;
    } else {
      this.scratchKickoffContext.active = true;
      this.scratchKickoffContext.possessingTeam = this.kickoffPossessingTeam;
      this.scratchKickoffContext.centerRadius = this.stadium.centerRadius ?? 80;
      this.world.kickoffContext = this.scratchKickoffContext;
    }
    for (const [id, player] of this.players.entries()) {
      this.enforceKickoffBarrierForPlayer(id, player);
    }
  }

  public canAwardMatchPoints(): boolean {
    return this.fsm.state === MatchPhase.PLAYING;
  }

  public getPlayerRuntime(id: number): Readonly<EngineDashState> | undefined {
    return this.playerRuntime.get(id);
  }

  private getRuntime(id: number): EngineDashState {
    let rt = this.playerRuntime.get(id);
    if (!rt) {
      rt = {
        ticksRemaining: 0,
        cooldownTimer: 0,
        slowdownTimer: 0,
        dirX: 0,
        dirY: 0,
        prevDashDown: false,
        staminaIdleTimer: 0,
        staminaRegenUnlocked: false,
        kickConsumed: false,
        lastShotTick: -9999,
        lastPassTick: -9999,
        lastTouchTick: -9999,
        lastSaveTick: -9999,
        lastProcessedInputSeq: 0,
        activeInputMask: 0,
        activeAimAngleByte: AIM_ANGLE_BYTE_NONE
      };
      this.playerRuntime.set(id, rt);
    }
    return rt;
  }

  public setTimeLimit(seconds: number): void {
    const cleanSeconds = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
    this.modifiers.matchTimeMinutes = cleanSeconds / 60;
    this.fsm.matchTimeLimitTicks = cleanSeconds * 60;
    if (cleanSeconds === 0) {
      this.fsm.isOvertime = false;
    }
  }

  public setScoreLimit(goals: number): void {
    const cleanGoals = Math.max(0, Math.round(Number.isFinite(goals) ? goals : 0));
    this.modifiers.goalLimit = cleanGoals;
    this.fsm.scoreLimit = cleanGoals;
  }

  public getTeamPlayerCount(team: 'red' | 'blue'): number {
    let count = 0;
    for (const t of this.playerTeams.values()) {
      if (t === team) count++;
    }
    return count;
  }

  public shouldBypassKickoffBarriers(): boolean {
    if (this.isPracticeMode === true) return true;
    if (!this.isNeutralKickoff && this.getTeamPlayerCount(this.kickoffPossessingTeam) === 0) {
      return true;
    }
    return false;
  }

  public reconcileKickoffPossession(): void {
    const redCount = this.getTeamPlayerCount('red');
    const blueCount = this.getTeamPlayerCount('blue');

    if (redCount === 0 && blueCount === 0) {
      this.isNeutralKickoff = true;
      this.world.kickoffContext = null;
      if (this.fsm.state === MatchPhase.KICKOFF) {
        this.fsm.startPlaying();
      }
      return;
    }

    if (!this.isNeutralKickoff) {
      const possessingCount = this.kickoffPossessingTeam === 'red' ? redCount : blueCount;
      if (possessingCount === 0) {
        this.isNeutralKickoff = true;
        this.world.kickoffContext = null;
      }
    }
  }

  public addPlayer(id: number, team: 'red' | 'blue' | 'spec'): Disc {
    const isRed = team === 'red';
    const spawnX = isRed ? -this.stadium.spawnDistance : this.stadium.spawnDistance;
    const playerDisc = new Disc({
      id,
      x: spawnX,
      y: 0,
      radius: this.modifiers.playerRadius,
      mass: this.modifiers.playerMass,
      damping: (this.modifiers as any).playerFriction ?? 0.96,
      bounciness: 0.5,
      cGroup: isRed ? COLLISION_GROUP_RED : COLLISION_GROUP_BLUE,
      cMask: COLLISION_GROUP_ALL,
      isBall: false,
      color: isRed ? '#e74c3c' : '#3498db'
    });

    this.players.set(id, playerDisc);
    this.playerTeams.set(id, team);
    this.getRuntime(id);
    this.world.addDisc(playerDisc);
    return playerDisc;
  }

  public setPlayerPosition(id: number, pos: PlayerPosition | null | undefined): void {
    if (!pos) {
      this.playerPositions.delete(id);
    } else {
      this.playerPositions.set(id, pos);
    }
    const existingBot = this.botConfigs.get(id);
    if (existingBot && pos) {
      existingBot.position = pos;
    }
  }

  public setBot(id: number, config: BotConfig | null): void {
    if (!config) {
      this.botConfigs.delete(id);
    } else {
      this.botConfigs.set(id, { ...config });
    }
  }

  public getPlayerSlowdownTimer(id: number): number {
    return this.playerRuntime.get(id)?.slowdownTimer ?? 0;
  }

  public getZoneSpawnCoordinates(
    team: 'red' | 'blue',
    pos: PlayerPosition,
    indexInZone: number,
    totalInZone: number,
    radius: number = 15
  ): { x: number; y: number } {
    const sign = team === 'red' ? -1 : 1;
    const hw = this.stadium.halfWidth;
    const hh = this.stadium.halfHeight;
    const cr = this.stadium.centerRadius || 80;
    const minForwardX = cr + radius + 18;

    let zoneX: number;
    if (pos === 'GK') {
      zoneX = sign * Math.max(minForwardX, hw - radius - 16);
    } else if (pos === 'DFC') {
      zoneX = sign * Math.max(minForwardX, hw * 0.68);
    } else if (pos === 'MC') {
      zoneX = sign * Math.max(minForwardX, hw * 0.44);
    } else {
      zoneX = sign * Math.max(minForwardX, hw * 0.22);
    }

    let zoneY = 0;
    if (totalInZone > 1) {
      const spread = Math.min(hh - radius - 26, (totalInZone - 1) * 44);
      zoneY = -spread + (2 * spread * indexInZone) / (totalInZone - 1);
    }

    return { x: zoneX, y: zoneY };
  }

  public removePlayer(id: number): void {
    const player = this.players.get(id);
    if (player) {
      this.world.removeDisc(player);
      this.players.delete(id);
      this.playerTeams.delete(id);
      this.playerPositions.delete(id);
      this.playerRuntime.delete(id);
    }
    this.playerNames.delete(id);
    this.botConfigs.delete(id);
    this.playerLoadouts.delete(id);
    this.reconcileKickoffPossession();
  }

  public setPlayerLoadout(id: number, loadout: PlayerCosmeticLoadout): void {
    this.playerLoadouts.set(id, { ...loadout });
  }

  public getPlayerLoadout(id: number): PlayerCosmeticLoadout | undefined {
    return this.playerLoadouts.get(id);
  }

  public triggerGoalExplosion(
    originX: number,
    originY: number,
    physicsType: GoalExplosionPhysicsType = 'radial_push',
    explosionId: string = 'explosion_cyber_wave',
    scorerPlayerId: number | null = null,
    durationTicks: number = DEFAULT_GOAL_EXPLOSION_DURATION_TICKS
  ): void {
    triggerGoalExplosionState(
      this.goalExplosion,
      originX,
      originY,
      physicsType,
      explosionId,
      scorerPlayerId,
      durationTicks
    );
  }

  public getActiveGoalExplosion(): Readonly<GoalExplosionState> {
    return this.goalExplosion;
  }

  public setPlayerTeam(id: number, team: 'red' | 'blue' | 'spec' | 'spectator'): void {
    if (team === 'spec' || team === 'spectator') {
      this.removePlayer(id);
      return;
    }
    const isRed = team === 'red';
    let player = this.players.get(id);
    const prevTeam = this.playerTeams.get(id);
    const teamChanged = prevTeam !== team;

    if (player) {
      this.playerTeams.set(id, team);
      player.cGroup = isRed ? COLLISION_GROUP_RED : COLLISION_GROUP_BLUE;
      player.color = isRed ? '#e74c3c' : '#3498db';
      if (!teamChanged) {
        return;
      }
    } else {
      player = this.addPlayer(id, team);
    }

    const assignedPos = this.playerPositions.get(id);
    if (assignedPos) {
      let zonePeers = 0;
      for (const [otherId] of this.players.entries()) {
        if (
          otherId !== id &&
          this.playerTeams.get(otherId) === team &&
          this.playerPositions.get(otherId) === assignedPos
        ) {
          zonePeers++;
        }
      }
      const coords = this.getZoneSpawnCoordinates(
        team,
        assignedPos,
        zonePeers,
        zonePeers + 1,
        player.radius
      );
      player.pos.set(coords.x, coords.y);
      player.prevPos.set(coords.x, coords.y);
      player.vel.set(0, 0);
      player.stamina = 100;
      this.reconcileKickoffPossession();
      return;
    }

    const isMatchLive = this.fsm.state === MatchPhase.PLAYING;

    if (isMatchLive) {
      const goalLineX = isRed
        ? -this.stadium.halfWidth + player.radius + 2
        : this.stadium.halfWidth - player.radius - 2;
      let goalY = 0;
      const maxOffset = this.stadium.goalHalfHeight ? this.stadium.goalHalfHeight * 0.8 : 40;
      for (const [otherId, otherPlayer] of this.players.entries()) {
        if (
          otherId !== id &&
          Math.hypot(otherPlayer.pos.x - goalLineX, otherPlayer.pos.y - goalY) <
            otherPlayer.radius * 2
        ) {
          goalY = goalY === 0 ? 25 : goalY > 0 ? -goalY : Math.min(maxOffset, Math.abs(goalY) + 25);
        }
      }
      player.pos.set(goalLineX, goalY);
      player.prevPos.set(goalLineX, goalY);
      player.vel.set(0, 0);
      player.stamina = 100;
    } else {
      const spawnDist = this.stadium.spawnDistance ?? 250;
      const spawnX = isRed ? -spawnDist : spawnDist;
      let spawnY = 0;
      for (const [otherId, otherPlayer] of this.players.entries()) {
        if (otherId !== id && this.playerTeams.get(otherId) === team) {
          if (
            Math.hypot(otherPlayer.pos.x - spawnX, otherPlayer.pos.y - spawnY) <
            otherPlayer.radius * 2
          ) {
            spawnY = spawnY === 0 ? 30 : spawnY > 0 ? -spawnY : Math.abs(spawnY) + 30;
          }
        }
      }
      player.pos.set(spawnX, spawnY);
      player.prevPos.set(spawnX, spawnY);
      player.vel.set(0, 0);
      player.stamina = 100;
    }
    this.reconcileKickoffPossession();
  }

  public resetPositions(): void {
    resetGoalExplosionState(this.goalExplosion);
    this.ball.pos.set(0, 0);
    this.ball.prevPos.set(0, 0);
    this.ball.vel.set(0, 0);
    this.ball.resetCurve();

    const zoneBuckets: Record<'red' | 'blue', Record<PlayerPosition, number[]>> = {
      red: { GK: [], DFC: [], MC: [], ST: [] },
      blue: { GK: [], DFC: [], MC: [], ST: [] }
    };
    const legacyRed: number[] = [];
    const legacyBlue: number[] = [];

    for (const [id] of this.players.entries()) {
      const team = this.playerTeams.get(id);
      if (team !== 'red' && team !== 'blue') continue;
      const pos = this.playerPositions.get(id);
      if (pos) {
        zoneBuckets[team][pos].push(id);
      } else {
        if (team === 'red') legacyRed.push(id);
        else legacyBlue.push(id);
      }
    }

    const resetPlayerRuntime = (id: number, player: Disc, spawnX: number, spawnY: number) => {
      player.pos.set(spawnX, spawnY);
      player.prevPos.set(spawnX, spawnY);
      player.vel.set(0, 0);
      player.stamina = 100;
      player.isDashing = false;
      player.isTurbo = false;
      const rt = this.getRuntime(id);
      rt.ticksRemaining = 0;
      rt.cooldownTimer = 0;
      rt.slowdownTimer = 0;
      rt.prevDashDown = false;
      rt.staminaIdleTimer = 0;
      rt.staminaRegenUnlocked = false;
      rt.kickConsumed = false;
    };

    for (const team of ['red', 'blue'] as const) {
      for (const pos of PLAYER_POSITIONS) {
        const ids = zoneBuckets[team][pos];
        for (let i = 0; i < ids.length; i++) {
          const id = ids[i]!;
          const player = this.players.get(id);
          if (!player) continue;
          const coords = this.getZoneSpawnCoordinates(team, pos, i, ids.length, player.radius);
          resetPlayerRuntime(id, player, coords.x, coords.y);
        }
      }
    }

    const spawnDist = this.stadium.spawnDistance ?? 250;
    legacyRed.forEach((id, idx) => {
      const player = this.players.get(id);
      if (!player) return;
      const offset = idx * 40 - 20 * idx;
      resetPlayerRuntime(id, player, -spawnDist, offset);
    });
    legacyBlue.forEach((id, idx) => {
      const player = this.players.get(id);
      if (!player) return;
      const offset = idx * 40 - 20 * idx;
      resetPlayerRuntime(id, player, spawnDist, offset);
    });

    this.preNetCrossingSpeed = 0;
    this.preNetIsPower = false;
    this.preNetIsCurve = false;
    this.pendingShot = null;
    this.lastPassPair = null;
    this.preGoalRingBuffer = [];
    this.goalReplayClip = [];
    this.goalReplayCursor = 0;
    this.goalReplayPostTicksRemaining = 0;
    this.goalReplayGoalFrameIndex = -1;
    this.goalReplayExplosionMeta = null;
    this.replayPrevBallX = null;
    this.replayPrevBallY = null;
    this.world.resetNets(false);
  }

  public getPlayersList(): Disc[] {
    return Array.from(this.players.values());
  }

  /**
   * Skips an active GOAL_REPLAY when invoked unconditionally or by the scorer / solo player / practice mode.
   */
  public skipGoalReplay(requesterPlayerId?: number): boolean {
    if (this.fsm.currentState !== MatchPhase.GOAL_REPLAY) {
      return false;
    }
    const canSkip =
      requesterPlayerId === undefined ||
      this.isPracticeMode ||
      requesterPlayerId === this.lastGoalScorerId ||
      this.getPlayersList().length <= 1;

    if (!canSkip) {
      return false;
    }

    this.fsm.exitGoalReplay();
    return true;
  }

  public startMatch(withIntro: boolean = false): void {
    this.kickoffPossessingTeam = 'red';
    this.isNeutralKickoff = true;
    this.resetPositions();
    this.resetMatchStats();
    for (const [id, team] of this.playerTeams.entries()) {
      if (team === 'red' || team === 'blue') {
        const s = this.getOrCreateStats(id);
        s.team = team;
        const name = this.playerNames.get(id);
        if (name) {
          s.playerName = name;
          s.nickname = name;
        }
      }
    }
    this.fsm.startMatch(withIntro);
  }

  public startMatchWithIntro(): void {
    this.startMatch(true);
  }

  public stopMatch(): void {
    this.resetPositions();
    this.resetMatchStats();
    this.fsm.stopMatch();
  }

  public pauseMatch(): void {
    this.fsm.pauseMatch();
  }

  public resumeMatch(immediate: boolean = false): void {
    this.fsm.resumeMatch(immediate);
  }

  public togglePause(): void {
    this.fsm.togglePause();
  }

  public step(inputs: Map<number, PlayerInput>, isReplay: boolean = false): void {
    if (isReplay && isFrozenMatchPhase(this.fsm.state)) {
      return;
    }

    const prevSilent = this.silentStepActive;
    this.silentStepActive = isReplay;
    try {
      if (!isReplay) {
        this.soundMask = 0;
      }
      this.world.isPracticeMode = this.isPracticeMode;
      const isCelebration =
        this.fsm.state === MatchPhase.GOAL || this.fsm.state === MatchPhase.CELEBRATION;
      const isGameActive =
        this.fsm.state === MatchPhase.PLAYING ||
        this.fsm.state === MatchPhase.KICKOFF ||
        isCelebration;

      for (const [id] of this.players.entries()) {
        const input = inputs.get(id);
        if (input) {
          const seq = (input as any).sequence ?? (input as any).seq ?? (input as any).tick;
          if (typeof seq === 'number') {
            this.getRuntime(id).lastProcessedInputSeq = seq >>> 0;
          }
        }
      }

      if (isGameActive) {
        if (!isReplay && this.botConfigs.size > 0 && !isCelebration) {
          const botWorldPlayers: BotWorldPlayer[] = [];
          for (const [pid, pDisc] of this.players.entries()) {
            const pTeam = this.playerTeams.get(pid) ?? 'spec';
            botWorldPlayers.push({
              id: pid,
              team: pTeam,
              x: pDisc.pos.x,
              y: pDisc.pos.y,
              vx: pDisc.vel.x,
              vy: pDisc.vel.y,
              radius: pDisc.radius,
              position: this.playerPositions.get(pid)
            });
          }
          const botCtx: BotDecisionContext = {
            ballX: this.ball.pos.x,
            ballY: this.ball.pos.y,
            ballVx: this.ball.vel.x,
            ballVy: this.ball.vel.y,
            ballRadius: this.ball.radius,
            halfWidth: this.stadium.halfWidth,
            halfHeight: this.stadium.halfHeight,
            goalHalfHeight: this.stadium.goalHalfHeight ?? 85,
            kickMargin: this.world.kickMargin ?? 4,
            currentTick: this.currentTick,
            isKickoff: this.fsm.state === MatchPhase.KICKOFF && !this.shouldBypassKickoffBarriers(),
            players: botWorldPlayers
          };
          for (const [botId, botCfg] of this.botConfigs.entries()) {
            if (inputs.has(botId)) continue;
            const bDisc = this.players.get(botId);
            const bTeam = this.playerTeams.get(botId);
            if (!bDisc || (bTeam !== 'red' && bTeam !== 'blue')) continue;
            const bWorld = botWorldPlayers.find((w) => w.id === botId);
            if (!bWorld) continue;
            inputs.set(
              botId,
              computeBotInput(bWorld, { ...botCfg, team: bTeam }, bDisc.stamina, botCtx)
            );
          }
        }

        const baseKickCfg =
          (this.modifiers as any).kickStrength !== undefined
            ? ((this.modifiers as any).kickStrength / 4.545) * 450.0
            : (this.modifiers.baseKickStrength ?? 450.0);

        for (const [id, player] of this.players.entries()) {
          const rt = this.getRuntime(id);
          const input = inputs.get(id);

          const mask = input ? (input.inputMask ?? 0) : 0;
          const aimAngle = input ? input.aimAngle : null;
          const aimThrottle = input ? input.aimThrottle : 0;
          rt.activeInputMask = mask & 0xffff;
          rt.activeAimAngleByte = encodeAimAngleByte(aimAngle, aimThrottle);
          player.isTyping = Boolean(mask & INPUT_FLAG_TYPING);

          const pState = this.scratchKinematicsState;
          pState.pos = player.pos;
          pState.vel = player.vel;
          pState.radius = player.radius;
          pState.stamina = player.stamina;
          pState.staminaIdleTimer = rt.staminaIdleTimer;
          pState.staminaRegenUnlocked = rt.staminaRegenUnlocked;
          pState.isDashing = player.isDashing;
          pState.dashTicksRemaining = rt.ticksRemaining;
          pState.dashCooldownTimer = rt.cooldownTimer;
          pState.dashSlowdownTimer = rt.slowdownTimer;
          pState.dashDirX = rt.dirX;
          pState.dashDirY = rt.dirY;
          pState.isTurbo = player.isTurbo;
          pState.kicking = player.kicking;
          pState.prevDashState = rt.prevDashDown;
          pState.triggerDash = false;
          pState.team = this.playerTeams.get(id) ?? 'spec';

          const kInput = this.scratchKinematicsInput;
          kInput.inputMask = mask;
          kInput.aimAngle = aimAngle;
          kInput.aimThrottle = aimThrottle;

          const kinematicsOpts =
            isCelebration && this.goalExplosion.active
              ? EngineInstance.SKIP_SUBSTEPS_EXPLOSION_OPTIONS
              : EngineInstance.SKIP_SUBSTEPS_OPTIONS;

          stepPlayerKinematics(
            pState,
            kInput,
            this.stadium,
            null,
            this.modifiers as any,
            CORE_DT,
            kinematicsOpts
          );

          player.stamina = pState.stamina;
          rt.staminaIdleTimer = pState.staminaIdleTimer ?? 0;
          rt.staminaRegenUnlocked = pState.staminaRegenUnlocked ?? false;
          player.isDashing = pState.isDashing;
          player.isTurbo = pState.isTurbo;
          player.kicking = pState.kicking ?? false;
          rt.ticksRemaining = pState.dashTicksRemaining;
          rt.cooldownTimer = pState.dashCooldownTimer;
          rt.slowdownTimer = pState.dashSlowdownTimer ?? 0;
          rt.dirX = pState.dashDirX;
          rt.dirY = pState.dashDirY;
          rt.prevDashDown = pState.prevDashState ?? false;

          const isKickRequested = player.kicking;
          if (!isKickRequested) {
            rt.kickConsumed = false;
          }

          if (
            isKickRequested &&
            !rt.kickConsumed &&
            this.world.isWithinKickDistance(player, this.ball)
          ) {
            const dx = this.ball.pos.x - player.pos.x;
            const dy = this.ball.pos.y - player.pos.y;
            const dist = Math.hypot(dx, dy) || 1;
            const nx = dx / dist;
            const ny = dy / dist;

            const pVelAlongKick = Math.max(0, player.vel.x * nx + player.vel.y * ny);
            let effectiveKick = baseKickCfg + pVelAlongKick * 0.35;
            if (player.isDashing) {
              effectiveKick = Math.max(effectiveKick, baseKickCfg * 1.35 + pVelAlongKick * 0.35);
            } else if (player.isTurbo) {
              effectiveKick = Math.max(effectiveKick, baseKickCfg * 1.15 + pVelAlongKick * 0.35);
            }
            const existingBallAlongKick = Math.max(0, this.ball.vel.x * nx + this.ball.vel.y * ny);

            this.ball.vel.x = nx * (effectiveKick + existingBallAlongKick * 0.25);
            this.ball.vel.y = ny * (effectiveKick + existingBallAlongKick * 0.25);

            const minKickDist = player.radius + this.ball.radius;
            if (dist < minKickDist) {
              this.ball.pos.x = player.pos.x + nx * minKickDist;
              this.ball.pos.y = player.pos.y + ny * minKickDist;
              resolveGoalAndPitchBoundaries(this.ball.pos, this.ball.vel, this.ball.radius, {
                halfWidth: this.stadium.halfWidth,
                halfHeight: this.stadium.halfHeight,
                goalHalfHeight: this.stadium.goalHalfHeight,
                goalDepth: this.stadium.goalDepth,
                runOff: 0,
                postRadius: this.stadium.postRadius
              });
            }

            rt.kickConsumed = true;

            const bSpeedAfterKick = Math.hypot(this.ball.vel.x, this.ball.vel.y);
            this.ball.isPowerShot = bSpeedAfterKick >= baseKickCfg * 1.12;

            this.ball.lastKickerDiscId = player.id;
            this.ball.lastKickerId = String(player.id);
            this.ball.magnusControllerId = String(player.id);
            this.ball.magnusPressesRemaining = 2;
            this.ball.magnusTimer = 3.0;
            this.ball.lastCurveDir = 0;
            this.ball.isCurvingAllowed = true;
            this.ball.isCurving = false;
            this.ball.curvePerp = 0;
            this.ball.spin = 0;

            if (isReplay) {
              if (this.fsm.state === MatchPhase.KICKOFF) {
                this.fsm.currentState = MatchPhase.PLAYING;
              }
            } else {
              this.soundMask |= SOUND_KICK;
              if (this.fsm.state === MatchPhase.KICKOFF) {
                this.fsm.startPlaying();
              }
              if (!isCelebration) {
                this.recordTouch(player.id, true);
              }
              this.emit('kick', {
                player,
                ball: this.ball,
                isPowerShot: this.ball.isPowerShot,
                strength: this.ball.isPowerShot ? 1.8 : 1.0
              });
            }
          }

          if (this.fsm.state === MatchPhase.KICKOFF) {
            const ballVelSq = this.ball.vel.x * this.ball.vel.x + this.ball.vel.y * this.ball.vel.y;
            const touchDist = this.ball.radius + player.radius;
            const bdx = this.ball.pos.x - player.pos.x;
            const bdy = this.ball.pos.y - player.pos.y;
            if (ballVelSq > 0.0225 || bdx * bdx + bdy * bdy <= touchDist * touchDist + 1.0) {
              if (isReplay) {
                this.fsm.currentState = MatchPhase.PLAYING;
              } else {
                this.fsm.startPlaying();
              }
            }
          }

          // Restricciones de saque central antes del substepping (reforzadas por substep en world.onSubstep)
          if (this.fsm.state === MatchPhase.KICKOFF && !this.shouldBypassKickoffBarriers()) {
            this.enforceKickoffBarrierForPlayer(id, player);
          }
        }

        if (this.ball.magnusTimer > 0) {
          this.ball.magnusTimer -= CORE_DT;
          if (this.ball.magnusTimer <= 0) {
            this.ball.magnusTimer = 0;
            this.ball.isCurvingAllowed = false;
            this.ball.isCurving = false;
            this.ball.curvePerp = 0;
            this.ball.spin = 0;
            this.ball.magnusControllerId = null;
          }
        }

        const canMagnus = (this.modifiers as any).magnusEnabled !== false;
        const controllerIdNum =
          this.ball.magnusControllerId !== null ? Number(this.ball.magnusControllerId) : -1;
        const controllerInput = controllerIdNum !== -1 ? inputs.get(controllerIdNum) : undefined;
        const bSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.y);

        if (
          isReplay &&
          canMagnus &&
          this.ball.isCurving &&
          this.ball.magnusTimer > 0 &&
          bSpeed > 0.05
        ) {
          const hasLeft = Boolean(
            controllerInput?.magnusLeft ||
            (controllerInput?.inputMask && controllerInput.inputMask & INPUT_FLAG_MAGNUS_LEFT)
          );
          const hasRight = Boolean(
            controllerInput?.magnusRight ||
            (controllerInput?.inputMask && controllerInput.inputMask & INPUT_FLAG_MAGNUS_RIGHT)
          );
          this.ball.magnusTimer = Math.max(0, this.ball.magnusTimer - CORE_DT);
          if (hasLeft && !hasRight) {
            const kMagnus =
              ((this.modifiers as any).magnusCurveStrength ??
                this.modifiers.magnusCoefficient ??
                1.2) * 5.0;
            this.ball.isCurvingAllowed = true;
            this.ball.applyMagnusCurve(true, false, kMagnus);
          } else if (hasRight && !hasLeft) {
            const kMagnus =
              ((this.modifiers as any).magnusCurveStrength ??
                this.modifiers.magnusCoefficient ??
                1.2) * 5.0;
            this.ball.isCurvingAllowed = true;
            this.ball.applyMagnusCurve(false, true, kMagnus);
          } else if (Math.abs(this.ball.spin) > 0.001) {
            this.ball.isCurvingAllowed = true;
            this.ball.applyMagnusCurve(
              this.ball.spin < 0,
              this.ball.spin > 0,
              Math.abs(this.ball.spin)
            );
          }
        } else if (
          canMagnus &&
          this.ball.isCurvingAllowed &&
          this.ball.magnusTimer > 0 &&
          bSpeed > 0.05 &&
          this.players.has(controllerIdNum)
        ) {
          const kMagnus =
            ((this.modifiers as any).magnusCurveStrength ??
              this.modifiers.magnusCoefficient ??
              1.2) * 5.0;
          const hasLeft = Boolean(
            controllerInput?.magnusLeft ||
            (controllerInput?.inputMask && controllerInput.inputMask & INPUT_FLAG_MAGNUS_LEFT)
          );
          const hasRight = Boolean(
            controllerInput?.magnusRight ||
            (controllerInput?.inputMask && controllerInput.inputMask & INPUT_FLAG_MAGNUS_RIGHT)
          );

          let desiredDir = 0;
          if (hasLeft && !hasRight) desiredDir = -1;
          else if (hasRight && !hasLeft) desiredDir = 1;

          if (desiredDir !== 0) {
            if (desiredDir !== this.ball.lastCurveDir) {
              if (this.ball.magnusPressesRemaining > 0 && this.ball.magnusTimer > 0) {
                this.ball.magnusPressesRemaining--;
                this.ball.lastCurveDir = desiredDir;
              } else {
                desiredDir = 0;
              }
            }
          } else {
            if (this.ball.lastCurveDir !== 0 && this.ball.magnusPressesRemaining <= 0) {
              this.ball.isCurvingAllowed = false;
              this.ball.magnusControllerId = null;
              this.ball.magnusTimer = 0;
            }
            this.ball.lastCurveDir = 0;
          }

          if (desiredDir === -1 && this.ball.magnusTimer > 0 && this.ball.isCurvingAllowed) {
            this.ball.applyMagnusCurve(true, false, kMagnus);
            if (!isReplay) {
              if (this.lastTouchPlayer && this.lastTouchPlayer.id === controllerIdNum) {
                this.lastTouchPlayer.wasCurve = true;
              }
              const lastEntry =
                this.touchHistory.length > 0
                  ? this.touchHistory[this.touchHistory.length - 1]
                  : null;
              if (lastEntry && lastEntry.playerId === controllerIdNum) {
                lastEntry.wasCurve = true;
              }
            }
          } else if (desiredDir === 1 && this.ball.magnusTimer > 0 && this.ball.isCurvingAllowed) {
            this.ball.applyMagnusCurve(false, true, kMagnus);
            if (!isReplay) {
              if (this.lastTouchPlayer && this.lastTouchPlayer.id === controllerIdNum) {
                this.lastTouchPlayer.wasCurve = true;
              }
              const lastEntry =
                this.touchHistory.length > 0
                  ? this.touchHistory[this.touchHistory.length - 1]
                  : null;
              if (lastEntry && lastEntry.playerId === controllerIdNum) {
                lastEntry.wasCurve = true;
              }
            }
          } else {
            this.ball.isCurving = false;
            this.ball.curvePerp = 0;
            this.ball.spin = 0;
          }
        } else if (isReplay && this.ball.isCurving && this.ball.magnusTimer > 0 && bSpeed > 0.05) {
          // Predicción / extrapolación No-Host: preservar efecto Magnus activo entre snapshots sin borrar el spin
          this.ball.magnusTimer = Math.max(0, this.ball.magnusTimer - CORE_DT);
          if (Math.abs(this.ball.spin) > 0.001) {
            this.ball.isCurvingAllowed = true;
            this.ball.applyMagnusCurve(
              this.ball.spin < 0,
              this.ball.spin > 0,
              Math.abs(this.ball.spin)
            );
          }
        } else {
          if (bSpeed <= 0.05 && this.ball.isCurvingAllowed) {
            this.ball.resetCurve();
          } else if (this.ball.isCurving || this.ball.spin !== 0) {
            this.ball.isCurving = false;
            this.ball.curvePerp = 0;
            this.ball.spin = 0;
          }
        }

        if (this.ball.isPowerShot && bSpeed < baseKickCfg * 0.65) {
          this.ball.isPowerShot = false;
        }

        const preStepSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.y);
        const preStepIsPower = Boolean(
          this.ball.isPowerShot || preStepSpeed >= POWER_SHOT_SPEED_THRESHOLD
        );
        const preStepIsCurve = Boolean(this.ball.isCurving || Math.abs(this.ball.spin) > 0.001);
        if (Math.abs(this.ball.pos.x) <= this.stadium.halfWidth || this.preNetCrossingSpeed === 0) {
          this.preNetCrossingSpeed = preStepSpeed;
          this.preNetIsPower = preStepIsPower;
          this.preNetIsCurve = preStepIsCurve;
        }

        if (isCelebration && this.goalExplosion.active) {
          stepGoalExplosionImpulse(this.goalExplosion, this.players.values());
        }

        this.world.step(CORE_DT, isReplay);

        if (this.ball.lastKickerDiscId !== -1) {
          this.ball.lastKickerDiscId = -1;
        }

        if (this.fsm.state === MatchPhase.KICKOFF) {
          const ballVelSq = this.ball.vel.x * this.ball.vel.x + this.ball.vel.y * this.ball.vel.y;
          if (ballVelSq > 0.0225 || preStepSpeed > 0.15) {
            if (isReplay) {
              this.fsm.currentState = MatchPhase.PLAYING;
            } else {
              this.fsm.startPlaying();
            }
          }
        }

        if (!isCelebration && !isReplay) {
          const hw = this.stadium.halfWidth;
          const gh = this.stadium.goalHalfHeight;
          const bx = this.ball.pos.x;
          const by = this.ball.pos.y;

          if (Math.abs(by) <= gh) {
            if (bx < -hw - this.ball.radius) {
              this.handleGoalScored('blue');
            } else if (bx > hw + this.ball.radius) {
              this.handleGoalScored('red');
            }
          }
        }
      }

      if (
        this.fsm.state === MatchPhase.GOAL_REPLAY &&
        !isReplay &&
        this.goalReplayClip.length > 0
      ) {
        this.goalReplayCursor++;
        const frameIdx = Math.min(this.goalReplayCursor, this.goalReplayClip.length - 1);
        this.applyReplayFrame(this.goalReplayClip[frameIdx]!, true);
        if (
          this.goalReplayExplosionMeta &&
          this.goalReplayGoalFrameIndex >= 0 &&
          this.goalReplayCursor === this.goalReplayGoalFrameIndex
        ) {
          this.emit('goal_replay_explosion', { ...this.goalReplayExplosionMeta });
        }
      }

      if (!isReplay) {
        this.fsm.updateTick();
      }
      this.currentTick++;

      if (!isReplay) {
        if (this.fsm.state === MatchPhase.KICKOFF || this.fsm.state === MatchPhase.PLAYING) {
          this.preGoalRingBuffer.push(this.getState());
          if (this.preGoalRingBuffer.length > 240) {
            this.preGoalRingBuffer.shift();
          }
        } else if (this.fsm.state === MatchPhase.GOAL && this.goalReplayPostTicksRemaining > 0) {
          this.goalReplayClip.push(this.getState());
          this.goalReplayPostTicksRemaining--;
        }
      }
    } finally {
      this.silentStepActive = prevSilent;
    }
  }

  public getOrCreateStats(id: number): PlayerMatchStats {
    let s = this.matchStats.get(id);
    if (!s) {
      const team = (this.playerTeams.get(id) ?? 'spec') as 'red' | 'blue' | 'spec';
      const name = this.playerNames.get(id) || `Jugador ${id}`;
      s = {
        playerId: String(id),
        playerName: name,
        nickname: name,
        team,
        points: 0,
        totalPoints: 0,
        goals: 0,
        assists: 0,
        passes: 0,
        saves: 0,
        shots: 0,
        touches: 0,
        hasHattrickBonus: false,
        shotsNormal: 0,
        shotsPowerCurve: 0,
        assistsNormal: 0,
        assistsCurve: 0,
        hattrickBonus: 0,
        ownGoals: 0,
        powerGoals: 0,
        curveGoals: 0,
        curveAssists: 0
      };
      this.matchStats.set(id, s);
    }
    return s;
  }

  private checkEngineHattrick(id: number, stats: PlayerMatchStats): void {
    if (stats.hasHattrickBonus || !this.canAwardMatchPoints()) return;
    if (stats.goals >= 3 || stats.assists >= 3 || stats.saves >= 3) {
      stats.hasHattrickBonus = true;
      stats.hattrickBonus = 100;
      stats.points += 100;
      const pDisc = this.players.get(id);
      this.emitPlayerScoreEvent(
        id,
        '¡Hattrick Bonus +100!',
        100,
        pDisc ? pDisc.pos.x : 0,
        pDisc ? pDisc.pos.y : 0,
        '#ffd700',
        'hattrick'
      );
    }
  }

  public recordTouch(
    id: number,
    isKick: boolean,
    incomingBallVx?: number,
    incomingBallVy?: number
  ): void {
    const team = this.playerTeams.get(id);
    if (team !== 'red' && team !== 'blue') return;

    const canAward = this.canAwardMatchPoints();
    const rt = this.getRuntime(id);
    const hasTouchCooldownPassed = this.currentTick - rt.lastTouchTick >= 15;
    const evalVx = isKick ? this.ball.vel.x : (incomingBallVx ?? this.ball.vel.x);
    const evalVy = isKick ? this.ball.vel.y : (incomingBallVy ?? this.ball.vel.y);
    const ballSpeed = Math.hypot(evalVx, evalVy);
    const wasPower = Boolean(this.ball.isPowerShot || ballSpeed >= POWER_SHOT_SPEED_THRESHOLD);
    const wasCurve = Boolean(this.ball.isCurving || Math.abs(this.ball.spin) > 0.001);

    if (this.lastPassPair) {
      const duoIds = this.lastPassPair.pairKey.split(':').map(Number);
      if (!duoIds.includes(id)) {
        this.lastPassPair = null;
      }
    }

    const playerName = this.playerNames.get(id) || `Jugador ${id}`;
    if (!this.lastTouchPlayer || this.lastTouchPlayer.id !== id) {
      this.previousTouchPlayer = this.lastTouchPlayer;
      this.lastTouchPlayer = {
        id,
        name: playerName,
        team,
        tick: this.currentTick,
        wasCurve,
        wasPower
      };
    } else {
      this.lastTouchPlayer.name = playerName;
      this.lastTouchPlayer.team = team;
      this.lastTouchPlayer.tick = this.currentTick;
      this.lastTouchPlayer.wasCurve = wasCurve;
      this.lastTouchPlayer.wasPower = wasPower;
    }

    const stats = this.getOrCreateStats(id);
    const player = this.players.get(id);
    const px = player ? player.pos.x : this.ball.pos.x;
    const py = player ? player.pos.y : this.ball.pos.y;

    if (hasTouchCooldownPassed) {
      rt.lastTouchTick = this.currentTick;
      if (canAward) {
        stats.touches++;
      }
    }

    if (hasTouchCooldownPassed || isKick) {
      const lastTouch =
        this.touchHistory.length > 0 ? this.touchHistory[this.touchHistory.length - 1] : null;

      // Pase completado (+10 pts): >= 140 px, velocidad >= 90 px/s, 180t cooldown y max 2 seguidos por pareja
      if (lastTouch && lastTouch.playerId !== id && lastTouch.team === team && canAward) {
        const travelDist = Math.hypot(
          this.ball.pos.x - lastTouch.ballX,
          this.ball.pos.y - lastTouch.ballY
        );
        const passerRt = this.getRuntime(lastTouch.playerId);
        const pairKey =
          lastTouch.playerId < id ? `${lastTouch.playerId}:${id}` : `${id}:${lastTouch.playerId}`;
        const pairCount =
          this.lastPassPair && this.lastPassPair.pairKey === pairKey
            ? this.lastPassPair.count + 1
            : 1;

        if (
          travelDist >= MIN_PASS_DISTANCE_PX &&
          ballSpeed >= MIN_PASS_SPEED_PX_SEC &&
          this.currentTick - passerRt.lastPassTick >= COMPLETED_PASS_COOLDOWN_TICKS &&
          pairCount <= 2
        ) {
          this.lastPassPair = { pairKey, count: pairCount };
          passerRt.lastPassTick = this.currentTick;
          const prevStats = this.getOrCreateStats(lastTouch.playerId);
          prevStats.passes++;
          prevStats.points += 10;
          const passerDisc = this.players.get(lastTouch.playerId);
          this.emitPlayerScoreEvent(
            lastTouch.playerId,
            'Pase completado +10',
            10,
            passerDisc ? passerDisc.pos.x : px,
            passerDisc ? passerDisc.pos.y : py,
            '#00e5ff',
            'pass'
          );
        }
      }

      // Atajada (+100 pts): interceptar tiro rival válido en campo propio
      if (this.pendingShot) {
        const shot = this.pendingShot;
        this.pendingShot = null;
        if (shot.shooterTeam !== team && canAward) {
          this.lastPassPair = null;
          const inOwnHalf = (team === 'red' && px <= 0) || (team === 'blue' && px >= 0);
          const saveCooldownPassed = this.currentTick - rt.lastSaveTick >= SAVE_COOLDOWN_TICKS;
          const elapsedShotTicks = this.currentTick - shot.tick;
          const flightDist = Math.hypot(
            this.ball.pos.x - shot.originX,
            this.ball.pos.y - shot.originY
          );
          const onGoalCorridor = isBallOnGoalCorridor(
            this.ball.pos.x,
            this.ball.pos.y,
            evalVx,
            evalVy,
            team,
            this.stadium.halfWidth,
            this.stadium.goalHalfHeight
          );

          if (
            inOwnHalf &&
            saveCooldownPassed &&
            elapsedShotTicks <= SHOT_STALE_TICKS &&
            flightDist >= MIN_SAVE_SHOT_FLIGHT_PX &&
            ballSpeed >= MIN_SAVE_BALL_SPEED_PX_SEC &&
            onGoalCorridor
          ) {
            rt.lastSaveTick = this.currentTick;
            stats.saves++;
            stats.points += 100;
            this.emitPlayerScoreEvent(id, 'Atajada +100', 100, px, py, '#00e676', 'save');
            this.checkEngineHattrick(id, stats);
          }
        }
      }
    }

    // Tiro al arco (+20 pts): patada explícita >= 220 px/s hacia arco rival con cooldown estricto de 240t
    if (isKick && canAward && ballSpeed >= MIN_SHOT_SPEED_PX_SEC) {
      const defendingTeam = team === 'red' ? 'blue' : 'red';
      const isShotOnGoal = isBallOnGoalCorridor(
        this.ball.pos.x,
        this.ball.pos.y,
        this.ball.vel.x,
        this.ball.vel.y,
        defendingTeam,
        this.stadium.halfWidth,
        this.stadium.goalHalfHeight
      );

      if (isShotOnGoal) {
        this.lastPassPair = null;
        if (this.currentTick - rt.lastShotTick >= SHOT_ON_GOAL_COOLDOWN_TICKS) {
          rt.lastShotTick = this.currentTick;
          stats.shots++;
          stats.shotsNormal = (stats.shotsNormal || 0) + 1;
          stats.points += 20;
          this.pendingShot = {
            shooterId: id,
            shooterTeam: team,
            tick: this.currentTick,
            originX: this.ball.pos.x,
            originY: this.ball.pos.y
          };
          this.emitPlayerScoreEvent(id, 'Tiro al arco +20', 20, px, py, '#ffbe0b', 'shot');
        }
      }
    }

    this.touchHistory.push({
      playerId: id,
      team,
      tick: this.currentTick,
      isKick,
      ballX: this.ball.pos.x,
      ballY: this.ball.pos.y,
      wasCurve,
      wasPower
    });
    if (this.touchHistory.length > 50) {
      this.touchHistory.shift();
    }
  }

  public handleGoalScored(scoringTeam: 'red' | 'blue'): void {
    const canAward = this.canAwardMatchPoints();
    const currentSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.y);
    const ballSpeedPxSec = this.preNetCrossingSpeed > 0 ? this.preNetCrossingSpeed : currentSpeed;
    const speedKmh = Math.max(1, Math.round(ballSpeedPxSec * 0.18));

    let scorerId: number | null = null;
    let assisterId: number | null = null;
    let assisterWasCurve = false;
    let scorerName = scoringTeam === 'red' ? 'Equipo Rojo' : 'Equipo Azul';
    let assisterName: string | null = null;
    let isOwnGoal = false;

    const lastTouch = this.lastTouchPlayer;

    if (lastTouch) {
      if (lastTouch.team === scoringTeam) {
        isOwnGoal = false;
        scorerId = lastTouch.id;
        scorerName = this.playerNames.get(lastTouch.id) || lastTouch.name;

        for (let i = this.touchHistory.length - 1; i >= 0; i--) {
          const entry = this.touchHistory[i]!;
          if (entry.team !== scoringTeam) break;
          if (entry.playerId !== scorerId) {
            if (this.currentTick - entry.tick <= ASSIST_WINDOW_TICKS) {
              assisterId = entry.playerId;
              assisterName = this.playerNames.get(entry.playerId) || `Jugador ${entry.playerId}`;
              assisterWasCurve = Boolean(entry.wasCurve);
            }
            break;
          }
        }
      } else {
        isOwnGoal = true;
        scorerId = lastTouch.id;
        assisterId = null;
        scorerName = this.playerNames.get(lastTouch.id) || lastTouch.name;
        assisterName = null;
      }
    }

    const isPowerGoal =
      !isOwnGoal &&
      Boolean(
        this.preNetIsPower ||
        this.ball.isPowerShot ||
        ballSpeedPxSec >= POWER_SHOT_SPEED_THRESHOLD ||
        lastTouch?.wasPower
      );
    const isCurveGoal =
      !isOwnGoal &&
      Boolean(
        this.preNetIsCurve ||
        this.ball.isCurving ||
        Math.abs(this.ball.spin) > 0.001 ||
        lastTouch?.wasCurve
      );

    if (canAward) {
      if (isOwnGoal && scorerId !== null) {
        const ogStats = this.getOrCreateStats(scorerId);
        ogStats.ownGoals = (ogStats.ownGoals || 0) + 1;
        ogStats.points -= 50;
        const ogDisc = this.players.get(scorerId);
        this.emitPlayerScoreEvent(
          scorerId,
          'Autogol -50',
          -50,
          ogDisc ? ogDisc.pos.x : this.ball.pos.x,
          ogDisc ? ogDisc.pos.y : this.ball.pos.y,
          '#ff4757',
          'ownGoal'
        );
      } else if (scorerId !== null && !isOwnGoal) {
        const sStats = this.getOrCreateStats(scorerId);
        sStats.goals++;
        let goalPts = 100;
        if (isPowerGoal) {
          goalPts += 30;
          sStats.powerGoals = (sStats.powerGoals || 0) + 1;
        }
        if (isCurveGoal) {
          goalPts += 30;
          sStats.curveGoals = (sStats.curveGoals || 0) + 1;
        }
        let goalLabel = '¡Gol! +100';
        if (isPowerGoal && isCurveGoal) goalLabel = '¡Golazo Potencia y Efecto! +160';
        else if (isPowerGoal) goalLabel = '¡Gol de Potencia! +130';
        else if (isCurveGoal) goalLabel = '¡Gol con Efecto! +130';

        sStats.points += goalPts;
        const scDisc = this.players.get(scorerId);
        this.emitPlayerScoreEvent(
          scorerId,
          goalLabel,
          goalPts,
          scDisc ? scDisc.pos.x : this.ball.pos.x,
          scDisc ? scDisc.pos.y : this.ball.pos.y,
          '#ffd700',
          'goal'
        );
        this.checkEngineHattrick(scorerId, sStats);
      }

      if (assisterId !== null && !isOwnGoal) {
        const aStats = this.getOrCreateStats(assisterId);
        aStats.assists++;
        const assistPts = assisterWasCurve ? 70 : 50;
        if (assisterWasCurve) {
          aStats.curveAssists = (aStats.curveAssists || 0) + 1;
          aStats.assistsCurve = (aStats.assistsCurve || 0) + 1;
        } else {
          aStats.assistsNormal = (aStats.assistsNormal || 0) + 1;
        }
        aStats.points += assistPts;
        const asDisc = this.players.get(assisterId);
        this.emitPlayerScoreEvent(
          assisterId,
          assisterWasCurve ? 'Asistencia con Efecto +70' : 'Asistencia +50',
          assistPts,
          asDisc ? asDisc.pos.x : this.ball.pos.x,
          asDisc ? asDisc.pos.y : this.ball.pos.y,
          '#00e5ff',
          'assist'
        );
        this.checkEngineHattrick(assisterId, aStats);
      }
    }

    const goalX = this.ball.pos.x;
    const goalY = this.ball.pos.y;
    const scorerLoadout =
      scorerId !== null && !isOwnGoal ? this.playerLoadouts.get(scorerId) : undefined;
    const goalExplosionId =
      !isOwnGoal && scorerLoadout?.goalExplosionId
        ? scorerLoadout.goalExplosionId
        : 'explosion_cyber_wave';
    const goalExplosionPhysics: GoalExplosionPhysicsType =
      !isOwnGoal && scorerLoadout?.goalExplosionPhysics
        ? scorerLoadout.goalExplosionPhysics
        : 'radial_push';

    const wasKicked =
      scorerId !== null &&
      this.touchHistory.some(
        (entry) =>
          entry.playerId === scorerId && entry.isKick && this.currentTick - entry.tick <= 180
      );

    this.lastGoalScorerId = scorerId;
    this.lastGoalDetails = {
      scoringTeam,
      scorerName,
      assisterName,
      isOwnGoal,
      speedKmh,
      isPower: isPowerGoal,
      isCurve: isCurveGoal,
      goalX,
      goalY,
      goalExplosionId,
      goalExplosionPhysics,
      wasKicked
    };

    this.touchHistory = [];
    this.pendingShot = null;
    this.lastPassPair = null;
    this.lastTouchPlayer = null;
    this.previousTouchPlayer = null;
    this.preNetCrossingSpeed = 0;
    this.preNetIsPower = false;
    this.preNetIsCurve = false;
    this.isNeutralKickoff = false;
    this.kickoffPossessingTeam = scoringTeam === 'red' ? 'blue' : 'red';
    this.reconcileKickoffPossession();
    this.fsm.registerGoal(scoringTeam);
    if (this.fsm.state === MatchPhase.GOAL || this.fsm.state === MatchPhase.CELEBRATION) {
      const durTicks =
        this.fsm.state === MatchPhase.CELEBRATION
          ? this.fsm.victoryCelebrationDurationTicks
          : Math.max(DEFAULT_GOAL_EXPLOSION_DURATION_TICKS, this.fsm.celebrationDurationTicks);
      this.triggerGoalExplosion(
        goalX,
        goalY,
        goalExplosionPhysics,
        goalExplosionId,
        scorerId,
        durTicks
      );
    }
    if (this.fsm.state === MatchPhase.GOAL) {
      this.goalReplayClip = this.preGoalRingBuffer.slice(-180);
      this.goalReplayPostTicksRemaining = 60;
      this.goalReplayCursor = 0;
      this.goalReplayGoalFrameIndex = Math.max(1, this.goalReplayClip.length);
      this.goalReplayExplosionMeta = {
        goalX,
        goalY,
        goalExplosionId,
        goalExplosionPhysics,
        scorerId,
        isOwnGoal
      };
    }
  }

  public getMatchStats(): PlayerMatchStats[] {
    for (const [id, team] of this.playerTeams.entries()) {
      const s = this.getOrCreateStats(id);
      s.team = team as 'red' | 'blue' | 'spec';
      const name = this.playerNames.get(id);
      if (name) {
        s.playerName = name;
        s.nickname = name;
      }
      s.totalPoints = s.points;
    }
    for (const s of this.matchStats.values()) {
      s.totalPoints = s.points;
    }
    return Array.from(this.matchStats.values());
  }

  public getMVP(): PlayerMatchStats | null {
    const all = this.getMatchStats();
    let mvp: PlayerMatchStats | null = null;
    for (const s of all) {
      if (s.team === 'spec') continue;
      if (!mvp || s.points > mvp.points || (s.points === mvp.points && s.goals > mvp.goals)) {
        mvp = s;
      }
    }
    return mvp;
  }

  public resetMatchStats(): void {
    this.matchStats.clear();
    this.touchHistory = [];
    this.pendingShot = null;
    this.lastPassPair = null;
    this.lastTouchPlayer = null;
    this.previousTouchPlayer = null;
    this.lastGoalDetails = null;
    this.lastGoalScorerId = null;
    this.preGoalRingBuffer = [];
    this.goalReplayClip = [];
    this.goalReplayCursor = 0;
    this.goalReplayPostTicksRemaining = 0;
    this.goalReplayGoalFrameIndex = -1;
    this.goalReplayExplosionMeta = null;
    this.frozenVictoryStats = null;
    this.frozenVictoryMvp = null;
    this.preNetCrossingSpeed = 0;
    this.preNetIsPower = false;
    this.preNetIsCurve = false;
    for (const rt of this.playerRuntime.values()) {
      rt.lastShotTick = -9999;
      rt.lastPassTick = -9999;
      rt.lastTouchTick = -9999;
      rt.lastSaveTick = -9999;
      rt.cooldownTimer = 0;
      rt.ticksRemaining = 0;
    }
  }

  private applyDiscSnapshot(d: CompactDiscState, target: Disc, isReplayFrame: boolean): void {
    target.pos.set(d.x, d.y);
    target.prevPos.set(d.x, d.y);
    target.vel.set(d.vx, d.vy);
    if (d.id === 0 || d.team === 0) {
      target.spin = d.spin ?? 0;
      const hasSpin = Math.abs(target.spin) > 0.001;
      target.isCurving = hasSpin;
      target.isPowerShot = ((d.flags ?? 0) & (1 << 3)) !== 0;
      if (hasSpin) {
        target.isCurvingAllowed = true;
        target.magnusTimer = Math.max(
          0.08,
          ((d.dashTimer ?? 0) > 0 ? (d.dashTimer as number) : 6) / 60
        );
        if ((d.inputMask ?? 0) > 0) {
          const ownerStr = String(d.inputMask!);
          target.magnusControllerId = ownerStr;
          target.lastKickerId = ownerStr;
        }
      } else if (!isReplayFrame) {
        target.isCurvingAllowed = false;
        target.magnusTimer = 0;
        target.magnusControllerId = null;
        target.lastKickerId = null;
      }
    } else {
      if (d.stamina !== undefined) target.stamina = d.stamina;
      target.kicking = ((d.flags ?? 0) & (1 << 0)) !== 0;
      target.isDashing = ((d.flags ?? 0) & (1 << 1)) !== 0;
      target.isTurbo = isReplayFrame ? ((d.flags ?? 0) & (1 << 4)) !== 0 : false;
      target.isTyping = ((d.flags ?? 0) & (1 << 5)) !== 0;
    }
  }

  private applyReplayFrame(frame: GameStateSnapshot, stepGoalNets: boolean = false): void {
    const prevX = this.replayPrevBallX;
    const prevY = this.replayPrevBallY;

    for (let i = 0; i < frame.discs.length; i++) {
      const d = frame.discs[i]!;
      if (d.id === 0 || d.team === 0) {
        this.applyDiscSnapshot(d, this.ball, true);
      } else {
        const p = this.players.get(d.id);
        if (p) {
          this.applyDiscSnapshot(d, p, true);
        }
      }
    }

    if (stepGoalNets) {
      // Derive instantaneous replay ball velocity when recorded snapshot velocity is near zero,
      // and collide against a scratch NetBall so engine.ball stays bit-exact during replay.
      let vx = this.ball.vel.x;
      let vy = this.ball.vel.y;
      if (Math.hypot(vx, vy) < 1e-3 && prevX !== null && prevY !== null) {
        vx = (this.ball.pos.x - prevX) / CORE_DT;
        vy = (this.ball.pos.y - prevY) / CORE_DT;
      }

      this.replayNetBall.pos.x = this.ball.pos.x;
      this.replayNetBall.pos.y = this.ball.pos.y;
      this.replayNetBall.vel.x = vx;
      this.replayNetBall.vel.y = vy;
      this.replayNetBall.radius = this.ball.radius;

      for (let i = 0; i < this.world.goalNets.length; i++) {
        const net = this.world.goalNets[i]!;
        net.step(CORE_DT);
        net.checkBallCollision(this.replayNetBall);
      }

      this.replayPrevBallX = this.ball.pos.x;
      this.replayPrevBallY = this.ball.pos.y;
    }
  }

  public setState(snapshot: GameStateSnapshot): void {
    this.currentTick = snapshot.tick;
    this.fsm.currentState = snapshot.phase as MatchPhase;
    this.fsm.redScore = snapshot.redScore;
    this.fsm.blueScore = snapshot.blueScore;
    this.soundMask = snapshot.soundMask & SOUND_MASK_BITS;
    if (snapshot.isGoldenGoal !== undefined) {
      this.fsm.isOvertime = snapshot.isGoldenGoal;
    }
    if (snapshot.isNeutralKickoff !== undefined) {
      this.isNeutralKickoff = snapshot.isNeutralKickoff;
    }
    if (snapshot.kickoffPossessingTeam !== undefined) {
      this.kickoffPossessingTeam = snapshot.kickoffPossessingTeam;
    }

    this.seenPlayerIds.clear();
    for (let i = 0; i < snapshot.discs.length; i++) {
      const d = snapshot.discs[i]!;
      if (d.id === 0 || d.team === 0) {
        this.applyDiscSnapshot(d, this.ball, false);
      } else {
        this.seenPlayerIds.add(d.id);
        const teamStr: 'red' | 'blue' | 'spec' =
          d.team === 1 ? 'red' : d.team === 2 ? 'blue' : 'spec';
        let p = this.players.get(d.id);
        if (!p) {
          p = this.addPlayer(d.id, teamStr);
        } else if (this.playerTeams.get(d.id) !== teamStr) {
          this.playerTeams.set(d.id, teamStr);
          p.cGroup = teamStr === 'red' ? COLLISION_GROUP_RED : COLLISION_GROUP_BLUE;
        }
        this.applyDiscSnapshot(d, p, false);
        const rt = this.getRuntime(d.id);
        rt.ticksRemaining = d.dashTimer ?? (p.isDashing ? 1 : 0);
        rt.cooldownTimer = d.dashCooldown ?? 0;
        if (!((d.flags ?? 0) & (1 << 0))) {
          rt.kickConsumed = false;
        }
        if (d.lastAckedInputSeq !== undefined) rt.lastProcessedInputSeq = d.lastAckedInputSeq;
        rt.activeInputMask = d.inputMask ?? 0;
        rt.activeAimAngleByte = d.aimAngleByte ?? AIM_ANGLE_BYTE_NONE;
        rt.prevDashDown = Boolean(p.isDashing || (rt.activeInputMask & INPUT_FLAG_DASH) !== 0);
        if (p.isDashing) {
          const spd = Math.hypot(d.vx, d.vy);
          if (spd > 1e-3) {
            rt.dirX = d.vx / spd;
            rt.dirY = d.vy / spd;
          }
        }
      }
    }
    this.stalePlayerIds.length = 0;
    for (const existingId of this.players.keys()) {
      if (!this.seenPlayerIds.has(existingId)) {
        this.stalePlayerIds.push(existingId);
      }
    }
    for (let i = 0; i < this.stalePlayerIds.length; i++) {
      this.removePlayer(this.stalePlayerIds[i]!);
    }
  }

  public getState(): GameStateSnapshot {
    const discStates: CompactDiscState[] = [];

    let ballFlags = 0;
    if (Math.abs(this.ball.spin) > 0.001) {
      ballFlags |= (1 << 1) | (1 << 2);
    }
    if (this.ball.isPowerShot || this.ball.vel.len() >= POWER_SHOT_SPEED_THRESHOLD) {
      ballFlags |= 1 << 3;
    }

    const rawOwnerNum = Number(this.ball.magnusControllerId ?? this.ball.lastKickerId ?? 0);
    const packedMagnusOwner =
      Number.isFinite(rawOwnerNum) && rawOwnerNum > 0 ? rawOwnerNum & 0xffff : 0;
    const packedMagnusTicks = Math.max(
      0,
      Math.min(255, Math.ceil(Math.max(0, this.ball.magnusTimer) * 60))
    );

    discStates.push({
      id: this.ball.id,
      team: 0,
      x: this.ball.pos.x,
      y: this.ball.pos.y,
      vx: this.ball.vel.x,
      vy: this.ball.vel.y,
      flags: ballFlags,
      spin: this.ball.spin,
      dashTimer: packedMagnusTicks,
      inputMask: packedMagnusOwner,
      aimAngleByte: AIM_ANGLE_BYTE_NONE
    });

    for (const [id, p] of this.players.entries()) {
      const team = this.playerTeams.get(id);
      const rt = this.playerRuntime.get(id);
      let flags = 0;
      if (p.kicking) flags |= 1 << 0;
      if (p.isDashing) flags |= 1 << 1;
      if (p.isTurbo) flags |= 1 << 4;
      if (p.isTyping) flags |= 1 << 5;

      discStates.push({
        id: p.id,
        team: team === 'red' ? 1 : team === 'blue' ? 2 : 3,
        x: p.pos.x,
        y: p.pos.y,
        vx: p.vel.x,
        vy: p.vel.y,
        flags,
        stamina: p.stamina,
        dashTimer: rt ? rt.ticksRemaining : p.isDashing ? 1 : 0,
        dashCooldown: rt ? rt.cooldownTimer : 0,
        lastAckedInputSeq: rt ? rt.lastProcessedInputSeq : 0,
        inputMask: rt ? rt.activeInputMask : 0,
        aimAngleByte: rt ? rt.activeAimAngleByte : AIM_ANGLE_BYTE_NONE
      });
    }

    const elapsedSeconds =
      this.fsm.state === MatchPhase.STOP ? 0 : Math.floor(this.fsm.matchTicksElapsed / 60);

    return {
      tick: this.currentTick,
      phase: this.fsm.state,
      matchTimer: elapsedSeconds,
      redScore: this.fsm.redScore,
      blueScore: this.fsm.blueScore,
      soundMask: this.soundMask & SOUND_MASK_BITS,
      kickoffActive: this.fsm.state === MatchPhase.KICKOFF,
      isGoldenGoal: this.fsm.isOvertime,
      isNeutralKickoff: this.isNeutralKickoff,
      kickoffPossessingTeam: this.kickoffPossessingTeam,
      discs: discStates
    };
  }

  public getSnapshot(): ArrayBuffer {
    return BinaryProtocol.encodeSnapshot(this.getState());
  }

  public applyModifiers(modifiers: Partial<PhysicsModifiers> | any): void {
    this.modifiers = { ...this.modifiers, ...modifiers };

    if (this.modifiers.ballRadius !== undefined) this.ball.radius = this.modifiers.ballRadius;
    if (this.modifiers.ballMass !== undefined) this.ball.setMass(this.modifiers.ballMass);
    const ballDamping = (this.modifiers as any).ballFriction ?? this.modifiers.pitchFriction;
    if (ballDamping !== undefined) this.ball.damping = ballDamping;
    if ((this.modifiers as any).ballRestitution !== undefined)
      this.ball.bounciness = (this.modifiers as any).ballRestitution;
    if ((this.modifiers as any).kickMargin !== undefined)
      this.world.kickMargin = (this.modifiers as any).kickMargin;
    if (this.modifiers.goalCelebrationDuration !== undefined) {
      this.fsm.celebrationDurationTicks = Math.round(this.modifiers.goalCelebrationDuration * 60);
    }
    if (this.modifiers.goalLimit !== undefined) {
      this.fsm.scoreLimit = Math.max(0, Math.round(this.modifiers.goalLimit));
    }
    if (
      this.modifiers.matchTimeMinutes !== undefined &&
      Number.isFinite(this.modifiers.matchTimeMinutes)
    ) {
      this.fsm.matchTimeLimitTicks = Math.max(
        0,
        Math.round(this.modifiers.matchTimeMinutes * 3600)
      );
    }
    if (this.modifiers.goldenGoalOvertime !== undefined) {
      this.fsm.goldenGoal = this.modifiers.goldenGoalOvertime;
    }

    for (const player of this.players.values()) {
      if (this.modifiers.playerRadius !== undefined) player.radius = this.modifiers.playerRadius;
      if (this.modifiers.playerMass !== undefined) player.setMass(this.modifiers.playerMass);
      const pDamping = (this.modifiers as any).playerFriction ?? this.modifiers.pitchFriction;
      if (pDamping !== undefined) player.damping = pDamping;
    }
  }

  /**
   * Copia todo el estado dinámico hacia otro `EngineInstance` preasignado sin alocar
   * objetos en estado estacionario (Zero-Allocation para extrapolación física real).
   */
  public copyStateTo(target: EngineInstance): void {
    target.currentTick = this.currentTick;
    target.isPracticeMode = this.isPracticeMode;
    target.isNeutralKickoff = this.isNeutralKickoff;
    target.kickoffPossessingTeam = this.kickoffPossessingTeam;
    target.soundMask = 0;

    target.fsm.currentState = this.fsm.currentState;
    target.fsm.stateTicksRemaining = this.fsm.stateTicksRemaining;
    target.fsm.isOvertime = this.fsm.isOvertime;
    target.fsm.redScore = this.fsm.redScore;
    target.fsm.blueScore = this.fsm.blueScore;
    target.fsm.matchTicksElapsed = this.fsm.matchTicksElapsed;
    target.fsm.winningTeam = this.fsm.winningTeam;
    target.fsm.lastScoringTeam = this.fsm.lastScoringTeam;

    target.goalExplosion.active = this.goalExplosion.active;
    target.goalExplosion.physicsType = this.goalExplosion.physicsType;
    target.goalExplosion.explosionId = this.goalExplosion.explosionId;
    target.goalExplosion.scorerPlayerId = this.goalExplosion.scorerPlayerId;
    target.goalExplosion.originX = this.goalExplosion.originX;
    target.goalExplosion.originY = this.goalExplosion.originY;
    target.goalExplosion.tickElapsed = this.goalExplosion.tickElapsed;
    target.goalExplosion.durationTicks = this.goalExplosion.durationTicks;

    copyDiscPrimitives(this.ball, target.ball);

    this.stalePlayerIds.length = 0;
    for (const existingId of target.players.keys()) {
      if (!this.players.has(existingId)) {
        this.stalePlayerIds.push(existingId);
      }
    }
    for (let i = 0; i < this.stalePlayerIds.length; i++) {
      target.removePlayer(this.stalePlayerIds[i]!);
    }

    target.isNeutralKickoff = this.isNeutralKickoff;
    target.kickoffPossessingTeam = this.kickoffPossessingTeam;
    target.fsm.currentState = this.fsm.currentState;

    for (const [id, srcDisc] of this.players.entries()) {
      const srcTeam = this.playerTeams.get(id) ?? 'spec';
      let dstDisc = target.players.get(id);
      if (!dstDisc) {
        dstDisc = target.addPlayer(id, srcTeam);
      }
      target.playerTeams.set(id, srcTeam);
      copyDiscPrimitives(srcDisc, dstDisc);

      const srcRt = this.playerRuntime.get(id);
      if (srcRt) {
        const dstRt = target.getRuntime(id);
        dstRt.ticksRemaining = srcRt.ticksRemaining;
        dstRt.cooldownTimer = srcRt.cooldownTimer;
        dstRt.slowdownTimer = srcRt.slowdownTimer;
        dstRt.dirX = srcRt.dirX;
        dstRt.dirY = srcRt.dirY;
        dstRt.prevDashDown = srcRt.prevDashDown;
        dstRt.staminaIdleTimer = srcRt.staminaIdleTimer;
        dstRt.staminaRegenUnlocked = srcRt.staminaRegenUnlocked;
        dstRt.kickConsumed = srcRt.kickConsumed;
        dstRt.lastShotTick = srcRt.lastShotTick;
        dstRt.lastPassTick = srcRt.lastPassTick;
        dstRt.lastTouchTick = srcRt.lastTouchTick;
        dstRt.lastSaveTick = srcRt.lastSaveTick;
        dstRt.lastProcessedInputSeq = srcRt.lastProcessedInputSeq;
        dstRt.activeInputMask = srcRt.activeInputMask;
        dstRt.activeAimAngleByte = srcRt.activeAimAngleByte;
      }
    }

    target.world.isPracticeMode = this.world.isPracticeMode;
    target.world.kickMargin = this.world.kickMargin;
    target.world.magnusCoefficient = this.world.magnusCoefficient;
    if (this.world.kickoffContext?.active) {
      target.world.setKickoffContext(
        true,
        this.world.kickoffContext.possessingTeam ?? null,
        this.world.kickoffContext.centerRadius ?? (target.stadium.centerRadius || 80)
      );
    } else {
      target.world.kickoffContext = null;
    }
  }

  public setTutorialSegments(segments: Segment[]): void {
    this.clearTutorialSegments();
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg) continue;
      this.tutorialSegments.push(seg);
      this.world.addSegment(seg);
    }
  }

  public clearTutorialSegments(): void {
    for (let i = 0; i < this.tutorialSegments.length; i++) {
      this.world.removeSegment(this.tutorialSegments[i]!);
    }
    this.tutorialSegments.length = 0;
  }

  public getTutorialSegments(): readonly Segment[] {
    return this.tutorialSegments;
  }

  public resetPlayerDashState(playerId: number): void {
    const rt = this.playerRuntime.get(playerId);
    if (rt) {
      rt.ticksRemaining = 0;
      rt.cooldownTimer = 0;
      rt.slowdownTimer = 0;
      rt.dirX = 0;
      rt.dirY = 0;
    }
    const p = this.players.get(playerId);
    if (p) {
      p.isDashing = false;
    }
  }

  public isPlayerDashing(playerId: number): boolean {
    const rt = this.playerRuntime.get(playerId);
    const p = this.players.get(playerId);
    return Boolean((rt && rt.ticksRemaining > 0) || p?.isDashing);
  }

  public loadStadium(stadiumId: string): void {
    this.clearTutorialSegments();
    this.goalReplayExplosionMeta = null;
    this.goalReplayGoalFrameIndex = -1;
    this.stadium = createStadium(stadiumId);
    this.world.loadStadium(this.stadium);
    this.resetPositions();
  }
}

export {
  Vec2,
  clamp,
  lerp,
  closestPointOnSegment,
  quantizeCoord,
  dequantizeCoord,
  normalizeAngle,
  Disc,
  COLLISION_GROUP_BALL,
  COLLISION_GROUP_RED,
  COLLISION_GROUP_BLUE,
  COLLISION_GROUP_WALL,
  COLLISION_GROUP_RED_GOAL,
  COLLISION_GROUP_BLUE_GOAL,
  COLLISION_GROUP_ALL,
  POWER_SHOT_SPEED_THRESHOLD,
  copyDiscPrimitives,
  Segment,
  Plane,
  PhysicsWorld,
  PhysicsTicker,
  resolveDiscDiscCollision,
  resolveDiscSegmentCollision,
  resolveGoalAndPitchBoundaries,
  resolvePredictivePlayerCollision,
  resolvePredictiveBallCollision,
  applyPredictiveRenderSeparation,
  clampDiscToGoalAwareBounds,
  sweptCircleCircle,
  GoalNet,
  Stadium,
  STADIUM_PRESETS,
  StadiumRegistry,
  DEFAULT_STADIUM_ID,
  createStadium,
  GameFSM,
  MatchPhase,
  isFrozenMatchPhase,
  isPausedOrStoppedPhase,
  GameMatchFSM,
  GameMatchPhase,
  GameMatchState,
  toMatchPhase,
  Player,
  getDashStaminaCost,
  DASH_STAMINA_COST,
  DASH_TICKS,
  DEFAULT_DASH_DISTANCE,
  INPUT_UP,
  INPUT_DOWN,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_KICK,
  INPUT_TURBO,
  INPUT_DASH,
  INPUT_MAGNUS_LEFT,
  INPUT_MAGNUS_RIGHT,
  INPUT_TYPING,
  INPUT_MOUSE_AIM,
  GameEngine,
  SHOT_ON_GOAL_COOLDOWN_TICKS,
  COMPLETED_PASS_COOLDOWN_TICKS,
  MIN_PASS_DISTANCE_PX,
  SAVE_COOLDOWN_TICKS,
  MIN_SHOT_SPEED_PX_SEC,
  MIN_PASS_SPEED_PX_SEC,
  SHOT_STALE_TICKS,
  MIN_SAVE_SHOT_FLIGHT_PX,
  MIN_SAVE_BALL_SPEED_PX_SEC,
  ASSIST_WINDOW_TICKS,
  isBallOnGoalCorridor,
  BinaryProtocol,
  EventType,
  SoundEvent,
  InputPacket,
  SnapshotPacket,
  OP_INPUT,
  OP_INPUT_BUNDLE,
  OP_SNAPSHOT,
  OP_CHAT,
  OP_EVENT,
  OP_PING,
  OP_PONG,
  OP_KEEPALIVE,
  SOUND_KICK,
  SOUND_POST_HIT,
  SOUND_GOAL,
  SOUND_MASK_BITS,
  SNAPSHOT_FLAG_KICKOFF_ACTIVE,
  SNAPSHOT_FLAG_GOLDEN_GOAL,
  SNAPSHOT_FLAG_NEUTRAL_KICKOFF,
  SNAPSHOT_FLAG_KICKOFF_BLUE,
  INPUT_FLAG_UP,
  INPUT_FLAG_DOWN,
  INPUT_FLAG_LEFT,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_KICK,
  INPUT_FLAG_TURBO,
  INPUT_FLAG_DASH,
  INPUT_FLAG_MAGNUS_LEFT,
  INPUT_FLAG_MAGNUS_RIGHT,
  INPUT_FLAG_TYPING,
  INPUT_FLAG_MOUSE_AIM,
  INPUT_FLAG_MOUSE_ACTIVE,
  AIM_ANGLE_BYTE_NONE,
  encodeAimAngleByte,
  decodeAimAngleByte,
  DEFAULT_PHYSICS_MODIFIERS,
  DEFAULT_GAME_CONFIG,
  DEFAULT_GAMEPLAY_CONFIG,
  GAMEPLAY_CONFIG_LIMITS,
  GAMEPLAY_PRESETS,
  sanitizeGameplayConfig,
  defaultStadium,
  PLAYER_POSITIONS,
  stepPlayerKinematics,
  computeBotInput,
  DEFAULT_GOAL_EXPLOSION_DURATION_TICKS,
  createInitialGoalExplosionState,
  resetGoalExplosionState,
  triggerGoalExplosionState,
  stepGoalExplosionImpulse
};

export type {
  DiscOptions,
  SegmentOptions,
  PlaneOptions,
  PhysicsWorldConfig,
  CollisionEvent,
  KickoffPhysicsContext,
  StadiumBoundariesConfig,
  GoalNetOptions,
  NetBall,
  StadiumOptions,
  GoalDefinition,
  StadiumBallPhysics,
  StadiumPlayerPhysics,
  StadiumId,
  StadiumPreset,
  StadiumRegistryMap,
  MatchState,
  PlayerData,
  TeamType,
  GameSnapshot,
  DiscSnapshot,
  TouchHistoryEntry,
  PlayerMatchStats,
  GoalInfo,
  KickoffState,
  MatchConfig,
  PlayerInput,
  CompactDiscState,
  GameStateSnapshot,
  InputData,
  ActiveRadiusConfig,
  PhysicsModifiers,
  GameConfig,
  GameplayConfig,
  ConfigLimits,
  GameplayPreset,
  GameplayPresetId,
  PlayerPosition,
  KinematicsConfig,
  PlayerKinematicsInput,
  PlayerKinematicsState,
  StepKinematicsOptions,
  BotConfig,
  BotDifficulty,
  BotWorldPlayer,
  BotDecisionContext,
  GoalExplosionState
};

export * from './supabase/database.types.js';
export * from './supabase/postgrest.js';
export * from './economy/progression.js';
export * from './economy/catalog.js';
export * from './economy/sqlCodegen.js';
