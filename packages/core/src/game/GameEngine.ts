import { PhysicsWorld } from '../physics/PhysicsWorld.js';
import { Stadium } from '../stadiums/Stadium.js';
import { GoalNet } from '../physics/GoalNet.js';
import { createStadium } from '../stadiums/StadiumRegistry.js';
import {
  Disc,
  COLLISION_GROUP_BALL,
  COLLISION_GROUP_RED,
  COLLISION_GROUP_BLUE,
  POWER_SHOT_SPEED_THRESHOLD,
  copyDiscPrimitives
} from '../entities/Disc.js';
import {
  Player,
  DASH_TICKS,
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
  INPUT_MOUSE_ACTIVE
} from './Player.js';
import { GameFSM, MatchPhase } from './GameFSM.js';
import {
  GameSnapshot,
  DiscSnapshot,
  MatchConfig,
  KickoffState,
  TouchHistoryEntry,
  PlayerMatchStats,
  GoalInfo
} from './GameState.js';
import {
  SOUND_KICK,
  SOUND_POST_HIT,
  SOUND_GOAL,
  PlayerInput,
  AIM_ANGLE_BYTE_NONE,
  encodeAimAngleByte
} from '../protocol/BinaryProtocol.js';
import { ScoreEventCategory } from '../protocol/ControlMessages.js';
import {
  GameplayConfig,
  DEFAULT_GAMEPLAY_CONFIG,
  sanitizeGameplayConfig,
  defaultStadium
} from './GameConfig.js';
import { Vec2 } from '../math/Vec2.js';
import { stepPlayerKinematics, type PlayerKinematicsState } from '../physics/PlayerKinematics.js';
import { resolveGoalAndPitchBoundaries } from '../physics/ContinuousCollision.js';

export const SHOT_ON_GOAL_COOLDOWN_TICKS = 240; // 4.0 segundos a 60 Hz
export const COMPLETED_PASS_COOLDOWN_TICKS = 180; // 3.0 segundos a 60 Hz
export const MIN_PASS_DISTANCE_PX = 140; // 140 px
export const SAVE_COOLDOWN_TICKS = 360; // 6.0 segundos a 60 Hz
export const MIN_SHOT_SPEED_PX_SEC = 220;
export const MIN_PASS_SPEED_PX_SEC = 90;
export const SHOT_STALE_TICKS = 120;
export const MIN_SAVE_SHOT_FLIGHT_PX = 50;
export const MIN_SAVE_BALL_SPEED_PX_SEC = 120;
export const ASSIST_WINDOW_TICKS = 420;

export function isBallOnGoalCorridor(
  ballX: number,
  ballY: number,
  vx: number,
  vy: number,
  defendingTeam: 'red' | 'blue',
  halfWidth: number,
  goalHalfHeight: number
): boolean {
  const dir = defendingTeam === 'blue' ? 1 : -1;
  if (vx * dir <= 0 || ballX * dir >= halfWidth) return false;
  const t = (halfWidth * dir - ballX) / vx;
  const yPred = ballY + vy * t;
  return Math.abs(yPred) <= goalHalfHeight;
}

export class GameEngine {
  public physicsWorld: PhysicsWorld;
  public get world(): PhysicsWorld {
    return this.physicsWorld;
  }
  public stadium: Stadium;
  public ball: Disc;
  public leftGoalNet?: GoalNet;
  public rightGoalNet?: GoalNet;
  public players: Map<string, Player> = new Map();
  public playerDiscs: Map<string, Disc> = new Map();
  private readonly discToPlayer: Map<Disc, Player> = new Map();
  private readonly postDiscs: Set<Disc> = new Set();
  public fsm: GameFSM;
  public kickoffState: KickoffState = {
    active: false,
    mode: 'NEUTRAL',
    possessingTeam: null
  };
  private lastPassPair: { pairKey: string; count: number } | null = null;

  public isPracticeMode: boolean = false;
  public tickCount: number = 0;
  public activePlayTicks: number = 0;
  public redScore: number = 0;
  public blueScore: number = 0;

  public get matchTime(): number {
    if (this.fsm.currentState === MatchPhase.STOPPED) return 0;
    return this.activePlayTicks / 60;
  }

  public get scores(): { red: number; blue: number } {
    return { red: this.redScore, blue: this.blueScore };
  }

  public get timeLimit(): number {
    return this.config.timeLimitSeconds;
  }

  public set timeLimit(seconds: number) {
    this.setTimeLimit(seconds);
  }

  public get scoreLimit(): number {
    return this.config.scoreLimit;
  }

  public set scoreLimit(goals: number) {
    this.setScoreLimit(goals);
  }

  public matchTimerSeconds: number = 180;
  public config: MatchConfig;
  public gameplayConfig: GameplayConfig;
  public lastScoringTeam: 'red' | 'blue' | null = null;
  public soundMask: number = 0;
  public isGoldenGoal: boolean = false;

  // Sistema de Puntuación Acumulativa, Historial de Contactos y Atribución
  public touchHistory: TouchHistoryEntry[] = [];
  public matchStats: Map<string, PlayerMatchStats> = new Map();
  public lastGoalInfo: GoalInfo | null = null;
  public pendingShot: {
    shooterId: string;
    shooterTeam: 'red' | 'blue';
    tick: number;
    isPower: boolean;
    isCurve: boolean;
    originX?: number;
    originY?: number;
  } | null = null;
  public lastPlayerTouchTick: Map<string, number> = new Map();

  // Event callbacks
  public onScoreEvent?: (
    playerId: string,
    text: string,
    points: number,
    x: number,
    y: number,
    color?: string,
    category?: ScoreEventCategory
  ) => void;
  public onGoal?: (scoringTeam: 'red' | 'blue', redScore: number, blueScore: number) => void;
  public onKick?: (playerDisc: Disc, ball: Disc) => void;
  public onPostHit?: (ball: Disc, post: Disc) => void;
  public onMatchEnd?: (winner: 'red' | 'blue' | null) => void;
  public onStateChange?: (state: MatchPhase) => void;

  private nextDiscId: number = 1000;
  private silentTickActive: boolean = false;
  private readonly scratchPlayerIds: Set<string> = new Set();

  constructor(
    config: Partial<MatchConfig> = {},
    gameplayConfig: Partial<GameplayConfig> = {},
    stadiumOrId: Stadium | string = defaultStadium
  ) {
    this.config = {
      scoreLimit: config.scoreLimit ?? 3,
      timeLimitSeconds: config.timeLimitSeconds ?? 180
    };
    this.matchTimerSeconds = this.config.timeLimitSeconds > 0 ? this.config.timeLimitSeconds : 0;
    this.gameplayConfig = sanitizeGameplayConfig(gameplayConfig);

    this.physicsWorld = new PhysicsWorld({
      fixedDt: 1 / 60,
      maxSubsteps: 8,
      kickMargin: this.gameplayConfig.kickMargin ?? 4.0
    });
    this.stadium = typeof stadiumOrId === 'string' ? createStadium(stadiumOrId) : stadiumOrId;
    this.fsm = new GameFSM();
    this.fsm.onStateChange = (state) => {
      this.onStateChange?.(state);
    };

    this.physicsWorld.loadStadium(this.stadium);
    this.rebuildPostIndex();
    this.leftGoalNet = this.physicsWorld.goalNets[0];
    this.rightGoalNet = this.physicsWorld.goalNets[1];

    const ballRadius = this.gameplayConfig.ballRadius;
    const ballMass = this.gameplayConfig.ballMass ?? DEFAULT_GAMEPLAY_CONFIG.ballMass;
    const ballRestitution = this.gameplayConfig.ballRestitution;
    const ballColor = this.stadium.ballPhysics?.color ?? '#FFA500';

    this.ball = new Disc({
      id: 0,
      x: 0,
      y: 0,
      radius: ballRadius,
      mass: ballMass,
      damping: this.gameplayConfig.ballFriction ?? 0.99,
      bounciness: ballRestitution,
      cGroup: COLLISION_GROUP_BALL,
      isBall: true,
      color: ballColor
    });
    this.physicsWorld.addDisc(this.ball);

    this.physicsWorld.onSubstep = () => {
      this.applyKickoffBarriers();
    };

    this.physicsWorld.onCollision = (event) => {
      if (event.type === 'disc-disc' && event.discB) {
        const isBall = event.discA === this.ball || event.discB === this.ball;
        if (isBall) {
          const otherDisc = event.discA === this.ball ? event.discB : event.discA;
          if (otherDisc.id !== this.ball.lastKickerDiscId) {
            this.ball.resetCurve();
          }

          const player = this.discToPlayer.get(otherDisc);
          if (player) {
            const incomingVx = event.preBallVx ?? this.ball.vel.x;
            const incomingVy = event.preBallVy ?? this.ball.vel.y;
            const bSpeed = Math.hypot(incomingVx, incomingVy);
            if (bSpeed >= POWER_SHOT_SPEED_THRESHOLD) {
              this.ball.isPowerShot = true;
            }
            if (this.kickoffState.active) {
              this.kickoffState.active = false;
              this.updatePhysicsKickoffContext();
            }
            if (this.fsm.currentState === MatchPhase.KICKOFF) {
              this.fsm.currentState = MatchPhase.PLAYING;
              this.fsm.stateTicksRemaining = 0;
              if (!this.silentTickActive) {
                this.onStateChange?.(this.fsm.currentState);
              }
            }
            // Contacto físico pasivo (isKick = false: nunca cuenta como tiro al arco)
            if (!this.silentTickActive) {
              this.registerBallTouch(player.id, false, incomingVx, incomingVy);
            }
          } else if (!this.silentTickActive && this.postDiscs.has(otherDisc)) {
            this.pendingShot = null;
            this.soundMask |= SOUND_POST_HIT;
            if (this.onPostHit) {
              this.onPostHit(this.ball, otherDisc);
            }
          }
        }
      } else if (event.type === 'disc-segment' && event.discA === this.ball) {
        if (!this.silentTickActive) {
          this.pendingShot = null;
        }
        this.ball.resetCurve();
      }
    };
  }

  public setTimeLimit(seconds: number): void {
    const cleanSeconds = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
    this.config.timeLimitSeconds = cleanSeconds;
    if (
      this.fsm.currentState === MatchPhase.STOPPED ||
      (this.activePlayTicks === 0 && !this.isGoldenGoal)
    ) {
      this.matchTimerSeconds = cleanSeconds > 0 ? cleanSeconds : 0;
    } else if (cleanSeconds === 0) {
      this.isGoldenGoal = false;
      this.matchTimerSeconds = Math.floor(this.activePlayTicks / 60);
    } else {
      const elapsed = Math.floor(this.activePlayTicks / 60);
      this.matchTimerSeconds = Math.max(0, cleanSeconds - elapsed);
    }
  }

  public setScoreLimit(goals: number): void {
    this.config.scoreLimit = Math.max(0, Math.round(Number.isFinite(goals) ? goals : 0));
  }

  public getTeamActiveCount(team: 'red' | 'blue'): number {
    let count = 0;
    for (const player of this.players.values()) {
      if (player.team === team) {
        count++;
      }
    }
    return count;
  }

  public canAwardPoints(): boolean {
    return this.fsm.currentState === MatchPhase.PLAYING;
  }

  public shouldBypassKickoffBarriers(): boolean {
    if (this.isPracticeMode === true) return true;
    if (
      this.kickoffState.active &&
      this.kickoffState.mode === 'TEAM_KICKOFF' &&
      this.kickoffState.possessingTeam !== null &&
      this.getTeamActiveCount(this.kickoffState.possessingTeam) === 0
    ) {
      return true;
    }
    return false;
  }

  public reconcileKickoffState(): void {
    if (!this.kickoffState.active) {
      this.updatePhysicsKickoffContext();
      return;
    }

    const redCount = this.getTeamActiveCount('red');
    const blueCount = this.getTeamActiveCount('blue');

    if (redCount === 0 && blueCount === 0) {
      this.kickoffState = {
        active: false,
        mode: 'NEUTRAL',
        possessingTeam: null
      };
      this.updatePhysicsKickoffContext();
      if (this.fsm.currentState === MatchPhase.KICKOFF && this.fsm.stateTicksRemaining <= 0) {
        this.fsm.currentState = MatchPhase.PLAYING;
      }
      return;
    }

    if (this.kickoffState.mode === 'TEAM_KICKOFF' && this.kickoffState.possessingTeam) {
      const possessingCount = this.getTeamActiveCount(this.kickoffState.possessingTeam);
      if (possessingCount === 0) {
        this.kickoffState = {
          active: true,
          mode: 'NEUTRAL',
          possessingTeam: null
        };
      }
    }

    this.updatePhysicsKickoffContext();
  }

  public getOrCreatePlayerStats(playerId: string): PlayerMatchStats {
    let stats = this.matchStats.get(playerId);
    if (!stats) {
      const player = this.players.get(playerId);
      stats = {
        playerId,
        playerName: player?.name ?? playerId,
        team: (player?.team ?? 'spec') as 'red' | 'blue' | 'spec',
        points: 0,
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
        hattrickBonus: 0
      };
      this.matchStats.set(playerId, stats);
    }
    return stats;
  }

  public checkHattrickBonus(stats: PlayerMatchStats): void {
    if (stats.hasHattrickBonus || !this.canAwardPoints()) return;
    if (stats.goals >= 3 || stats.assists >= 3 || stats.saves >= 3) {
      stats.hasHattrickBonus = true;
      stats.points += 100;
      stats.hattrickBonus = 100;
      const disc = this.playerDiscs.get(stats.playerId);
      const posX = disc ? disc.pos.x : 0;
      const posY = disc ? disc.pos.y : 0;
      this.onScoreEvent?.(
        stats.playerId,
        '¡Hattrick Bonus +100!',
        100,
        posX,
        posY,
        '#ffd700',
        'hattrick'
      );
    }
  }

  public getMVP(): PlayerMatchStats | null {
    let mvp: PlayerMatchStats | null = null;
    for (const stats of this.matchStats.values()) {
      if (stats.team === 'spec') continue;
      if (!mvp || stats.points > mvp.points) {
        mvp = stats;
      }
    }
    return mvp;
  }

  /**
   * Registra contacto o patada explícita sobre el balón.
   * - Toques otorgan 0 puntos (solo telemetría).
   * - Pase completado (+10 pts): requiere distancia >= 90 px entre compañeros distintos y cooldown de 3.0s.
   * - Tiro al arco (+20 pts): requiere isKick === true en dirección efectiva entre los tres palos rivales y cooldown de 4.0s (o tras toque rival).
   */
  public registerBallTouch(
    playerId: string,
    isKick: boolean = false,
    incomingBallVx?: number,
    incomingBallVy?: number
  ): void {
    const player = this.players.get(playerId);
    if (!player || player.team === 'spec') return;

    const playerTeam = player.team as 'red' | 'blue';
    const evalVx = isKick ? this.ball.vel.x : (incomingBallVx ?? this.ball.vel.x);
    const evalVy = isKick ? this.ball.vel.y : (incomingBallVy ?? this.ball.vel.y);
    const evalSpeed = Math.hypot(evalVx, evalVy);
    const lastTouchTick = this.lastPlayerTouchTick.get(playerId) ?? -999;
    const hasCooldownPassed = this.tickCount - lastTouchTick >= 15;

    if (hasCooldownPassed || isKick) {
      if (hasCooldownPassed) {
        this.lastPlayerTouchTick.set(playerId, this.tickCount);
        const stats = this.getOrCreatePlayerStats(playerId);
        stats.touches++;
        // Módulo 6: 0 puntos por tocar el balón (eliminado farmeo de toques)
      }

      const stats = this.getOrCreatePlayerStats(playerId);
      const disc = this.playerDiscs.get(playerId);
      const px = disc ? disc.pos.x : this.ball.pos.x;
      const py = disc ? disc.pos.y : this.ball.pos.y;

      if (this.touchHistory.length > 0) {
        const lastTouch = this.touchHistory[this.touchHistory.length - 1];
        if (lastTouch.team === playerTeam && lastTouch.playerId !== playerId) {
          const originX = lastTouch.ballX ?? px;
          const originY = lastTouch.ballY ?? py;
          const travelDist = Math.hypot(this.ball.pos.x - originX, this.ball.pos.y - originY);
          const currentSpeed = evalSpeed;
          const passerPlayer = this.players.get(lastTouch.playerId);
          const lastPassTick = passerPlayer?.lastPassAwardTick ?? -9999;

          // Anti-farmeo pareja de pases: prohibir más de 2 pases consecutivos entre la misma pareja
          const pairKey = [lastTouch.playerId, playerId].sort().join(':');
          const pairCount =
            this.lastPassPair && this.lastPassPair.pairKey === pairKey
              ? this.lastPassPair.count + 1
              : 1;

          if (
            travelDist >= MIN_PASS_DISTANCE_PX &&
            currentSpeed >= MIN_PASS_SPEED_PX_SEC &&
            this.tickCount - lastPassTick >= COMPLETED_PASS_COOLDOWN_TICKS &&
            pairCount <= 2 &&
            this.canAwardPoints()
          ) {
            this.lastPassPair = { pairKey, count: pairCount };
            if (passerPlayer) {
              passerPlayer.lastPassAwardTick = this.tickCount;
              passerPlayer.passes++;
            }
            const passerStats = this.getOrCreatePlayerStats(lastTouch.playerId);
            passerStats.passes++;
            passerStats.points += 10;
            const pDisc = this.playerDiscs.get(lastTouch.playerId);
            const ppx = pDisc ? pDisc.pos.x : px;
            const ppy = pDisc ? pDisc.pos.y : py;
            this.onScoreEvent?.(
              lastTouch.playerId,
              'Pase completado +10',
              10,
              ppx,
              ppy,
              '#00e5ff',
              'pass'
            );
          }
        } else if (lastTouch.team !== playerTeam) {
          this.lastPassPair = null;
        }
      }

      if (this.pendingShot) {
        const shot = this.pendingShot;
        this.pendingShot = null;
        if (shot.shooterTeam !== playerTeam) {
          this.lastPassPair = null;
          const interceptX = disc ? disc.pos.x : this.ball.pos.x;
          const inOwnHalf =
            (playerTeam === 'red' && interceptX <= 0) || (playerTeam === 'blue' && interceptX >= 0);
          const lastSaveTick = player.lastSaveAwardTick ?? -9999;
          const saveCooldownPassed = this.tickCount - lastSaveTick >= SAVE_COOLDOWN_TICKS;
          const elapsedShotTicks = this.tickCount - shot.tick;
          const shotSpeed = evalSpeed;
          const flightDist =
            shot.originX !== undefined && shot.originY !== undefined
              ? Math.hypot(this.ball.pos.x - shot.originX, this.ball.pos.y - shot.originY)
              : MIN_SAVE_SHOT_FLIGHT_PX;
          const onGoalCorridor = isBallOnGoalCorridor(
            this.ball.pos.x,
            this.ball.pos.y,
            evalVx,
            evalVy,
            playerTeam,
            this.stadium.halfWidth,
            this.stadium.goalHalfHeight ?? 85
          );

          if (
            inOwnHalf &&
            saveCooldownPassed &&
            elapsedShotTicks <= SHOT_STALE_TICKS &&
            shotSpeed >= MIN_SAVE_BALL_SPEED_PX_SEC &&
            flightDist >= MIN_SAVE_SHOT_FLIGHT_PX &&
            onGoalCorridor &&
            this.canAwardPoints()
          ) {
            player.lastSaveAwardTick = this.tickCount;
            stats.saves++;
            stats.points += 100;
            this.onScoreEvent?.(playerId, 'Atajada +100', 100, px, py, '#00e676', 'save');
            this.checkHattrickBonus(stats);
          }
        }
      }
    }

    const currentSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.y);
    if (currentSpeed >= POWER_SHOT_SPEED_THRESHOLD) {
      this.ball.isPowerShot = true;
    }

    if (isKick) {
      this.checkShotTrajectory(player);
    }

    const wasCurve = Boolean(
      this.ball.isCurving || this.ball.spin !== 0 || this.ball.curvePerp !== 0
    );
    const wasPower = Boolean(this.ball.isPowerShot);
    this.touchHistory.push({
      playerId,
      team: playerTeam,
      timestamp: Date.now(),
      wasCurve,
      wasPower,
      tick: this.tickCount,
      ballX: this.ball.pos.x,
      ballY: this.ball.pos.y,
      isKick
    });
    if (this.touchHistory.length > 60) {
      this.touchHistory.shift();
    }
  }

  public checkShotTrajectory(player: Player): void {
    if (!this.canAwardPoints() || (player.team !== 'red' && player.team !== 'blue')) return;
    const hw = this.stadium.halfWidth;
    const gh = this.stadium.goalHalfHeight ?? 85;
    const ballSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.y);
    if (ballSpeed < MIN_SHOT_SPEED_PX_SEC) return;

    const defendingTeam = player.team === 'red' ? 'blue' : 'red';
    const isShotOnGoal = isBallOnGoalCorridor(
      this.ball.pos.x,
      this.ball.pos.y,
      this.ball.vel.x,
      this.ball.vel.y,
      defendingTeam,
      hw,
      gh
    );

    if (!isShotOnGoal) return;
    this.lastPassPair = null;

    if (this.tickCount - player.lastShotAwardTick < SHOT_ON_GOAL_COOLDOWN_TICKS) {
      return;
    }

    player.lastShotAwardTick = this.tickCount;
    const shooterStats = this.getOrCreatePlayerStats(player.id);
    shooterStats.shots++;
    shooterStats.shotsNormal = (shooterStats.shotsNormal || 0) + 1;
    shooterStats.points += 20;
    player.shots++;
    const shooterDisc = this.playerDiscs.get(player.id);
    const sx = shooterDisc ? shooterDisc.pos.x : this.ball.pos.x;
    const sy = shooterDisc ? shooterDisc.pos.y : this.ball.pos.y;
    this.onScoreEvent?.(player.id, 'Tiro al arco +20', 20, sx, sy, '#ffbe0b', 'shot');
    this.pendingShot = {
      shooterId: player.id,
      shooterTeam: player.team,
      tick: this.tickCount,
      isPower: this.ball.isPowerShot,
      isCurve: Boolean(this.ball.isCurving || this.ball.spin !== 0),
      originX: this.ball.pos.x,
      originY: this.ball.pos.y
    };
  }

  public addPlayer(player: Player): void {
    this.players.set(player.id, player);
    if (player.team !== 'spec') {
      this.spawnPlayerDisc(player);
    }
  }

  public removePlayer(playerId: string): void {
    const disc = this.playerDiscs.get(playerId);
    if (disc) {
      this.physicsWorld.removeDisc(disc);
      this.playerDiscs.delete(playerId);
      this.discToPlayer.delete(disc);
    }
    this.players.delete(playerId);
    this.reconcileKickoffState();
  }

  public updateConfig(newConfig: Partial<MatchConfig>): void {
    if (newConfig.scoreLimit !== undefined) {
      this.setScoreLimit(newConfig.scoreLimit);
    }
    if (newConfig.timeLimitSeconds !== undefined) {
      this.setTimeLimit(newConfig.timeLimitSeconds);
    }
  }

  public setGameplayConfig(newConfig: Partial<GameplayConfig>): void {
    const merged: Partial<GameplayConfig> = { ...this.gameplayConfig, ...newConfig };
    if (
      typeof newConfig.dashesPerFullBar === 'number' &&
      newConfig.dashStaminaCost === undefined &&
      newConfig.dashesPerFullBar !== this.gameplayConfig.dashesPerFullBar
    ) {
      delete merged.dashStaminaCost;
    } else if (
      typeof newConfig.dashStaminaCost === 'number' &&
      newConfig.dashesPerFullBar === undefined &&
      newConfig.dashStaminaCost !== this.gameplayConfig.dashStaminaCost
    ) {
      delete merged.dashesPerFullBar;
    }
    this.gameplayConfig = sanitizeGameplayConfig(merged);
    if (this.ball) {
      this.ball.radius = this.gameplayConfig.ballRadius;
      this.ball.bounciness = this.gameplayConfig.ballRestitution;
      if (this.gameplayConfig.ballMass !== undefined) {
        this.ball.setMass(this.gameplayConfig.ballMass);
      }
      if (this.gameplayConfig.ballFriction !== undefined) {
        this.ball.damping = this.gameplayConfig.ballFriction;
      }
    }
    for (const disc of this.playerDiscs.values()) {
      disc.radius = this.gameplayConfig.playerRadius;
      if (this.gameplayConfig.playerMass !== undefined) {
        disc.setMass(this.gameplayConfig.playerMass);
      }
      if (this.gameplayConfig.playerFriction !== undefined) {
        disc.damping = this.gameplayConfig.playerFriction;
      }
    }
    this.physicsWorld.kickMargin = this.gameplayConfig.kickMargin ?? 4.0;
  }

  private rebuildPostIndex(): void {
    this.postDiscs.clear();
    for (let i = 0; i < this.stadium.posts.length; i++) {
      this.postDiscs.add(this.stadium.posts[i]);
    }
  }

  public setupGoalNets(): void {
    if (this.physicsWorld.goalNets.length === 2) {
      this.leftGoalNet = this.physicsWorld.goalNets[0];
      this.rightGoalNet = this.physicsWorld.goalNets[1];
      return;
    }
    this.physicsWorld.loadStadium(this.stadium);
    this.rebuildPostIndex();
    this.leftGoalNet = this.physicsWorld.goalNets[0];
    this.rightGoalNet = this.physicsWorld.goalNets[1];
  }

  public setStadium(stadiumOrId: Stadium | string): void {
    if (typeof stadiumOrId === 'string') {
      this.stadium = createStadium(stadiumOrId);
    } else {
      this.stadium = stadiumOrId;
    }

    this.physicsWorld.loadStadium(this.stadium);
    this.rebuildPostIndex();
    this.leftGoalNet = this.physicsWorld.goalNets[0];
    this.rightGoalNet = this.physicsWorld.goalNets[1];
  }

  public setPlayerTeam(playerId: string, team: 'red' | 'blue' | 'spec'): void {
    const player = this.players.get(playerId);
    if (!player) return;

    const prevTeam = player.team;
    const teamChanged = prevTeam !== team;
    player.team = team;
    const stats = this.matchStats.get(playerId);
    if (stats) {
      stats.team = team;
    }
    const existingDisc = this.playerDiscs.get(playerId);

    if (team === 'spec') {
      if (existingDisc) {
        this.physicsWorld.removeDisc(existingDisc);
        this.playerDiscs.delete(playerId);
        this.discToPlayer.delete(existingDisc);
        player.discId = null;
      }
    } else {
      const isRed = team === 'red';
      const isMatchLive =
        this.fsm.currentState === MatchPhase.PLAYING ||
        (this.fsm.currentState === MatchPhase.KICKOFF && !this.kickoffState.active);

      if (existingDisc && !teamChanged) {
        existingDisc.radius = this.gameplayConfig.playerRadius;
        existingDisc.cGroup = isRed ? COLLISION_GROUP_RED : COLLISION_GROUP_BLUE;
        existingDisc.color = isRed ? '#e74c3c' : '#3498db';
        return;
      }

      let targetX: number;
      let targetY = 0;

      if (isMatchLive) {
        const pRadius = this.gameplayConfig.playerRadius;
        targetX = isRed
          ? -this.stadium.halfWidth + pRadius + 2
          : this.stadium.halfWidth - pRadius - 2;
        let goalY = 0;
        const maxOffset = this.stadium.goalHalfHeight ? this.stadium.goalHalfHeight * 0.8 : 40;
        for (const [otherId, otherDisc] of this.playerDiscs.entries()) {
          if (
            otherId !== playerId &&
            Math.hypot(otherDisc.pos.x - targetX, otherDisc.pos.y - goalY) < otherDisc.radius * 2
          ) {
            goalY =
              goalY === 0 ? 25 : goalY > 0 ? -goalY : Math.min(maxOffset, Math.abs(goalY) + 25);
          }
        }
        targetY = goalY;
      } else {
        const spawnDist = this.stadium.spawnDistance ?? 180;
        targetX = isRed ? -spawnDist : spawnDist;
        let teamIndex = 0;
        for (const [otherId, otherP] of this.players.entries()) {
          if (otherId !== playerId && otherP.team === team) {
            teamIndex++;
          }
        }
        targetY = teamIndex * 40 - 20 * teamIndex;
      }

      if (!existingDisc) {
        this.spawnPlayerDisc(player, targetX, targetY);
      } else {
        existingDisc.radius = this.gameplayConfig.playerRadius;
        existingDisc.cGroup = isRed ? COLLISION_GROUP_RED : COLLISION_GROUP_BLUE;
        existingDisc.color = isRed ? '#e74c3c' : '#3498db';
        existingDisc.pos.set(targetX, targetY);
        existingDisc.prevPos.set(targetX, targetY);
        existingDisc.vel.set(0, 0);
      }
    }

    if (this.kickoffState.active) {
      this.reconcileKickoffState();
    }

    if (this.fsm.currentState === MatchPhase.PLAYING) {
      this.checkMatchConclusion();
    }
  }

  private spawnPlayerDisc(player: Player, spawnX?: number, spawnY?: number): Disc {
    const isRed = player.team === 'red';
    const discId = this.nextDiscId++;
    const spawnDist = this.stadium.spawnDistance ?? 180;
    const defaultX = isRed ? -spawnDist : spawnDist;
    const disc = new Disc({
      id: discId,
      x: spawnX ?? defaultX,
      y: spawnY ?? (isRed ? -60 : 60),
      radius: this.gameplayConfig.playerRadius,
      mass: this.gameplayConfig.playerMass ?? 2,
      damping: this.gameplayConfig.playerFriction ?? 0.96,
      bounciness: 0.5,
      cGroup: isRed ? COLLISION_GROUP_RED : COLLISION_GROUP_BLUE,
      isBall: false,
      color: isRed ? '#e74c3c' : '#3498db'
    });

    player.discId = discId;
    const previousDisc = this.playerDiscs.get(player.id);
    if (previousDisc) {
      this.discToPlayer.delete(previousDisc);
    }
    this.playerDiscs.set(player.id, disc);
    this.discToPlayer.set(disc, player);
    this.physicsWorld.addDisc(disc);
    return disc;
  }

  public startMatch(): void {
    this.redScore = 0;
    this.blueScore = 0;
    this.lastScoringTeam = null;
    this.isGoldenGoal = false;
    this.touchHistory = [];
    this.matchStats.clear();
    this.lastGoalInfo = null;
    this.pendingShot = null;
    this.lastPassPair = null;
    this.lastPlayerTouchTick.clear();
    for (const p of this.players.values()) {
      p.lastShotAwardTick = -9999;
      p.lastPassAwardTick = -9999;
      p.dashCooldownTimer = 0;
      p.dashSlowdownTimer = 0;
    }
    this.kickoffState = {
      active: true,
      mode: 'TEAM_KICKOFF',
      possessingTeam: 'red'
    };
    this.reconcileKickoffState();
    this.activePlayTicks = 0;
    this.matchTimerSeconds = this.config.timeLimitSeconds > 0 ? this.config.timeLimitSeconds : 0;
    this.resetKickoffPositions(false);
    this.fsm.startMatch();
    if (this.onStateChange) {
      this.onStateChange(this.fsm.currentState);
    }
  }

  public stopMatch(): void {
    this.redScore = 0;
    this.blueScore = 0;
    this.lastScoringTeam = null;
    this.isGoldenGoal = false;
    this.touchHistory = [];
    this.matchStats.clear();
    this.lastGoalInfo = null;
    this.pendingShot = null;
    this.lastPassPair = null;
    this.lastPlayerTouchTick.clear();
    this.kickoffState = {
      active: false,
      mode: 'NEUTRAL',
      possessingTeam: null
    };
    this.updatePhysicsKickoffContext();
    this.activePlayTicks = 0;
    this.matchTimerSeconds = 0;
    this.soundMask = 0;
    this.fsm.stopMatch();
    this.resetKickoffPositions(false);
    this.tickCount++;
    this.physicsWorld.isPracticeMode = this.isPracticeMode;
    if (this.onStateChange) {
      this.onStateChange(this.fsm.currentState);
    }
  }

  public togglePause(): void {
    if (this.fsm.currentState === MatchPhase.PLAYING) {
      this.pauseMatch();
    } else if (this.fsm.currentState === MatchPhase.PAUSED) {
      this.resumeMatch();
    }
  }

  public pauseMatch(): void {
    if (this.fsm.currentState === MatchPhase.PLAYING) {
      this.fsm.pauseMatch();
      if (this.onStateChange) {
        this.onStateChange(this.fsm.currentState);
      }
    }
  }

  public resumeMatch(): void {
    this.fsm.resumeMatch();
    if (this.onStateChange) {
      this.onStateChange(this.fsm.currentState);
    }
  }

  public resetPositionsForKickoff(smooth: boolean = true): void {
    this.resetKickoffPositions(smooth);
  }

  public resetKickoffPositions(smooth: boolean = true): void {
    if (this.physicsWorld) {
      this.physicsWorld.resetNets(smooth);
    }

    this.ball.pos.set(0, 0);
    this.ball.vel.zero();
    this.ball.prevPos.set(0, 0);
    this.ball.resetCurve();

    let redIndex = 0;
    let blueIndex = 0;

    for (const [playerId, player] of this.players.entries()) {
      player.inputMask = 0;
      player.stamina = 100;
      player.staminaIdleTimer = 0;
      player.staminaRegenUnlocked = false;
      player.kickConsumed = false;
      player.isDashing = false;
      player.dashTicksRemaining = 0;
      player.dashCooldownTimer = 0;
      player.dashSlowdownTimer = 0;
      player.isTurbo = false;
      player.triggerDash = false;
      player.aimThrottle = 0;

      const disc = this.playerDiscs.get(playerId);
      if (!disc) continue;

      disc.vel.zero();
      disc.kicking = false;
      disc.stamina = 100;
      disc.isDashing = false;
      disc.isTurbo = false;

      const spawnDist = this.stadium.spawnDistance ?? 180;
      if (player.team === 'red') {
        const offset = redIndex * 40 - 20 * redIndex;
        disc.pos.set(-spawnDist, offset);
        disc.prevPos.copy(disc.pos);
        redIndex++;
      } else if (player.team === 'blue') {
        const offset = blueIndex * 40 - 20 * blueIndex;
        disc.pos.set(spawnDist, offset);
        disc.prevPos.copy(disc.pos);
        blueIndex++;
      }
    }
  }

  public step(
    inputs: Map<string, number | PlayerInput> = new Map(),
    isExtrapolation: boolean = false
  ): void {
    this.tick(inputs, isExtrapolation);
  }

  /**
   * Deterministic 60Hz tick update. When `isExtrapolation === true`, runs physics/kinematics
   * silently while skipping GoalNet stepping, goal detection, FSM clock ticks, stats and FX.
   */
  public tick(inputs: Map<string, number | PlayerInput>, isExtrapolation: boolean = false): void {
    if (this.fsm.currentState === MatchPhase.STOPPED) {
      return;
    }
    if (this.fsm.currentState === MatchPhase.PAUSED) {
      if (!isExtrapolation) {
        this.tickCount++;
      }
      return;
    }

    const prevSilent = this.silentTickActive;
    this.silentTickActive = isExtrapolation;
    try {
      if (!isExtrapolation) {
        this.soundMask = 0;
      }
      this.tickCount++;
      this.physicsWorld.isPracticeMode = this.isPracticeMode;

      if (this.fsm.currentState === MatchPhase.COUNTDOWN) {
        if (isExtrapolation) {
          return;
        }
        this.physicsWorld.stepNets(1 / 60);
        const wasResumingFromPause = this.fsm.isResumingFromPause;
        if (this.fsm.stateTicksRemaining > 0) {
          const transitioned = this.fsm.tick();
          if (transitioned) {
            if (!wasResumingFromPause) {
              this.physicsWorld.resetNets(false);
            }
            if (this.onStateChange) {
              this.onStateChange(this.fsm.currentState);
            }
          }
        }
        if (wasResumingFromPause || inputs.size === 0) {
          return;
        }
      }

      if (
        !isExtrapolation &&
        this.fsm.currentState === MatchPhase.PLAYING &&
        !this.kickoffState.active
      ) {
        this.activePlayTicks++;
        if (this.activePlayTicks % 60 === 0) {
          if (this.isGoldenGoal) {
            this.matchTimerSeconds++;
          } else if (this.config.timeLimitSeconds > 0) {
            if (this.matchTimerSeconds > 0) {
              this.matchTimerSeconds--;
              if (this.matchTimerSeconds === 0) {
                this.checkMatchConclusion();
              }
            }
          } else {
            this.matchTimerSeconds++;
          }
        }
      }

      const dt = 1 / 60;
      const kickStrength = (this.gameplayConfig.kickStrength / 4.545) * 450.0;
      const kickMargin = this.gameplayConfig.kickMargin ?? 4.0;

      for (const [playerId, player] of this.players.entries()) {
        const disc = this.playerDiscs.get(playerId);
        if (!disc) continue;

        const rawInput = inputs.get(playerId);
        let mask = 0;
        if (typeof rawInput === 'number') {
          mask = rawInput;
        } else if (rawInput && typeof rawInput === 'object') {
          mask = rawInput.inputMask ?? 0;
          if (rawInput.aimAngle !== undefined) player.aimAngle = rawInput.aimAngle;
          if (rawInput.aimThrottle !== undefined) player.aimThrottle = rawInput.aimThrottle;
          const seq = (rawInput as any).sequence ?? (rawInput as any).seq ?? (rawInput as any).tick;
          if (typeof seq === 'number') {
            player.lastProcessedInputSeq = seq >>> 0;
          }
        }

        player.inputMask = mask;
        player.isTyping = Boolean(mask & INPUT_TYPING);
        disc.isTyping = player.isTyping;

        const pState: PlayerKinematicsState = {
          pos: disc.pos,
          vel: disc.vel,
          radius: disc.radius,
          stamina: player.stamina,
          staminaIdleTimer: player.staminaIdleTimer,
          staminaRegenUnlocked: player.staminaRegenUnlocked,
          isDashing: player.isDashing,
          dashTicksRemaining: player.dashTicksRemaining,
          dashCooldownTimer: player.dashCooldownTimer,
          dashSlowdownTimer: player.dashSlowdownTimer,
          dashDirX: player.dashDirX,
          dashDirY: player.dashDirY,
          isTurbo: player.isTurbo,
          kicking: disc.kicking,
          prevDashState: player.prevDashState,
          triggerDash: player.triggerDash,
          team: player.team
        };

        stepPlayerKinematics(
          pState,
          {
            inputMask: mask,
            aimAngle: player.aimAngle,
            aimThrottle: player.aimThrottle
          },
          this.stadium,
          this.physicsWorld.kickoffContext,
          this.gameplayConfig,
          dt,
          { skipSubsteps: true }
        );

        player.stamina = pState.stamina;
        player.staminaIdleTimer = pState.staminaIdleTimer ?? 0;
        player.staminaRegenUnlocked = pState.staminaRegenUnlocked ?? false;
        player.isDashing = pState.isDashing;
        player.dashTicksRemaining = pState.dashTicksRemaining;
        player.dashCooldownTimer = pState.dashCooldownTimer;
        player.dashSlowdownTimer = pState.dashSlowdownTimer ?? 0;
        player.dashDirX = pState.dashDirX;
        player.dashDirY = pState.dashDirY;
        player.isTurbo = pState.isTurbo;
        player.prevDashState = pState.prevDashState ?? false;
        player.triggerDash = false;

        disc.stamina = player.stamina;
        disc.isDashing = player.isDashing;
        disc.isTurbo = player.isTurbo;
        disc.kicking = pState.kicking ?? false;

        const isKicking = disc.kicking;
        if (!isKicking) {
          player.kickConsumed = false;
        }
        if (isKicking && !player.kickConsumed) {
          const diffX = this.ball.pos.x - disc.pos.x;
          const diffY = this.ball.pos.y - disc.pos.y;
          const distSq = diffX * diffX + diffY * diffY;

          const kickReach = disc.radius + this.ball.radius + kickMargin;
          if (distSq <= kickReach * kickReach) {
            const dist = Math.sqrt(distSq);
            const kickDirX = dist > 1e-6 ? diffX / dist : 1;
            const kickDirY = dist > 1e-6 ? diffY / dist : 0;

            const pVelAlongKick = Math.max(0, disc.vel.x * kickDirX + disc.vel.y * kickDirY);
            let effectiveKickStrength = kickStrength + pVelAlongKick * 0.35;
            if (player.isDashing) {
              effectiveKickStrength = Math.max(
                effectiveKickStrength,
                kickStrength * 1.35 + pVelAlongKick * 0.35
              );
            } else if (player.isTurbo) {
              effectiveKickStrength = Math.max(
                effectiveKickStrength,
                kickStrength * 1.15 + pVelAlongKick * 0.35
              );
            }

            const existingBallAlongKick = Math.max(
              0,
              this.ball.vel.x * kickDirX + this.ball.vel.y * kickDirY
            );
            this.ball.vel.x = kickDirX * (effectiveKickStrength + existingBallAlongKick * 0.25);
            this.ball.vel.y = kickDirY * (effectiveKickStrength + existingBallAlongKick * 0.25);

            const minKickDist = disc.radius + this.ball.radius;
            if (dist < minKickDist) {
              this.ball.pos.x = disc.pos.x + kickDirX * minKickDist;
              this.ball.pos.y = disc.pos.y + kickDirY * minKickDist;
              resolveGoalAndPitchBoundaries(this.ball.pos, this.ball.vel, this.ball.radius, {
                halfWidth: this.stadium.halfWidth,
                halfHeight: this.stadium.halfHeight,
                goalHalfHeight: this.stadium.goalHalfHeight,
                goalDepth: this.stadium.goalDepth,
                runOff: 0,
                postRadius: this.stadium.postRadius
              });
            }

            player.kickConsumed = true;

            const bSpeedAfterKick = Math.hypot(this.ball.vel.x, this.ball.vel.y);
            const powerShotThreshold = kickStrength * 1.12;
            const isKickPowerShot = bSpeedAfterKick >= powerShotThreshold;

            this.ball.lastKickerId = player.id;
            this.ball.lastKickerDiscId = disc.id;
            this.ball.magnusControllerId = player.id;
            this.ball.magnusPressesRemaining = 2;
            this.ball.magnusTimer = 3.0;
            this.ball.lastCurveDir = 0;
            const pSpeed = Math.hypot(disc.vel.x, disc.vel.y);
            if (pSpeed > 0.1) {
              this.ball.kickerHeading = new Vec2(disc.vel.x / pSpeed, disc.vel.y / pSpeed);
            } else {
              const dLen = dist > 1e-6 ? dist : 1;
              this.ball.kickerHeading = new Vec2(diffX / dLen, diffY / dLen);
            }
            this.ball.isCurvingAllowed = true;
            this.ball.isCurving = false;
            this.ball.curvePerp = 0;
            this.ball.curveBrake = 0;
            this.ball.spin = 0;
            this.ball.isPowerShot = isKickPowerShot;

            if (this.kickoffState.active) {
              this.kickoffState.active = false;
              this.updatePhysicsKickoffContext();
            }
            if (this.fsm.currentState === MatchPhase.KICKOFF) {
              this.fsm.currentState = MatchPhase.PLAYING;
              this.fsm.stateTicksRemaining = 0;
              if (!isExtrapolation) {
                this.onStateChange?.(this.fsm.currentState);
              }
            }

            if (!isExtrapolation) {
              // Patada explícita (isKick = true -> evalúa tiro al arco con cooldown de 4.0s)
              this.registerBallTouch(player.id, true);
            }
            this.ball.isPowerShot = isKickPowerShot;

            let ex = player.curveX;
            let ey = player.curveY;
            if (player.curveInput === 1 || Boolean(player.inputMask & INPUT_MAGNUS_LEFT)) ex = -1;
            else if (
              player.curveInput === 2 ||
              player.curveInput === -1 ||
              Boolean(player.inputMask & INPUT_MAGNUS_RIGHT)
            )
              ex = 1;

            if (ex !== 0 || ey !== 0) {
              const eLen = Math.hypot(ex, ey);
              ex /= eLen;
              ey /= eLen;

              const bSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.y);
              if (bSpeed > 1e-6) {
                const ux = this.ball.vel.x / bSpeed;
                const uy = this.ball.vel.y / bSpeed;
                const cParallel = ex * ux + ey * uy;
                this.ball.curveBrake = cParallel < 0 ? Math.abs(cParallel) : 0;
              }
            }

            if (!isExtrapolation) {
              this.soundMask |= SOUND_KICK;
              if (this.onKick) {
                this.onKick(disc, this.ball);
              }
            }
          }
        }
      }

      if (this.ball.magnusTimer > 0) {
        this.ball.magnusTimer -= dt;
        if (this.ball.magnusTimer <= 0) {
          this.ball.magnusTimer = 0;
          this.ball.isCurvingAllowed = false;
          this.ball.isCurving = false;
          this.ball.curvePerp = 0;
          this.ball.spin = 0;
        }
      }

      const canMagnus = this.gameplayConfig.magnusEnabled !== false;
      const controllerId = this.ball.magnusControllerId ?? this.ball.lastKickerId;
      const kicker = controllerId ? this.players.get(controllerId) : null;
      const bSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.y);

      if (
        canMagnus &&
        this.ball.isCurvingAllowed &&
        kicker &&
        bSpeed > 0.05 &&
        this.ball.magnusTimer > 0
      ) {
        const kMagnus = this.gameplayConfig.magnusCurveStrength ?? 1.05;
        const hasZ =
          kicker.curveInput === 1 ||
          Boolean(kicker.inputMask & INPUT_MAGNUS_LEFT) ||
          kicker.curveX === -1;
        const hasC =
          kicker.curveInput === 2 ||
          kicker.curveInput === -1 ||
          Boolean(kicker.inputMask & INPUT_MAGNUS_RIGHT) ||
          kicker.curveX === 1;

        let desiredDir = 0;
        if (hasZ && !hasC) desiredDir = -1;
        else if (hasC && !hasZ) desiredDir = 1;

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
        } else if (desiredDir === 1 && this.ball.magnusTimer > 0 && this.ball.isCurvingAllowed) {
          this.ball.applyMagnusCurve(false, true, kMagnus);
        } else {
          this.ball.isCurving = false;
          this.ball.curvePerp = 0;
          this.ball.spin = 0;
        }

        if (this.ball.curveBrake > 0) {
          const ux = this.ball.vel.x / bSpeed;
          const uy = this.ball.vel.y / bSpeed;
          const aBrake = 1.8 * this.ball.curveBrake * bSpeed;
          this.ball.vel.x -= aBrake * ux * dt;
          this.ball.vel.y -= aBrake * uy * dt;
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

      if (this.ball.isPowerShot && bSpeed < kickStrength * 0.65) {
        this.ball.isPowerShot = false;
      }

      this.physicsWorld.step(1 / 60, isExtrapolation);

      if (this.ball.lastKickerDiscId !== -1) {
        this.ball.lastKickerDiscId = -1;
      }

      if (this.kickoffState.active || this.fsm.currentState === MatchPhase.KICKOFF) {
        const bSpeedSq = this.ball.vel.x * this.ball.vel.x + this.ball.vel.y * this.ball.vel.y;
        if (bSpeedSq > 0.0225) {
          this.kickoffState.active = false;
          this.updatePhysicsKickoffContext();
          if (this.fsm.currentState === MatchPhase.KICKOFF) {
            this.fsm.currentState = MatchPhase.PLAYING;
            this.fsm.stateTicksRemaining = 0;
            if (!isExtrapolation) {
              this.onStateChange?.(this.fsm.currentState);
            }
          }
        } else {
          for (const [playerId, player] of this.players.entries()) {
            if (player.team === 'spec') continue;
            const disc = this.playerDiscs.get(playerId);
            if (!disc) continue;
            const touchDist = this.ball.radius + disc.radius;
            const dx = this.ball.pos.x - disc.pos.x;
            const dy = this.ball.pos.y - disc.pos.y;
            if (dx * dx + dy * dy <= touchDist * touchDist + 1.0) {
              this.kickoffState.active = false;
              this.updatePhysicsKickoffContext();
              if (this.fsm.currentState === MatchPhase.KICKOFF) {
                this.fsm.currentState = MatchPhase.PLAYING;
                this.fsm.stateTicksRemaining = 0;
                if (!isExtrapolation) {
                  this.onStateChange?.(this.fsm.currentState);
                }
              }
              break;
            }
          }
        }
      }

      if (isExtrapolation) {
        return;
      }

      if (this.fsm.isVictoryCelebration() || this.fsm.isMatchEnded()) {
        // Score lock active during celebration/match end
      } else if (this.fsm.currentState === MatchPhase.PLAYING) {
        const goalScored = this.stadium.checkGoal(
          this.ball.pos.x,
          this.ball.pos.y,
          this.ball.radius
        );
        if (goalScored) {
          if (goalScored === 'red') {
            this.redScore++;
            this.lastScoringTeam = 'red';
          } else {
            this.blueScore++;
            this.lastScoringTeam = 'blue';
          }

          const now = Date.now();
          let scorerPlayerId: string | null = null;
          let scorerPlayerName: string = '';
          let assisterPlayerId: string | null = null;
          let assisterPlayerName: string | null = null;
          let isOwnGoal = false;
          let isPowerGoal = false;
          let isCurveGoal = false;

          const ballSpeedPxSec = Math.hypot(this.ball.vel.x, this.ball.vel.y);
          const speedKmh = Math.max(1, Math.round(ballSpeedPxSec * 0.18));

          const concedingTeam = goalScored === 'red' ? 'blue' : 'red';
          const lastTouch =
            this.touchHistory.length > 0 ? this.touchHistory[this.touchHistory.length - 1] : null;

          if (lastTouch && lastTouch.team === concedingTeam) {
            isOwnGoal = true;
            scorerPlayerId = lastTouch.playerId;
            const p = this.players.get(scorerPlayerId);
            scorerPlayerName = p?.name ?? scorerPlayerId;
            const scorerStats = this.getOrCreatePlayerStats(scorerPlayerId);
            if (this.canAwardPoints()) {
              scorerStats.points -= 50;
              scorerStats.ownGoals = (scorerStats.ownGoals || 0) + 1;
              const scDisc = this.playerDiscs.get(scorerPlayerId);
              const scX = scDisc ? scDisc.pos.x : this.ball.pos.x;
              const scY = scDisc ? scDisc.pos.y : this.ball.pos.y;
              this.onScoreEvent?.(
                scorerPlayerId,
                'Autogol -50',
                -50,
                scX,
                scY,
                '#ff4757',
                'ownGoal'
              );
            }
          } else {
            let scorerIndex = -1;
            for (let i = this.touchHistory.length - 1; i >= 0; i--) {
              if (this.touchHistory[i].team === goalScored) {
                scorerIndex = i;
                scorerPlayerId = this.touchHistory[i].playerId;
                const p = this.players.get(scorerPlayerId);
                scorerPlayerName = p?.name ?? scorerPlayerId;
                if (p) p.goals++;
                const scorerStats = this.getOrCreatePlayerStats(scorerPlayerId);
                scorerStats.goals++;

                isPowerGoal = Boolean(
                  this.ball.isPowerShot ||
                  Math.hypot(this.ball.vel.x, this.ball.vel.y) >= POWER_SHOT_SPEED_THRESHOLD ||
                  this.touchHistory[i].wasPower
                );

                isCurveGoal = Boolean(
                  (this.ball.spin !== undefined && Math.abs(this.ball.spin) > 0.001) ||
                  this.ball.isCurving ||
                  this.touchHistory[i].wasCurve
                );

                const scDisc = this.playerDiscs.get(scorerPlayerId);
                const scX = scDisc ? scDisc.pos.x : this.ball.pos.x;
                const scY = scDisc ? scDisc.pos.y : this.ball.pos.y;

                if (this.canAwardPoints()) {
                  let goalPts = 100;
                  let goalLabel = '¡Gol! +100';
                  if (isPowerGoal && isCurveGoal) {
                    goalPts = 160;
                    goalLabel = '¡Golazo Potencia y Efecto! +160';
                    scorerStats.powerGoals = (scorerStats.powerGoals || 0) + 1;
                    scorerStats.curveGoals = (scorerStats.curveGoals || 0) + 1;
                  } else if (isPowerGoal) {
                    goalPts = 130;
                    goalLabel = '¡Gol de Potencia! +130';
                    scorerStats.powerGoals = (scorerStats.powerGoals || 0) + 1;
                  } else if (isCurveGoal) {
                    goalPts = 130;
                    goalLabel = '¡Gol con Efecto! +130';
                    scorerStats.curveGoals = (scorerStats.curveGoals || 0) + 1;
                  }
                  scorerStats.points += goalPts;
                  this.onScoreEvent?.(
                    scorerPlayerId,
                    goalLabel,
                    goalPts,
                    scX,
                    scY,
                    '#ffd700',
                    'goal'
                  );
                  this.checkHattrickBonus(scorerStats);
                }
                break;
              }
            }

            if (scorerIndex > 0) {
              for (let i = scorerIndex - 1; i >= 0; i--) {
                const touch = this.touchHistory[i];
                if (touch.team !== goalScored) {
                  break;
                }
                if (touch.playerId !== scorerPlayerId && touch.team === goalScored) {
                  const dtTicks = this.tickCount - touch.tick;
                  if (dtTicks <= ASSIST_WINDOW_TICKS) {
                    assisterPlayerId = touch.playerId;
                    const ap = this.players.get(assisterPlayerId);
                    assisterPlayerName = ap?.name ?? assisterPlayerId;
                    if (ap) ap.assists++;
                    const assisterStats = this.getOrCreatePlayerStats(assisterPlayerId);
                    assisterStats.assists++;
                    const asDisc = this.playerDiscs.get(assisterPlayerId);
                    const asX = asDisc ? asDisc.pos.x : this.ball.pos.x;
                    const asY = asDisc ? asDisc.pos.y : this.ball.pos.y;

                    if (this.canAwardPoints()) {
                      if (touch.wasCurve) {
                        assisterStats.curveAssists = (assisterStats.curveAssists || 0) + 1;
                        assisterStats.points += 70;
                        this.onScoreEvent?.(
                          assisterPlayerId,
                          'Asistencia con Efecto +70',
                          70,
                          asX,
                          asY,
                          '#00e5ff',
                          'assist'
                        );
                      } else {
                        assisterStats.assistsNormal = (assisterStats.assistsNormal || 0) + 1;
                        assisterStats.points += 50;
                        this.onScoreEvent?.(
                          assisterPlayerId,
                          'Asistencia +50',
                          50,
                          asX,
                          asY,
                          '#00e5ff',
                          'assist'
                        );
                      }
                      this.checkHattrickBonus(assisterStats);
                    }
                  }
                  break;
                }
              }
            }
          }

          this.lastGoalInfo = {
            scorerId: scorerPlayerId ?? '',
            scorerName: isOwnGoal
              ? `${scorerPlayerName} (Autogol)`
              : scorerPlayerName || (goalScored === 'red' ? 'Equipo Rojo' : 'Equipo Azul'),
            assisterId: assisterPlayerId,
            assisterName: assisterPlayerName,
            team: goalScored,
            speedKmh,
            isPower: isPowerGoal,
            isCurve: isCurveGoal
          };

          this.pendingShot = null;

          this.soundMask |= SOUND_GOAL;
          if (this.onGoal) {
            this.onGoal(goalScored, this.redScore, this.blueScore);
          }

          if (this.isGoldenGoal) {
            this.fsm.startVictoryCelebration(goalScored, 300);
            if (this.onStateChange) {
              this.onStateChange(this.fsm.currentState);
            }
          } else {
            const matchEnded = this.checkMatchConclusion();
            if (!matchEnded) {
              this.fsm.startGoalCelebration(180);
              if (this.onStateChange) {
                this.onStateChange(this.fsm.currentState);
              }
            }
          }
        }
      }

      if (this.fsm.currentState === MatchPhase.GOAL_CELEBRATION) {
        const transitioned = this.fsm.tick();
        if (transitioned) {
          const possessingTeam =
            this.lastScoringTeam === 'red'
              ? 'blue'
              : this.lastScoringTeam === 'blue'
                ? 'red'
                : null;
          this.kickoffState = {
            active: true,
            mode: possessingTeam ? 'TEAM_KICKOFF' : 'NEUTRAL',
            possessingTeam
          };
          this.reconcileKickoffState();
          this.lastScoringTeam = null;
          this.resetPositionsForKickoff(true);
          if (this.onStateChange) {
            this.onStateChange(this.fsm.currentState);
          }
        }
      } else if (
        this.fsm.currentState === MatchPhase.VICTORY_CELEBRATION ||
        this.fsm.currentState === MatchPhase.MATCH_ENDED
      ) {
        const transitioned = this.fsm.tick();
        if (transitioned) {
          if (this.onMatchEnd) {
            this.onMatchEnd(this.fsm.winningTeam);
          }
          if (this.onStateChange) {
            this.onStateChange(this.fsm.currentState);
          }
        }
      }
    } finally {
      this.silentTickActive = prevSilent;
    }
  }

  public checkMatchConclusion(): boolean {
    if (this.config.scoreLimit > 0) {
      if (this.redScore >= this.config.scoreLimit) {
        this.fsm.startVictoryCelebration('red', 300);
        if (this.onStateChange) this.onStateChange(this.fsm.currentState);
        return true;
      } else if (this.blueScore >= this.config.scoreLimit) {
        this.fsm.startVictoryCelebration('blue', 300);
        if (this.onStateChange) this.onStateChange(this.fsm.currentState);
        return true;
      }
    }
    if (this.config.timeLimitSeconds > 0 && this.matchTimerSeconds <= 0 && !this.isGoldenGoal) {
      if (this.redScore === this.blueScore) {
        this.isGoldenGoal = true;
        this.matchTimerSeconds = 0;
        return false;
      } else {
        const winner = this.redScore > this.blueScore ? 'red' : 'blue';
        this.fsm.startVictoryCelebration(winner, 300);
        if (this.onStateChange) this.onStateChange(this.fsm.currentState);
        return true;
      }
    }
    return false;
  }

  public getSnapshot(): GameSnapshot {
    const isFrozen =
      this.fsm.currentState !== MatchPhase.PLAYING &&
      this.fsm.currentState !== MatchPhase.GOAL_CELEBRATION &&
      this.fsm.currentState !== MatchPhase.VICTORY_CELEBRATION;
    const discSnapshots: DiscSnapshot[] = [];

    const kickerDiscId =
      this.ball.lastKickerDiscId !== -1
        ? this.ball.lastKickerDiscId
        : this.ball.lastKickerId
          ? (this.playerDiscs.get(this.ball.lastKickerId)?.id ?? null)
          : null;

    discSnapshots.push({
      id: this.ball.id,
      team: 0,
      x: this.ball.pos.x,
      y: this.ball.pos.y,
      vx: isFrozen ? 0 : this.ball.vel.x,
      vy: isFrozen ? 0 : this.ball.vel.y,
      radius: this.ball.radius,
      kicking: false,
      avatar: '',
      isSpinActive: Math.abs(this.ball.spin) > 0.001,
      isCurvingAllowed: this.ball.isCurvingAllowed,
      isPowerShot: this.ball.isPowerShot,
      lastKickerId: kickerDiscId,
      curveFactor: Math.round(this.ball.curvePerp * 10),
      spin: this.ball.spin,
      inputMask: 0,
      aimAngleByte: AIM_ANGLE_BYTE_NONE
    });

    for (const [playerId, player] of this.players.entries()) {
      const disc = this.playerDiscs.get(playerId);
      if (disc) {
        discSnapshots.push({
          id: disc.id,
          team: player.team === 'red' ? 1 : 2,
          x: disc.pos.x,
          y: disc.pos.y,
          vx: isFrozen ? 0 : disc.vel.x,
          vy: isFrozen ? 0 : disc.vel.y,
          radius: disc.radius,
          kicking: disc.kicking,
          avatar: player.avatar,
          stamina: player.stamina,
          isDashing: player.isDashing,
          isTurbo: player.isTurbo,
          isTyping: disc.isTyping,
          lastAckedInputSeq: player.lastProcessedInputSeq >>> 0,
          dashTimer: player.dashTicksRemaining,
          dashCooldown: player.dashCooldownTimer,
          inputMask: player.inputMask & 0xffff,
          aimAngleByte: encodeAimAngleByte(player.aimAngle, player.aimThrottle)
        });
      }
    }

    let targetTeam = 0;
    if (this.fsm.currentState === MatchPhase.GOAL_CELEBRATION) {
      targetTeam = this.lastScoringTeam === 'red' ? 1 : this.lastScoringTeam === 'blue' ? 2 : 0;
    } else if (
      this.fsm.currentState === MatchPhase.VICTORY_CELEBRATION ||
      this.fsm.currentState === MatchPhase.MATCH_ENDED
    ) {
      targetTeam = this.fsm.winningTeam === 'red' ? 1 : this.fsm.winningTeam === 'blue' ? 2 : 0;
    }

    const subStateTimer = this.fsm.stateTicksRemaining > 0 ? this.fsm.stateTicksRemaining / 60 : 0;

    return {
      tick: this.tickCount,
      matchPhase: this.fsm.currentState,
      timerSeconds: this.matchTimerSeconds,
      subStateTimer,
      targetTeam,
      scoreRed: this.redScore,
      scoreBlue: this.blueScore,
      soundMask: this.soundMask,
      kickoffActive: this.kickoffState.active,
      kickoffMode: this.kickoffState.mode,
      possessingTeam: this.kickoffState.possessingTeam,
      isGoldenGoal: this.isGoldenGoal,
      discs: discSnapshots,
      lastGoal: this.lastGoalInfo,
      matchStats: Array.from(this.matchStats.values()),
      mvpPlayerId: this.getMVP()?.playerId ?? null,

      // Compatibilidad
      matchState: this.fsm.currentState,
      matchTimerSeconds: this.matchTimerSeconds,
      redScore: this.redScore,
      blueScore: this.blueScore,
      countdownSeconds: this.fsm.countdownSeconds
    };
  }

  public updatePhysicsKickoffContext(): void {
    if (
      this.kickoffState.active &&
      this.kickoffState.possessingTeam &&
      !this.shouldBypassKickoffBarriers()
    ) {
      this.physicsWorld.kickoffContext = {
        active: true,
        possessingTeam: this.kickoffState.possessingTeam,
        centerRadius: this.stadium.centerRadius ?? 80
      };
    } else {
      this.physicsWorld.kickoffContext = null;
    }
  }

  public applyKickoffBarriers(): void {
    if (!this.kickoffState.active || this.shouldBypassKickoffBarriers()) {
      if (this.physicsWorld.kickoffContext) {
        this.physicsWorld.kickoffContext = null;
      }
      return;
    }

    this.updatePhysicsKickoffContext();

    const centerR = (this.stadium as any).kickoffResetRadius ?? this.stadium.centerRadius ?? 80;

    for (const [playerId, player] of this.players.entries()) {
      if (player.team === 'spec') continue;
      const disc = this.playerDiscs.get(playerId);
      if (!disc) continue;

      const r = disc.radius;

      if (this.kickoffState.mode === 'TEAM_KICKOFF' && this.kickoffState.possessingTeam) {
        const isPossessing = player.team === this.kickoffState.possessingTeam;

        if (isPossessing) {
          this.physicsWorld.enforceKickoffPossessionBarrier(
            disc,
            player.team as 'red' | 'blue',
            centerR
          );
        } else {
          if (player.team === 'red') {
            if (disc.pos.x > -r) {
              disc.pos.x = -r;
              if (disc.vel.x > 0) disc.vel.x = 0;
            }
          } else if (player.team === 'blue') {
            if (disc.pos.x < r) {
              disc.pos.x = r;
              if (disc.vel.x < 0) disc.vel.x = 0;
            }
          }

          const limitR = centerR + r;
          const px = disc.pos.x;
          const py = disc.pos.y;
          const distSq = px * px + py * py;

          if (distSq < limitR * limitR) {
            const dist = Math.sqrt(distSq);
            if (dist > 1e-6) {
              const nx = px / dist;
              const ny = py / dist;
              disc.pos.x = nx * limitR;
              disc.pos.y = ny * limitR;

              const vDotN = disc.vel.x * nx + disc.vel.y * ny;
              if (vDotN < 0) {
                disc.vel.x -= vDotN * nx;
                disc.vel.y -= vDotN * ny;
              }
            } else {
              const dirX = player.team === 'red' ? -1 : 1;
              disc.pos.x = dirX * limitR;
              disc.pos.y = 0;
              if (player.team === 'red' && disc.vel.x > 0) disc.vel.x = 0;
              if (player.team === 'blue' && disc.vel.x < 0) disc.vel.x = 0;
            }

            if (player.team === 'red' && disc.pos.x > -r) {
              disc.pos.x = -r;
              if (disc.vel.x > 0) disc.vel.x = 0;
            } else if (player.team === 'blue' && disc.pos.x < r) {
              disc.pos.x = r;
              if (disc.vel.x < 0) disc.vel.x = 0;
            }
          }
        }
      } else {
        this.physicsWorld.enforceMidfieldBarrier(disc, player.team as 'red' | 'blue');
      }
    }
  }

  public shouldBroadcastSnapshot(tickIndex: number): boolean {
    if (this.players.size <= 3) {
      return true;
    }
    return tickIndex % 2 === 0;
  }

  public getAdaptiveSnapshotRate(): number {
    return this.players.size <= 3 ? 60 : 30;
  }

  /** Copia el estado dinámico hacia otro `GameEngine` preasignado sin alocar en caliente. */
  public copyStateTo(target: GameEngine): void {
    target.tickCount = this.tickCount;
    target.activePlayTicks = this.activePlayTicks;
    target.redScore = this.redScore;
    target.blueScore = this.blueScore;
    target.matchTimerSeconds = this.matchTimerSeconds;
    target.isPracticeMode = this.isPracticeMode;
    target.isGoldenGoal = this.isGoldenGoal;
    target.lastScoringTeam = this.lastScoringTeam;

    target.fsm.currentState = this.fsm.currentState;
    target.fsm.stateTicksRemaining = this.fsm.stateTicksRemaining;
    target.fsm.countdownSeconds = this.fsm.countdownSeconds;
    target.fsm.winningTeam = this.fsm.winningTeam;
    target.fsm.isResumingFromPause = this.fsm.isResumingFromPause;

    target.kickoffState.active = this.kickoffState.active;
    target.kickoffState.mode = this.kickoffState.mode;
    target.kickoffState.possessingTeam = this.kickoffState.possessingTeam;

    copyDiscPrimitives(this.ball, target.ball);

    this.scratchPlayerIds.clear();
    for (const [playerId, srcPlayer] of this.players.entries()) {
      this.scratchPlayerIds.add(playerId);
      const srcDisc = this.playerDiscs.get(playerId);
      let dstPlayer = target.players.get(playerId);
      if (!dstPlayer) {
        dstPlayer = new Player({
          id: srcPlayer.id,
          name: srcPlayer.name,
          team: srcPlayer.team,
          avatar: srcPlayer.avatar,
          isAdmin: srcPlayer.isAdmin
        });
        target.addPlayer(dstPlayer);
      }
      dstPlayer.team = srcPlayer.team;
      dstPlayer.inputMask = srcPlayer.inputMask;
      dstPlayer.aimAngle = srcPlayer.aimAngle;
      dstPlayer.aimThrottle = srcPlayer.aimThrottle;
      dstPlayer.stamina = srcPlayer.stamina;
      dstPlayer.staminaIdleTimer = srcPlayer.staminaIdleTimer;
      dstPlayer.staminaRegenUnlocked = srcPlayer.staminaRegenUnlocked;
      dstPlayer.kickConsumed = srcPlayer.kickConsumed;
      dstPlayer.isDashing = srcPlayer.isDashing;
      dstPlayer.dashTicksRemaining = srcPlayer.dashTicksRemaining;
      dstPlayer.dashCooldownTimer = srcPlayer.dashCooldownTimer;
      dstPlayer.dashSlowdownTimer = srcPlayer.dashSlowdownTimer;
      dstPlayer.dashDirX = srcPlayer.dashDirX;
      dstPlayer.dashDirY = srcPlayer.dashDirY;
      dstPlayer.isTurbo = srcPlayer.isTurbo;
      dstPlayer.prevDashState = srcPlayer.prevDashState;
      dstPlayer.triggerDash = srcPlayer.triggerDash;
      dstPlayer.isTyping = srcPlayer.isTyping;
      dstPlayer.curveInput = srcPlayer.curveInput;
      dstPlayer.curveX = srcPlayer.curveX;
      dstPlayer.curveY = srcPlayer.curveY;
      dstPlayer.lastProcessedInputSeq = srcPlayer.lastProcessedInputSeq;

      const dstDisc = target.playerDiscs.get(playerId);
      if (srcDisc && dstDisc) {
        copyDiscPrimitives(srcDisc, dstDisc);
      }
    }

    for (const existingId of target.players.keys()) {
      if (!this.scratchPlayerIds.has(existingId)) {
        target.removePlayer(existingId);
      }
    }

    target.fsm.currentState = this.fsm.currentState;
    target.kickoffState.active = this.kickoffState.active;
    target.kickoffState.mode = this.kickoffState.mode;
    target.kickoffState.possessingTeam = this.kickoffState.possessingTeam;

    target.physicsWorld.isPracticeMode = this.physicsWorld.isPracticeMode;
    target.updatePhysicsKickoffContext();
  }
}
