export interface AccessibleDialogOptions {
  modal: boolean;
  onClose: () => void;
  initialFocus?: string;
  restoreFocus?: boolean;
  onKeyDown?: (e: KeyboardEvent) => void;
}

interface DialogEntry {
  node: HTMLElement;
  options: AccessibleDialogOptions;
  previousActiveElement: HTMLElement | null;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

const dialogStack: DialogEntry[] = [];
let globalListenerAttached = false;

function isElementVisible(el: HTMLElement, boundary: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled || el.hasAttribute('disabled')) {
    return false;
  }

  let current: HTMLElement | null = el;
  while (current) {
    if (
      current.hasAttribute('hidden') ||
      current.hasAttribute('inert') ||
      current.getAttribute('aria-hidden') === 'true'
    ) {
      return false;
    }

    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const style = window.getComputedStyle(current);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
    }

    if (current === boundary) break;
    current = current.parentElement;
  }

  return true;
}

function getFocusableDescendants(container: HTMLElement): HTMLElement[] {
  const candidates = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const result: HTMLElement[] = [];
  for (const el of candidates) {
    if (isElementVisible(el, container)) {
      result.push(el);
    }
  }
  return result;
}

function focusInitialTarget(node: HTMLElement, initialFocus?: string): void {
  if (initialFocus) {
    const preferred = node.querySelector<HTMLElement>(initialFocus);
    if (preferred && isElementVisible(preferred, node)) {
      preferred.focus();
      return;
    }
  }

  const focusables = getFocusableDescendants(node);
  if (focusables.length > 0) {
    focusables[0]!.focus();
    return;
  }

  node.focus();
}

function handleGlobalKeyDown(e: KeyboardEvent): void {
  const top = dialogStack[dialogStack.length - 1];
  if (!top) return;

  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    top.options.onClose();
    return;
  }

  if (e.key === 'Tab' && top.options.modal) {
    const focusables = getFocusableDescendants(top.node);
    if (focusables.length === 0) {
      e.preventDefault();
      top.node.focus();
      return;
    }

    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;
    const active =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const isInside = Boolean(active && top.node.contains(active));

    if (e.shiftKey) {
      if (!isInside || active === first || active === top.node) {
        e.preventDefault();
        last.focus();
      }
    } else if (!isInside || active === last) {
      e.preventDefault();
      first.focus();
    }
    return;
  }

  top.options.onKeyDown?.(e);
}

function attachGlobalListener(): void {
  if (globalListenerAttached || typeof window === 'undefined') return;
  window.addEventListener('keydown', handleGlobalKeyDown, true);
  globalListenerAttached = true;
}

function detachGlobalListenerIfEmpty(): void {
  if (!globalListenerAttached || dialogStack.length > 0 || typeof window === 'undefined') return;
  window.removeEventListener('keydown', handleGlobalKeyDown, true);
  globalListenerAttached = false;
}

export function accessibleDialog(node: HTMLElement, options: AccessibleDialogOptions) {
  const previousActiveElement =
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

  if (!node.hasAttribute('tabindex')) {
    node.setAttribute('tabindex', '-1');
  }

  const entry: DialogEntry = {
    node,
    options,
    previousActiveElement
  };

  dialogStack.push(entry);
  attachGlobalListener();
  focusInitialTarget(node, options.initialFocus);

  return {
    update(newOptions: AccessibleDialogOptions) {
      entry.options = newOptions;
    },
    destroy() {
      const idx = dialogStack.indexOf(entry);
      if (idx !== -1) {
        dialogStack.splice(idx, 1);
      }
      detachGlobalListenerIfEmpty();

      if (
        entry.options.restoreFocus !== false &&
        entry.previousActiveElement &&
        entry.previousActiveElement.isConnected
      ) {
        entry.previousActiveElement.focus();
      }
    }
  };
}
