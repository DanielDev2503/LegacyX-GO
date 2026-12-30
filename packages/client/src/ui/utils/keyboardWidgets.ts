interface SeparatorBounds {
  value: number;
  min: number;
  max: number;
  invertHorizontal?: boolean;
  onChange: (nextValue: number) => void;
}

interface SeparatorResizeOptions extends SeparatorBounds {
  step?: number;
  largeStep?: number;
}

interface SeparatorPointerOptions extends SeparatorBounds {
  onEnd?: () => void;
}

function clampSeparatorValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function handleSeparatorKeydown(
  event: KeyboardEvent,
  options: SeparatorResizeOptions
): boolean {
  const {
    value,
    min,
    max,
    step = 16,
    largeStep = 48,
    invertHorizontal = false,
    onChange
  } = options;
  const delta = event.shiftKey ? largeStep : step;
  let nextValue: number | null = null;

  switch (event.key) {
    case 'ArrowLeft':
      nextValue = invertHorizontal ? value + delta : value - delta;
      break;
    case 'ArrowRight':
      nextValue = invertHorizontal ? value - delta : value + delta;
      break;
    case 'Home':
      nextValue = min;
      break;
    case 'End':
      nextValue = max;
      break;
    default:
      return false;
  }

  event.preventDefault();
  const clamped = clampSeparatorValue(nextValue, min, max);
  if (clamped !== value) {
    onChange(clamped);
  }
  return true;
}

interface SeparatorControllerOptions {
  getValue: () => number;
  isEnabled?: () => boolean;
  min: number;
  max: number;
  step?: number;
  largeStep?: number;
  invertHorizontal?: boolean;
  onChange: (nextValue: number) => void;
  onResizingChange?: (isResizing: boolean) => void;
}

export function createHorizontalSeparatorHandlers(options: SeparatorControllerOptions) {
  let activeCleanup: (() => void) | null = null;
  const destroy = () => {
    activeCleanup?.();
    activeCleanup = null;
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (options.isEnabled && !options.isEnabled()) return;
    handleSeparatorKeydown(event, {
      value: options.getValue(),
      min: options.min,
      max: options.max,
      step: options.step,
      largeStep: options.largeStep,
      invertHorizontal: options.invertHorizontal,
      onChange: options.onChange
    });
  };
  const onPointerDown = (event: PointerEvent) => {
    if (options.isEnabled && !options.isEnabled()) return;
    destroy();
    options.onResizingChange?.(true);
    const cleanup = startSeparatorPointerResize(event, {
      value: options.getValue(),
      min: options.min,
      max: options.max,
      invertHorizontal: options.invertHorizontal,
      onChange: options.onChange,
      onEnd: () => {
        options.onResizingChange?.(false);
        if (activeCleanup === cleanup) activeCleanup = null;
      }
    });
    activeCleanup = cleanup;
  };
  return { onKeydown, onPointerDown, destroy };
}

function startSeparatorPointerResize(
  event: PointerEvent,
  options: SeparatorPointerOptions
): () => void {
  if (typeof window === 'undefined') return () => {};
  event.preventDefault();
  const startX = event.clientX;
  const { value: startValue, min, max, invertHorizontal = false, onChange, onEnd } = options;
  const onMove = (ev: PointerEvent) => {
    const delta = invertHorizontal ? startX - ev.clientX : ev.clientX - startX;
    onChange(clampSeparatorValue(startValue + delta, min, max));
  };
  const cleanup = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', cleanup);
    window.removeEventListener('pointercancel', cleanup);
    onEnd?.();
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', cleanup);
  window.addEventListener('pointercancel', cleanup);
  return cleanup;
}
