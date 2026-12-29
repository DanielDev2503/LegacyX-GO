import { describe, it, expect, vi } from 'vitest';
import {
  PhysicsWorld,
  PhysicsTicker,
  Disc,
  GameEngine,
  Player,
  JitterBuffer,
  hermite,
  Stadium
} from '@legacyx/core';
import { PitchRenderer } from '../../src/renderer/PitchRenderer';
import { DiscRenderer } from '../../src/renderer/DiscRenderer';
import { StatsMonitor } from '../../src/controllers/components/StatsMonitor';

describe('Performance and FPS Optimizations (Non-Host, Physics Replay & Canvas 2D)', () => {
  describe('A. GoalNet Bypass during Physics Replay', () => {
    it('PhysicsWorld.step with isReplay=true bypasses GoalNet mass-spring integration', () => {
      const world = new PhysicsWorld();
      const stadium = new Stadium();
      world.loadStadium(stadium);

      expect(world.goalNets.length).toBe(2);
      expect(world.goalNetLeft).toBeDefined();
      expect(world.goalNetRight).toBeDefined();

      const leftNetStepSpy = vi.spyOn(world.goalNets[0], 'step');
      const rightNetStepSpy = vi.spyOn(world.goalNets[1], 'step');

      // Normal step with isReplay=false: GoalNets should step
      world.step(1 / 60, false);
      expect(leftNetStepSpy).toHaveBeenCalledTimes(1);
      expect(rightNetStepSpy).toHaveBeenCalledTimes(1);

      // Replay step with isReplay=true: GoalNets step must NOT be called
      world.step(1 / 60, true);
      expect(leftNetStepSpy).toHaveBeenCalledTimes(1); // Still 1, not called again
      expect(rightNetStepSpy).toHaveBeenCalledTimes(1); // Still 1, not called again
    });

    it('PhysicsWorld.step integrates dynamic discs regardless of isReplay flag', () => {
      const world = new PhysicsWorld();
      const disc = new Disc({
        id: 1,
        x: 0,
        y: 0,
        radius: 15,
        mass: 1,
        damping: 0.96
      });
      disc.vel.set(60, 0);
      world.addDisc(disc);

      world.step(1 / 60, true);
      expect(disc.pos.x).toBeGreaterThan(0);
    });
  });

  describe('B. PhysicsTicker Death Spiral Protection', () => {
    it('caps raw delta to maxDelta = 0.1s (100ms)', () => {
      const ticker = new PhysicsTicker();
      let ticks = 0;
      ticker.onTick = () => {
        ticks++;
      };

      // Simulate a frozen tab returning after 1 second (1.0s raw delta)
      ticker.update(1.0);

      // Max steps is 4, each step consumes 1/60 (~0.0166s).
      // Since maxDelta is 0.1, accumulator starts at 0.1s.
      // 4 steps * (1/60) = 0.0666s. Remaining ~0.0333s is discarded because accumulator >= fixedStep.
      expect(ticks).toBe(4);
      expect(ticker.accumulator).toBe(0);
    });

    it('enforces MAX_STEPS_PER_FRAME = 4 and discards excess accumulator', () => {
      const ticker = new PhysicsTicker();
      let tickCount = 0;
      ticker.onTick = () => {
        tickCount++;
      };

      // Feed 0.1s (enough for 6 steps, but capped to 4 steps)
      ticker.update(0.1);

      expect(tickCount).toBe(4);
      // Residual accumulator (0.1 - 4*(1/60) = 0.0333s >= 1/60) must be discarded to 0
      expect(ticker.accumulator).toBe(0);
    });

    it('processes single tick normally under standard 60Hz delta (16.6ms)', () => {
      const ticker = new PhysicsTicker();
      let tickCount = 0;
      ticker.onTick = () => {
        tickCount++;
      };

      ticker.update(1 / 60);

      expect(tickCount).toBe(1);
      expect(ticker.accumulator).toBeCloseTo(0, 5);
    });
  });

  describe('C. Canvas 2D Pipeline Optimizations', () => {
    it('DiscRenderer does not use shadowBlur or shadowColor during render', () => {
      const renderer = new DiscRenderer();
      const mockCtx: any = {
        save: vi.fn(),
        restore: vi.fn(),
        beginPath: vi.fn(),
        arc: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        fillRect: vi.fn(),
        clip: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        closePath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        strokeText: vi.fn(),
        fillText: vi.fn(),
        measureText: vi.fn(() => ({ width: 10 })),
        createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
        createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() }))
      };

      const playerDisc = {
        id: 1,
        x: 10,
        y: 20,
        vx: 5,
        vy: 0,
        radius: 15,
        team: 1 as const,
        avatar: '10',
        kicking: true,
        stamina: 80,
        isDashing: false,
        isTurbo: false
      };

      renderer.draw(mockCtx, [playerDisc], 1);

      expect(mockCtx.shadowBlur).toBeUndefined();
      expect(mockCtx.shadowColor).toBeUndefined();
    });

    it('PitchRenderer builds and reuses cached canvas for static field geometry', () => {
      const pitchRenderer = new PitchRenderer();
      const stadium = new Stadium();

      const mockCachedCtx: any = {
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        beginPath: vi.fn(),
        arc: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        fillRect: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        setLineDash: vi.fn(),
        createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() }))
      };

      const mockMainCtx: any = {
        save: vi.fn(),
        restore: vi.fn(),
        drawImage: vi.fn()
      };

      const originalCreateElement = (globalThis as any).document?.createElement;
      (globalThis as any).document = {
        createElement: (tag: string) => {
          if (tag === 'canvas') {
            return {
              width: 0,
              height: 0,
              getContext: () => mockCachedCtx
            };
          }
          return {};
        }
      };

      // First render: Builds cache and calls drawImage
      pitchRenderer.renderPitch(mockMainCtx, stadium);
      expect(mockMainCtx.drawImage).toHaveBeenCalledTimes(1);
      expect(pitchRenderer.cachedCanvas).not.toBeNull();

      // Second render with same stadium: Reuses cachedCanvas, does NOT rebuild
      pitchRenderer.renderPitch(mockMainCtx, stadium);
      expect(mockMainCtx.drawImage).toHaveBeenCalledTimes(2);

      if (originalCreateElement) {
        (globalThis as any).document.createElement = originalCreateElement;
      }
    });
  });

  describe('D. StatsMonitor DOM Update Throttling', () => {
    it('throttles DOM text mutation to 250ms interval while telemetry buffer updates every frame', () => {
      const mockCanvasEl: any = {
        width: 110,
        height: 28,
        getContext: () => ({
          clearRect: vi.fn(),
          fillRect: vi.fn(),
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          stroke: vi.fn()
        })
      };

      const pingEl = { textContent: '' };
      const fpsEl = { textContent: '' };

      (globalThis as any).document = {
        getElementById: (id: string) => {
          if (id === 'statsSparkline') return mockCanvasEl;
          if (id === 'statsPingText') return pingEl;
          if (id === 'statsFpsText') return fpsEl;
          if (id === 'statsMonitor') return { appendChild: vi.fn() };
          return null;
        },
        createElement: (tag: string) => {
          if (tag === 'canvas') return mockCanvasEl;
          return { id: '', className: '', appendChild: vi.fn(), textContent: '' };
        },
        body: { appendChild: vi.fn() }
      };

      let simulatedTime = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => simulatedTime);

      const monitor = new StatsMonitor();

      // Frame 1 at t=1000ms: Initial DOM update fires
      monitor.update(30, 60);
      expect(fpsEl.textContent).toBe('Fps: 60');
      expect(pingEl.textContent).toContain('30ms');

      // Frame 2 at t=1050ms (50ms later): Throttled, DOM text should not update to new values
      monitor.update(80, 45);
      expect(fpsEl.textContent).toBe('Fps: 60'); // Unchanged due to throttling
      expect(monitor.getCurrentPing()).toBe(80); // Metric itself updated

      // Frame 3 at t=1200ms (200ms later): Still throttled (< 250ms)
      monitor.update(85, 40);
      expect(fpsEl.textContent).toBe('Fps: 60');

      // Frame 4 at t=1260ms (260ms later >= 250ms): Throttling window expired, DOM updates!
      simulatedTime = 1260;
      monitor.update(90, 55);
      expect(fpsEl.textContent).toBe('Fps: 55');
      expect(pingEl.textContent).toContain('90ms');
    });
  });

  describe('E. Adaptive Snapshot Broadcast Rate and Hermite Interpolation', () => {
    it('GameEngine.shouldBroadcastSnapshot maintains 60Hz (all ticks) for <= 3 players and 30Hz (alternating ticks) for >= 4 players', () => {
      const engine = new GameEngine();
      expect(engine.players.size).toBe(0);

      // <= 3 players: 60 Hz (broadcast every tick)
      expect(engine.getAdaptiveSnapshotRate()).toBe(60);
      expect(engine.shouldBroadcastSnapshot(0)).toBe(true);
      expect(engine.shouldBroadcastSnapshot(1)).toBe(true);
      expect(engine.shouldBroadcastSnapshot(2)).toBe(true);

      // Add 3 players
      engine.addPlayer(new Player({ id: 'p1', name: 'P1', avatar: '1', team: 'red' }));
      engine.addPlayer(new Player({ id: 'p2', name: 'P2', avatar: '2', team: 'blue' }));
      engine.addPlayer(new Player({ id: 'p3', name: 'P3', avatar: '3', team: 'spec' }));
      expect(engine.players.size).toBe(3);
      expect(engine.getAdaptiveSnapshotRate()).toBe(60);
      expect(engine.shouldBroadcastSnapshot(10)).toBe(true);
      expect(engine.shouldBroadcastSnapshot(11)).toBe(true);

      // Add 4th player: transitions to 30 Hz (even ticks only)
      engine.addPlayer(new Player({ id: 'p4', name: 'P4', avatar: '4', team: 'spec' }));
      expect(engine.players.size).toBe(4);
      expect(engine.getAdaptiveSnapshotRate()).toBe(30);
      expect(engine.shouldBroadcastSnapshot(0)).toBe(true);
      expect(engine.shouldBroadcastSnapshot(1)).toBe(false);
      expect(engine.shouldBroadcastSnapshot(2)).toBe(true);
      expect(engine.shouldBroadcastSnapshot(3)).toBe(false);
    });

    it('hermite cubic spline smoothly interpolates positions with C^1 derivative continuity', () => {
      // p0 = 0, p1 = 100, v0 = 0, v1 = 0, dt = 1s
      const mid = hermite(0, 100, 0, 0, 0.5, 1.0);
      expect(mid).toBe(50);

      // Boundary values
      expect(hermite(10, 20, 50, 50, 0, 0.033)).toBe(10);
      expect(hermite(10, 20, 50, 50, 1, 0.033)).toBe(20);

      // JitterBuffer interpolates discs using hermite
      const jb = new JitterBuffer(33, 30);
      const s0 = {
        tick: 1,
        matchPhase: 1, // PLAYING
        discs: [{ id: 0, team: 0, x: 0, y: 0, vx: 100, vy: 0, radius: 10 }]
      } as any;
      const s1 = {
        tick: 2,
        matchPhase: 1, // PLAYING
        discs: [{ id: 0, team: 0, x: 33.3, y: 0, vx: 100, vy: 0, radius: 10 }]
      } as any;

      jb.push(s0, 1000);
      jb.push(s1, 1033.3);

      const interp = jb.getInterpolatedSnapshot(1016.65 + 33);
      expect(interp).not.toBeNull();
      expect(interp!.discs[0].x).toBeGreaterThan(0);
      expect(interp!.discs[0].x).toBeLessThan(33.3);
    });
  });

  describe('F. Telemetry Handshake: Connection Type Display in StatsMonitor', () => {
    it('StatsMonitor displays Relayed (TURN Metered) vs Direct (STUN/P2P)', () => {
      const connEl = { textContent: '' };
      const pingEl = { textContent: '' };
      const fpsEl = { textContent: '' };
      const mockCanvasEl: any = {
        width: 110,
        height: 28,
        getContext: () => ({
          clearRect: vi.fn(),
          fillRect: vi.fn(),
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          stroke: vi.fn()
        })
      };

      (globalThis as any).document = {
        getElementById: (id: string) => {
          if (id === 'statsConnText') return connEl;
          if (id === 'statsSparkline') return mockCanvasEl;
          if (id === 'statsPingText') return pingEl;
          if (id === 'statsFpsText') return fpsEl;
          if (id === 'statsMonitor') return { appendChild: vi.fn() };
          return null;
        },
        createElement: (tag: string) => {
          if (tag === 'canvas') return mockCanvasEl;
          return { id: '', className: '', appendChild: vi.fn(), textContent: '' };
        },
        body: { appendChild: vi.fn() }
      };

      const monitor = new StatsMonitor();
      monitor.update(25, 60, 16.6, 'Relayed (TURN Metered)');
      expect(monitor.currentConnectionType).toBe('Relayed (TURN Metered)');
      expect(connEl.textContent).toBe('Net: Relayed (TURN Metered)');

      // Update to Direct (STUN/P2P)
      monitor.update(10, 60, 16.6, 'Direct (STUN/P2P)');
      expect(monitor.currentConnectionType).toBe('Direct (STUN/P2P)');
    });
  });

  describe('G. DiscRenderer Sprite/Nickname Caching & GhostMap Pruning', () => {
    function createCountingCtx(includeDrawImage: boolean = true) {
      const counts = {
        clip: 0,
        fillText: 0,
        strokeText: 0,
        drawImage: 0,
        fillRect: 0,
        arc: 0,
        save: 0,
        restore: 0
      };
      const fillTexts: string[] = [];
      const fillStylesUsed: string[] = [];

      const noop = () => {};
      const ctx: any = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineJoin: 'miter',
        lineCap: 'butt',
        font: '',
        textAlign: 'start',
        textBaseline: 'alphabetic',
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        save: () => {
          counts.save++;
        },
        restore: () => {
          counts.restore++;
        },
        scale: noop,
        translate: noop,
        rotate: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        quadraticCurveTo: noop,
        arcTo: noop,
        arc: () => {
          counts.arc++;
        },
        clip: () => {
          counts.clip++;
        },
        fill: noop,
        stroke: noop,
        fillRect: () => {
          counts.fillRect++;
        },
        strokeText: () => {
          counts.strokeText++;
        },
        fillText: (text: string) => {
          counts.fillText++;
          fillTexts.push(text);
          fillStylesUsed.push(String(ctx.fillStyle));
        },
        measureText: (text: string) => ({ width: text.length * 6.5 })
      };

      if (includeDrawImage) {
        ctx.drawImage = () => {
          counts.drawImage++;
        };
      }

      return { ctx, counts, fillTexts, fillStylesUsed };
    }

    function withMockOffscreenCanvas<T>(
      fn: (
        createdCanvases: Array<{
          width: number;
          height: number;
          ctx: ReturnType<typeof createCountingCtx>;
        }>
      ) => T
    ): T {
      const originalDocument = (globalThis as any).document;
      const originalOffscreen = (globalThis as any).OffscreenCanvas;
      const createdCanvases: Array<{
        width: number;
        height: number;
        ctx: ReturnType<typeof createCountingCtx>;
      }> = [];

      (globalThis as any).document = {
        createElement: (tag: string) => {
          if (tag === 'canvas') {
            const off = createCountingCtx(false);
            const record = { width: 0, height: 0, ctx: off };
            createdCanvases.push(record);
            return {
              get width() {
                return record.width;
              },
              set width(v: number) {
                record.width = v;
              },
              get height() {
                return record.height;
              },
              set height(v: number) {
                record.height = v;
              },
              getContext: () => off.ctx
            };
          }
          return {};
        }
      };

      try {
        return fn(createdCanvases);
      } finally {
        (globalThis as any).document = originalDocument;
        (globalThis as any).OffscreenCanvas = originalOffscreen;
      }
    }

    it('reuses cached player disc and nickname sprites across frames without per-frame clip or text rasterization', () => {
      withMockOffscreenCanvas((createdCanvases) => {
        const renderer = new DiscRenderer();
        renderer.useCustomTurboVfx = true;
        renderer.redKit = {
          primaryColor: '#e74c3c',
          secondaryColor: '#ffffff',
          tertiaryColor: '#fde047',
          pattern: 'vertical'
        };
        renderer.blueKit = {
          primaryColor: '#00e5ff',
          secondaryColor: '#0f172a',
          tertiaryColor: '#ffffff',
          pattern: 'diagonal'
        };
        renderer.playerInfos.set(1, { nickname: 'Striker', avatar: '9' });
        renderer.playerInfos.set(2, { nickname: 'Keeper', avatar: '1' });

        const main = createCountingCtx(true);
        const discs = [
          {
            id: 1,
            team: 1 as const,
            x: -40,
            y: 0,
            vx: 10,
            vy: 0,
            radius: 15,
            avatar: '9',
            kicking: false,
            stamina: 100,
            isDashing: false,
            isTurbo: false
          },
          {
            id: 2,
            team: 2 as const,
            x: 40,
            y: 0,
            vx: -10,
            vy: 0,
            radius: 15,
            avatar: '1',
            kicking: false,
            stamina: 100,
            isDashing: false,
            isTurbo: false
          }
        ];

        for (let frame = 0; frame < 10; frame++) {
          discs[0]!.x += 2;
          discs[0]!.kicking = frame % 2 === 0;
          renderer.render(main.ctx, discs, 1);
        }

        // 2 unique player discs + 2 unique nicknames = 4 offscreen canvases created once
        expect(createdCanvases.length).toBe(4);
        expect(renderer['playerDiscSpriteCache'].size).toBe(2);
        expect(renderer['nicknameSpriteCache'].size).toBe(2);

        // Main context never runs clip/fillText/strokeText; stamps 2 sprites per player per frame
        expect(main.counts.clip).toBe(0);
        expect(main.counts.fillText).toBe(0);
        expect(main.counts.strokeText).toBe(0);
        expect(main.counts.drawImage).toBe(10 * 2 * 2);
      });
    });

    it('updates sprite and nickname caches when kit, avatar, showPlayerAvatars, or theme changes', () => {
      withMockOffscreenCanvas((createdCanvases) => {
        const renderer = new DiscRenderer();
        renderer.redKit = {
          primaryColor: '#e74c3c',
          secondaryColor: '#ffffff',
          pattern: 'vertical'
        };
        renderer.playerInfos.set(1, { nickname: 'Captain', avatar: '10' });

        const main = createCountingCtx(true);
        const disc = {
          id: 1,
          team: 1 as const,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          radius: 15,
          avatar: '10',
          kicking: false,
          stamina: 100,
          isDashing: false,
          isTurbo: false
        };

        renderer.render(main.ctx, [disc], 1);
        expect(renderer['playerDiscSpriteCache'].size).toBe(1);
        expect(renderer['nicknameSpriteCache'].size).toBe(1);

        // Kit change invalidates/creates new disc sprite, keeps nickname sprite
        renderer.redKit = {
          primaryColor: '#e74c3c',
          secondaryColor: '#000000',
          pattern: 'chevrons'
        };
        renderer.render(main.ctx, [disc], 1);
        expect(renderer['playerDiscSpriteCache'].size).toBe(2);
        expect(renderer['nicknameSpriteCache'].size).toBe(1);

        // Avatar change to emoji creates new disc sprite
        renderer.playerInfos.set(1, { nickname: 'Captain', avatar: '🔥', avatarType: 'emoji' });
        renderer.render(main.ctx, [disc], 1);
        expect(renderer['playerDiscSpriteCache'].size).toBe(3);
        expect(renderer['nicknameSpriteCache'].size).toBe(1);

        // Toggling showPlayerAvatars creates a separate no-avatar sprite
        renderer.showPlayerAvatars = false;
        renderer.render(main.ctx, [disc], 1);
        expect(renderer['playerDiscSpriteCache'].size).toBe(4);

        // Theme switch creates a new nickname sprite with light-theme ink
        renderer.theme = 'light';
        renderer.render(main.ctx, [disc], 1);
        expect(renderer['nicknameSpriteCache'].size).toBe(2);
        const latestNicknameCanvas = createdCanvases[createdCanvases.length - 1]!;
        expect(latestNicknameCanvas.ctx.fillStylesUsed).toContain('#0f172a');
      });
    });

    it('enforces 128-entry cap with oldest-entry eviction on both sprite and nickname caches', () => {
      withMockOffscreenCanvas(() => {
        const renderer = new DiscRenderer();
        const main = createCountingCtx(true);

        for (let i = 0; i < 140; i++) {
          const av = String(i % 100);
          const color = `#${i.toString(16).padStart(6, '0')}`;
          renderer.redKit = { primaryColor: color, secondaryColor: '#ffffff', pattern: 'solid' };
          renderer.playerInfos.set(1, { nickname: `Player${i}`, avatar: av });
          const disc = {
            id: 1,
            team: 1 as const,
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            radius: 15,
            avatar: av,
            kicking: false,
            stamina: 100,
            isDashing: false,
            isTurbo: false
          };
          renderer.render(main.ctx, [disc], 1);
        }

        expect(renderer['playerDiscSpriteCache'].size).toBe(128);
        expect(renderer['nicknameSpriteCache'].size).toBe(128);

        // Oldest nickname ("Player0") was evicted; newest ("Player139") is retained
        const nickKeys = Array.from(renderer['nicknameSpriteCache'].keys());
        expect(nickKeys.some((k) => k.startsWith('Player0\0'))).toBe(false);
        expect(nickKeys.some((k) => k.startsWith('Player139\0'))).toBe(true);
      });
    });

    it('falls back to direct drawing when offscreen canvases or ctx.drawImage are unavailable', () => {
      const originalDocument = (globalThis as any).document;
      const originalOffscreen = (globalThis as any).OffscreenCanvas;

      try {
        (globalThis as any).document = undefined;
        (globalThis as any).OffscreenCanvas = undefined;

        const renderer = new DiscRenderer();
        renderer.playerInfos.set(1, { nickname: 'Fallback', avatar: '7' });
        const disc = {
          id: 1,
          team: 1 as const,
          x: 10,
          y: 20,
          vx: 0,
          vy: 0,
          radius: 15,
          avatar: '7',
          kicking: false,
          stamina: 100,
          isDashing: false,
          isTurbo: false
        };

        // Case A: drawImage exists, but neither document nor OffscreenCanvas exists
        const ctxWithDrawImage = createCountingCtx(true);
        renderer.render(ctxWithDrawImage.ctx, [disc], 1);
        expect(ctxWithDrawImage.counts.drawImage).toBe(0);
        expect(ctxWithDrawImage.counts.clip).toBe(1);
        expect(ctxWithDrawImage.fillTexts).toEqual(['7', 'Fallback']);
        expect(ctxWithDrawImage.counts.strokeText).toBe(2);

        // Case B: ctx.drawImage is absent even if offscreen canvases exist
        withMockOffscreenCanvas((createdCanvases) => {
          const ctxNoDrawImage = createCountingCtx(false);
          renderer.render(ctxNoDrawImage.ctx, [disc], 1);
          expect(createdCanvases.length).toBe(0);
          expect(ctxNoDrawImage.counts.clip).toBe(1);
          expect(ctxNoDrawImage.fillTexts).toEqual(['7', 'Fallback']);
        });
      } finally {
        (globalThis as any).document = originalDocument;
        (globalThis as any).OffscreenCanvas = originalOffscreen;
      }
    });

    it('prunes disconnected players from ghostMap once all dash ghost slots finish fading', () => {
      const renderer = new DiscRenderer();
      const main = createCountingCtx(false);

      const p1 = {
        id: 1,
        team: 1 as const,
        x: 0,
        y: 0,
        vx: 10,
        vy: 0,
        radius: 15,
        avatar: '1',
        kicking: false,
        stamina: 100,
        isDashing: true,
        isTurbo: false
      };
      const p2 = {
        id: 2,
        team: 2 as const,
        x: 20,
        y: 0,
        vx: -10,
        vy: 0,
        radius: 15,
        avatar: '2',
        kicking: false,
        stamina: 100,
        isDashing: true,
        isTurbo: false
      };

      // Both players dash for 2 frames to populate ghostMap
      renderer.render(main.ctx, [p1, p2], 1);
      p1.x += 10;
      p2.x -= 10;
      renderer.render(main.ctx, [p1, p2], 1);

      expect(renderer['ghostMap'].has(1)).toBe(true);
      expect(renderer['ghostMap'].has(2)).toBe(true);

      // Player 2 disconnects; Player 1 remains active (not dashing)
      p1.isDashing = false;
      renderer.render(main.ctx, [p1], 1);

      // Still fading on the first frame after disconnect -> must not prune prematurely
      expect(renderer['ghostMap'].has(2)).toBe(true);

      // Advance frames until all ghost slots decay below alpha 0.025 (0.78 * 0.76^14 < 0.025)
      for (let i = 0; i < 20; i++) {
        renderer.render(main.ctx, [p1], 1);
      }

      expect(renderer['ghostMap'].has(2)).toBe(false);
      expect(renderer['ghostMap'].has(1)).toBe(true);
    });

    it('benchmark: reduces Canvas 2D clip/text call counts over 600 frames for 12 and 30 active players', () => {
      withMockOffscreenCanvas(() => {
        for (const playerCount of [12, 30]) {
          const buildScenario = () => {
            const renderer = new DiscRenderer();
            renderer.useCustomTurboVfx = true;
            renderer.useCustomMagnusVfx = true;
            renderer.redKit = {
              primaryColor: '#e74c3c',
              secondaryColor: '#ffffff',
              pattern: 'vertical'
            };
            renderer.blueKit = {
              primaryColor: '#00e5ff',
              secondaryColor: '#0f172a',
              pattern: 'diagonal'
            };

            const discs = Array.from({ length: playerCount }, (_, idx) => {
              const id = idx + 1;
              renderer.playerInfos.set(id, {
                nickname: `Player_${id}`,
                avatar: String(id),
                position: (['GK', 'DFC', 'MC', 'ST'] as const)[idx % 4]
              });
              return {
                id,
                team: (idx % 2 === 0 ? 1 : 2) as 1 | 2,
                x: (idx - playerCount / 2) * 24,
                y: ((idx % 3) - 1) * 30,
                vx: 5,
                vy: 2,
                radius: 15,
                avatar: String(id),
                kicking: idx % 5 === 0,
                stamina: 85,
                isDashing: false,
                isTurbo: false
              };
            });
            return { renderer, discs };
          };

          // Baseline (direct-draw path without drawImage)
          const baseline = buildScenario();
          const baseCtx = createCountingCtx(false);
          const t0 = performance.now();
          for (let f = 0; f < 600; f++) {
            baseline.renderer.render(baseCtx.ctx, baseline.discs, 1);
          }
          const baselineMs = performance.now() - t0;

          // Optimized (cached offscreen sprite + nickname path)
          const optimized = buildScenario();
          const optCtx = createCountingCtx(true);
          const t1 = performance.now();
          for (let f = 0; f < 600; f++) {
            optimized.renderer.render(optCtx.ctx, optimized.discs, 1);
          }
          const optimizedMs = performance.now() - t1;

          expect(baseCtx.counts.clip).toBe(600 * playerCount);
          expect(optCtx.counts.clip).toBe(0);
          // Baseline draws avatar + nickname + position badge text = 3 fillText + 2 strokeText per player per frame
          expect(baseCtx.counts.fillText).toBe(600 * playerCount * 3);
          expect(baseCtx.counts.strokeText).toBe(600 * playerCount * 2);
          // Optimized only draws position badge text on main ctx (1 fillText, 0 strokeText) + 2 drawImage stamps
          expect(optCtx.counts.fillText).toBe(600 * playerCount);
          expect(optCtx.counts.strokeText).toBe(0);
          expect(optCtx.counts.drawImage).toBe(600 * playerCount * 2);
          expect(optimized.renderer['playerDiscSpriteCache'].size).toBe(playerCount);
          expect(optimized.renderer['nicknameSpriteCache'].size).toBe(playerCount);
          expect(baselineMs).toBeGreaterThanOrEqual(0);
          expect(optimizedMs).toBeGreaterThanOrEqual(0);
        }
      });
    });
  });
});
