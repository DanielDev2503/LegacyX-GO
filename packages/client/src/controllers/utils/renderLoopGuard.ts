export const DEFAULT_RENDER_LOOP_MAX_CONSECUTIVE_ERRORS = 10;

export interface GuardedRenderLoopOptions {
  maxConsecutiveErrors?: number;
  scheduleFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (handle: number) => void;
  onError?: (error: unknown, consecutiveErrors: number) => void;
  onCircuitBreak?: (error: unknown, consecutiveErrors: number) => void;
}

export interface GuardedRenderLoopController {
  start(): void;
  stop(): void;
  readonly isRunning: boolean;
  readonly isTripped: boolean;
  readonly consecutiveErrors: number;
}

/**
 * Creates a requestAnimationFrame loop guarded by try/catch/finally with a
 * consecutive-error circuit breaker. Performs zero object allocations on the
 * hot path during normal error-free frames.
 */
export function createGuardedRenderLoop(
  onFrame: (currentTime: number) => void,
  options?: GuardedRenderLoopOptions
): GuardedRenderLoopController {
  const maxErrors =
    typeof options?.maxConsecutiveErrors === 'number' && options.maxConsecutiveErrors > 0
      ? Math.floor(options.maxConsecutiveErrors)
      : DEFAULT_RENDER_LOOP_MAX_CONSECUTIVE_ERRORS;
  const schedule =
    options?.scheduleFrame ?? ((cb: FrameRequestCallback) => requestAnimationFrame(cb));
  const cancel = options?.cancelFrame ?? ((id: number) => cancelAnimationFrame(id));
  const onError = options?.onError;
  const onCircuitBreak = options?.onCircuitBreak;

  let running = false;
  let tripped = false;
  let consecutiveErrors = 0;
  let animFrameId = 0;

  function tick(currentTime: number): void {
    if (!running || tripped) return;
    try {
      onFrame(currentTime);
      if (consecutiveErrors > 0) {
        consecutiveErrors = 0;
      }
    } catch (error) {
      consecutiveErrors += 1;
      if (onError) {
        onError(error, consecutiveErrors);
      } else {
        console.error(
          `[renderLoop] Uncaught frame error (${consecutiveErrors}/${maxErrors}):`,
          error
        );
      }
      if (consecutiveErrors >= maxErrors) {
        tripped = true;
        running = false;
        if (onCircuitBreak) {
          onCircuitBreak(error, consecutiveErrors);
        } else {
          console.error(
            `[renderLoop] Circuit breaker tripped after ${consecutiveErrors} consecutive frame errors; halting loop.`,
            error
          );
        }
      }
    } finally {
      if (running && !tripped) {
        animFrameId = schedule(tick);
      }
    }
  }

  return {
    start(): void {
      if (running) return;
      tripped = false;
      consecutiveErrors = 0;
      running = true;
      animFrameId = schedule(tick);
    },
    stop(): void {
      running = false;
      if (animFrameId !== 0) {
        cancel(animFrameId);
        animFrameId = 0;
      }
    },
    get isRunning(): boolean {
      return running;
    },
    get isTripped(): boolean {
      return tripped;
    },
    get consecutiveErrors(): number {
      return consecutiveErrors;
    }
  };
}
