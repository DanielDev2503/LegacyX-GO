import { describe, expect, it, vi } from 'vitest';
import {
  PARTICLE_POOL_CAPACITY,
  RING_POOL_CAPACITY,
  VFXRegistry
} from '../../src/renderer/VFXRegistry.js';

function createZeroShadowMockContext(): {
  ctx: CanvasRenderingContext2D;
  shadowMutations: string[];
} {
  const shadowMutations: string[] = [];
  const ctx: any = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn()
  };

  Object.defineProperty(ctx, 'shadowBlur', {
    get: () => 0,
    set: (v: unknown) => {
      shadowMutations.push(`shadowBlur=${String(v)}`);
    }
  });
  Object.defineProperty(ctx, 'shadowColor', {
    get: () => 'transparent',
    set: (v: unknown) => {
      shadowMutations.push(`shadowColor=${String(v)}`);
    }
  });

  return { ctx: ctx as CanvasRenderingContext2D, shadowMutations };
}

describe('Phase 2 VFXRegistry Object Pooling, Competitive Modes & Zero shadowBlur', () => {
  it('bounds active particles and rings under pool saturation and drains cleanly back to 0', () => {
    const vfx = new VFXRegistry();

    for (let i = 0; i < 20; i++) {
      vfx.emitGoalExplosion(100, 50, 'explosion_champion_confetti', 1, 1);
      vfx.emitTurbo(10, 10, 120, 40, 'turbo_prismatic', 1, 1);
    }

    const saturated = vfx.getPoolStats();
    expect(saturated.activeParticles).toBeLessThanOrEqual(PARTICLE_POOL_CAPACITY);
    expect(saturated.activeRings).toBeLessThanOrEqual(RING_POOL_CAPACITY);
    expect(saturated.activeParticles).toBe(PARTICLE_POOL_CAPACITY);
    expect(saturated.activeRings).toBe(RING_POOL_CAPACITY);

    // Advance 3 seconds -> every pooled slot expires back to 0 without leaks
    for (let s = 0; s < 30; s++) {
      vfx.update(0.1);
    }
    const drained = vfx.getPoolStats();
    expect(drained.activeParticles).toBe(0);
    expect(drained.activeRings).toBe(0);
  });

  it('renders all 6 Turbo, 6 Magnus, and 6 GoalExplosion skins safely with zero ctx.shadowBlur usage', () => {
    const vfx = new VFXRegistry();
    const { ctx, shadowMutations } = createZeroShadowMockContext();

    const turbos = [
      'turbo_classic',
      'turbo_lightning',
      'turbo_solar_fire',
      'turbo_cyber_glitch',
      'turbo_frost',
      'turbo_prismatic'
    ];
    const magnus = [
      'magnus_cyan',
      'magnus_helix',
      'magnus_arc_lightning',
      'magnus_golden_comet',
      'magnus_tactical_laser',
      'magnus_violet_flame'
    ];
    const explosions = [
      'explosion_cyber_wave',
      'explosion_supernova',
      'explosion_storm',
      'explosion_champion_confetti',
      'explosion_holo_emblem',
      'explosion_pixel_shatter'
    ];

    for (const t of turbos) vfx.emitTurbo(0, 0, 180, 20, t, 1, 1);
    for (const m of magnus) vfx.emitMagnus(10, 20, 200, -40, 0.4, m, 1, 1);
    vfx.update(0.016);
    vfx.render(ctx);
    vfx.reset();

    for (const e of explosions) {
      vfx.emitGoalExplosion(400, 0, e, 1, 1);
      vfx.update(0.016);
      vfx.render(ctx);
      vfx.reset();
    }

    expect(shadowMutations).toEqual([]);
  });

  it('honors competitive VFX modes: all, self_only, and basic', () => {
    const vfx = new VFXRegistry();

    vfx.setCosmeticMode('all');
    expect(vfx.resolveSkinForActor('turbo', 'turbo_prismatic', 2, 1)).toBe('turbo_prismatic');

    vfx.setCosmeticMode('self_only');
    expect(vfx.resolveSkinForActor('turbo', 'turbo_prismatic', 1, 1)).toBe('turbo_prismatic');
    expect(vfx.resolveSkinForActor('turbo', 'turbo_prismatic', 2, 1)).toBe('turbo_classic');
    expect(vfx.resolveSkinForActor('magnus', 'magnus_violet_flame', 2, 1)).toBe('magnus_cyan');
    expect(vfx.resolveSkinForActor('explosion', 'explosion_supernova', 2, 1)).toBe('explosion_cyber_wave');

    vfx.setCosmeticMode('basic');
    expect(vfx.resolveSkinForActor('turbo', 'turbo_prismatic', 1, 1)).toBe('turbo_classic');
    expect(vfx.resolveSkinForActor('magnus', 'magnus_violet_flame', 1, 1)).toBe('magnus_cyan');
    expect(vfx.resolveSkinForActor('explosion', 'explosion_supernova', 1, 1)).toBe('explosion_cyber_wave');
  });
});
