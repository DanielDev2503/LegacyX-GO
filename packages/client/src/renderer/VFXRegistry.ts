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

const PRISMATIC_PALETTE = ['#00e5ff', '#a855f7', '#ec4899', '#facc15', '#22c55e', '#38bdf8'] as const;
const CONFETTI_PALETTE = ['#ffd700', '#00e5ff', '#22c55e', '#f43f5e', '#a855f7', '#ffffff'] as const;
const GLITCH_PALETTE = ['#22d3ee', '#f43f5e', '#a855f7', '#ffffff'] as const;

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
    aspect: number = 1
  ): void {
    let slot: PooledParticle;
    if (this.activeParticleCount < PARTICLE_POOL_CAPACITY) {
      slot = this.particles[this.activeParticleCount]!;
      this.activeParticleCount++;
    } else {
      slot = this.particles[0]!;
    }
    const clampedLife = Math.min(1.6, Math.max(0.05, maxLife));
    slot.active = true;
    slot.layer = layer;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.size = size;
    slot.life = clampedLife;
    slot.maxLife = clampedLife;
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
      // Twin massive plasma clouds + high-voltage jagged arcs + bolt sparks
      const lat = nA * nozzleSpan;
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * lat,
        oy + perpY * lat,
        dirX * thrust + perpX * nB * 85,
        dirY * thrust + perpY * nB * 85,
        17.5 + Math.abs(nC) * 5,
        0.38,
        SHAPE_FLAME_DROP,
        '#38bdf8',
        '#e0f2fe',
        backAngle + nA * 0.2,
        0,
        0.92,
        8,
        1.5
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * lat * 0.7,
        oy - perpY * lat * 0.7,
        dirX * (thrust * 1.15),
        dirY * (thrust * 1.15),
        14.0,
        0.3,
        SHAPE_CIRCLE,
        '#a855f7',
        '#ffffff',
        0,
        0,
        0.9,
        6
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (r * 0.68 * (nC >= 0 ? 1 : -1)),
        oy + perpY * (r * 0.68 * (nC >= 0 ? 1 : -1)),
        dirX * (thrust * 1.35) + perpX * nC * 125,
        dirY * (thrust * 1.35) + perpY * nC * 125,
        8.5,
        0.28,
        SHAPE_BOLT,
        '#7dd3fc',
        '#ffffff',
        backAngle + nB * 0.4,
        6
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + dirX * 8,
        oy + dirY * 8,
        dirX * (thrust * 0.85) + perpX * -nA * 95,
        dirY * (thrust * 0.85) + perpY * -nA * 95,
        11.0,
        0.32,
        SHAPE_DIAMOND,
        '#c084fc',
        '#ffffff',
        backAngle,
        5
      );
      const side = (phase & 1) === 0 ? 1 : -1;
      const sx1 = ox + perpX * (r * 0.62 * side);
      const sy1 = oy + perpY * (r * 0.62 * side);
      const sx2 = sx1 + dirX * (38 + Math.abs(nA) * 28) + perpX * (nB * 18);
      const sy2 = sy1 + dirY * (38 + Math.abs(nA) * 28) + perpY * (nB * 18);
      this.allocBeam(
        LAYER_UNDER,
        sx1,
        sy1,
        sx2,
        sy2,
        dirX * 90,
        dirY * 90,
        5.5,
        0.18,
        '#38bdf8',
        '#ffffff',
        11,
        phase + 17
      );
      if (phase % 5 === 0) {
        this.allocRing(LAYER_UNDER, ox, oy, r * 0.75, r * 2.5, 4.5, 0.3, '#38bdf8', 0, false, 0.14);
      }
      return;
    }

    if (resolved === 'turbo_solar_fire') {
      // Roaring magma fireball + scorching core + incandescent ember shards + heat beams
      const offA = nA * nozzleSpan;
      const offB = nB * nozzleSpan * 0.65;
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * offA,
        oy + perpY * offA,
        dirX * (thrust * 0.95) + perpX * nB * 75,
        dirY * (thrust * 0.95) + perpY * nB * 75,
        20.0 + Math.abs(nC) * 5,
        0.44,
        SHAPE_FLAME_DROP,
        '#dc2626',
        '#f97316',
        backAngle + nA * 0.25,
        nB * 2,
        0.92,
        10,
        1.45
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * offB,
        oy + perpY * offB,
        dirX * (thrust * 1.15) - perpX * nA * 60,
        dirY * (thrust * 1.15) - perpY * nA * 60,
        15.5,
        0.34,
        SHAPE_FLAME_DROP,
        '#f97316',
        '#fef08a',
        backAngle - nB * 0.18,
        0,
        0.91,
        4,
        1.65
      );
      this.allocParticle(
        LAYER_UNDER,
        ox,
        oy,
        dirX * (thrust * 1.35),
        dirY * (thrust * 1.35),
        11.5,
        0.24,
        SHAPE_CIRCLE,
        '#facc15',
        '#ffffff',
        0,
        0,
        0.9
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nC * nozzleSpan),
        oy + perpY * (nC * nozzleSpan),
        dirX * (thrust * 1.45) + perpX * nC * 130,
        dirY * (thrust * 1.45) + perpY * nC * 130,
        8.5,
        0.38,
        SHAPE_SHARD,
        '#fb923c',
        '#ffffff',
        backAngle + nC * 0.5,
        9
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * (nA * nozzleSpan),
        oy - perpY * (nA * nozzleSpan),
        dirX * (thrust * 1.25) - perpX * nB * 110,
        dirY * (thrust * 1.25) - perpY * nB * 110,
        7.5,
        0.32,
        SHAPE_DIAMOND,
        '#facc15',
        '#ffffff',
        backAngle,
        7
      );
      if ((phase & 1) === 0) {
        this.allocBeam(
          LAYER_UNDER,
          ox + perpX * (nB * r * 0.5),
          oy + perpY * (nB * r * 0.5),
          ox + dirX * 44 + perpX * (nC * 12),
          oy + dirY * 44 + perpY * (nC * 12),
          dirX * 110,
          dirY * 110,
          6.5,
          0.2,
          '#f97316',
          '#fef08a',
          4,
          phase
        );
      }
      if (phase % 4 === 0) {
        this.allocRing(LAYER_UNDER, ox, oy, r * 0.85, r * 2.7, 5.0, 0.34, '#f97316', 0, false, 0.16);
      }
      return;
    }

    if (resolved === 'turbo_cyber_glitch') {
      // Wide RGB chromatic aberration scan-bars & oversized pixel fragmentation
      const col = GLITCH_PALETTE[phase % GLITCH_PALETTE.length]!;
      const colB = GLITCH_PALETTE[(phase + 1) % GLITCH_PALETTE.length]!;
      const stepOffset = nA * nozzleSpan * 1.1;
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * stepOffset,
        oy + perpY * stepOffset,
        dirX * (thrust * 1.05),
        dirY * (thrust * 1.05),
        14.0 + Math.abs(nB) * 5,
        0.34,
        SHAPE_SQUARE,
        col,
        '#ffffff',
        backAngle,
        0,
        0.92,
        4,
        1.8
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * stepOffset * 0.8,
        oy - perpY * stepOffset * 0.8,
        dirX * (thrust * 1.28) + perpX * nC * 80,
        dirY * (thrust * 1.28) + perpY * nC * 80,
        11.0,
        0.3,
        SHAPE_SQUARE,
        colB,
        '',
        0,
        0,
        0.9
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + dirX * 6,
        oy + dirY * 6,
        dirX * (thrust * 0.9),
        dirY * (thrust * 0.9),
        12.5,
        0.26,
        SHAPE_CHEVRON,
        '#22d3ee',
        '#ffffff',
        backAngle,
        0,
        0.92
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nC * nozzleSpan),
        oy + perpY * (nC * nozzleSpan),
        dirX * (thrust * 1.4),
        dirY * (thrust * 1.4),
        9.0,
        0.28,
        SHAPE_DIAMOND,
        '#f43f5e',
        '#ffffff',
        backAngle,
        4
      );
      // Chromatic glitch scan-slices
      const sliceY = nB * r * 0.9;
      this.allocBeam(
        LAYER_UNDER,
        ox + perpX * sliceY,
        oy + perpY * sliceY,
        ox + perpX * sliceY + dirX * (42 + Math.abs(nC) * 26),
        oy + perpY * sliceY + dirY * (42 + Math.abs(nC) * 26),
        dirX * 140,
        dirY * 140,
        5.5,
        0.2,
        col,
        '#ffffff',
        0,
        phase
      );
      if (phase % 5 === 0) {
        this.allocRing(LAYER_UNDER, ox, oy, r * 0.85, r * 2.5, 4.0, 0.3, col, 4, false, 0.12, 0, backAngle);
      }
      return;
    }

    if (resolved === 'turbo_frost') {
      // Dense billowing glacial mist + huge spinning hex crystals + cryo-shards + star sparkles
      const lat = nA * nozzleSpan;
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * lat,
        oy + perpY * lat,
        dirX * (thrust * 0.88) + perpX * nB * 75,
        dirY * (thrust * 0.88) + perpY * nB * 75,
        19.0 + Math.abs(nC) * 4,
        0.46,
        SHAPE_CIRCLE,
        '#38bdf8',
        '#e0f2fe',
        0,
        0,
        0.93,
        10
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * lat * 0.8,
        oy - perpY * lat * 0.8,
        dirX * (thrust * 1.15) - perpX * nA * 65,
        dirY * (thrust * 1.15) - perpY * nA * 65,
        13.5,
        0.42,
        SHAPE_HEX,
        '#bae6fd',
        '#ffffff',
        phase * 0.25,
        5,
        0.93
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nC * nozzleSpan),
        oy + perpY * (nC * nozzleSpan),
        dirX * (thrust * 1.35) + perpX * nC * 110,
        dirY * (thrust * 1.35) + perpY * nC * 110,
        10.5,
        0.36,
        SHAPE_STAR4,
        '#7dd3fc',
        '#ffffff',
        phase * 0.4,
        7
      );
      this.allocParticle(
        LAYER_UNDER,
        ox,
        oy,
        dirX * (thrust * 1.45) + perpX * nB * 90,
        dirY * (thrust * 1.45) + perpY * nB * 90,
        9.0,
        0.34,
        SHAPE_SHARD,
        '#e0f2fe',
        '#ffffff',
        backAngle + nB * 0.35,
        6
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + dirX * 10,
        oy + dirY * 10,
        dirX * (thrust * 0.72),
        dirY * (thrust * 0.72),
        14.0,
        0.38,
        SHAPE_FLAME_DROP,
        '#0284c7',
        '#bae6fd',
        backAngle,
        0,
        0.94,
        5,
        1.35
      );
      if (phase % 5 === 0) {
        this.allocRing(LAYER_UNDER, ox, oy, r * 0.8, r * 2.6, 4.0, 0.36, '#bae6fd', 6, false, 0.12, 0, phase * 0.15, 2.5);
      }
      return;
    }

    if (resolved === 'turbo_prismatic') {
      // Hyper-rainbow overdrive: full spectrum massive plumes + flanking laser ribbons + star sparkles
      const colA = PRISMATIC_PALETTE[phase % PRISMATIC_PALETTE.length]!;
      const colB = PRISMATIC_PALETTE[(phase + 2) % PRISMATIC_PALETTE.length]!;
      const colC = PRISMATIC_PALETTE[(phase + 4) % PRISMATIC_PALETTE.length]!;
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nA * nozzleSpan),
        oy + perpY * (nA * nozzleSpan),
        dirX * (thrust * 1.05) + perpX * nB * 70,
        dirY * (thrust * 1.05) + perpY * nB * 70,
        19.5 + Math.abs(nC) * 4.5,
        0.42,
        SHAPE_FLAME_DROP,
        colA,
        '#ffffff',
        backAngle + nA * 0.2,
        0,
        0.92,
        9,
        1.55
      );
      this.allocParticle(
        LAYER_UNDER,
        ox - perpX * (nB * nozzleSpan),
        oy - perpY * (nB * nozzleSpan),
        dirX * (thrust * 1.2) - perpX * nA * 70,
        dirY * (thrust * 1.2) - perpY * nA * 70,
        14.5,
        0.36,
        SHAPE_DIAMOND,
        colB,
        '#ffffff',
        backAngle,
        7,
        0.92
      );
      this.allocParticle(
        LAYER_UNDER,
        ox + perpX * (nC * nozzleSpan),
        oy + perpY * (nC * nozzleSpan),
        dirX * (thrust * 1.38) + perpX * nC * 120,
        dirY * (thrust * 1.38) + perpY * nC * 120,
        11.0,
        0.38,
        SHAPE_STAR4,
        colC,
        '#ffffff',
        phase * 0.35,
        9
      );
      this.allocParticle(
        LAYER_UNDER,
        ox,
        oy,
        dirX * (thrust * 1.35),
        dirY * (thrust * 1.35),
        13.0,
        0.28,
        SHAPE_CHEVRON,
        colB,
        '#ffffff',
        backAngle,
        0,
        0.91
      );
      // Flanking chromatic overdrive rails
      const wing = r * 0.66;
      this.allocBeam(
        LAYER_UNDER,
        ox + perpX * wing,
        oy + perpY * wing,
        ox + perpX * wing + dirX * 40,
        oy + perpY * wing + dirY * 40,
        dirX * 130,
        dirY * 130,
        4.5,
        0.2,
        colA,
        '#ffffff'
      );
      this.allocBeam(
        LAYER_UNDER,
        ox - perpX * wing,
        oy - perpY * wing,
        ox - perpX * wing + dirX * 40,
        oy - perpY * wing + dirY * 40,
        dirX * 130,
        dirY * 130,
        4.5,
        0.2,
        colB,
        '#ffffff'
      );
      if (phase % 4 === 0) {
        this.allocRing(LAYER_UNDER, ox, oy, r * 0.85, r * 2.8, 4.5, 0.34, colC, 0, false, 0.14);
      }
      return;
    }

    // Default: turbo_classic — Big loud twin-core cyan-blue ion afterburner
    this.allocParticle(
      LAYER_UNDER,
      ox + perpX * (nA * nozzleSpan * 0.8),
      oy + perpY * (nA * nozzleSpan * 0.8),
      dirX * (thrust * 1.0) + perpX * nB * 65,
      dirY * (thrust * 1.0) + perpY * nB * 65,
      17.0 + Math.abs(nC) * 4,
      0.38,
      SHAPE_FLAME_DROP,
      '#00e5ff',
      '#ffffff',
      backAngle + nA * 0.16,
      0,
      0.92,
      7,
      1.5
    );
    this.allocParticle(
      LAYER_UNDER,
      ox - perpX * (nB * nozzleSpan * 0.7),
      oy - perpY * (nB * nozzleSpan * 0.7),
      dirX * (thrust * 1.22) - perpX * nA * 55,
      dirY * (thrust * 1.22) - perpY * nA * 55,
      13.0,
      0.3,
      SHAPE_CIRCLE,
      '#0284c7',
      '#e0f2fe',
      0,
      0,
      0.91
    );
    this.allocParticle(
      LAYER_UNDER,
      ox,
      oy,
      dirX * (thrust * 1.32),
      dirY * (thrust * 1.32),
      11.5,
      0.26,
      SHAPE_CHEVRON,
      '#38bdf8',
      '#ffffff',
      backAngle,
      0,
      0.91
    );
    this.allocParticle(
      LAYER_UNDER,
      ox + perpX * (nC * nozzleSpan),
      oy + perpY * (nC * nozzleSpan),
      dirX * (thrust * 1.42) + perpX * nC * 100,
      dirY * (thrust * 1.42) + perpY * nC * 100,
      6.5,
      0.28,
      SHAPE_DIAMOND,
      '#7dd3fc',
      '#ffffff',
      backAngle,
      6
    );
    if (phase % 5 === 0) {
      this.allocRing(LAYER_UNDER, ox, oy, r * 0.8, r * 2.4, 3.8, 0.28, '#00e5ff', 0, false, 0.12);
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
      this.allocParticle(LAYER_UNDER, sxA, syA, -vx * 0.08, -vy * 0.08, 7.2, 0.42, SHAPE_CIRCLE, '#00e5ff', '#ffffff', 0, 0, 0.94);
      this.allocParticle(LAYER_UNDER, sxB, syB, -vx * 0.08, -vy * 0.08, 7.2, 0.42, SHAPE_CIRCLE, '#2ecc71', '#ffffff', 0, 0, 0.94);
      this.allocParticle(LAYER_UNDER, x, y, -vx * 0.05, -vy * 0.05, 5.5, 0.3, SHAPE_DIAMOND, '#38bdf8', '#e0f2fe', moveAngle, 4);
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
      this.allocBeam(LAYER_UNDER, ox, oy, backX, backY, -vx * 0.08, -vy * 0.08, 4.8, 0.22, '#3b82f6', '#fef08a', 9, phase + 9);
      this.allocParticle(LAYER_UNDER, ox, oy, -vx * 0.12 + px * sign * 40, -vy * 0.12 + py * sign * 40, 6.5, 0.28, SHAPE_BOLT, '#60a5fa', '#ffffff', moveAngle + sign * 0.5, 5);
      this.allocParticle(LAYER_UNDER, x, y, -vx * 0.05, -vy * 0.05, 8.0, 0.24, SHAPE_DIAMOND, '#fef08a', '#ffffff', moveAngle, 6);
      if (phase % 6 === 0) {
        this.allocRing(LAYER_UNDER, x, y, 6, 22, 2.5, 0.24, '#60a5fa', 0, false, 0.12);
      }
      return;
    }

    if (resolved === 'magnus_golden_comet') {
      // Radiant golden solar coma + 4-point star sparkles + blazing streak core
      this.allocParticle(LAYER_UNDER, x, y, -vx * 0.08, -vy * 0.08, 12.5, 0.42, SHAPE_CIRCLE, '#f59e0b', '#fef08a', 0, 0, 0.94, 3);
      this.allocParticle(LAYER_UNDER, x + px * (wave * 0.65), y + py * (wave * 0.65), -vx * 0.14, -vy * 0.14, 8.2, 0.46, SHAPE_STAR4, '#ffd700', '#ffffff', phase * 0.35, 8);
      this.allocParticle(LAYER_UNDER, x - px * (wave * 0.45), y - py * (wave * 0.45), -vx * 0.1, -vy * 0.1, 6.0, 0.36, SHAPE_DIAMOND, '#fb923c', '#ffffff', moveAngle, 5);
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
      this.allocBeam(LAYER_UNDER, x + px * railOffset, y + py * railOffset, tailX + px * railOffset, tailY + py * railOffset, -vx * 0.04, -vy * 0.04, 3.2, 0.26, '#ef4444', '#fca5a5');
      this.allocBeam(LAYER_UNDER, x - px * railOffset, y - py * railOffset, tailX - px * railOffset, tailY - py * railOffset, -vx * 0.04, -vy * 0.04, 3.2, 0.26, '#ef4444', '#fca5a5');
      this.allocParticle(LAYER_UNDER, x, y, -vx * 0.05, -vy * 0.05, 6.8, 0.28, SHAPE_CHEVRON, '#ef4444', '#ffffff', moveAngle);
      this.allocParticle(LAYER_UNDER, x + px * (railOffset * sign), y + py * (railOffset * sign), 0, 0, 4.6, 0.24, SHAPE_DIAMOND, '#fca5a5', '#ffffff', moveAngle, 0);
      return;
    }

    if (resolved === 'magnus_violet_flame') {
      // Billowing purple/magenta dragon-fire plume + curling outer flame tongues + hot embers
      this.allocParticle(LAYER_UNDER, x + px * (wave * 0.65), y + py * (wave * 0.65), -vx * 0.11 + px * sign * 35, -vy * 0.11 + py * sign * 35, 13.0, 0.44, SHAPE_FLAME_DROP, '#9333ea', '#f0abfc', moveAngle + Math.PI + sign * 0.2, 2, 0.92, 6, 1.45);
      this.allocParticle(LAYER_UNDER, x, y, -vx * 0.15, -vy * 0.15, 9.5, 0.34, SHAPE_FLAME_DROP, '#f43f5e', '#ffffff', moveAngle + Math.PI, 0, 0.92, 3, 1.5);
      this.allocParticle(LAYER_UNDER, x - px * (wave * 0.5), y - py * (wave * 0.5), -vx * 0.08 - px * sign * 28, -vy * 0.08 - py * sign * 28, 6.4, 0.36, SHAPE_SHARD, '#e879f9', '#ffffff', moveAngle, 8);
      return;
    }

    // Default: magnus_cyan — Crisp dual-layer neon cyan slipstream + vortex chevrons
    this.allocParticle(LAYER_UNDER, x, y, -vx * 0.06, -vy * 0.06, 9.5, 0.34, SHAPE_CIRCLE, '#00e5ff', '#e0f2fe', 0, 0, 0.93, 2);
    this.allocParticle(LAYER_UNDER, x + px * (wave * 0.45), y + py * (wave * 0.45), -vx * 0.09, -vy * 0.09, 6.2, 0.28, SHAPE_CHEVRON, '#38bdf8', '#ffffff', moveAngle, 0);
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
      // Stage 1: Gravitational implosion ring + vortex pull particles
      this.allocRing(LAYER_UNDER, x, y, 210, 12, 6, 0.42, '#a855f7', 0, true, 0.12);
      this.allocRing(LAYER_OVER, x, y, 140, 10, 4, 0.36, '#e879f9', 6, true, 0, 0, 0, 4);
      // Stage 2: Delayed blinding supernova shockwave + cosmic rays
      this.allocRing(LAYER_OVER, x, y, 14, 150, 10, 0.26, '#ffffff', 0, false, 0.65, 0.34);
      this.allocRing(LAYER_UNDER, x, y, 20, 275, 6, 0.92, '#ffd700', 6, false, 0.14, 0.35, 0, 1.8);
      this.allocRing(LAYER_OVER, x, y, 12, 220, 4, 0.78, '#c084fc', 0, false, 0, 0.42);
      for (let b = 0; b < 16; b++) {
        const ang = (Math.PI * 2 * b) / 16;
        const dist = 160 + (b % 3) * 42;
        this.allocBeam(
          LAYER_OVER,
          x + Math.cos(ang) * 16,
          y + Math.sin(ang) * 16,
          x + Math.cos(ang) * dist,
          y + Math.sin(ang) * dist,
          Math.cos(ang) * 85,
          Math.sin(ang) * 85,
          b % 2 === 0 ? 5.5 : 3.5,
          0.55,
          b % 2 === 0 ? '#ffd700' : '#a855f7',
          '#ffffff',
          0,
          b,
          0.35
        );
      }
      for (let i = 0; i < 64; i++) {
        const ang = (Math.PI * 2 * i) / 64;
        const spd = 150 + (i % 5) * 58;
        const col = i % 3 === 0 ? '#ffd700' : i % 3 === 1 ? '#a855f7' : '#38bdf8';
        const shape = i % 2 === 0 ? SHAPE_STAR4 : SHAPE_DIAMOND;
        this.allocParticle(LAYER_OVER, x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 7.5 + (i % 3) * 2.5, 0.95, shape, col, '#ffffff', ang, 6, 0.94);
      }
      return;
    }

    if (resolved === 'explosion_storm') {
      // Flash + 3 electrical shockwaves + 14 jagged branching lightning bolts + charged sparks
      this.allocRing(LAYER_OVER, x, y, 16, 130, 10, 0.2, '#e0f2fe', 0, false, 0.6);
      this.allocRing(LAYER_UNDER, x, y, 16, 265, 5.5, 0.65, '#38bdf8', 0, false, 0.14);
      this.allocRing(LAYER_OVER, x, y, 12, 195, 4, 0.5, '#60a5fa', 0, false, 0, 0.1);
      for (let b = 0; b < 14; b++) {
        const ang = (Math.PI * 2 * b) / 14 + (b % 2) * 0.08;
        const len = 165 + (b % 4) * 32;
        this.allocBeam(
          LAYER_OVER,
          x,
          y,
          x + Math.cos(ang) * len,
          y + Math.sin(ang) * len,
          Math.cos(ang) * 70,
          Math.sin(ang) * 70,
          b % 2 === 0 ? 5.2 : 3.4,
          0.52,
          b % 3 === 0 ? '#a855f7' : '#38bdf8',
          '#ffffff',
          18,
          b * 31 + 7
        );
      }
      for (let i = 0; i < 58; i++) {
        const ang = (Math.PI * 2 * i) / 58;
        const spd = 175 + (i % 4) * 65;
        const col = i % 3 === 0 ? '#e0f2fe' : i % 3 === 1 ? '#38bdf8' : '#818cf8';
        this.allocParticle(LAYER_OVER, x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 7.0 + (i % 3) * 2, 0.72, i % 2 === 0 ? SHAPE_BOLT : SHAPE_DIAMOND, col, '#ffffff', ang, 7, 0.93);
      }
      return;
    }

    if (resolved === 'explosion_champion_confetti') {
      // Stadium spotlight sunburst + twin rings + 72 confetti strips & golden 4-point champion stars
      this.allocRing(LAYER_OVER, x, y, 18, 125, 9, 0.22, '#fef08a', 0, false, 0.55);
      this.allocRing(LAYER_UNDER, x, y, 16, 250, 5.5, 0.72, '#ffd700', 0, false, 0.14);
      this.allocRing(LAYER_UNDER, x, y, 10, 195, 4, 0.58, '#00e5ff', 0, false, 0, 0.12);
      for (let b = 0; b < 12; b++) {
        const ang = (Math.PI * 2 * b) / 12;
        this.allocBeam(
          LAYER_UNDER,
          x,
          y,
          x + Math.cos(ang) * 185,
          y + Math.sin(ang) * 185,
          Math.cos(ang) * 60,
          Math.sin(ang) * 60,
          5.0,
          0.52,
          b % 2 === 0 ? '#ffd700' : '#00e5ff',
          '#ffffff'
        );
      }
      for (let i = 0; i < 72; i++) {
        const ang = (Math.PI * 2 * i) / 72;
        const spd = 135 + (i % 6) * 48;
        const col = CONFETTI_PALETTE[i % CONFETTI_PALETTE.length]!;
        const shape = i % 5 === 0 ? SHAPE_STAR4 : SHAPE_CONFETTI;
        this.allocParticle(LAYER_OVER, x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, shape === SHAPE_STAR4 ? 9.0 : 7.5 + (i % 3), 1.05, shape, col, '#ffffff', ang, 9, 0.95);
      }
      return;
    }

    if (resolved === 'explosion_holo_emblem') {
      // Triple nested counter-rotating holographic hex/octagon emblem rings + geometric rays
      this.allocRing(LAYER_OVER, x, y, 16, 120, 9, 0.22, '#e0f2fe', 6, false, 0.45, 0, 0, 3);
      this.allocRing(LAYER_UNDER, x, y, 20, 265, 6, 0.85, '#00e5ff', 6, false, 0.12, 0, 0, 2.2);
      this.allocRing(LAYER_UNDER, x, y, 14, 210, 4.5, 0.72, '#38bdf8', 8, false, 0, 0.08, 0.4, -2.6);
      this.allocRing(LAYER_OVER, x, y, 10, 155, 3.5, 0.58, '#a855f7', 6, false, 0, 0.16, 0.2, 3.5);
      for (let b = 0; b < 12; b++) {
        const ang = (Math.PI * 2 * b) / 12;
        this.allocBeam(
          LAYER_OVER,
          x + Math.cos(ang) * 14,
          y + Math.sin(ang) * 14,
          x + Math.cos(ang) * 195,
          y + Math.sin(ang) * 195,
          Math.cos(ang) * 80,
          Math.sin(ang) * 80,
          4.0,
          0.54,
          b % 2 === 0 ? '#00e5ff' : '#a855f7',
          '#ffffff'
        );
      }
      for (let i = 0; i < 56; i++) {
        const ang = (Math.PI * 2 * i) / 56;
        const spd = 145 + (i % 4) * 56;
        const col = i % 3 === 0 ? '#00e5ff' : i % 3 === 1 ? '#38bdf8' : '#e0f2fe';
        this.allocParticle(LAYER_OVER, x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 7.2 + (i % 3) * 2, 0.85, i % 2 === 0 ? SHAPE_HEX : SHAPE_CHEVRON, col, '#ffffff', ang, 4, 0.94);
      }
      return;
    }

    if (resolved === 'explosion_pixel_shatter') {
      // Glitch core flash + rotating square voxel frames + RGB chromatic beams + 64 shards/blocks
      this.allocRing(LAYER_OVER, x, y, 16, 118, 9, 0.22, '#ffffff', 4, false, 0.55);
      this.allocRing(LAYER_UNDER, x, y, 18, 245, 5.5, 0.68, '#fb7185', 4, false, 0.14, 0, 0.3, 1.5);
      this.allocRing(LAYER_UNDER, x, y, 12, 185, 4, 0.55, '#22d3ee', 4, false, 0, 0.08, -0.3, -2.0);
      for (let b = 0; b < 12; b++) {
        const ang = (Math.PI * 2 * b) / 12;
        const col = b % 3 === 0 ? '#fb7185' : b % 3 === 1 ? '#facc15' : '#22d3ee';
        this.allocBeam(LAYER_OVER, x, y, x + Math.cos(ang) * 175, y + Math.sin(ang) * 175, Math.cos(ang) * 90, Math.sin(ang) * 90, 5.2, 0.45, col, '#ffffff');
      }
      for (let i = 0; i < 64; i++) {
        const ang = (Math.PI * 2 * i) / 64;
        const spd = 140 + (i % 5) * 52;
        const col = i % 3 === 0 ? '#fb7185' : i % 3 === 1 ? '#facc15' : '#22d3ee';
        this.allocParticle(LAYER_OVER, x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 7.5 + (i % 4) * 1.8, 0.88, i % 2 === 0 ? SHAPE_SQUARE : SHAPE_SHARD, col, '#ffffff', ang, 6, 0.93);
      }
      return;
    }

    // Default: explosion_cyber_wave — Multi-stage neon cyber-pitch radial blast
    this.allocRing(LAYER_OVER, x, y, 14, 120, 8, 0.22, '#e0f2fe', 0, false, 0.5);
    this.allocRing(LAYER_UNDER, x, y, 16, 245, 5.5, 0.7, '#00e5ff', 0, false, 0.14);
    this.allocRing(LAYER_UNDER, x, y, 10, 180, 3.8, 0.56, '#38bdf8', 6, false, 0, 0.09, 0, 2.0);
    for (let b = 0; b < 12; b++) {
      const ang = (Math.PI * 2 * b) / 12;
      this.allocBeam(
        LAYER_OVER,
        x + Math.cos(ang) * 12,
        y + Math.sin(ang) * 12,
        x + Math.cos(ang) * 170,
        y + Math.sin(ang) * 170,
        Math.cos(ang) * 75,
        Math.sin(ang) * 75,
        4.2,
        0.48,
        '#00e5ff',
        '#ffffff'
      );
    }
    for (let i = 0; i < 52; i++) {
      const ang = (Math.PI * 2 * i) / 52;
      const spd = 145 + (i % 4) * 50;
      const col = i % 2 === 0 ? '#00e5ff' : '#38bdf8';
      this.allocParticle(LAYER_OVER, x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 6.8 + (i % 3) * 1.8, 0.78, i % 3 === 0 ? SHAPE_CHEVRON : SHAPE_CIRCLE, col, '#ffffff', ang, 0, 0.94);
    }
  }

  public update(dt: number): void {
    if (dt <= 0) return;

    // 1. Particles swap-remove -> Zero-GC
    for (let i = this.activeParticleCount - 1; i >= 0; i--) {
      const p = this.particles[i]!;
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
    if (this.activeRingCount === 0 && this.activeBeamCount === 0 && this.activeParticleCount === 0) {
      return;
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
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

    // 3. Particles (with crisp additive glow core)
    for (let i = 0; i < this.activeParticleCount; i++) {
      const p = this.particles[i]!;
      if (p.layer !== targetLayer) continue;
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      const s = p.size * (0.42 + 0.58 * alpha);

      if (p.shape === SHAPE_CONFETTI) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillRect(-s, -s * 0.45, s * 2, s * 0.9);
        ctx.restore();
      } else if (p.shape === SHAPE_BOLT) {
        ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(2, s * 0.38);
        this.traceBolt(ctx, p.x, p.y, s, p.angle);
        ctx.stroke();
        if (p.colorCore) {
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = p.colorCore;
          ctx.lineWidth = Math.max(1.2, s * 0.16);
          this.traceBolt(ctx, p.x, p.y, s, p.angle);
          ctx.stroke();
        }
      } else if (p.shape === SHAPE_CHEVRON) {
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(2.2, s * 0.34);
        this.traceChevron(ctx, p.x, p.y, s, p.angle);
        ctx.stroke();
        if (p.colorCore) {
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = p.colorCore;
          ctx.lineWidth = Math.max(1.2, s * 0.16);
          this.traceChevron(ctx, p.x, p.y, s * 0.82, p.angle);
          ctx.stroke();
        }
      } else {
        // Outer glow halo
        ctx.globalAlpha = alpha * 0.42;
        ctx.fillStyle = p.color;
        this.drawFilledShape(ctx, p, s);
        ctx.fill();

        // Crisp bright inner core
        ctx.globalAlpha = alpha * 0.92;
        ctx.fillStyle = p.colorCore || p.color;
        this.drawFilledShape(ctx, p, s * 0.56);
        ctx.fill();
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

  private traceBolt(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, angle: number): void {
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    ctx.beginPath();
    ctx.moveTo(x - s * c - s * 0.35 * sn, y - s * sn + s * 0.35 * c);
    ctx.lineTo(x - s * 0.15 * c + s * 0.38 * sn, y - s * 0.15 * sn - s * 0.38 * c);
    ctx.lineTo(x + s * 0.25 * c - s * 0.32 * sn, y + s * 0.25 * sn + s * 0.32 * c);
    ctx.lineTo(x + s * c + s * 0.28 * sn, y + s * sn - s * 0.28 * c);
  }

  private traceChevron(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, angle: number): void {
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
