/**
 * VFXRegistry.ts — Motor de VFX Customizables Zero-GC y Zero-shadowBlur.
 *
 * Implementa:
 * - Object Pooling estricto preasignado (cero `new`, cero `{}`/`[]`, cero strings dinámicos por frame)
 * - 6 estilos de Turbo
 * - 6 estilos de Efecto Magnus
 * - 6 Explosiones de Gol estilo Rocket League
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

// Shape codes to avoid string allocation in particle structs
const SHAPE_CIRCLE = 0;
const SHAPE_SQUARE = 1;
const SHAPE_DIAMOND = 2;
const SHAPE_BOLT = 3;
const SHAPE_HEX = 4;
const SHAPE_CONFETTI = 5;

export const PARTICLE_POOL_CAPACITY = 320;
export const RING_POOL_CAPACITY = 16;

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  shape: number;
  color: string;
  angle: number;
  spinSpeed: number;
}

interface PooledRing {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  lineWidth: number;
  life: number;
  maxLife: number;
  color: string;
  isHex: boolean;
  isImplosion: boolean;
}

const PRISMATIC_PALETTE = ['#00e5ff', '#a855f7', '#ec4899', '#facc15', '#22c55e'] as const;
const CONFETTI_PALETTE = ['#ffd700', '#00e5ff', '#22c55e', '#f43f5e', '#ffffff'] as const;

export class VFXRegistry {
  public cosmeticMode: VfxCosmeticMode = 'all';

  private readonly particles: PooledParticle[] = [];
  private activeParticleCount = 0;

  private readonly rings: PooledRing[] = [];
  private activeRingCount = 0;

  private emitPhase = 0;

  constructor() {
    for (let i = 0; i < PARTICLE_POOL_CAPACITY; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 0.4,
        shape: SHAPE_CIRCLE,
        color: '#00e5ff',
        angle: 0,
        spinSpeed: 0
      });
    }
    for (let i = 0; i < RING_POOL_CAPACITY; i++) {
      this.rings.push({
        active: false,
        x: 0,
        y: 0,
        radius: 0,
        maxRadius: 120,
        lineWidth: 3,
        life: 0,
        maxLife: 0.5,
        color: '#00e5ff',
        isHex: false,
        isImplosion: false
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
    this.activeParticleCount = 0;
    this.activeRingCount = 0;
  }

  public getPoolStats(): {
    activeParticles: number;
    particleCapacity: number;
    activeRings: number;
    ringCapacity: number;
  } {
    return {
      activeParticles: this.activeParticleCount,
      particleCapacity: PARTICLE_POOL_CAPACITY,
      activeRings: this.activeRingCount,
      ringCapacity: RING_POOL_CAPACITY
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
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    shape: number,
    color: string,
    angle: number = 0,
    spinSpeed: number = 0
  ): void {
    let slot: PooledParticle;
    if (this.activeParticleCount < PARTICLE_POOL_CAPACITY) {
      slot = this.particles[this.activeParticleCount]!;
      this.activeParticleCount++;
    } else {
      // Recycle oldest active slot (index 0) when pool saturates, zero allocation
      slot = this.particles[0]!;
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.size = size;
    slot.life = maxLife;
    slot.maxLife = maxLife > 0.01 ? maxLife : 0.01;
    slot.shape = shape;
    slot.color = color;
    slot.angle = angle;
    slot.spinSpeed = spinSpeed;
  }

  private allocRing(
    x: number,
    y: number,
    radius: number,
    maxRadius: number,
    lineWidth: number,
    maxLife: number,
    color: string,
    isHex: boolean = false,
    isImplosion: boolean = false
  ): void {
    let slot: PooledRing;
    if (this.activeRingCount < RING_POOL_CAPACITY) {
      slot = this.rings[this.activeRingCount]!;
      this.activeRingCount++;
    } else {
      slot = this.rings[0]!;
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.maxRadius = maxRadius;
    slot.lineWidth = lineWidth;
    slot.life = maxLife;
    slot.maxLife = maxLife > 0.01 ? maxLife : 0.01;
    slot.color = color;
    slot.isHex = isHex;
    slot.isImplosion = isImplosion;
  }

  public emitTurbo(
    x: number,
    y: number,
    vx: number,
    vy: number,
    skinId: string,
    actorId?: number | null,
    localPlayerId?: number | null
  ): void {
    const resolved = this.resolveSkinForActor('turbo', skinId, actorId, localPlayerId);
    const phase = (this.emitPhase = (this.emitPhase + 1) & 1023);
    const speed = Math.hypot(vx, vy) || 1;
    const bx = -(vx / speed) * 14;
    const by = -(vy / speed) * 14;
    const jitterA = ((phase % 7) - 3) * 12;
    const jitterB = (((phase * 3) % 7) - 3) * 12;

    if (resolved === 'turbo_lightning') {
      this.allocParticle(x, y, bx * 2.2 + jitterA, by * 2.2 + jitterB, 4.2, 0.28, SHAPE_BOLT, '#38bdf8', phase * 0.4, 3);
      this.allocParticle(x, y, bx * 1.4 - jitterB, by * 1.4 + jitterA, 2.8, 0.22, SHAPE_DIAMOND, '#a855f7');
    } else if (resolved === 'turbo_solar_fire') {
      this.allocParticle(x, y, bx * 2.0 + jitterA, by * 2.0 + jitterB, 5.2, 0.34, SHAPE_CIRCLE, '#f97316');
      this.allocParticle(x, y, bx * 1.2 + jitterB, by * 1.2 - jitterA, 3.0, 0.26, SHAPE_CIRCLE, '#facc15');
    } else if (resolved === 'turbo_cyber_glitch') {
      const col = (phase & 1) === 0 ? '#22d3ee' : '#f43f5e';
      this.allocParticle(x + (jitterA * 0.3), y + (jitterB * 0.3), bx * 1.6, by * 1.6, 4.6, 0.26, SHAPE_SQUARE, col);
      this.allocParticle(x - (jitterA * 0.2), y, bx * 1.1, by * 1.1, 3.2, 0.2, SHAPE_SQUARE, '#ffffff');
    } else if (resolved === 'turbo_frost') {
      this.allocParticle(x, y, bx * 1.5 + jitterA, by * 1.5 + jitterB, 4.5, 0.36, SHAPE_HEX, '#bae6fd', phase * 0.2, 2);
      this.allocParticle(x, y, bx * 1.0 - jitterA, by * 1.0 + jitterB, 2.8, 0.28, SHAPE_DIAMOND, '#38bdf8');
    } else if (resolved === 'turbo_prismatic') {
      const col = PRISMATIC_PALETTE[phase % PRISMATIC_PALETTE.length]!;
      this.allocParticle(x, y, bx * 2.1 + jitterA, by * 2.1 + jitterB, 4.8, 0.35, SHAPE_DIAMOND, col, phase * 0.3, 4);
      this.allocParticle(x, y, bx * 1.2, by * 1.2, 3.0, 0.25, SHAPE_CIRCLE, '#ffffff');
    } else {
      // turbo_classic
      this.allocParticle(x, y, bx * 1.5 + jitterA * 0.5, by * 1.5 + jitterB * 0.5, 3.8, 0.28, SHAPE_CIRCLE, '#00e5ff');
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
    const perpMag = Math.hypot(vx, vy) || 1;
    const px = -vy / perpMag;
    const py = vx / perpMag;
    const wave = Math.sin(phase * 0.45) * 6;
    const sign = spin >= 0 ? 1 : -1;

    if (resolved === 'magnus_helix') {
      this.allocParticle(x + px * wave, y + py * wave, -vx * 0.08, -vy * 0.08, 3.4, 0.32, SHAPE_CIRCLE, '#00e5ff');
      this.allocParticle(x - px * wave, y - py * wave, -vx * 0.08, -vy * 0.08, 3.4, 0.32, SHAPE_CIRCLE, '#2ecc71');
    } else if (resolved === 'magnus_arc_lightning') {
      this.allocParticle(x + px * wave * 1.4, y + py * wave * 1.4, -vx * 0.1, -vy * 0.1, 4.0, 0.24, SHAPE_BOLT, '#60a5fa', sign * 0.4, 2);
      this.allocParticle(x, y, -vx * 0.05, -vy * 0.05, 2.5, 0.2, SHAPE_DIAMOND, '#fef08a');
    } else if (resolved === 'magnus_golden_comet') {
      this.allocParticle(x + px * wave * 0.5, y + py * wave * 0.5, -vx * 0.12, -vy * 0.12, 4.4, 0.38, SHAPE_DIAMOND, '#ffd700', phase * 0.3, 3);
      this.allocParticle(x, y, -vx * 0.06, -vy * 0.06, 2.6, 0.3, SHAPE_CIRCLE, '#fb923c');
    } else if (resolved === 'magnus_tactical_laser') {
      this.allocParticle(x, y, -vx * 0.04, -vy * 0.04, 3.8, 0.28, SHAPE_SQUARE, '#ef4444');
      this.allocParticle(x + px * 5 * sign, y + py * 5 * sign, 0, 0, 2.2, 0.22, SHAPE_SQUARE, '#fca5a5');
    } else if (resolved === 'magnus_violet_flame') {
      this.allocParticle(x + px * wave * 0.7, y + py * wave * 0.7, -vx * 0.1, -vy * 0.1, 4.6, 0.36, SHAPE_CIRCLE, '#c084fc');
      this.allocParticle(x, y, -vx * 0.14, -vy * 0.14, 3.0, 0.28, SHAPE_DIAMOND, '#f43f5e');
    } else {
      // magnus_cyan
      this.allocParticle(x, y, -vx * 0.06, -vy * 0.06, 3.6, 0.3, SHAPE_CIRCLE, '#00e5ff');
    }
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
      this.allocRing(x, y, 160, 14, 5, 0.65, '#a855f7', false, true);
      this.allocRing(x, y, 18, 220, 4, 0.85, '#ffd700', true, false);
      for (let i = 0; i < 42; i++) {
        const ang = (Math.PI * 2 * i) / 42;
        const spd = 120 + (i % 5) * 42;
        const col = (i & 1) === 0 ? '#a855f7' : '#ffd700';
        this.allocParticle(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 4.5, 0.85, SHAPE_DIAMOND, col, ang, 4);
      }
      return;
    }

    if (resolved === 'explosion_storm') {
      this.allocRing(x, y, 12, 230, 4, 0.55, '#38bdf8', false, false);
      this.allocRing(x, y, 8, 160, 3, 0.42, '#e0f2fe', false, false);
      for (let i = 0; i < 38; i++) {
        const ang = (Math.PI * 2 * i) / 38;
        const spd = 160 + (i % 4) * 55;
        this.allocParticle(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 5.0, 0.65, SHAPE_BOLT, i % 3 === 0 ? '#ffffff' : '#38bdf8', ang, 6);
      }
      return;
    }

    if (resolved === 'explosion_champion_confetti') {
      this.allocRing(x, y, 10, 210, 4, 0.6, '#ffd700', false, false);
      for (let i = 0; i < 48; i++) {
        const ang = (Math.PI * 2 * i) / 48;
        const spd = 110 + (i % 6) * 40;
        const col = CONFETTI_PALETTE[i % CONFETTI_PALETTE.length]!;
        this.allocParticle(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 5.2, 0.95, SHAPE_CONFETTI, col, ang, 8);
      }
      return;
    }

    if (resolved === 'explosion_holo_emblem') {
      this.allocRing(x, y, 14, 240, 5, 0.72, '#00e5ff', true, false);
      this.allocRing(x, y, 6, 170, 3, 0.52, '#38bdf8', true, false);
      for (let i = 0; i < 36; i++) {
        const ang = (Math.PI * 2 * i) / 36;
        const spd = 135 + (i % 3) * 50;
        this.allocParticle(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 4.6, 0.75, SHAPE_HEX, (i & 1) === 0 ? '#00e5ff' : '#ffffff', ang, 3);
      }
      return;
    }

    if (resolved === 'explosion_pixel_shatter') {
      this.allocRing(x, y, 10, 195, 4, 0.55, '#fb7185', false, false);
      for (let i = 0; i < 40; i++) {
        const ang = (Math.PI * 2 * i) / 40;
        const spd = 125 + (i % 5) * 45;
        const col = i % 3 === 0 ? '#fb7185' : i % 3 === 1 ? '#facc15' : '#22d3ee';
        this.allocParticle(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 5.4, 0.8, SHAPE_SQUARE, col, ang, 5);
      }
      return;
    }

    // Default: explosion_cyber_wave
    this.allocRing(x, y, 12, 200, 4, 0.6, '#00e5ff', false, false);
    for (let i = 0; i < 32; i++) {
      const ang = (Math.PI * 2 * i) / 32;
      const spd = 130 + (i % 4) * 42;
      this.allocParticle(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 4.0, 0.68, SHAPE_CIRCLE, (i & 1) === 0 ? '#00e5ff' : '#ffffff');
    }
  }

  public update(dt: number): void {
    if (dt <= 0) return;

    // Swap-remove active particles in reverse loop -> zero allocation
    for (let i = this.activeParticleCount - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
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

    for (let i = this.activeRingCount - 1; i >= 0; i--) {
      const r = this.rings[i]!;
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
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.activeRingCount === 0 && this.activeParticleCount === 0) return;

    ctx.save();

    for (let i = 0; i < this.activeRingCount; i++) {
      const r = this.rings[i]!;
      const progress = 1 - r.life / r.maxLife;
      const currentR = r.isImplosion
        ? r.radius + (r.maxRadius - r.radius) * progress
        : r.radius + (r.maxRadius - r.radius) * progress;
      const safeR = currentR > 1 ? currentR : 1;
      ctx.globalAlpha = Math.max(0, Math.min(1, r.life / r.maxLife));
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth;
      ctx.beginPath();
      if (r.isHex) {
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6;
          const hx = r.x + Math.cos(a) * safeR;
          const hy = r.y + Math.sin(a) * safeR;
          if (k === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
      } else {
        ctx.arc(r.x, r.y, safeR, 0, Math.PI * 2);
      }
      ctx.stroke();
    }

    for (let i = 0; i < this.activeParticleCount; i++) {
      const p = this.particles[i]!;
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      const s = p.size * (0.45 + 0.55 * alpha);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;

      if (p.shape === SHAPE_CIRCLE) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === SHAPE_SQUARE) {
        ctx.fillRect(p.x - s, p.y - s, s * 2, s * 2);
      } else if (p.shape === SHAPE_CONFETTI) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillRect(-s, -s * 0.45, s * 2, s * 0.9);
        ctx.restore();
      } else if (p.shape === SHAPE_BOLT) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x - s, p.y - s * 0.5);
        ctx.lineTo(p.x, p.y + s * 0.35);
        ctx.lineTo(p.x + s, p.y - s * 0.35);
        ctx.stroke();
      } else {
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
        ctx.fill();
      }
    }

    ctx.restore();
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
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, width, height);

  // Subtle pitch line
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  if (category === 'turbo') {
    const cx = width * 0.65;
    const cy = height * 0.5 + Math.sin(tSec * 2.5) * 14;
    registry.emitTurbo(cx - 10, cy, 140, Math.cos(tSec * 2.5) * 30, skinId, 1, 1);
    registry.update(dt);
    registry.render(ctx);
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();
  } else if (category === 'magnus') {
    const u = (tSec * 0.75) % 1;
    const bx = 24 + u * (width - 48);
    const by = height * 0.5 - Math.sin(u * Math.PI) * 34;
    registry.emitMagnus(bx, by, 140, -Math.cos(u * Math.PI) * 70, 1, skinId, 1, 1);
    registry.update(dt);
    registry.render(ctx);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(bx, by, 8, 0, Math.PI * 2);
    ctx.fill();
  } else {
    registry.update(dt);
    registry.render(ctx);
  }
}
