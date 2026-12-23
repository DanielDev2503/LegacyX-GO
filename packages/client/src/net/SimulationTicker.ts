/**
 * SimulationTicker.ts
 * High-precision background simulation ticker for Host and Physics loop.
 * Uses a dedicated Web Worker to prevent browser tab throttling / suspension,
 * with graceful fallback to setInterval for environments where Worker is not present.
 */

export class SimulationTicker {
  private static readonly FIXED_STEP_MS = 1000 / 60;
  private static readonly MAX_ACCUMULATOR_MS = 100;
  private static readonly MAX_STEPS_PER_FRAME = 4;

  private worker: Worker | null = null;
  private fallbackInterval: ReturnType<typeof setInterval> | null = null;
  private onTick: (now: number) => void;
  private isRunning: boolean = false;
  private blobUrl: string | null = null;
  private lastTime: number = 0;
  private accumulator: number = 0;
  private lastForegroundPumpAt: number = 0;
  private visibilityCleanup: (() => void) | null = null;

  constructor(onTick: (now: number) => void) {
    this.onTick = onTick;
  }

  private stepAccumulator(now: number): number {
    if (!this.isRunning) return 0;
    if (this.lastTime === 0) {
      this.lastTime = now;
      this.onTick(now);
      return 1;
    }

    let delta = now - this.lastTime;
    if (delta < 0) delta = 0;
    if (delta > SimulationTicker.MAX_ACCUMULATOR_MS) {
      delta = SimulationTicker.MAX_ACCUMULATOR_MS;
    }
    this.lastTime = now;
    this.accumulator += delta;

    let executed = 0;
    while (
      this.accumulator >= SimulationTicker.FIXED_STEP_MS &&
      executed < SimulationTicker.MAX_STEPS_PER_FRAME
    ) {
      this.onTick(now);
      this.accumulator -= SimulationTicker.FIXED_STEP_MS;
      executed++;
    }
    // Evita spiral of death tras pausas prolongadas de pestaña
    if (this.accumulator >= SimulationTicker.FIXED_STEP_MS) {
      this.accumulator %= SimulationTicker.FIXED_STEP_MS;
    }
    return executed;
  }

  public pump(now: number = performance.now()): number {
    if (!this.isRunning) return 0;
    this.lastForegroundPumpAt = now;
    return this.stepAccumulator(now);
  }

  public getInterpolationAlpha(now: number = performance.now()): number {
    if (!this.isRunning || this.lastTime === 0) return 0;
    const elapsed = Math.max(0, Math.min(SimulationTicker.MAX_ACCUMULATOR_MS, now - this.lastTime));
    const totalAcc = this.accumulator + elapsed;
    return Math.max(0, Math.min(1, totalAcc / SimulationTicker.FIXED_STEP_MS));
  }

  private shouldSkipBackgroundPulse(now: number): boolean {
    const isHidden = typeof document !== 'undefined' && document.hidden;
    return !isHidden && this.lastForegroundPumpAt > 0 && now - this.lastForegroundPumpAt < 34;
  }

  public start(): void {
    if (this.isRunning) {
      this.stop();
    }
    this.isRunning = true;
    this.lastTime = 0;
    this.accumulator = 0;
    this.lastForegroundPumpAt = 0;

    if (typeof Worker !== 'undefined') {
      try {
        const workerCode = `
          var timerId = null;
          var running = false;
          var stepMs = 50;
          var nextAt = 0;
          function scheduleNext() {
            if (!running) return;
            var now = performance.now();
            self.postMessage({ type: 'TICK', now: now });
            nextAt += stepMs;
            if (now - nextAt > 100) {
              nextAt = now + stepMs;
            }
            var delay = Math.max(1, nextAt - performance.now());
            timerId = setTimeout(scheduleNext, delay);
          }
          self.onmessage = function(e) {
            if (!e.data) return;
            if (e.data.type === 'START') {
              if (typeof e.data.stepMs === 'number' && e.data.stepMs >= 4) {
                stepMs = e.data.stepMs;
              }
              if (running) return;
              running = true;
              nextAt = performance.now() + stepMs;
              timerId = setTimeout(scheduleNext, stepMs);
            } else if (e.data.type === 'SET_INTERVAL') {
              if (typeof e.data.stepMs === 'number' && e.data.stepMs >= 4) {
                stepMs = e.data.stepMs;
                nextAt = performance.now() + stepMs;
              }
            } else if (e.data.type === 'STOP') {
              running = false;
              if (timerId !== null) {
                clearTimeout(timerId);
                timerId = null;
              }
            }
          };
        `;
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        this.blobUrl = URL.createObjectURL(blob);
        this.worker = new Worker(this.blobUrl);
        this.worker.onmessage = (e: MessageEvent<{ type: string; now?: number }>) => {
          if (e.data?.type === 'TICK') {
            const now = performance.now();
            if (!this.shouldSkipBackgroundPulse(now)) {
              this.stepAccumulator(now);
            }
          }
        };
        const isHiddenInit = typeof document !== 'undefined' && document.hidden;
        this.worker.postMessage({ type: 'START', stepMs: isHiddenInit ? 8 : 50 });
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          const onVis = () => {
            if (this.worker) {
              this.worker.postMessage({ type: 'SET_INTERVAL', stepMs: document.hidden ? 8 : 50 });
            }
          };
          document.addEventListener('visibilitychange', onVis);
          this.visibilityCleanup = () => document.removeEventListener('visibilitychange', onVis);
        }
        return;
      } catch {
        // Fallback below
        this.worker = null;
      }
    }

    // Fallback for non-browser / test environments
    this.fallbackInterval = setInterval(() => {
      const now = performance.now();
      if (!this.shouldSkipBackgroundPulse(now)) {
        this.stepAccumulator(now);
      }
    }, 8);
  }

  public stop(): void {
    if (!this.isRunning) return;
    this.isRunning = false;
    this.lastTime = 0;
    this.accumulator = 0;
    this.lastForegroundPumpAt = 0;

    if (this.visibilityCleanup) {
      this.visibilityCleanup();
      this.visibilityCleanup = null;
    }
    if (this.worker) {
      this.worker.postMessage({ type: 'STOP' });
      this.worker.terminate();
      this.worker = null;
    }
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }
    if (this.fallbackInterval !== null) {
      clearInterval(this.fallbackInterval);
      this.fallbackInterval = null;
    }
  }
}
