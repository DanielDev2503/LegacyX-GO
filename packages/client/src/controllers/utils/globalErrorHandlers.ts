export interface GlobalErrorTarget {
  onerror: OnErrorEventHandler;
  onunhandledrejection: ((this: WindowEventHandlers, ev: PromiseRejectionEvent) => unknown) | null;
}

/**
 * Registers `window.onerror` and `window.onunhandledrejection` handlers so
 * uncaught errors and rejected promises are logged cleanly without crashing
 * the application runtime. Returns a disposer that restores previous handlers.
 */
export function registerGlobalErrorHandlers(
  target: GlobalErrorTarget | undefined = typeof window !== 'undefined' ? window : undefined,
  logger: Pick<Console, 'error'> = console
): () => void {
  if (!target) {
    return () => {};
  }

  const prevOnError = target.onerror;
  const prevOnUnhandledRejection = target.onunhandledrejection;

  target.onerror = (message, source, lineno, colno, error) => {
    logger.error('[GlobalError] Uncaught window error:', {
      message,
      source,
      lineno,
      colno,
      error
    });
    if (typeof prevOnError === 'function') {
      try {
        return prevOnError.call(target, message, source, lineno, colno, error);
      } catch {
        // Ignore secondary errors in chained handler
      }
    }
    return true;
  };

  target.onunhandledrejection = (event: PromiseRejectionEvent) => {
    logger.error('[GlobalError] Unhandled promise rejection:', event?.reason ?? event);
    if (typeof prevOnUnhandledRejection === 'function') {
      try {
        prevOnUnhandledRejection.call(target as unknown as WindowEventHandlers, event);
      } catch {
        // Ignore secondary errors in chained handler
      }
    }
    event?.preventDefault?.();
  };

  return () => {
    target.onerror = prevOnError;
    target.onunhandledrejection = prevOnUnhandledRejection;
  };
}
