import { Disc, COLLISION_GROUP_BALL, copyDiscPrimitives } from '../entities/Disc.js';
import { Segment } from '../entities/Segment.js';
import { GoalNet } from './GoalNet.js';
import { Stadium } from '../stadiums/Stadium.js';
import {
  resolveDiscDiscCollision,
  resolveDiscSegmentCollision,
  CollisionEvent,
  KickoffPhysicsContext
} from './ContinuousCollision.js';
import { clamp } from '../math/MathUtils.js';

const DEFAULT_NET_ELASTICITY = 0.45;
const DEFAULT_NET_DAMPING = 0.12;
const DEFAULT_GOAL_NET_K_SPRING = 0.14;
const DEFAULT_GOAL_NET_DAMPING = 0.05;

export interface PhysicsWorldConfig {
  gravityX?: number;
  gravityY?: number;
  airDensity?: number;
  netElasticity?: number;
  netDamping?: number;
  fixedDt?: number;
  maxSubsteps?: number;
  kickMargin?: number;
  magnusCoefficient?: number;
}

export class PhysicsWorld {
  /** Substeps mínimos por tick de 60 Hz (subDt = dt / 4). */
  public static readonly MIN_SUBSTEPS = 4;
  /** Pasadas completas del solver de colisiones por substep. */
  public static readonly SOLVER_ITERATIONS = 3;
  public discs: Disc[] = [];
  public segments: Segment[] = [];
  public goalNets: GoalNet[] = [];
  public readonly fixedDt: number = 1 / 60; // 60 Hz estricto e invariable
  public gravityX: number;
  public gravityY: number;
  public airDensity: number;
  public netElasticity: number;
  public netDamping: number;
  public maxSubsteps: number;
  public kickMargin: number;
  public magnusCoefficient: number;
  public onCollision?: (event: CollisionEvent) => void;
  public onSubstep?: (subDt: number) => void;
  public kickoffContext?: KickoffPhysicsContext | null = null;
  public isPracticeMode: boolean = false;
  private readonly kickoffContextPool: KickoffPhysicsContext = {
    active: false,
    possessingTeam: null,
    centerRadius: 80
  };
  private readonly dynamicDiscs: Disc[] = [];
  private readonly staticDiscs: Disc[] = [];
  private readonly dynamicDampingFactors: number[] = [];
  private readonly dampingCacheBySubsteps: Map<number, Map<number, number>> = new Map();

  constructor(config: PhysicsWorldConfig = {}) {
    this.fixedDt = 1 / 60; // Invariable
    this.gravityX = config.gravityX ?? 0;
    this.gravityY = config.gravityY ?? 0;
    this.airDensity = config.airDensity ?? 1.0;
    this.netElasticity = config.netElasticity ?? DEFAULT_NET_ELASTICITY;
    this.netDamping = config.netDamping ?? DEFAULT_NET_DAMPING;
    this.maxSubsteps = config.maxSubsteps ?? 8;
    this.kickMargin = config.kickMargin ?? 4.0;
    this.magnusCoefficient = config.magnusCoefficient ?? 0;
  }

  private computeGoalNetSpring(): number {
    return this.netElasticity === DEFAULT_NET_ELASTICITY
      ? DEFAULT_GOAL_NET_K_SPRING
      : clamp((this.netElasticity / DEFAULT_NET_ELASTICITY) * DEFAULT_GOAL_NET_K_SPRING, 0.02, 0.4);
  }

  private computeGoalNetDamping(): number {
    return this.netDamping === DEFAULT_NET_DAMPING
      ? DEFAULT_GOAL_NET_DAMPING
      : clamp((this.netDamping / DEFAULT_NET_DAMPING) * DEFAULT_GOAL_NET_DAMPING, 0.005, 0.5);
  }

  public applyGoalNetParameters(): void {
    const kSpring = this.computeGoalNetSpring();
    const damping = this.computeGoalNetDamping();
    for (const net of this.goalNets) {
      net.kSpring = kSpring;
      net.kShape = kSpring;
      net.damping = damping;
    }
  }

  public setSurfaceBounciness(wallBounciness?: number, postBounciness?: number): void {
    if (wallBounciness !== undefined) {
      for (const seg of this.segments) {
        if ((seg.cMask & COLLISION_GROUP_BALL) !== 0) seg.bounciness = wallBounciness;
      }
    }
    if (postBounciness !== undefined) {
      for (const disc of this.discs) {
        if (disc.isPost) disc.bounciness = postBounciness;
      }
    }
  }

  public addDisc(disc: Disc): void {
    if (!this.discs.includes(disc)) {
      this.discs.push(disc);
    }
  }

  public removeDisc(disc: Disc): void {
    const idx = this.discs.indexOf(disc);
    if (idx !== -1) {
      this.discs.splice(idx, 1);
    }
  }

  public addSegment(segment: Segment): void {
    segment.updateBounds();
    if (!this.segments.includes(segment)) {
      this.segments.push(segment);
    }
  }

  public removeSegment(segment: Segment): void {
    const idx = this.segments.indexOf(segment);
    if (idx !== -1) {
      this.segments.splice(idx, 1);
    }
  }

  public clearSegments(): void {
    this.segments = [];
  }

  /**
   * Carga un estadio en el mundo físico purgando muros rígidos de fondo de arco
   * e instanciando automáticamente la física elástica subamortiguada (GoalNet).
   */
  public loadStadium(stadium: Stadium): void {
    this.clearSegments();
    if (this.discs.length > 0) {
      this.discs = this.discs.filter((d) => !d.isPost);
    }

    let leftXPost = -stadium.halfWidth;
    let rightXPost = stadium.halfWidth;
    let leftYPost = stadium.goalHalfHeight;
    let rightYPost = stadium.goalHalfHeight;

    if (stadium.goals && stadium.goals.length >= 2) {
      const gRed = stadium.goals.find((g) => g.team === 'red') || stadium.goals[0];
      const gBlue = stadium.goals.find((g) => g.team === 'blue') || stadium.goals[1];
      leftXPost = Math.min(gRed.p0.x, gRed.p1.x);
      leftYPost = Math.max(Math.abs(gRed.p0.y), Math.abs(gRed.p1.y));
      rightXPost = Math.max(gBlue.p0.x, gBlue.p1.x);
      rightYPost = Math.max(Math.abs(gBlue.p0.y), Math.abs(gBlue.p1.y));
    }

    // Filtrar segmentos rígidos detrás de la línea de gol para permitir penetración del balón en red
    for (const seg of stadium.segments) {
      const minX = Math.min(seg.p0.x, seg.p1.x);
      const maxX = Math.max(seg.p0.x, seg.p1.x);
      const maxY = Math.max(Math.abs(seg.p0.y), Math.abs(seg.p1.y));

      const isLeftGoalArea = maxX < leftXPost + 1 && maxY <= leftYPost + 30;
      const isRightGoalArea = minX > rightXPost - 1 && maxY <= rightYPost + 30;

      if (isLeftGoalArea || isRightGoalArea) {
        seg.cMask = seg.cMask & ~COLLISION_GROUP_BALL;
      }
      this.addSegment(seg);
    }

    // Agregar postes físicos
    for (const post of stadium.posts) {
      post.isPost = true;
      this.addDisc(post);
    }

    // Instanciar GoalNet de caja con red elástica subamortiguada (N = 15 partículas)
    const depth = stadium.goalDepth ?? 35;
    const netKSpring = this.computeGoalNetSpring();
    const netDamping = this.computeGoalNetDamping();
    const leftNet = new GoalNet({
      side: 'left',
      mouthX: leftXPost,
      backX: leftXPost - depth,
      depth,
      topY: -leftYPost,
      bottomY: leftYPost,
      nodeCount: 15,
      kSpring: netKSpring,
      damping: netDamping
    });

    const rightNet = new GoalNet({
      side: 'right',
      mouthX: rightXPost,
      backX: rightXPost + depth,
      depth,
      topY: -rightYPost,
      bottomY: rightYPost,
      nodeCount: 15,
      kSpring: netKSpring,
      damping: netDamping
    });

    this.goalNets = [leftNet, rightNet];
  }

  public get goalNetLeft(): GoalNet | undefined {
    return this.goalNets[0];
  }

  public get goalNetRight(): GoalNet | undefined {
    return this.goalNets[1];
  }

  /**
   * Ejecuta el avance determinista del tick físico a 60 Hz.
   * Realiza Continuous Collision Detection (CCD) y substepping adaptativo
   * si la velocidad proyectada del balón supera su propio radio (evitando tunelización > 900 px/s).
   * Cuando isReplay === true, omite la simulación de malla elástica GoalNet.
   */
  public step(dt: number = this.fixedDt, isReplay: boolean = false): void {
    const actualDt = this.fixedDt; // Garantía de invariabilidad temporal 60 Hz
    const discCount = this.discs.length;
    const segCount = this.segments.length;

    // 1. Detección de velocidad máxima, particionado dinámico/estático y cálculo de substepping CCD
    let maxSpeedSq = 0;
    let minRadius = 10;
    let ball: Disc | undefined;
    const dynamicDiscs = this.dynamicDiscs;
    const staticDiscs = this.staticDiscs;
    let dynamicCount = 0;
    let staticCount = 0;

    for (let i = 0; i < discCount; i++) {
      const d = this.discs[i];
      if (d.isBall) {
        ball = d;
      }
      if (d.invMass > 0) {
        dynamicDiscs[dynamicCount++] = d;
        const speedSq = d.vel.lenSq();
        if (speedSq > maxSpeedSq) {
          maxSpeedSq = speedSq;
        }
        if (d.radius < minRadius) {
          minRadius = d.radius;
        }
      } else {
        staticDiscs[staticCount++] = d;
      }
    }
    dynamicDiscs.length = dynamicCount;
    staticDiscs.length = staticCount;

    const maxSpeed = Math.sqrt(maxSpeedSq);
    const maxDisplacement = maxSpeed * actualDt;

    // Umbral crítico: ningún desplazamiento de tick debe ser superior a 0.45 veces el radio menor (CCD)
    const criticalThreshold = minRadius * 0.45;
    const neededSubsteps = Math.ceil(maxDisplacement / criticalThreshold);
    const minSubsteps = PhysicsWorld.MIN_SUBSTEPS;
    const substeps = clamp(neededSubsteps, minSubsteps, Math.max(this.maxSubsteps, minSubsteps));
    const subDt = actualDt / substeps;

    // Cachear factores de amortiguamiento por substep antes del loop (0 llamadas a Math.pow en caliente)
    let subDampingCache = this.dampingCacheBySubsteps.get(substeps);
    if (!subDampingCache) {
      subDampingCache = new Map<number, number>();
      this.dampingCacheBySubsteps.set(substeps, subDampingCache);
    }
    const dynamicDampingFactors = this.dynamicDampingFactors;
    const invSubsteps = 1 / substeps;
    const airDensity = Math.max(0, this.airDensity);
    for (let i = 0; i < dynamicCount; i++) {
      const rawDamping = dynamicDiscs[i].damping;
      const damping =
        airDensity === 1 ? rawDamping : clamp(1 - (1 - rawDamping) * airDensity, 0, 1);
      let factor = subDampingCache.get(damping);
      if (factor === undefined) {
        factor = Math.pow(damping, invSubsteps);
        subDampingCache.set(damping, factor);
      }
      dynamicDampingFactors[i] = factor;
    }
    dynamicDampingFactors.length = dynamicCount;

    const segments = this.segments;
    const kickoffContext = this.kickoffContext;
    const gx = this.gravityX;
    const gy = this.gravityY;
    const hasGravity = gx !== 0 || gy !== 0;

    // 2. Substepping de integración y resolución de colisiones
    for (let s = 0; s < substeps; s++) {
      // Guardar posición previa y avanzar posiciones (solo discos dinámicos)
      for (let i = 0; i < dynamicCount; i++) {
        const d = dynamicDiscs[i];
        d.prevPos.copy(d.pos);
        if (hasGravity) {
          d.vel.x += gx * subDt;
          d.vel.y += gy * subDt;
        }
        d.pos.x += d.vel.x * subDt;
        d.pos.y += d.vel.y * subDt;
      }

      this.onSubstep?.(subDt);

      // Solver rígido multi-pasada: depenetración posicional 100% (disco-disco, disco-poste, disco-segmento).
      // Varias pasadas resuelven contactos encadenados (sándwich jugador-balón-pared) sin solape residual.
      // onCollision sólo se emite en la primera pasada para no duplicar eventos de toque/sonido.
      for (let pass = 0; pass < PhysicsWorld.SOLVER_ITERATIONS; pass++) {
        const onCollision = pass === 0 ? this.onCollision : undefined;

        // Dinámico vs Dinámico (orden determinista de inserción, j > i) con poda AABB escalar
        for (let i = 0; i < dynamicCount; i++) {
          const d1 = dynamicDiscs[i];
          let d1x = d1.pos.x;
          let d1y = d1.pos.y;
          const d1r = d1.radius;
          for (let j = i + 1; j < dynamicCount; j++) {
            const d2 = dynamicDiscs[j];
            const rSum = d1r + d2.radius;
            const dx = d1x - d2.pos.x;
            if (dx >= rSum || dx <= -rSum) continue;
            const dy = d1y - d2.pos.y;
            if (dy >= rSum || dy <= -rSum) continue;
            if (resolveDiscDiscCollision(d1, d2, onCollision)) {
              d1x = d1.pos.x;
              d1y = d1.pos.y;
            }
          }
        }

        // Dinámico vs Estático (postes; se omiten todos los pares estático-estático) con poda AABB escalar
        if (staticCount > 0) {
          for (let i = 0; i < dynamicCount; i++) {
            const d1 = dynamicDiscs[i];
            let d1x = d1.pos.x;
            let d1y = d1.pos.y;
            const d1r = d1.radius;
            for (let j = 0; j < staticCount; j++) {
              const d2 = staticDiscs[j];
              const rSum = d1r + d2.radius;
              const dx = d1x - d2.pos.x;
              if (dx >= rSum || dx <= -rSum) continue;
              const dy = d1y - d2.pos.y;
              if (dy >= rSum || dy <= -rSum) continue;
              if (resolveDiscDiscCollision(d1, d2, onCollision)) {
                d1x = d1.pos.x;
                d1y = d1.pos.y;
              }
            }
          }
        }

        // Dinámico vs Segmentos con poda AABB escalar
        for (let i = 0; i < dynamicCount; i++) {
          const d = dynamicDiscs[i];
          const dr = d.radius;
          let dMinX = d.pos.x - dr;
          let dMaxX = d.pos.x + dr;
          let dMinY = d.pos.y - dr;
          let dMaxY = d.pos.y + dr;
          for (let k = 0; k < segCount; k++) {
            const seg = segments[k];
            if (dMaxX <= seg.minX || dMinX >= seg.maxX || dMaxY <= seg.minY || dMinY >= seg.maxY) {
              continue;
            }
            if (resolveDiscSegmentCollision(d, seg, onCollision, kickoffContext)) {
              dMinX = d.pos.x - dr;
              dMaxX = d.pos.x + dr;
              dMinY = d.pos.y - dr;
              dMaxY = d.pos.y + dr;
            }
          }
        }
      }

      // Amortiguamiento lineal (fricción proporcional por substep cacheada)
      for (let i = 0; i < dynamicCount; i++) {
        const d = dynamicDiscs[i];
        const subDamping = dynamicDampingFactors[i];
        d.vel.x *= subDamping;
        d.vel.y *= subDamping;
      }
    }

    // 3. Aplicación de aceleración lateral continua por efecto Magnus pasivo (para EngineInstance)
    if (this.magnusCoefficient > 0 && ball && ball.spin !== 0 && !ball.isCurving) {
      const speed = ball.vel.len();
      if (speed > 1.0) {
        const ax = -ball.vel.y * ball.spin * this.magnusCoefficient;
        const ay = ball.vel.x * ball.spin * this.magnusCoefficient;
        ball.vel.x += ax * actualDt;
        ball.vel.y += ay * actualDt;
      }
      ball.spin *= 0.985;
      if (Math.abs(ball.spin) < 0.01) ball.spin = 0;
    }

    // 4. Resolución física de redes elásticas de porterías (omitida si isReplay === true)
    if (!isReplay) {
      if (this.goalNetLeft) {
        this.goalNetLeft.step(actualDt);
        if (ball) this.goalNetLeft.checkBallCollision(ball);
      }
      if (this.goalNetRight) {
        this.goalNetRight.step(actualDt);
        if (ball) this.goalNetRight.checkBallCollision(ball);
      }
    }
  }

  public isWithinKickDistance(player: Disc, ball: Disc, margin: number = this.kickMargin): boolean {
    const maxDist = player.radius + ball.radius + margin;
    const dx = ball.pos.x - player.pos.x;
    const dy = ball.pos.y - player.pos.y;
    return dx * dx + dy * dy <= maxDist * maxDist;
  }

  public resetNets(smooth: boolean = false): void {
    for (let i = 0; i < this.goalNets.length; i++) {
      this.goalNets[i].resetShape(smooth);
    }
  }

  public stepNets(dt: number = 1 / 60): void {
    for (let i = 0; i < this.goalNets.length; i++) {
      this.goalNets[i].step(dt);
    }
  }

  /** Actualiza `kickoffContext` reutilizando el objeto preasignado (0 alocaciones). */
  public setKickoffContext(
    active: boolean,
    possessingTeam: 'red' | 'blue' | null = null,
    centerRadius: number = 80
  ): void {
    if (!active) {
      this.kickoffContext = null;
      return;
    }
    this.kickoffContextPool.active = true;
    this.kickoffContextPool.possessingTeam = possessingTeam;
    this.kickoffContextPool.centerRadius = centerRadius;
    this.kickoffContext = this.kickoffContextPool;
  }

  /** Copia estado físico dinámico hacia `target` en estructuras preasignadas (Zero-Allocation). */
  public copyStateTo(target: PhysicsWorld): void {
    target.isPracticeMode = this.isPracticeMode;
    target.gravityX = this.gravityX;
    target.gravityY = this.gravityY;
    target.airDensity = this.airDensity;
    target.netElasticity = this.netElasticity;
    target.netDamping = this.netDamping;
    target.kickMargin = this.kickMargin;
    target.magnusCoefficient = this.magnusCoefficient;
    target.applyGoalNetParameters();
    if (this.kickoffContext && this.kickoffContext.active) {
      target.setKickoffContext(
        true,
        this.kickoffContext.possessingTeam ?? null,
        this.kickoffContext.centerRadius ?? 80
      );
    } else {
      target.kickoffContext = null;
    }
    const len = Math.min(this.discs.length, target.discs.length);
    for (let i = 0; i < len; i++) {
      copyDiscPrimitives(this.discs[i]!, target.discs[i]!);
    }
  }

  public shouldBypassKickoffBarrier(
    kickoffTeam: 'red' | 'blue' | null = null,
    kickoffTeamCount?: number
  ): boolean {
    if (this.isPracticeMode === true) return true;
    if (kickoffTeam !== null && kickoffTeamCount === 0) return true;
    return false;
  }

  public enforceMidfieldBarrier(
    disc: Disc,
    team: 'red' | 'blue',
    kickoffTeam: 'red' | 'blue' | null = null,
    kickoffTeamCount?: number
  ): void {
    if (this.shouldBypassKickoffBarrier(kickoffTeam, kickoffTeamCount)) return;
    PhysicsWorld.enforceMidfieldBarrierStatic(disc.pos, disc.vel, disc.radius, team);
  }

  public enforceKickoffPossessionBarrier(
    disc: Disc,
    team: 'red' | 'blue',
    centerRadius: number,
    kickoffTeam: 'red' | 'blue' | null = null,
    kickoffTeamCount?: number
  ): void {
    if (this.shouldBypassKickoffBarrier(kickoffTeam, kickoffTeamCount)) return;
    PhysicsWorld.enforceKickoffPossessionBarrierStatic(
      disc.pos,
      disc.vel,
      disc.radius,
      team,
      centerRadius
    );
  }

  public static enforceMidfieldBarrierStatic(
    pos: { x: number; y: number },
    vel: { x: number; y: number },
    r: number,
    team: 'red' | 'blue'
  ): void {
    if (team === 'red') {
      if (pos.x + r > 0) {
        pos.x = -r;
        if (vel.x > 0) vel.x = 0;
      }
    } else if (team === 'blue') {
      if (pos.x - r < 0) {
        pos.x = r;
        if (vel.x < 0) vel.x = 0;
      }
    }
  }

  public static enforceKickoffPossessionBarrierStatic(
    pos: { x: number; y: number },
    vel: { x: number; y: number },
    r: number,
    team: 'red' | 'blue',
    centerRadius: number
  ): void {
    const rInner = centerRadius - r;
    if (rInner <= 0) return;
    const ySeam = Math.sqrt(Math.max(0, rInner * rInner - r * r));
    const absY = Math.abs(pos.y);

    if (team === 'red') {
      if (absY >= ySeam) {
        if (pos.x > -r) {
          pos.x = -r;
          if (vel.x > 0) vel.x = 0;
        }
      } else {
        if (pos.x > -r) {
          const dist = Math.hypot(pos.x, pos.y);
          if (dist > rInner) {
            const factor = rInner / dist;
            pos.x *= factor;
            pos.y *= factor;
            const nx = pos.x / rInner;
            const ny = pos.y / rInner;
            const vDotN = vel.x * nx + vel.y * ny;
            if (vDotN > 0) {
              vel.x -= vDotN * nx;
              vel.y -= vDotN * ny;
            }
          }
        }
      }
    } else if (team === 'blue') {
      if (absY >= ySeam) {
        if (pos.x < r) {
          pos.x = r;
          if (vel.x < 0) vel.x = 0;
        }
      } else {
        if (pos.x < r) {
          const dist = Math.hypot(pos.x, pos.y);
          if (dist > rInner) {
            const factor = rInner / dist;
            pos.x *= factor;
            pos.y *= factor;
            const nx = pos.x / rInner;
            const ny = pos.y / rInner;
            const vDotN = vel.x * nx + vel.y * ny;
            if (vDotN > 0) {
              vel.x -= vDotN * nx;
              vel.y -= vDotN * ny;
            }
          }
        }
      }
    }
  }
}
