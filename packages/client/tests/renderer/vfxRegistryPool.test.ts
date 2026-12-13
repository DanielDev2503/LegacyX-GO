import { describe, expect, it, vi } from 'vitest';
import { MatchPhase } from '@legacyx/core';
import {
  BEAM_POOL_CAPACITY,
  LAYER_UNDER,
  PARTICLE_POOL_CAPACITY,
  RING_POOL_CAPACITY,
  VFXRegistry,
  renderPreviewCanvasStep
} from '../../src/renderer/VFXRegistry.js';
import { GameRenderer } from '../../src/renderer/GameRenderer.js';

function createZeroShadowMockContext(): {
  ctx: CanvasRenderingContext2D;
  shadowMutations: string[];
  drawCallCount: () => number;
  resetDrawCalls: () => void;
} {
  const shadowMutations: string[] = [];
  let calls = 0;
  const count =
    () =>
    (..._args: unknown[]) => {
      calls++;
    };
  const ctx: any = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '12px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(count()),
    stroke: vi.fn(count()),
    fillRect: vi.fn(count()),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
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

  return {
    ctx: ctx as CanvasRenderingContext2D,
    shadowMutations,
    drawCallCount: () => calls,
    resetDrawCalls: () => {
      calls = 0;
    }
  };
}

describe('Phase 2 VFXRegistry Object Pooling, Competitive Modes & Zero shadowBlur', () => {
  it('bounds active particles, rings, and beams under saturation and drains cleanly back to 0', () => {
    const vfx = new VFXRegistry();

    for (let i = 0; i < 20; i++) {
      vfx.emitGoalExplosion(100, 50, 'explosion_supernova', 1, 1);
      vfx.emitTurbo(10, 10, 220, 40, 'turbo_prismatic', 1, 1, 15);
    }

    const saturated = vfx.getPoolStats();
    expect(saturated.activeParticles).toBeLessThanOrEqual(PARTICLE_POOL_CAPACITY);
    expect(saturated.activeRings).toBeLessThanOrEqual(RING_POOL_CAPACITY);
    expect(saturated.activeBeams).toBeLessThanOrEqual(BEAM_POOL_CAPACITY);
    expect(saturated.activeParticles).toBe(PARTICLE_POOL_CAPACITY);
    expect(saturated.activeRings).toBe(RING_POOL_CAPACITY);
    expect(saturated.activeBeams).toBe(BEAM_POOL_CAPACITY);

    // Advance 3 seconds -> every pooled slot (including delayed supernova waves) expires to 0
    for (let s = 0; s < 30; s++) {
      vfx.update(0.1);
    }
    const drained = vfx.getPoolStats();
    expect(drained.activeParticles).toBe(0);
    expect(drained.activeRings).toBe(0);
    expect(drained.activeBeams).toBe(0);
  });

  it('emits loud massive Turbo strictly in LAYER_UNDER (never over players) across all 6 skins', () => {
    const turbos = [
      'turbo_classic',
      'turbo_lightning',
      'turbo_solar_fire',
      'turbo_cyber_glitch',
      'turbo_frost',
      'turbo_prismatic'
    ] as const;

    expect(LAYER_UNDER).toBe(0);

    for (const skin of turbos) {
      const vfx = new VFXRegistry();
      const { ctx, shadowMutations, drawCallCount, resetDrawCalls } = createZeroShadowMockContext();

      // Single turbo emit at high speed -> rich loud multi-particle exhaust
      vfx.emitTurbo(100, 100, 260, 0, skin, 1, 1, 16);
      expect(vfx.getPoolStats().activeParticles).toBeGreaterThanOrEqual(4);

      resetDrawCalls();
      vfx.renderUnder(ctx);
      const underCalls = drawCallCount();
      expect(underCalls).toBeGreaterThan(0);

      resetDrawCalls();
      vfx.renderOver(ctx);
      const overCalls = drawCallCount();
      expect(overCalls).toBe(0);

      expect(shadowMutations).toEqual([]);
    }
  });

  it('renders all 6 Turbo, 6 Magnus, 6 GoalExplosion skins and Shop previews safely with zero ctx.shadowBlur usage', () => {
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

    for (const t of turbos) {
      vfx.emitTurbo(0, 0, 240, 20, t, 1, 1, 16);
      renderPreviewCanvasStep(vfx, ctx, 320, 200, 'turbo', t, 0.5, 0.016);
    }
    for (const m of magnus) {
      vfx.emitMagnus(10, 20, 200, -40, 0.4, m, 1, 1);
      renderPreviewCanvasStep(vfx, ctx, 320, 200, 'magnus', m, 0.5, 0.016);
    }
    vfx.update(0.016);
    vfx.render(ctx);
    vfx.reset();

    for (const e of explosions) {
      vfx.emitGoalExplosion(400, 0, e, 1, 1);
      // Step across delayed second-stage supernova/waves as well
      vfx.update(0.4);
      vfx.render(ctx);
      renderPreviewCanvasStep(vfx, ctx, 320, 200, 'goal_explosion', e, 0.5, 0.016);
      vfx.reset();
    }

    expect(shadowMutations).toEqual([]);
  });

  it('orders GameRenderer VFX renderUnder before player discs and renderOver after posts', () => {
    const { ctx, shadowMutations } = createZeroShadowMockContext();
    const fakeCanvas = {
      width: 800,
      height: 600,
      clientWidth: 800,
      clientHeight: 600,
      getContext: () => ctx
    } as unknown as HTMLCanvasElement;

    const renderer = new GameRenderer(fakeCanvas);
    expect(renderer.discRenderer.useCustomTurboVfx).toBe(true);
    expect(renderer.discRenderer.useCustomMagnusVfx).toBe(true);

    const callOrder: string[] = [];
    vi.spyOn(renderer.vfxRegistry, 'renderUnder').mockImplementation(() => {
      callOrder.push('renderUnder');
    });
    vi.spyOn(renderer.discRenderer, 'render').mockImplementation(() => {
      callOrder.push('discRenderer.render');
    });
    vi.spyOn(renderer.stadiumRenderer, 'renderPosts').mockImplementation(() => {
      callOrder.push('renderPosts');
    });
    vi.spyOn(renderer.vfxRegistry, 'renderOver').mockImplementation(() => {
      callOrder.push('renderOver');
    });

    const snap = {
      tick: 10,
      phase: MatchPhase.PLAY,
      scoreRed: 0,
      scoreBlue: 0,
      timeRemaining: 120,
      soundMask: 0,
      discs: [
        { id: 1, team: 1, x: -50, y: 0, vx: 220, vy: 0, flags: 16, stamina: 80 },
        { id: 0, team: 0, x: 0, y: 0, vx: 180, vy: 20, flags: 0, spin: 0.4 }
      ]
    };

    renderer.render(snap, snap, 1, 1);

    expect(callOrder).toEqual([
      'renderUnder',
      'discRenderer.render',
      'renderPosts',
      'renderOver'
    ]);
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
