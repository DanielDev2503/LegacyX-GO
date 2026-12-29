import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  $theme,
  setTheme,
  toggleTheme,
  applyThemeToDOM
} from '../../src/controllers/stores/gameStore';

// Helper mock DOM Element
function createMockElement(id: string = '', tag: string = 'div') {
  const classSet = new Set<string>();
  const attributes = new Map<string, string>();
  const children: any[] = [];
  const listeners: Record<string, Function[]> = {};

  const el = {
    id,
    tagName: tag.toUpperCase(),
    className: '',
    innerHTML: '',
    textContent: '',
    style: {} as Record<string, string>,
    dataset: {} as Record<string, string>,
    disabled: false,
    classList: {
      add: vi.fn((...classes: string[]) => {
        classes.forEach((c) => classSet.add(c));
        el.className = Array.from(classSet).join(' ');
      }),
      remove: vi.fn((...classes: string[]) => {
        classes.forEach((c) => classSet.delete(c));
        el.className = Array.from(classSet).join(' ');
      }),
      toggle: vi.fn((c: string, force?: boolean) => {
        const shouldAdd = force !== undefined ? force : !classSet.has(c);
        if (shouldAdd) classSet.add(c);
        else classSet.delete(c);
        el.className = Array.from(classSet).join(' ');
        return shouldAdd;
      }),
      contains: vi.fn((c: string) => classSet.has(c))
    },
    setAttribute: vi.fn((name: string, val: string) => {
      attributes.set(name, val);
    }),
    getAttribute: vi.fn((name: string) => attributes.get(name) || null),
    removeAttribute: vi.fn((name: string) => {
      attributes.delete(name);
    }),
    appendChild: vi.fn((child: any) => {
      children.push(child);
      return child;
    }),
    addEventListener: vi.fn((event: string, cb: Function) => {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(cb);
    }),
    removeEventListener: vi.fn((event: string, cb: Function) => {
      if (listeners[event]) {
        listeners[event] = listeners[event].filter((fn) => fn !== cb);
      }
    }),
    querySelector: vi.fn((_sel: string) => null),
    querySelectorAll: vi.fn((_sel: string) => [])
  };

  return el;
}

describe('Theme Synchronization', () => {
  let docEl: any;
  let bodyEl: any;
  let appEl: any;
  let originalDocument: any;

  beforeEach(() => {
    originalDocument = (globalThis as any).document;
    docEl = createMockElement('html', 'html');
    bodyEl = createMockElement('body', 'body');
    appEl = createMockElement('app-root', 'div');

    const domRegistry: Record<string, any> = {
      html: docEl,
      body: bodyEl,
      app: appEl,
      'app-root': appEl
    };

    (globalThis as any).document = {
      documentElement: docEl,
      body: bodyEl,
      getElementById: (id: string) => domRegistry[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: (tag: string) => createMockElement('', tag),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    };
  });

  afterEach(() => {
    setTheme('light');
    (globalThis as any).document = originalDocument;
  });

  it('propagates dark theme to documentElement and #app-root when $theme is set to dark', () => {
    setTheme('dark');

    expect($theme.get()).toBe('dark');
    expect(docEl.classList.contains('dark')).toBe(true);
    expect(docEl.getAttribute('data-theme')).toBe('dark');
    expect(bodyEl.classList.contains('dark')).toBe(true);
    expect(appEl.classList.contains('dark')).toBe(true);
    expect(appEl.getAttribute('data-theme')).toBe('dark');
  });

  it('directly applies theme tokens via applyThemeToDOM', () => {
    applyThemeToDOM('dark');
    expect(docEl.classList.contains('dark')).toBe(true);
    expect(docEl.getAttribute('data-theme')).toBe('dark');

    applyThemeToDOM('light');
    expect(docEl.classList.contains('dark')).toBe(false);
    expect(docEl.getAttribute('data-theme')).toBe('light');
  });

  it('propagates light theme to documentElement and #app-root when toggled back', () => {
    setTheme('dark');
    expect(docEl.classList.contains('dark')).toBe(true);

    toggleTheme();
    expect($theme.get()).toBe('light');
    expect(docEl.classList.contains('dark')).toBe(false);
    expect(docEl.getAttribute('data-theme')).toBe('light');
    expect(appEl.classList.contains('dark')).toBe(false);
    expect(appEl.getAttribute('data-theme')).toBe('light');
  });
});
