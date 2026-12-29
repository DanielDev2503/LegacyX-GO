import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { MatchPhase, type GameStateSnapshot } from '@legacyx/core';
import {
  clearSafeStorageFallback,
  safeStorageGetItem,
  safeStorageSetItem
} from '../../src/controllers/utils/safeStorage.js';
import {
  createGuardedRenderLoop,
  DEFAULT_RENDER_LOOP_MAX_CONSECUTIVE_ERRORS
} from '../../src/controllers/utils/renderLoopGuard.js';
import {
  registerGlobalErrorHandlers,
  type GlobalErrorTarget
} from '../../src/controllers/utils/globalErrorHandlers.js';
import { DiscRenderer } from '../../src/renderer/DiscRenderer.js';
import {
  DEFAULT_MAX_RECORDED_FRAMES,
  DEFAULT_RECORD_MIN_INTERVAL_MS,
  matchRecorder
} from '../../src/recorder/MatchRecorder.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import AppRoot from '../../src/AppRoot.svelte';

function makeSnapshot(tick: number): GameStateSnapshot {
  return {
    tick,
    phase: MatchPhase.PLAYING,
    matchTimer: 120,
    redScore: 1,
    blueScore: 0,
    soundMask: 0,
    isGoldenGoal: false,
    discs: [
      { id: 0, team: 0, x: tick, y: 0, vx: 10, vy: 0, flags: 0, stamina: 100, spin: 0 },
      { id: 1, team: 1, x: -50, y: 0, vx: 0, vy: 0, flags: 0, stamina: 100, spin: 0 }
    ]
  };
}

describe('Runtime Guards and Bounded Replay Buffer', () => {
  beforeEach(() => {
    clearSafeStorageFallback();
  });

  afterEach(() => {
    if (matchRecorder.isRecording) {
      matchRecorder.stop();
    }
    matchRecorder.dismissPrompt();
    clearSafeStorageFallback();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('1. Safe storage guards for gameStore and DiscRenderer', () => {
    it('falls back to in-memory storage when localStorage throws SecurityError or QuotaExceededError', async () => {
      const securityErr = Object.assign(new Error('Access denied'), { name: 'SecurityError' });
      const quotaErr = Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' });

      vi.stubGlobal('localStorage', {
        getItem: vi.fn(() => {
          throw securityErr;
        }),
        setItem: vi.fn(() => {
          throw quotaErr;
        }),
        removeItem: vi.fn(() => {
          throw securityErr;
        })
      });

      // Dynamic re-import of gameStore + safeStorage exercises top-level getSavedTheme() under throwing localStorage
      vi.resetModules();
      const [gameStore, freshSafeStorage] = await Promise.all([
        import('../../src/controllers/stores/gameStore.js'),
        import('../../src/controllers/utils/safeStorage.js')
      ]);
      expect(gameStore.$theme.get()).toBe('dark');

      expect(() => gameStore.setTheme('light')).not.toThrow();
      expect(gameStore.$theme.get()).toBe('light');
      expect(freshSafeStorage.safeStorageGetItem('haxball_theme')).toBe('light');

      // DiscRenderer constructor should not throw when localStorage.getItem throws SecurityError
      expect(() => new DiscRenderer()).not.toThrow();
      const renderer = new DiscRenderer();
      expect(renderer.ballSkin).toBe('classic');

      // When safeStorageSetItem falls back to memory, subsequent DiscRenderer reads the fallback skin
      expect(safeStorageSetItem('haxball_ball_skin', 'neon')).toBe(false);
      const rendererWithFallback = new DiscRenderer();
      expect(rendererWithFallback.ballSkin).toBe('neon');
    });

    it('handles throwing global localStorage getter without crashing', () => {
      const originalDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get() {
          throw Object.assign(new Error('Blocked by sandbox'), { name: 'SecurityError' });
        }
      });

      try {
        expect(() => safeStorageGetItem('haxball_theme')).not.toThrow();
        expect(safeStorageGetItem('haxball_theme')).toBeNull();
        expect(safeStorageSetItem('haxball_ball_skin', 'cyber')).toBe(false);
        const renderer = new DiscRenderer();
        expect(renderer.ballSkin).toBe('cyber');
      } finally {
        if (originalDesc) {
          Object.defineProperty(globalThis, 'localStorage', originalDesc);
        } else {
          delete (globalThis as Record<string, unknown>).localStorage;
        }
      }
    });
  });

  describe('2. Guarded renderLoop recovery and circuit breaker', () => {
    it('recovers from a single thrown exception and keeps scheduling frames', () => {
      const scheduled: FrameRequestCallback[] = [];
      let nextId = 1;
      const onError = vi.fn();
      const onCircuitBreak = vi.fn();

      let frameIndex = 0;
      const loop = createGuardedRenderLoop(
        () => {
          frameIndex += 1;
          if (frameIndex === 2) {
            throw new Error('Transient render glitch');
          }
        },
        {
          scheduleFrame: (cb) => {
            scheduled.push(cb);
            return nextId++;
          },
          cancelFrame: vi.fn(),
          onError,
          onCircuitBreak
        }
      );

      loop.start();
      expect(scheduled).toHaveLength(1);

      // Frame 1: clean
      scheduled.shift()!(16);
      expect(loop.consecutiveErrors).toBe(0);
      expect(scheduled).toHaveLength(1);

      // Frame 2: throws, but loop catches and still reschedules Frame 3
      scheduled.shift()!(32);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(loop.consecutiveErrors).toBe(1);
      expect(loop.isTripped).toBe(false);
      expect(loop.isRunning).toBe(true);
      expect(scheduled).toHaveLength(1);

      // Frame 3: clean, resets consecutiveErrors to 0
      scheduled.shift()!(48);
      expect(loop.consecutiveErrors).toBe(0);
      expect(onCircuitBreak).not.toHaveBeenCalled();
      expect(scheduled).toHaveLength(1);

      loop.stop();
      expect(loop.isRunning).toBe(false);
    });

    it('halts cleanly when consecutive errors reach the circuit breaker threshold', () => {
      const scheduled: FrameRequestCallback[] = [];
      let nextId = 1;
      const onError = vi.fn();
      const onCircuitBreak = vi.fn();

      const loop = createGuardedRenderLoop(
        () => {
          throw new Error('Persistent canvas failure');
        },
        {
          maxConsecutiveErrors: DEFAULT_RENDER_LOOP_MAX_CONSECUTIVE_ERRORS,
          scheduleFrame: (cb) => {
            scheduled.push(cb);
            return nextId++;
          },
          cancelFrame: vi.fn(),
          onError,
          onCircuitBreak
        }
      );

      loop.start();
      for (let i = 0; i < DEFAULT_RENDER_LOOP_MAX_CONSECUTIVE_ERRORS; i++) {
        expect(scheduled).toHaveLength(1);
        scheduled.shift()!(i * 16);
      }

      expect(onError).toHaveBeenCalledTimes(DEFAULT_RENDER_LOOP_MAX_CONSECUTIVE_ERRORS);
      expect(onCircuitBreak).toHaveBeenCalledTimes(1);
      expect(loop.isTripped).toBe(true);
      expect(loop.isRunning).toBe(false);
      expect(scheduled).toHaveLength(0);
    });

    it('does not reschedule after stop() is called', () => {
      const scheduled: FrameRequestCallback[] = [];
      const cancelFrame = vi.fn();
      let loopRef: ReturnType<typeof createGuardedRenderLoop>;

      loopRef = createGuardedRenderLoop(
        () => {
          loopRef.stop();
        },
        {
          scheduleFrame: (cb) => {
            scheduled.push(cb);
            return 42;
          },
          cancelFrame
        }
      );

      loopRef.start();
      expect(scheduled).toHaveLength(1);
      scheduled.shift()!(16);
      expect(loopRef.isRunning).toBe(false);
      expect(scheduled).toHaveLength(0);
      expect(cancelFrame).toHaveBeenCalledWith(42);
    });
  });

  describe('3. Global error handlers and Svelte 5 root error boundary', () => {
    it('registers window.onerror and window.onunhandledrejection to log uncaught errors', () => {
      const mockTarget: GlobalErrorTarget = {
        onerror: null,
        onunhandledrejection: null
      };
      const mockLogger = { error: vi.fn() };

      const dispose = registerGlobalErrorHandlers(mockTarget, mockLogger);
      expect(typeof mockTarget.onerror).toBe('function');
      expect(typeof mockTarget.onunhandledrejection).toBe('function');

      const err = new Error('Uncaught boom');
      const handled = mockTarget.onerror!('Uncaught boom', 'main.ts', 10, 2, err);
      expect(handled).toBe(true);
      expect(mockLogger.error).toHaveBeenCalledWith(
        '[GlobalError] Uncaught window error:',
        expect.objectContaining({ message: 'Uncaught boom', error: err })
      );

      const preventDefault = vi.fn();
      mockTarget.onunhandledrejection!.call(
        mockTarget as unknown as WindowEventHandlers,
        { reason: 'Rejected promise', preventDefault } as unknown as PromiseRejectionEvent
      );
      expect(mockLogger.error).toHaveBeenCalledWith(
        '[GlobalError] Unhandled promise rejection:',
        'Rejected promise'
      );
      expect(preventDefault).toHaveBeenCalledTimes(1);

      dispose();
      expect(mockTarget.onerror).toBeNull();
      expect(mockTarget.onunhandledrejection).toBeNull();
    });

    it('compiles AppRoot with a client-side Svelte 5 svelte:boundary recovery view and renders healthy children', async () => {
      const { readFileSync } = await import('node:fs');
      const { resolve } = await import('node:path');
      const { compile } = await import('svelte/compiler');

      const appRootSource = readFileSync(
        resolve(import.meta.dirname, '../../src/AppRoot.svelte'),
        'utf8'
      );
      const mainSource = readFileSync(resolve(import.meta.dirname, '../../src/main.ts'), 'utf8');

      expect(mainSource).toContain('registerGlobalErrorHandlers()');
      expect(mainSource).toContain('mount(AppRoot');

      // Verify client compilation emits Svelte 5 $.boundary with failed recovery snippet
      const compiled = compile(appRootSource, {
        filename: 'AppRoot.svelte',
        generate: 'client'
      });
      expect(compiled.js.code).toContain('$.boundary(');
      expect(compiled.js.code).toContain('const failed =');
      expect(compiled.js.code).toContain('onerror:');
      expect(compiled.js.code).toContain('Ocurrió un error inesperado');
      expect(compiled.js.code).toContain('Recargar página');
      expect(compiled.js.code).toContain('Reintentar');

      // Verify healthy rendering mounts App cleanly inside the boundary
      const { body } = render(AppRoot);
      expect(body).toContain('class="app-root');
    });
  });

  describe('4. MatchRecorderStore default 33ms throttle, frame cap, and buffer clearing on stop()', () => {
    it('enforces the default 33ms sampling interval (~30Hz) in recordFrame()', () => {
      userProfile.isAuthenticated = false;
      let nowMs = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => nowMs);

      expect(DEFAULT_RECORD_MIN_INTERVAL_MS).toBe(33);
      expect(DEFAULT_MAX_RECORDED_FRAMES).toBeGreaterThan(0);

      matchRecorder.start(null, { roomName: 'Throttle Test', stadiumId: 'mediano', players: [] });

      // Feed 60Hz frames (16ms apart) for 10 frames -> should only keep frames spaced >= 33ms
      for (let i = 0; i < 10; i++) {
        nowMs = 1000 + i * 16;
        matchRecorder.recordFrame(makeSnapshot(i));
      }

      const replay = matchRecorder.stop();
      expect(replay).not.toBeNull();
      // Kept indices: 0 (1000), 3 (1048), 6 (1096), 9 (1144) -> 4 frames
      expect(replay!.frames).toHaveLength(4);
      expect(replay!.frames.map((f) => f.snapshot.tick)).toEqual([0, 3, 6, 9]);
    });

    it('enforces maxFrames cap by auto-stopping with a UI notice and empties internal buffers on stop()', () => {
      userProfile.isAuthenticated = false;
      let nowMs = 5000;
      vi.spyOn(performance, 'now').mockImplementation(() => nowMs);

      matchRecorder.start(null, {
        roomName: 'Cap Test',
        stadiumId: 'mediano',
        players: [],
        initialChatMessages: [{ t: 0, kind: 'system', sender: 'Sistema', text: 'Inicio' }],
        maxFrames: 3
      });

      matchRecorder.recordChat({ kind: 'chat', sender: 'P1', text: 'Hola' });
      matchRecorder.recordGoal({ scoringTeam: 'red', scorerName: 'P1', redScore: 1, blueScore: 0 });
      matchRecorder.recordBanner({ kind: 'GOAL', scoringTeam: 'red', scorerName: 'P1' });

      // Record 5 frames spaced 50ms apart; cap is 3 so recording must auto-stop at frame 3
      for (let i = 0; i < 5; i++) {
        nowMs = 5000 + i * 50;
        matchRecorder.recordFrame(makeSnapshot(i));
      }

      expect(matchRecorder.isRecording).toBe(false);
      expect(matchRecorder.showPostRecordPrompt).toBe(true);
      expect(matchRecorder.frameCapReachedNotice).toBeTruthy();

      const replay = matchRecorder.lastReplayData;
      expect(replay?.magic).toBe('LXR3');
      if (replay?.magic !== 'LXR3') throw new Error('Expected LXR3');

      expect(replay.frames).toHaveLength(3);
      expect(replay.goals).toHaveLength(1);
      expect(replay.chatMessages).toHaveLength(1);
      expect(replay.banners).toHaveLength(1);
      expect(replay.initialChatMessages).toHaveLength(1);
      expect(replay.hudEvents.length).toBeGreaterThan(0);

      // Verify all 6 internal buffers were cleared immediately after stop()
      const internal = matchRecorder as unknown as {
        framesBuffer: unknown[];
        goalsBuffer: unknown[];
        chatBuffer: unknown[];
        bannersBuffer: unknown[];
        hudEventsBuffer: unknown[];
        initialChatBuffer: unknown[];
      };
      expect(internal.framesBuffer).toHaveLength(0);
      expect(internal.goalsBuffer).toHaveLength(0);
      expect(internal.chatBuffer).toHaveLength(0);
      expect(internal.bannersBuffer).toHaveLength(0);
      expect(internal.hudEventsBuffer).toHaveLength(0);
      expect(internal.initialChatBuffer).toHaveLength(0);
    });
  });
});
