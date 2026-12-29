/**
 * VFXRegistry.ts — Motor de VFX Customizables Zero-GC y Zero-shadowBlur.
 *
 * Implementa:
 * - Object Pooling estricto preasignado para partículas, anillos/flashes y rayos/haces
 * - Renderizado en dos capas de profundidad: `renderUnder` (debajo de jugadores/balón) y `renderOver` (encima)
 * - 6 estilos de Turbo masivos y escandalosos emitidos estrictamente en LAYER_UNDER
 * - 6 estilos de Efecto Magnus multicapa
 * - 6 Explosiones de Gol cinematográficas multietapa estilo Rocket League
 * - Selector competitivo: 'all' | 'self_only' | 'basic'
 * - Cero `ctx.shadowBlur` / `ctx.shadowColor` en todo el renderizado
 */

export type VfxCosmeticMode = 'all' | 'self_only' | 'basic';

export type TurboSkinId =
  | 'turbo_classic'
  | 'turbo_lightning'
  | 'turbo_solar_fire'
  | 'turbo_cyber_glitch'
  | 'turbo_frost'
  | 'turbo_prismatic';

export type MagnusSkinId =
  | 'magnus_cyan'
  | 'magnus_helix'
  | 'magnus_arc_lightning'
  | 'magnus_golden_comet'
  | 'magnus_tactical_laser'
  | 'magnus_violet_flame';

export type GoalExplosionSkinId =
  | 'explosion_cyber_wave'
  | 'explosion_supernova'
  | 'explosion_storm'
  | 'explosion_champion_confetti'
  | 'explosion_holo_emblem'
  | 'explosion_pixel_shatter';

export const LAYER_UNDER = 0;
export const LAYER_OVER = 1;

// Shape codes to avoid string allocation in particle structs
const SHAPE_CIRCLE = 0;
const SHAPE_SQUARE = 1;
const SHAPE_DIAMOND = 2;
const SHAPE_BOLT = 3;
const SHAPE_HEX = 4;
const SHAPE_CONFETTI = 5;
const SHAPE_STAR4 = 6;
const SHAPE_FLAME_DROP = 7;
const SHAPE_SHARD = 8;
const SHAPE_CHEVRON = 9;

export const PARTICLE_POOL_CAPACITY = 640;
export const RING_POOL_CAPACITY = 32;
export const BEAM_POOL_CAPACITY = 160;

interface PooledParticle {
  active: boolean;
  layer: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  delay: number;
  gravityY: number;
  shape: number;
  color: string;
  colorCore: string;
  angle: number;
  spinSpeed: number;
  drag: number;
  growRate: number;
  aspect: number;
}

interface PooledRing {
  active: boolean;
  layer: number;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  lineWidth: number;
  life: number;
  maxLife: number;
  delay: number;
  color: string;
  sides: number; // 0 = circle, 4 = diamond/square, 6 = hex, 8 = octagon
  rotation: number;
  rotSpeed: number;
  isImplosion: boolean;
  fillAlpha: number;
}

interface PooledBeam {
  active: boolean;
  layer: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  vx: number;
  vy: number;
  width: number;
  life: number;
  maxLife: number;
  delay: number;
  color: string;
  coreColor: string;
  jaggedness: number;
  seed: number;
}

const PRISMATIC_PALETTE = [
  '#ff1a75',
  '#ff7b00',
  '#facc15',
  '#22c55e',
  '#00e5ff',
  '#a855f7'
] as const;
const CONFETTI_PALETTE = [
  '#ffd700',
  '#00e5ff',
  '#22c55e',
  '#f43f5e',
  '#a855f7',
  '#fb923c'
] as const;
const GLITCH_PALETTE = ['#06b6d4', '#f43f5e', '#84cc16', '#a855f7'] as const;

export class VFXRegistry {
  public cosmeticMode: VfxCosmeticMode = 'all';

  private readonly particles: PooledParticle[] = [];
  private activeParticleCount = 0;

  private readonly rings: PooledRing[] = [];
  private activeRingCount = 0;

  private readonly beams: PooledBeam[] = [];
  private activeBeamCount = 0;

  private emitPhase = 0;

  constructor() {
    for (let i = 0; i < PARTICLE_POOL_CAPACITY; i++) {
      this.particles.push({
        active: false,
        layer: LAYER_UNDER,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 6,
        life: 0,
        maxLife: 0.4,
        delay: 0,
        gravityY: 0,
        shape: SHAPE_CIRCLE,
        color: '#00e5ff',
        colorCore: '#ffffff',
        angle: 0,
        spinSpeed: 0,
        drag: 0.94,
        growRate: 0,
        aspect: 1
      });
    }
    for (let i = 0; i < RING_POOL_CAPACITY; i++) {
      this.rings.push({
        active: false,
        layer: LAYER_UNDER,
        x: 0,
        y: 0,
        radius: 0,
        maxRadius: 120,
        lineWidth: 3,
        life: 0,
        maxLife: 0.5,
        delay: 0,
        color: '#00e5ff',
        sides: 0,
        rotation: 0,
        rotSpeed: 0,
        isImplosion: false,
        fillAlpha: 0
      });
    }
    for (let i = 0; i < BEAM_POOL_CAPACITY; i++) {
      this.beams.push({
        active: false,
        layer: LAYER_UNDER,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        vx: 0,
        vy: 0,
        width: 3,
        life: 0,
        maxLife: 0.3,
        delay: 0,
        color: '#00e5ff',
        coreColor: '#ffffff',
        jaggedness: 0,
        seed: 1
      });
    }
  }

  public setCosmeticMode(mode: VfxCosmeticMode): void {
    this.cosmeticMode = mode;
  }

  public reset(): void {
    for (let i = 0; i < this.activeParticleCount; i++) {
      this.particles[i]!.active = false;
    }
    for (let i = 0; i < this.activeRingCount; i++) {
      this.rings[i]!.active = false;
    }
    for (let i = 0; i < this.activeBeamCount; i++) {
      this.beams[i]!.active = false;
    }
    this.activeParticleCount = 0;
    this.activeRingCount = 0;
    this.activeBeamCount = 0;
  }

  public getPoolStats(): {
    activeParticles: number;
    particleCapacity: number;
    activeRings: number;
    ringCapacity: number;
    activeBeams: number;
    beamCapacity: number;
  } {
    return {
      activeParticles: this.activeParticleCount,
      particleCapacity: PARTICLE_POOL_CAPACITY,
      activeRings: this.activeRingCount,
      ringCapacity: RING_POOL_CAPACITY,
      activeBeams: this.activeBeamCount,
      beamCapacity: BEAM_POOL_CAPACITY
    };
  }

  public resolveSkinForActor(
    kind: 'turbo' | 'magnus' | 'explosion',
    skinId: string | null | undefined,
    actorPlayerId: number | null | undefined,
    localPlayerId: number | null | undefined
  ): string {
    const defaultSkin =
      kind === 'turbo'
        ? 'turbo_classic'
        : kind === 'magnus'
          ? 'magnus_cyan'
          : 'explosion_cyber_wave';
    if (this.cosmeticMode === 'basic') {
      return defaultSkin;
    }
    if (
      this.cosmeticMode === 'self_only' &&
      localPlayerId != null &&
      actorPlayerId !== localPlayerId
    ) {
      return defaultSkin;
    }
    return skinId || defaultSkin;
  }

  private allocParticle(
    layer: number,
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    shape: number,
    color: string,
    colorCore: string = '',
    angle: number = 0,
    spinSpeed: number = 0,
    drag: number = 0.94,
    growRate: number = 0,
    aspect: number = 1,
    delay: number = 0,
    gravityY: number = 0
  ): void {
    let slot: PooledParticle;
    if (this.activeParticleCount < PARTICLE_POOL_CAPACITY) {
      slot = this.particles[this.activeParticleCount]!;
      this.activeParticleCount++;
    } else {
      slot = this.particles[0]!;
    }
    const clampedLife = Math.min(1.8, Math.max(0.05, maxLife));
    slot.active = true;
    slot.layer = layer;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.size = size;
    slot.life = clampedLife;
    slot.maxLife = clampedLife;
    slot.delay = Math.max(0, delay);
    slot.gravityY = gravityY;
    slot.shape = shape;
    slot.color = color;
    slot.colorCore = colorCore;
    slot.angle = angle;
    slot.spinSpeed = spinSpeed;
    slot.drag = drag;
    slot.growRate = growRate;
    slot.aspect = aspect;
  }

  private allocRing(
    layer: number,
    x: number,
    y: number,
    radius: number,
    maxRadius: number,
    lineWidth: number,
    maxLife: number,
    color: string,
    sides: number = 0,
    isImplosion: boolean = false,
    fillAlpha: number = 0,
    delay: number = 0,
    rotation: number = 0,
    rotSpeed: number = 0
  ): void {
    let slot: PooledRing;
    if (this.activeRingCount < RING_POOL_CAPACITY) {
      slot = this.rings[this.activeRingCount]!;
      this.activeRingCount++;
    } else {
      slot = this.rings[0]!;
    }
    const clampedDelay = Math.max(0, Math.min(0.6, delay));
    const clampedLife = Math.min(1.4, Math.max(0.08, maxLife));
    slot.active = true;
    slot.layer = layer;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.maxRadius = maxRadius;
    slot.lineWidth = lineWidth;
    slot.life = clampedLife;
    slot.maxLife = clampedLife;
    slot.delay = clampedDelay;
    slot.color = color;
    slot.sides = sides;
    slot.rotation = rotation;
    slot.rotSpeed = rotSpeed;
    slot.isImplosion = isImplosion;
    slot.fillAlpha = fillAlpha;
  }

  private allocBeam(
    layer: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    vx: number,
    vy: number,
    width: number,
    maxLife: number,
    color: string,
    coreColor: string = '#ffffff',
    jaggedness: number = 0,
    seed: number = 1,
    delay: number = 0
  ): void {
    let slot: PooledBeam;
    if (this.activeBeamCount < BEAM_POOL_CAPACITY) {
      slot = this.beams[this.activeBeamCount]!;
      this.activeBeamCount++;
    } else {
      slot = this.beams[0]!;
    }
    const clampedDelay = Math.max(0, Math.min(0.6, delay));
    const clampedLife = Math.min(1.2, Math.max(0.05, maxLife));
    slot.active = true;
    slot.layer = layer;
    slot.x1 = x1;
    slot.y1 = y1;
    slot.x2 = x2;
    slot.y2 = y2;
    slot.vx = vx;
    slot.vy = vy;
    slot.width = width;
    slot.life = clampedLife;
    slot.maxLife = clampedLife;
    slot.delay = clampedDelay;
    slot.color = color;
    slot.coreColor = coreColor;
    slot.jaggedness = jaggedness;
    slot.seed = seed;
  }

  public emitTurbo(
    x: number,
    y: number,
    vx: number,
    vy: number,
    skinId: string,
    actorId?: number | null,
    localPlayerId?: number | null,
    discRadius: number = 15
  ): void {
    const resolved = this.resolveSkinForActor('turbo', skinId, actorId, localPlayerId);
    const phase = (this.emitPhase = (this.emitPhase + 1) & 1023);
    const speed = Math.hypot(vx, vy);
    const dirX = speed > 0.5 ? -vx / speed : -1;
    const dirY = speed > 0.5 ? -vy / speed : 0;
    const perpX = -dirY;
    const perpY = dirX;
    const backAngle = Math.atan2(dirY, dirX);

    // Pseudo-random deterministic noise [-1..1] without Math.random / GC
    const nA = (((phase * 37) % 21) - 10) * 0.1;
    const nB = (((phase * 73 + 7) % 21) - 10) * 0.1;
    const nC = (((phase * 113 + 3) % 21) - 10) * 0.1;

    const r = Math.max(10, discRadius);
    const ox = x + dirX * (r * 0.42);
    const oy = y + dirY * (r * 0.42);
    const nozzleSpan = r * 0.86;
    const thrust = 260;

    if (resolved === 'turbo_lightning') {
      // High-voltage electric arc storm: jagged snapping plasma bolts, deep cobalt outer glow
      const side = (phase & 1) === 0 ? 1 : -1;
      const sx1 = ox + perpX * (r * 0.56 * side);
      const sy1 = oy + perpY * (r * 0.56 * side);
      const reach = 48 + Math.abs(nA) * 34;
      const sx2 = sx1 + dirX * reach + perpX * (nB * 22);
      const sy2 = sy1 + dirY * reach + perpY * (nB * 22);
      this.allocBeam(
        LAYER_UNDER,
        sx1,
        sy1,
        sx2,
        sy2,
        dirX * 130,
        dirY * 130,
        6.8,
        0.22,
        '#2563eb',
        '#e0f2fe',
        14,
        phase * 19 + 7
      );
      this.allocBeam(
        LAYER_UNDER,
        ox - perpX * (r * 0.45 * side),
        oy - perpY * (r * 0.45 * side),
        ox + dirX * (reach * 0.85) - perpX * (nC * 20),
        oy + dirY * (reach * 0.85) - perpY * (nC * 20),
        dirX * 115,
        dirY * 115,
        4.6,
        0.18,
        '#7c3aed',
        '#facc15',
        12,
        phase * 29 + 3
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nA * nozzleSpan),
        oy + perpY * (nA * nozzleSpan),
        dirX * (thrust * 1.25) + perpX * nB * 135,
        dirY * (thrust * 1.25) + perpY * nB * 135,
        12.5,
        0.26,
        SHAPE_BOLT,
        '#38bdf8',
        '#f8fafc',
        backAngle + nB * 0.55,
        8,
        0.9
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * (nC * nozzleSpan * 0.8),
        oy - perpY * (nC * nozzleSpan * 0.8),
        dirX * (thrust * 1.4) - perpX * nA * 120,
        dirY * (thrust * 1.4) - perpY * nA * 120,
        8.5,
        0.22,
        SHAPE_BOLT,
        '#facc15',
        '',
        backAngle - nA * 0.65,
        10,
        0.89
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nA * nozzleSpan),
        oy + perpY * (nA * nozzleSpan),
        dirX * (thrust * 1.15) + perpX * nB * 145,
        dirY * (thrust * 1.15) + perpY * nB * 145,
        7.0,
        0.2,
        SHAPE_STAR4,
        '#38bdf8',
        '#ffffff',
        backAngle + nC * 0.5,
        8,
        0.88
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * (nB * nozzleSpan),
        oy - perpY * (nB * nozzleSpan),
        dirX * (thrust * 1.28) - perpX * nC * 130,
        dirY * (thrust * 1.28) - perpY * nC * 130,
        6.2,
        0.24,
        SHAPE_DIAMOND,
        '#818cf8',
        '',
        backAngle,
        9,
        0.9
      );
      if (phase % 6 === 0) {
        this.allocRing(
          LAYER_UNDER,
          ox,
          oy,
          r * 0.8,
          r * 2.4,
          3.6,
          0.22,
          '#60a5fa',
          4,
          false,
          0,
          0,
          phase * 0.3
        );
      }
      return;
    }

    if (resolved === 'turbo_solar_fire') {
      // Voluminous billowing volcanic magma plumes: deep crimson smoke + molten orange tongues + rising gold embers
      const offA = nA * nozzleSpan;
      const offB = nB * nozzleSpan * 0.72;
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * offA,
        oy + perpY * offA,
        dirX * (thrust * 0.88) + perpX * nB * 70,
        dirY * (thrust * 0.88) + perpY * nB * 70,
        21.0 + Math.abs(nC) * 6,
        0.48,
        SHAPE_FLAME_DROP,
        '#b91c1c',
        '',
        backAngle + nA * 0.28,
        nB * 2.4,
        0.92,
        14,
        1.55
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * offB,
        oy + perpY * offB,
        dirX * (thrust * 1.08) - perpX * nA * 55,
        dirY * (thrust * 1.08) - perpX * nA * 55,
        16.0,
        0.36,
        SHAPE_FLAME_DROP,
        '#ea580c',
        '#fde047',
        backAngle - nB * 0.2,
        0,
        0.91,
        7,
        1.75
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nC * nozzleSpan),
        oy + perpY * (nC * nozzleSpan),
        dirX * (thrust * 1.32) + perpX * nC * 95,
        dirY * (thrust * 1.32) + perpY * nC * 95,
        5.5,
        0.46,
        SHAPE_DIAMOND,
        '#facc15',
        '',
        backAngle,
        8,
        0.95,
        -2,
        1,
        0,
        -95
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * (nA * nozzleSpan * 0.85),
        oy - perpY * (nA * nozzleSpan * 0.85),
        dirX * (thrust * 1.05) - perpX * nB * 80,
        dirY * (thrust * 1.05) - perpY * nB * 80,
        11.0,
        0.38,
        SHAPE_FLAME_DROP,
        '#ea580c',
        '#fef08a',
        backAngle - nB * 0.35,
        4,
        0.92,
        -3,
        1.4
      );
      if (phase % 5 === 0) {
        this.allocRing(
          LAYER_UNDER,
          ox,
          oy,
          r * 0.85,
          r * 2.75,
          5.2,
          0.34,
          '#f97316',
          0,
          false,
          0.14
        );
      }
      return;
    }

    if (resolved === 'turbo_cyber_glitch') {
      // Quantized discrete scan-bars & RGB chromatic aberration blocks (zero circles)
      const colA = GLITCH_PALETTE[phase % GLITCH_PALETTE.length]!;
      const colB = GLITCH_PALETTE[(phase + 1) % GLITCH_PALETTE.length]!;
      const colC = GLITCH_PALETTE[(phase + 2) % GLITCH_PALETTE.length]!;
      const lane = Math.round(nA * 2) * (r * 0.44);
      const laneB = Math.round(nC * 2) * (r * 0.44);
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * lane,
        oy + perpY * lane,
        dirX * (thrust * 1.15),
        dirY * (thrust * 1.15),
        8.5,
        0.28,
        SHAPE_SQUARE,
        colA,
        '',
        backAngle,
        0,
        0.94,
        0,
        3.6
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * laneB,
        oy - perpY * laneB,
        dirX * (thrust * 1.36),
        dirY * (thrust * 1.36),
        7.5,
        0.24,
        SHAPE_SQUARE,
        colB,
        '',
        backAngle,
        0,
        0.92,
        0,
        4.2
      );
      this.allocBeam(
        LAYER_UNDER,
        ox + perpX * (lane * 1.25),
        oy + perpY * (lane * 1.25),
        ox + perpX * (lane * 1.25) + dirX * (44 + Math.abs(nB) * 28),
        oy + perpY * (lane * 1.25) + dirY * (44 + Math.abs(nB) * 28),
        dirX * 150,
        dirY * 150,
        4.8,
        0.16,
        colC,
        '',
        0,
        phase
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * (lane * 1.15),
        oy - perpY * (lane * 1.15),
        dirX * (thrust * 1.35) + perpX * nA * 110,
        dirY * (thrust * 1.35) + perpY * nA * 110,
        6.5,
        0.2,
        SHAPE_SQUARE,
        colB,
        colA,
        0,
        12,
        0.9
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nC * nozzleSpan * 0.9),
        oy + perpY * (nC * nozzleSpan * 0.9),
        dirX * (thrust * 1.12) - perpX * nB * 90,
        dirY * (thrust * 1.12) - perpY * nB * 90,
        5.5,
        0.24,
        SHAPE_SQUARE,
        colC,
        '',
        0,
        10,
        0.91
      );
      if (phase % 6 === 0) {
        this.allocRing(
          LAYER_UNDER,
          ox,
          oy,
          r * 0.9,
          r * 2.4,
          3.5,
          0.25,
          colA,
          4,
          false,
          0,
          0,
          backAngle
        );
      }
      return;
    }

    if (resolved === 'turbo_frost') {
      // Crystalline snowflakes & sharp icicle spears + pale cryo mist + rotating 6-sided ice frames
      const lat = nA * nozzleSpan;
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * lat,
        oy + perpY * lat,
        dirX * (thrust * 0.8) + perpX * nB * 65,
        dirY * (thrust * 0.8) + perpY * nB * 65,
        18.0 + Math.abs(nC) * 4,
        0.48,
        SHAPE_CIRCLE,
        '#0369a1',
        '',
        0,
        0,
        0.93,
        11
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * lat * 0.7,
        oy - perpY * lat * 0.7,
        dirX * (thrust * 1.15) - perpX * nA * 60,
        dirY * (thrust * 1.15) - perpY * nA * 60,
        14.0,
        0.44,
        SHAPE_HEX,
        '#7dd3fc',
        '#f0f9ff',
        phase * 0.28,
        5.5,
        0.93
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nC * nozzleSpan),
        oy + perpY * (nC * nozzleSpan),
        dirX * (thrust * 1.48) + perpX * nB * 95,
        dirY * (thrust * 1.48) + perpY * nB * 95,
        11.0,
        0.38,
        SHAPE_SHARD,
        '#e0f2fe',
        '',
        backAngle + nB * 0.28,
        3,
        0.92,
        0,
        1.75
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * (nA * nozzleSpan * 0.95),
        oy - perpY * (nA * nozzleSpan * 0.95),
        dirX * (thrust * 1.18) - perpX * nC * 85,
        dirY * (thrust * 1.18) - perpY * nC * 85,
        8.5,
        0.34,
        SHAPE_HEX,
        '#bae6fd',
        '#ffffff',
        phase * 0.2,
        5,
        0.94
      );
      if (phase % 5 === 0) {
        this.allocRing(
          LAYER_UNDER,
          ox,
          oy,
          r * 0.85,
          r * 2.55,
          4.0,
          0.36,
          '#bae6fd',
          6,
          false,
          0.08,
          0,
          phase * 0.15,
          2.8
        );
      }
      return;
    }

    if (resolved === 'turbo_prismatic') {
      // Undulating dual spectrum rainbow wave + 4-point star sparkles
      const colA = PRISMATIC_PALETTE[phase % PRISMATIC_PALETTE.length]!;
      const colB = PRISMATIC_PALETTE[(phase + 2) % PRISMATIC_PALETTE.length]!;
      const colC = PRISMATIC_PALETTE[(phase + 4) % PRISMATIC_PALETTE.length]!;
      const waveOff = Math.sin(phase * 0.42) * (r * 0.72);
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * waveOff,
        oy + perpY * waveOff,
        dirX * (thrust * 1.08),
        dirY * (thrust * 1.08),
        14.5,
        0.42,
        SHAPE_STAR4,
        colA,
        '',
        phase * 0.35,
        7.5,
        0.92,
        4
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * waveOff,
        oy - perpY * waveOff,
        dirX * (thrust * 1.22),
        dirY * (thrust * 1.22),
        12.5,
        0.38,
        SHAPE_DIAMOND,
        colB,
        '',
        backAngle,
        6,
        0.92
      );
      this.allocBeam(
        LAYER_UNDER,
        ox + perpX * (r * 0.65),
        oy + perpY * (r * 0.65),
        ox + perpX * (r * 0.65) + dirX * 42,
        oy + perpY * (r * 0.65) + dirY * 42,
        dirX * 125,
        dirY * 125,
        5.0,
        0.22,
        colA,
        ''
      );
      this.allocBeam(
        LAYER_UNDER,
        ox - perpX * (r * 0.65),
        oy - perpY * (r * 0.65),
        ox - perpX * (r * 0.65) + dirX * 42,
        oy - perpY * (r * 0.65) + dirY * 42,
        dirX * 125,
        dirY * 125,
        5.0,
        0.22,
        colC,
        ''
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (r * 0.55),
        oy + perpY * (r * 0.55),
        dirX * (thrust * 1.24) + perpX * nB * 75,
        dirY * (thrust * 1.24) + perpY * nB * 75,
        9.0,
        0.28,
        SHAPE_DIAMOND,
        colB,
        '#ffffff',
        backAngle + 0.35,
        6,
        0.92
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * (r * 0.55),
        oy - perpY * (r * 0.55),
        dirX * (thrust * 1.24) - perpX * nA * 75,
        dirY * (thrust * 1.24) - perpY * nA * 75,
        9.0,
        0.28,
        SHAPE_HEX,
        colC,
        '#ffffff',
        backAngle - 0.35,
        6,
        0.92
      );
      if (phase % 5 === 0) {
        this.allocRing(LAYER_UNDER, ox, oy, r * 0.85, r * 2.6, 4.0, 0.32, colC, 0, false, 0.08);
      }
      return;
    }

    // Default: turbo_classic — Crisp stacked twin aerodynamic cyan afterburner chevrons + ion rings
    this.allocParticle(
      LAYER_UNDER,
      ox + perpX * (r * 0.36),
      oy + perpY * (r * 0.36),
      dirX * (thrust * 1.1),
      dirY * (thrust * 1.1),
      13.5,
      0.32,
      SHAPE_CHEVRON,
      '#0284c7',
      '#00e5ff',
      backAngle,
      0,
      0.92
    );
    this.allocParticle(
      LAYER_UNDER,
      ox - perpX * (r * 0.36),
      oy - perpY * (r * 0.36),
      dirX * (thrust * 1.1),
      dirY * (thrust * 1.1),
      13.5,
      0.32,
      SHAPE_CHEVRON,
      '#0284c7',
      '#00e5ff',
      backAngle,
      0,
      0.92
    );
    this.allocParticle(
      LAYER_UNDER,
      ox + dirX * 4,
      oy + dirY * 4,
      dirX * (thrust * 1.32) + perpX * (nB * 45),
      dirY * (thrust * 1.32) + perpY * (nB * 45),
      12.0,
      0.26,
      SHAPE_FLAME_DROP,
      '#00e5ff',
      '#e0f2fe',
      backAngle,
      0,
      0.91,
      4,
      1.6
    );
    this.allocParticle(
      LAYER_UNDER,
      ox + perpX * (nC * nozzleSpan * 0.75),
      oy + perpY * (nC * nozzleSpan * 0.75),
      dirX * (thrust * 1.15) + perpX * nA * 70,
      dirY * (thrust * 1.15) + perpY * nA * 70,
      7.2,
      0.24,
      SHAPE_CHEVRON,
      '#38bdf8',
      '#ffffff',
      backAngle + nC * 0.3,
      0,
      0.9
    );
    if (phase % 5 === 0) {
      this.allocRing(LAYER_UNDER, ox, oy, r * 0.8, r * 2.35, 3.8, 0.28, '#00e5ff', 0, false, 0.08);
    }
  }

  public emitMagnus(
    x: number,
    y: number,
    vx: number,
    vy: number,
    spin: number,
    skinId: string,
    ownerPlayerId?: number | null,
    localPlayerId?: number | null
  ): void {
    const resolved = this.resolveSkinForActor('magnus', skinId, ownerPlayerId, localPlayerId);
    const phase = (this.emitPhase = (this.emitPhase + 1) & 1023);
    const speed = Math.hypot(vx, vy) || 1;
    const dirX = vx / speed;
    const dirY = vy / speed;
    const px = -dirY;
    const py = dirX;
    const moveAngle = Math.atan2(dirY, dirX);
    const wave = Math.sin(phase * 0.45) * 11;
    const sign = spin >= 0 ? 1 : -1;

    if (resolved === 'magnus_helix') {
      // Wide double braided DNA strands + cross-link base-pair beams + bio-nodes
      const sxA = x + px * wave;
      const syA = y + py * wave;
      const sxB = x - px * wave;
      const syB = y - py * wave;
      this.allocParticle(
        LAYER_UNDER,
        sxA,
        syA,
        -vx * 0.08,
        -vy * 0.08,
        7.2,
        0.42,
        SHAPE_CIRCLE,
        '#00e5ff',
        '#ffffff',
        0,
        0,
        0.94
      );
      this.allocParticle(
        LAYER_UNDER,
        sxB,
        syB,
        -vx * 0.08,
        -vy * 0.08,
        7.2,
        0.42,
        SHAPE_CIRCLE,
        '#2ecc71',
        '#ffffff',
        0,
        0,
        0.94
      );
      this.allocParticle(
        LAYER_UNDER,
        x,
        y,
        -vx * 0.05,
        -vy * 0.05,
        5.5,
        0.3,
        SHAPE_DIAMOND,
        '#38bdf8',
        '#e0f2fe',
        moveAngle,
        4
      );
      if (phase % 3 === 0) {
        this.allocBeam(
          LAYER_UNDER,
          sxA,
          syA,
          sxB,
          syB,
          -vx * 0.06,
          -vy * 0.06,
          3.2,
          0.32,
          (phase & 1) === 0 ? '#00e5ff' : '#2ecc71',
          '#ffffff'
        );
      }
      return;
    }

    if (resolved === 'magnus_arc_lightning') {
      // Jagged high-voltage lightning arcs wrapping around the curve + sparks & mini rings
      const ox = x + px * (wave * 1.15);
      const oy = y + py * (wave * 1.15);
      const backX = x - dirX * 26 + px * (sign * 8);
      const backY = y - dirY * 26 + py * (sign * 8);
      this.allocBeam(
        LAYER_UNDER,
        ox,
        oy,
        backX,
        backY,
        -vx * 0.08,
        -vy * 0.08,
        4.8,
        0.22,
        '#3b82f6',
        '#fef08a',
        9,
        phase + 9
      );
      this.allocParticle(
        LAYER_UNDER,
        ox,
        oy,
        -vx * 0.12 + px * sign * 40,
        -vy * 0.12 + py * sign * 40,
        6.5,
        0.28,
        SHAPE_BOLT,
        '#60a5fa',
        '#ffffff',
        moveAngle + sign * 0.5,
        5
      );
      this.allocParticle(
        LAYER_UNDER,
        x,
        y,
        -vx * 0.05,
        -vy * 0.05,
        8.0,
        0.24,
        SHAPE_DIAMOND,
        '#fef08a',
        '#ffffff',
        moveAngle,
        6
      );
      if (phase % 6 === 0) {
        this.allocRing(LAYER_UNDER, x, y, 6, 22, 2.5, 0.24, '#60a5fa', 0, false, 0.12);
      }
      return;
    }

    if (resolved === 'magnus_golden_comet') {
      // Radiant golden solar coma + 4-point star sparkles + blazing streak core
      this.allocParticle(
        LAYER_UNDER,
        x,
        y,
        -vx * 0.08,
        -vy * 0.08,
        12.5,
        0.42,
        SHAPE_CIRCLE,
        '#f59e0b',
        '#fef08a',
        0,
        0,
        0.94,
        3
      );
      this.allocParticle(
        LAYER_UNDER,
        x + px * (wave * 0.65),
        y + py * (wave * 0.65),
        -vx * 0.14,
        -vy * 0.14,
        8.2,
        0.46,
        SHAPE_STAR4,
        '#ffd700',
        '#ffffff',
        phase * 0.35,
        8
      );
      this.allocParticle(
        LAYER_UNDER,
        x - px * (wave * 0.45),
        y - py * (wave * 0.45),
        -vx * 0.1,
        -vy * 0.1,
        6.0,
        0.36,
        SHAPE_DIAMOND,
        '#fb923c',
        '#ffffff',
        moveAngle,
        5
      );
      if ((phase & 1) === 0) {
        this.allocBeam(
          LAYER_UNDER,
          x,
          y,
          x - dirX * 28,
          y - dirY * 28,
          -vx * 0.08,
          -vy * 0.08,
          4.2,
          0.24,
          '#ffd700',
          '#ffffff'
        );
      }
      return;
    }

    if (resolved === 'magnus_tactical_laser') {
      // Twin parallel tactical laser rails + white-hot centerline + calibrated diamond ticks
      const railOffset = 8.5;
      const tailX = x - dirX * 24;
      const tailY = y - dirY * 24;
      this.allocBeam(
        LAYER_UNDER,
        x + px * railOffset,
        y + py * railOffset,
        tailX + px * railOffset,
        tailY + py * railOffset,
        -vx * 0.04,
        -vy * 0.04,
        3.2,
        0.26,
        '#ef4444',
        '#fca5a5'
      );
      this.allocBeam(
        LAYER_UNDER,
        x - px * railOffset,
        y - py * railOffset,
        tailX - px * railOffset,
        tailY - py * railOffset,
        -vx * 0.04,
        -vy * 0.04,
        3.2,
        0.26,
        '#ef4444',
        '#fca5a5'
      );
      this.allocParticle(
        LAYER_UNDER,
        x,
        y,
        -vx * 0.05,
        -vy * 0.05,
        6.8,
        0.28,
        SHAPE_CHEVRON,
        '#ef4444',
        '#ffffff',
        moveAngle
      );
      this.allocParticle(
        LAYER_UNDER,
        x + px * (railOffset * sign),
        y + py * (railOffset * sign),
        0,
        0,
        4.6,
        0.24,
        SHAPE_DIAMOND,
        '#fca5a5',
        '#ffffff',
        moveAngle,
        0
      );
      return;
    }

    if (resolved === 'magnus_violet_flame') {
      // Billowing purple/magenta dragon-fire plume + curling outer flame tongues + hot embers
      this.allocParticle(
        LAYER_UNDER,
        x + px * (wave * 0.65),
        y + py * (wave * 0.65),
        -vx * 0.11 + px * sign * 35,
        -vy * 0.11 + py * sign * 35,
        13.0,
        0.44,
        SHAPE_FLAME_DROP,
        '#9333ea',
        '#f0abfc',
        moveAngle + Math.PI + sign * 0.2,
        2,
        0.92,
        6,
        1.45
      );
      this.allocParticle(
        LAYER_UNDER,
        x,
        y,
        -vx * 0.15,
        -vy * 0.15,
        9.5,
        0.34,
        SHAPE_FLAME_DROP,
        '#f43f5e',
        '#ffffff',
        moveAngle + Math.PI,
        0,
        0.92,
        3,
        1.5
      );
      this.allocParticle(
        LAYER_UNDER,
        x - px * (wave * 0.5),
        y - py * (wave * 0.5),
        -vx * 0.08 - px * sign * 28,
        -vy * 0.08 - py * sign * 28,
        6.4,
        0.36,
        SHAPE_SHARD,
        '#e879f9',
        '#ffffff',
        moveAngle,
        8
      );
      return;
    }

    // Default: magnus_cyan — Crisp dual-layer neon cyan slipstream + vortex chevrons
    this.allocParticle(
      LAYER_UNDER,
      x,
      y,
      -vx * 0.06,
      -vy * 0.06,
      9.5,
      0.34,
      SHAPE_CIRCLE,
      '#00e5ff',
      '#e0f2fe',
      0,
      0,
      0.93,
      2
    );
    this.allocParticle(
      LAYER_UNDER,
      x + px * (wave * 0.45),
      y + py * (wave * 0.45),
      -vx * 0.09,
      -vy * 0.09,
      6.2,
      0.28,
      SHAPE_CHEVRON,
      '#38bdf8',
      '#ffffff',
      moveAngle,
      0
    );
  }

  public emitGoalExplosion(
    x: number,
    y: number,
    skinId: string,
    scorerPlayerId?: number | null,
    localPlayerId?: number | null
  ): void {
    const resolved = this.resolveSkinForActor('explosion', skinId, scorerPlayerId, localPlayerId);

    if (resolved === 'explosion_supernova') {
      // Stage 1 (0..1.35s): Dark gravitational event horizon pulling matter INWARD
      this.allocRing(LAYER_UNDER, x, y, 52, 16, 6, 1.35, '#1e1b4b', 0, true, 0.78);
      this.allocRing(LAYER_UNDER, x, y, 220, 14, 7, 1.28, '#9333ea', 0, true, 0.16);
      this.allocRing(LAYER_OVER, x, y, 165, 10, 4.5, 1.25, '#e879f9', 6, true, 0, 0, 0, 5);
      for (let i = 0; i < 42; i++) {
        const ang = (Math.PI * 2 * i) / 42;
        const startR = 95 + (i % 4) * 28;
        const px = x + Math.cos(ang) * startR;
        const py = y + Math.sin(ang) * startR;
        const inSpd = startR * 0.85;
        const tangSpd = 68;
        const pvx = -Math.cos(ang) * inSpd - Math.sin(ang) * tangSpd;
        const pvy = -Math.sin(ang) * inSpd + Math.cos(ang) * tangSpd;
        const col = i % 2 === 0 ? '#a855f7' : '#e879f9';
        this.allocParticle(
          LAYER_OVER,
          px,
          py,
          pvx,
          pvy,
          6.2 + (i % 3) * 1.6,
          1.28,
          SHAPE_STAR4,
          col,
          '',
          ang,
          6,
          0.98
        );
      }

      // Stage 2 (delay = 1.35s -> tick ~81..90): Blinding supernova gold/violet detonation
      this.allocRing(LAYER_OVER, x, y, 14, 185, 11, 0.34, '#ffffff', 0, false, 0.72, 1.35);
      this.allocRing(LAYER_UNDER, x, y, 20, 310, 7, 0.95, '#ffd700', 6, false, 0.16, 1.36, 0, 2.2);
      this.allocRing(LAYER_OVER, x, y, 14, 245, 5, 0.82, '#c084fc', 0, false, 0, 1.42);
      for (let b = 0; b < 18; b++) {
        const ang = (Math.PI * 2 * b) / 18;
        const dist = 175 + (b % 3) * 48;
        this.allocBeam(
          LAYER_OVER,
          x + Math.cos(ang) * 14,
          y + Math.sin(ang) * 14,
          x + Math.cos(ang) * dist,
          y + Math.sin(ang) * dist,
          Math.cos(ang) * 95,
          Math.sin(ang) * 95,
          b % 2 === 0 ? 6.2 : 3.8,
          0.62,
          b % 2 === 0 ? '#ffd700' : '#a855f7',
          '#ffffff',
          0,
          b,
          1.36
        );
      }
      for (let i = 0; i < 64; i++) {
        const ang = (Math.PI * 2 * i) / 64;
        const spd = 165 + (i % 5) * 62;
        const col = i % 3 === 0 ? '#ffd700' : i % 3 === 1 ? '#a855f7' : '#38bdf8';
        const shape = i % 2 === 0 ? SHAPE_STAR4 : SHAPE_DIAMOND;
        this.allocParticle(
          LAYER_OVER,
          x,
          y,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          8.2 + (i % 3) * 2.5,
          0.92,
          shape,
          col,
          '',
          ang,
          6,
          0.94,
          0,
          1,
          1.36
        );
      }
      return;
    }

    if (resolved === 'explosion_storm') {
      // Dark thunderhead pulse + 20 thick high-voltage jagged branching bolts + electric shrapnel
      this.allocRing(LAYER_UNDER, x, y, 22, 165, 14, 0.36, '#1e1b4b', 0, false, 0.55);
      this.allocRing(LAYER_UNDER, x, y, 16, 275, 5.5, 0.7, '#2563eb', 0, false, 0.14);
      this.allocRing(LAYER_OVER, x, y, 12, 210, 4, 0.52, '#facc15', 0, false, 0, 0.1);
      for (let b = 0; b < 20; b++) {
        const ang = (Math.PI * 2 * b) / 20 + (b % 2) * 0.06;
        const len = 175 + (b % 4) * 38;
        this.allocBeam(
          LAYER_OVER,
          x,
          y,
          x + Math.cos(ang) * len,
          y + Math.sin(ang) * len,
          Math.cos(ang) * 75,
          Math.sin(ang) * 75,
          b % 3 === 0 ? 6.2 : 3.8,
          0.58,
          b % 4 === 0 ? '#facc15' : b % 2 === 0 ? '#38bdf8' : '#818cf8',
          '#ffffff',
          22,
          b * 37 + 11
        );
      }
      for (let i = 0; i < 48; i++) {
        const ang = (Math.PI * 2 * i) / 48;
        const spd = 185 + (i % 4) * 65;
        const col = i % 3 === 0 ? '#facc15' : i % 3 === 1 ? '#38bdf8' : '#818cf8';
        this.allocParticle(
          LAYER_OVER,
          x,
          y,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          8.2 + (i % 3) * 2.2,
          0.72,
          SHAPE_BOLT,
          col,
          '',
          ang,
          8,
          0.93
        );
      }
      return;
    }

    if (resolved === 'explosion_champion_confetti') {
      // Gold championship burst + dense multicolored confetti ribbons arcing under gravity
      this.allocRing(LAYER_OVER, x, y, 18, 130, 9, 0.24, '#ffd700', 0, false, 0.45);
      this.allocRing(LAYER_UNDER, x, y, 16, 255, 5.5, 0.74, '#f59e0b', 0, false, 0.14);
      for (let b = 0; b < 10; b++) {
        const ang = (Math.PI * 2 * b) / 10;
        this.allocBeam(
          LAYER_UNDER,
          x,
          y,
          x + Math.cos(ang) * 190,
          y + Math.sin(ang) * 190,
          Math.cos(ang) * 65,
          Math.sin(ang) * 65,
          5.2,
          0.48,
          '#ffd700',
          '#fef08a'
        );
      }
      for (let i = 0; i < 84; i++) {
        const ang = (Math.PI * 2 * i) / 84;
        const spd = 140 + (i % 6) * 52;
        const col = CONFETTI_PALETTE[i % CONFETTI_PALETTE.length]!;
        const isStar = i % 7 === 0;
        const pvx = Math.cos(ang) * spd;
        const pvy = Math.sin(ang) * spd - 95;
        this.allocParticle(
          LAYER_OVER,
          x,
          y,
          pvx,
          pvy,
          isStar ? 9.5 : 8.5 + (i % 3),
          1.35,
          isStar ? SHAPE_STAR4 : SHAPE_CONFETTI,
          col,
          '',
          ang,
          isStar ? 6 : 10,
          0.95,
          0,
          1,
          0,
          isStar ? 120 : 250
        );
      }
      return;
    }

    if (resolved === 'explosion_holo_emblem') {
      // Twin seismic stadium pulses (t=0 & t=0.58s synced with seismic_pulse) + octagonal LX hologram crest
      this.allocRing(LAYER_OVER, x, y, 16, 155, 8, 0.44, '#00e5ff', 8, false, 0.3, 0, 0, 2.8);
      this.allocRing(LAYER_UNDER, x, y, 22, 265, 6, 0.72, '#38bdf8', 8, false, 0.14, 0, 0.39, -2.2);
      this.allocRing(LAYER_OVER, x, y, 18, 225, 7, 0.65, '#a855f7', 8, false, 0.18, 0.58, 0, 2.5);
      this.allocRing(
        LAYER_UNDER,
        x,
        y,
        16,
        290,
        5.5,
        0.85,
        '#00e5ff',
        4,
        false,
        0,
        0.58,
        0.785,
        -1.8
      );
      this.allocBeam(
        LAYER_OVER,
        x - 75,
        y - 75,
        x + 75,
        y + 75,
        0,
        0,
        7.5,
        0.95,
        '#00e5ff',
        '#e0f2fe'
      );
      this.allocBeam(
        LAYER_OVER,
        x + 75,
        y - 75,
        x - 75,
        y + 75,
        0,
        0,
        7.5,
        0.95,
        '#a855f7',
        '#f5d0fe'
      );
      for (let i = 0; i < 48; i++) {
        const ang = (Math.PI * 2 * i) / 48;
        const spd = 145 + (i % 4) * 52;
        const col = i % 2 === 0 ? '#00e5ff' : '#a855f7';
        this.allocParticle(
          LAYER_OVER,
          x,
          y,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          8.5,
          0.9,
          SHAPE_HEX,
          col,
          '',
          ang,
          4,
          0.94
        );
      }
      return;
    }

    if (resolved === 'explosion_pixel_shatter') {
      // Pure retro 8-bit voxel square shatter: zero circles, orthogonal grid rays & chunky RGB cubes
      this.allocRing(LAYER_OVER, x, y, 18, 128, 10, 0.24, '#f43f5e', 4, false, 0.45, 0, 0.785);
      this.allocRing(LAYER_UNDER, x, y, 20, 250, 6.5, 0.72, '#facc15', 4, false, 0.12, 0, 0.785);
      this.allocRing(LAYER_UNDER, x, y, 14, 190, 5, 0.6, '#00e5ff', 4, false, 0, 0.08, 0.785);
      for (let b = 0; b < 8; b++) {
        const ang = (Math.PI * b) / 4;
        const col = b % 3 === 0 ? '#f43f5e' : b % 3 === 1 ? '#facc15' : '#00e5ff';
        this.allocBeam(
          LAYER_OVER,
          x,
          y,
          x + Math.cos(ang) * 170,
          y + Math.sin(ang) * 170,
          Math.cos(ang) * 90,
          Math.sin(ang) * 90,
          7.0,
          0.42,
          col,
          ''
        );
      }
      const voxelPalette = ['#f43f5e', '#facc15', '#00e5ff', '#22c55e', '#a855f7'] as const;
      for (let i = 0; i < 72; i++) {
        const ang = (Math.PI * 2 * i) / 72;
        const spd = 135 + (i % 5) * 54;
        const col = voxelPalette[i % voxelPalette.length]!;
        const size = 6.5 + (i % 4) * 3.0;
        this.allocParticle(
          LAYER_OVER,
          x,
          y,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          size,
          0.95,
          SHAPE_SQUARE,
          col,
          '',
          0,
          0,
          0.93
        );
      }
      return;
    }

    // Default: explosion_cyber_wave — Crisp concentric Cyber-Pitch radial blast
    this.allocRing(LAYER_OVER, x, y, 14, 125, 8, 0.24, '#00e5ff', 0, false, 0.42);
    this.allocRing(LAYER_UNDER, x, y, 16, 250, 5.5, 0.72, '#0284c7', 0, false, 0.14);
    for (let b = 0; b < 12; b++) {
      const ang = (Math.PI * 2 * b) / 12;
      this.allocBeam(
        LAYER_OVER,
        x + Math.cos(ang) * 12,
        y + Math.sin(ang) * 12,
        x + Math.cos(ang) * 175,
        y + Math.sin(ang) * 175,
        Math.cos(ang) * 75,
        Math.sin(ang) * 75,
        4.4,
        0.5,
        '#00e5ff',
        '#e0f2fe'
      );
    }
    for (let i = 0; i < 52; i++) {
      const ang = (Math.PI * 2 * i) / 52;
      const spd = 150 + (i % 4) * 52;
      const col = i % 2 === 0 ? '#00e5ff' : '#38bdf8';
      this.allocParticle(
        LAYER_OVER,
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        7.2 + (i % 3) * 1.8,
        0.8,
        i % 3 === 0 ? SHAPE_CHEVRON : SHAPE_CIRCLE,
        col,
        '',
        ang,
        0,
        0.94
      );
    }
  }

  public update(dt: number): void {
    if (dt <= 0) return;

    // 1. Particles swap-remove -> Zero-GC
    for (let i = this.activeParticleCount - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      if (p.delay > 0) {
        p.delay = Math.max(0, p.delay - dt);
        continue;
      }
      if (p.gravityY !== 0) {
        p.vy += p.gravityY * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const dragStep = Math.pow(p.drag, dt * 60);
      p.vx *= dragStep;
      p.vy *= dragStep;
      if (p.growRate !== 0) {
        p.size = Math.max(1, p.size + p.growRate * dt);
      }
      p.angle += p.spinSpeed * dt;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        const lastIdx = this.activeParticleCount - 1;
        if (i !== lastIdx) {
          const swap = this.particles[lastIdx]!;
          this.particles[i] = swap;
          this.particles[lastIdx] = p;
        }
        this.activeParticleCount = lastIdx;
      }
    }

    // 2. Rings swap-remove -> Zero-GC
    for (let i = this.activeRingCount - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      if (r.delay > 0) {
        r.delay = Math.max(0, r.delay - dt);
        continue;
      }
      r.rotation += r.rotSpeed * dt;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        const lastIdx = this.activeRingCount - 1;
        if (i !== lastIdx) {
          const swap = this.rings[lastIdx]!;
          this.rings[i] = swap;
          this.rings[lastIdx] = r;
        }
        this.activeRingCount = lastIdx;
      }
    }

    // 3. Beams swap-remove -> Zero-GC
    for (let i = this.activeBeamCount - 1; i >= 0; i--) {
      const b = this.beams[i]!;
      if (b.delay > 0) {
        b.delay = Math.max(0, b.delay - dt);
        continue;
      }
      b.x1 += b.vx * dt;
      b.y1 += b.vy * dt;
      b.x2 += b.vx * dt;
      b.y2 += b.vy * dt;
      b.vx *= 0.94;
      b.vy *= 0.94;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        const lastIdx = this.activeBeamCount - 1;
        if (i !== lastIdx) {
          const swap = this.beams[lastIdx]!;
          this.beams[i] = swap;
          this.beams[lastIdx] = b;
        }
        this.activeBeamCount = lastIdx;
      }
    }
  }

  public renderUnder(ctx: CanvasRenderingContext2D): void {
    this.renderLayer(ctx, LAYER_UNDER);
  }

  public renderOver(ctx: CanvasRenderingContext2D): void {
    this.renderLayer(ctx, LAYER_OVER);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    this.renderUnder(ctx);
    this.renderOver(ctx);
  }

  private renderLayer(ctx: CanvasRenderingContext2D, targetLayer: number): void {
    if (
      this.activeRingCount === 0 &&
      this.activeBeamCount === 0 &&
      this.activeParticleCount === 0
    ) {
      return;
    }

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Rings & Flash Cores
    for (let i = 0; i < this.activeRingCount; i++) {
      const r = this.rings[i]!;
      if (r.layer !== targetLayer || r.delay > 0) continue;

      const t = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 2);
      const currentR = r.radius + (r.maxRadius - r.radius) * eased;
      const safeR = currentR > 1 ? currentR : 1;
      const alpha = Math.max(0, Math.min(1, r.life / r.maxLife));

      if (r.fillAlpha > 0) {
        ctx.globalAlpha = alpha * r.fillAlpha;
        ctx.fillStyle = r.color;
        this.tracePolygonOrCircle(ctx, r.x, r.y, safeR, r.sides, r.rotation);
        ctx.fill();
      }

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * (0.45 + 0.55 * alpha);
      this.tracePolygonOrCircle(ctx, r.x, r.y, safeR, r.sides, r.rotation);
      ctx.stroke();
    }

    // 2. Beams / Lightning Arcs / Laser Rails
    for (let i = 0; i < this.activeBeamCount; i++) {
      const b = this.beams[i]!;
      if (b.layer !== targetLayer || b.delay > 0) continue;
      const alpha = Math.max(0, Math.min(1, b.life / b.maxLife));

      // Outer chromatic beam
      ctx.globalAlpha = alpha * 0.82;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * (0.5 + 0.5 * alpha);
      this.traceBeamPath(ctx, b);
      ctx.stroke();

      // Inner white-hot filament
      if (b.coreColor) {
        ctx.globalAlpha = alpha * 0.95;
        ctx.strokeStyle = b.coreColor;
        ctx.lineWidth = Math.max(1.2, b.width * 0.36);
        this.traceBeamPath(ctx, b);
        ctx.stroke();
      }
    }

    // 3. Particles (saturated rich geometry + selective bright inner core)
    for (let i = 0; i < this.activeParticleCount; i++) {
      const p = this.particles[i]!;
      if (p.layer !== targetLayer || p.delay > 0) continue;
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      const s = p.size * (0.45 + 0.55 * alpha);

      if (p.shape === SHAPE_CONFETTI) {
        const flutterScale = 0.28 + 0.72 * Math.abs(Math.cos(p.angle * 1.7));
        ctx.globalAlpha = alpha * 0.96;
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillRect(-s, -s * 0.42 * flutterScale, s * 2, s * 0.84 * flutterScale);
        ctx.restore();
      } else if (p.shape === SHAPE_BOLT) {
        ctx.globalAlpha = alpha * 0.95;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(2.2, s * 0.42);
        this.traceBolt(ctx, p.x, p.y, s, p.angle);
        ctx.stroke();
        if (p.colorCore) {
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = p.colorCore;
          ctx.lineWidth = Math.max(1.1, s * 0.15);
          this.traceBolt(ctx, p.x, p.y, s, p.angle);
          ctx.stroke();
        }
      } else if (p.shape === SHAPE_CHEVRON) {
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(2.4, s * 0.36);
        this.traceChevron(ctx, p.x, p.y, s, p.angle);
        ctx.stroke();
        if (p.colorCore) {
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = p.colorCore;
          ctx.lineWidth = Math.max(1.2, s * 0.16);
          this.traceChevron(ctx, p.x, p.y, s * 0.78, p.angle);
          ctx.stroke();
        }
      } else {
        ctx.globalAlpha = alpha * 0.86;
        ctx.fillStyle = p.color;
        this.drawFilledShape(ctx, p, s);
        ctx.fill();

        if (p.colorCore) {
          ctx.globalAlpha = alpha * 0.92;
          ctx.fillStyle = p.colorCore;
          this.drawFilledShape(ctx, p, s * 0.44);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  private tracePolygonOrCircle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    sides: number,
    rotation: number
  ): void {
    ctx.beginPath();
    if (sides >= 3) {
      for (let k = 0; k < sides; k++) {
        const a = rotation + (Math.PI * 2 * k) / sides;
        const px = x + Math.cos(a) * radius;
        const py = y + Math.sin(a) * radius;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else {
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
  }

  private traceBeamPath(ctx: CanvasRenderingContext2D, b: PooledBeam): void {
    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    if (b.jaggedness > 0.5) {
      const dx = b.x2 - b.x1;
      const dy = b.y2 - b.y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const segments = 5;
      for (let s = 1; s < segments; s++) {
        const frac = s / segments;
        const hash = ((b.seed * 73 + s * 41) % 19) - 9;
        const jitter = (hash / 9) * b.jaggedness * (1 - Math.abs(frac - 0.5));
        ctx.lineTo(b.x1 + dx * frac + nx * jitter, b.y1 + dy * frac + ny * jitter);
      }
    }
    ctx.lineTo(b.x2, b.y2);
  }

  private traceBolt(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    angle: number
  ): void {
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    ctx.beginPath();
    ctx.moveTo(x - s * c - s * 0.35 * sn, y - s * sn + s * 0.35 * c);
    ctx.lineTo(x - s * 0.15 * c + s * 0.38 * sn, y - s * 0.15 * sn - s * 0.38 * c);
    ctx.lineTo(x + s * 0.25 * c - s * 0.32 * sn, y + s * 0.25 * sn + s * 0.32 * c);
    ctx.lineTo(x + s * c + s * 0.28 * sn, y + s * sn - s * 0.28 * c);
  }

  private traceChevron(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    angle: number
  ): void {
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    const wing = s * 0.85;
    const tipX = x + c * s * 0.55;
    const tipY = y + sn * s * 0.55;
    const backX = x - c * s * 0.45;
    const backY = y - sn * s * 0.45;
    ctx.beginPath();
    ctx.moveTo(backX - sn * wing, backY + c * wing);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(backX + sn * wing, backY - c * wing);
  }

  private drawFilledShape(ctx: CanvasRenderingContext2D, p: PooledParticle, s: number): void {
    if (p.shape === SHAPE_CIRCLE) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
      return;
    }

    if (p.shape === SHAPE_SQUARE) {
      const halfW = s * p.aspect;
      const halfH = s;
      if (p.angle === 0) {
        ctx.beginPath();
        ctx.moveTo(p.x - halfW, p.y - halfH);
        ctx.lineTo(p.x + halfW, p.y - halfH);
        ctx.lineTo(p.x + halfW, p.y + halfH);
        ctx.lineTo(p.x - halfW, p.y + halfH);
        ctx.closePath();
      } else {
        const c = Math.cos(p.angle);
        const sn = Math.sin(p.angle);
        ctx.beginPath();
        ctx.moveTo(p.x + (-halfW * c + halfH * sn), p.y + (-halfW * sn - halfH * c));
        ctx.lineTo(p.x + (halfW * c + halfH * sn), p.y + (halfW * sn - halfH * c));
        ctx.lineTo(p.x + (halfW * c - halfH * sn), p.y + (halfW * sn + halfH * c));
        ctx.lineTo(p.x + (-halfW * c - halfH * sn), p.y + (-halfW * sn + halfH * c));
        ctx.closePath();
      }
      return;
    }

    if (p.shape === SHAPE_STAR4) {
      ctx.beginPath();
      const outer = s * 1.25;
      const inner = s * 0.34;
      for (let k = 0; k < 8; k++) {
        const r = (k & 1) === 0 ? outer : inner;
        const a = p.angle + (Math.PI * k) / 4;
        const vx = p.x + Math.cos(a) * r;
        const vy = p.y + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      return;
    }

    if (p.shape === SHAPE_FLAME_DROP) {
      const c = Math.cos(p.angle);
      const sn = Math.sin(p.angle);
      const tip = s * 1.35 * p.aspect;
      const rear = s * 0.65;
      const side = s * 0.78;
      ctx.beginPath();
      ctx.moveTo(p.x + c * tip, p.y + sn * tip);
      ctx.lineTo(p.x - c * (s * 0.1) - sn * side, p.y - sn * (s * 0.1) + c * side);
      ctx.lineTo(p.x - c * rear, p.y - sn * rear);
      ctx.lineTo(p.x - c * (s * 0.1) + sn * side, p.y - sn * (s * 0.1) - c * side);
      ctx.closePath();
      return;
    }

    if (p.shape === SHAPE_SHARD) {
      const c = Math.cos(p.angle);
      const sn = Math.sin(p.angle);
      ctx.beginPath();
      ctx.moveTo(p.x + c * s * 1.45, p.y + sn * s * 1.45);
      ctx.lineTo(p.x - c * s * 0.55 - sn * s * 0.42, p.y - sn * s * 0.55 + c * s * 0.42);
      ctx.lineTo(p.x - c * s * 0.9, p.y - sn * s * 0.9);
      ctx.lineTo(p.x - c * s * 0.3 + sn * s * 0.45, p.y - sn * s * 0.3 - c * s * 0.45);
      ctx.closePath();
      return;
    }

    // DIAMOND / HEX
    ctx.beginPath();
    const sides = p.shape === SHAPE_HEX ? 6 : 4;
    for (let k = 0; k < sides; k++) {
      const a = p.angle + (Math.PI * 2 * k) / sides;
      const vx = p.x + Math.cos(a) * s;
      const vy = p.y + Math.sin(a) * s;
      if (k === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
  }
}

export function renderPreviewCanvasStep(
  registry: VFXRegistry,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  category: 'turbo' | 'magnus' | 'goal_explosion',
  skinId: string,
  tSec: number,
  dt: number
): void {
  // 1. Cyber-Pitch turf stripes backdrop
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, width, height);

  const stripeW = width / 6;
  ctx.fillStyle = 'rgba(0, 229, 255, 0.03)';
  for (let s = 0; s < 6; s += 2) {
    ctx.fillRect(s * stripeW, 0, stripeW, height);
  }

  ctx.strokeStyle = 'rgba(0, 229, 255, 0.16)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(width / 2, height / 2, Math.min(width, height) * 0.24, 0, Math.PI * 2);
  ctx.stroke();

  if (category === 'turbo') {
    const cx = width * 0.68;
    const cy = height * 0.5 + Math.sin(tSec * 2.6) * 20;
    const vy = Math.cos(tSec * 2.6) * 48;
    registry.emitTurbo(cx, cy, 240, vy, skinId, 1, 1, 16);
    registry.update(dt);
    registry.renderUnder(ctx);

    // Draw player disc strictly ON TOP of turbo exhaust
    ctx.save();
    ctx.fillStyle = '#07111e';
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#00a8cc';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 12.2, 0, Math.PI * 2);
    ctx.stroke();

    if (typeof ctx.fillText === 'function') {
      ctx.fillStyle = '#ffffff';
      ctx.font = "800 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LX', cx, cy + 0.5);
    }
    ctx.restore();

    registry.renderOver(ctx);
  } else if (category === 'magnus') {
    const u = (tSec * 0.62) % 1;
    const bx = 28 + u * (width - 56);
    const curveAmp = height * 0.24;
    const by = height * 0.54 - Math.sin(u * Math.PI) * curveAmp;
    const mvx = 220;
    const mvy = -Math.cos(u * Math.PI) * 140;
    registry.emitMagnus(bx, by, mvx, mvy, 1, skinId, 1, 1);
    registry.update(dt);
    registry.renderUnder(ctx);

    // Soccer ball rendered cleanly above Magnus trail
    ctx.save();
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(bx + Math.cos(tSec * 8) * 3.5, by + Math.sin(tSec * 8) * 3.5, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    registry.renderOver(ctx);
  } else {
    // Goal line & posts framing
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width * 0.5, 16);
    ctx.lineTo(width * 0.5, height - 16);
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(width * 0.5, 16, 4.5, 0, Math.PI * 2);
    ctx.arc(width * 0.5, height - 16, 4.5, 0, Math.PI * 2);
    ctx.fill();

    registry.update(dt);
    registry.renderUnder(ctx);
    registry.renderOver(ctx);
  }
}

const thumbnailVfxRegistry = new VFXRegistry();

export function renderStaticCosmeticThumbnail(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  category: 'turbo' | 'magnus' | 'goal_explosion',
  skinId: string
): void {
  thumbnailVfxRegistry.reset();
  thumbnailVfxRegistry.setCosmeticMode('all');

  if (category === 'goal_explosion') {
    thumbnailVfxRegistry.emitGoalExplosion(width * 0.5, height * 0.5, skinId, 1, 1);
    const warmup =
      skinId === 'explosion_supernova' ? 0.42 : skinId === 'explosion_holo_emblem' ? 0.65 : 0.22;
    renderPreviewCanvasStep(
      thumbnailVfxRegistry,
      ctx,
      width,
      height,
      category,
      skinId,
      warmup,
      warmup
    );
    return;
  }

  let tSec = 0.2;
  const stepDt = 0.032;
  for (let s = 0; s < 14; s++) {
    tSec += stepDt;
    if (s < 13) {
      if (category === 'turbo') {
        const cx = width * 0.68;
        const cy = height * 0.5 + Math.sin(tSec * 2.6) * 20;
        const vy = Math.cos(tSec * 2.6) * 48;
        thumbnailVfxRegistry.emitTurbo(cx, cy, 240, vy, skinId, 1, 1, 16);
      } else {
        const u = (tSec * 0.62) % 1;
        const bx = 28 + u * (width - 56);
        const by = height * 0.54 - Math.sin(u * Math.PI) * (height * 0.24);
        thumbnailVfxRegistry.emitMagnus(bx, by, 220, -Math.cos(u * Math.PI) * 140, 1, skinId, 1, 1);
      }
      thumbnailVfxRegistry.update(stepDt);
    } else {
      renderPreviewCanvasStep(
        thumbnailVfxRegistry,
        ctx,
        width,
        height,
        category,
        skinId,
        tSec,
        stepDt
      );
    }
  }
}
