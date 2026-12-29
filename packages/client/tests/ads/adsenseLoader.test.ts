import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const nativeMock = vi.hoisted(() => ({
  isNative: false
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => nativeMock.isNative
  }
}));

import {
  ADSENSE_SCRIPT_BASE_URL,
  DEFAULT_ADSENSE_CLIENT_ID,
  buildAdSenseScriptUrl,
  loadAdSenseScript,
  requestSidebarAdSlot,
  resetAdSenseLoaderForTests
} from '../../src/ads/adsenseLoader.js';

interface MockScriptElement {
  async: boolean;
  crossOrigin: string | null;
  src: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
}

const CLIENT_ROOT = resolve(__dirname, '../..');

function setupMockDom(options: { existingScript?: boolean; throwOnAppend?: boolean } = {}) {
  const appended: MockScriptElement[] = [];
  const win: { adsbygoogle?: unknown[] } = {};

  vi.stubGlobal('window', win);
  vi.stubGlobal('document', {
    querySelector: vi.fn((selector: string) =>
      options.existingScript && selector.includes(ADSENSE_SCRIPT_BASE_URL) ? ({} as unknown) : null
    ),
    createElement: vi.fn((): MockScriptElement => ({
      async: false,
      crossOrigin: null,
      src: '',
      onload: null,
      onerror: null
    })),
    head: {
      appendChild: vi.fn((el: MockScriptElement) => {
        if (options.throwOnAppend) {
          throw new Error('Blocked by CSP / AdBlock');
        }
        appended.push(el);
        return el;
      })
    }
  });

  return { appended, win };
}

describe('AdSense on-demand loader and static HTML verification', () => {
  beforeEach(() => {
    nativeMock.isNative = false;
    resetAdSenseLoaderForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetAdSenseLoaderForTests();
    vi.unstubAllGlobals();
  });

  it('removes unconditional adsbygoogle.js from index.html while keeping meta verification and ads.txt', () => {
    const indexHtml = readFileSync(resolve(CLIENT_ROOT, 'index.html'), 'utf8');
    const adsTxt = readFileSync(resolve(CLIENT_ROOT, 'public/ads.txt'), 'utf8');

    expect(indexHtml).toContain(
      `<meta name="google-adsense-account" content="${DEFAULT_ADSENSE_CLIENT_ID}" />`
    );
    expect(indexHtml).not.toContain('adsbygoogle.js');
    expect(adsTxt).toContain('google.com, pub-9584137317826819, DIRECT, f08c47fec0942fa0');
  });

  it('injects adsbygoogle.js with async and crossOrigin="anonymous" at most once per page session', async () => {
    const { appended } = setupMockDom();

    const p1 = loadAdSenseScript(DEFAULT_ADSENSE_CLIENT_ID);
    const p2 = loadAdSenseScript(DEFAULT_ADSENSE_CLIENT_ID);

    expect(appended).toHaveLength(1);
    const script = appended[0]!;
    expect(script.async).toBe(true);
    expect(script.crossOrigin).toBe('anonymous');
    expect(script.src).toBe(buildAdSenseScriptUrl(DEFAULT_ADSENSE_CLIENT_ID));

    script.onload?.();
    await expect(Promise.all([p1, p2])).resolves.toEqual([true, true]);

    // Subsequent call after completion also reuses the single injection
    await expect(loadAdSenseScript(DEFAULT_ADSENSE_CLIENT_ID)).resolves.toBe(true);
    expect(appended).toHaveLength(1);
  });

  it('resolves true without duplicate injection when adsbygoogle.js is already in the DOM', async () => {
    const { appended } = setupMockDom({ existingScript: true });

    await expect(loadAdSenseScript(DEFAULT_ADSENSE_CLIENT_ID)).resolves.toBe(true);
    expect(appended).toHaveLength(0);
  });

  it('skips injection on native Capacitor Android builds', async () => {
    nativeMock.isNative = true;
    const { appended } = setupMockDom();

    await expect(loadAdSenseScript(DEFAULT_ADSENSE_CLIENT_ID)).resolves.toBe(false);
    expect(appended).toHaveLength(0);
  });

  it('handles script load errors, DOM exceptions, and timeouts safely without rejecting', async () => {
    // 1. onerror (e.g. ad blocker / offline)
    const { appended } = setupMockDom();
    const errPromise = loadAdSenseScript(DEFAULT_ADSENSE_CLIENT_ID);
    expect(appended).toHaveLength(1);
    appended[0]!.onerror?.();
    await expect(errPromise).resolves.toBe(false);
    // Does not re-inject in same page session
    await expect(loadAdSenseScript(DEFAULT_ADSENSE_CLIENT_ID)).resolves.toBe(false);
    expect(appended).toHaveLength(1);

    // 2. DOM appendChild throws
    resetAdSenseLoaderForTests();
    setupMockDom({ throwOnAppend: true });
    await expect(loadAdSenseScript(DEFAULT_ADSENSE_CLIENT_ID)).resolves.toBe(false);

    // 3. Stalled request times out cleanly
    resetAdSenseLoaderForTests();
    vi.useFakeTimers();
    setupMockDom();
    const timeoutPromise = loadAdSenseScript(DEFAULT_ADSENSE_CLIENT_ID, { timeoutMs: 250 });
    await vi.advanceTimersByTimeAsync(250);
    await expect(timeoutPromise).resolves.toBe(false);
  });

  it('requestSidebarAdSlot skips injection in test mode, narrow viewports, empty slot, or native builds', async () => {
    const { appended, win } = setupMockDom();

    // Test mode
    expect(
      await requestSidebarAdSlot({
        isWideDesktop: true,
        testMode: true,
        adsenseClientId: DEFAULT_ADSENSE_CLIENT_ID,
        adsenseSidebarSlot: '1234567890'
      })
    ).toBe(false);

    // Narrow viewport (< 1280px)
    expect(
      await requestSidebarAdSlot({
        isWideDesktop: false,
        testMode: false,
        adsenseClientId: DEFAULT_ADSENSE_CLIENT_ID,
        adsenseSidebarSlot: '1234567890'
      })
    ).toBe(false);

    // Empty sidebar slot
    expect(
      await requestSidebarAdSlot({
        isWideDesktop: true,
        testMode: false,
        adsenseClientId: DEFAULT_ADSENSE_CLIENT_ID,
        adsenseSidebarSlot: '   '
      })
    ).toBe(false);

    // Native Android build
    expect(
      await requestSidebarAdSlot({
        isWideDesktop: true,
        testMode: false,
        adsenseClientId: DEFAULT_ADSENSE_CLIENT_ID,
        adsenseSidebarSlot: '1234567890',
        isNative: true
      })
    ).toBe(false);

    expect(appended).toHaveLength(0);
    expect(win.adsbygoogle).toBeUndefined();
  });

  it('requestSidebarAdSlot loads adsbygoogle.js and pushes once on desktop (>=1280px) with testMode=false', async () => {
    const { appended, win } = setupMockDom();

    const promise = requestSidebarAdSlot({
      isWideDesktop: true,
      testMode: false,
      adsenseClientId: DEFAULT_ADSENSE_CLIENT_ID,
      adsenseSidebarSlot: '9876543210'
    });

    expect(appended).toHaveLength(1);
    appended[0]!.onload?.();

    await expect(promise).resolves.toBe(true);
    expect(win.adsbygoogle).toEqual([{}]);
  });

  it('requestSidebarAdSlot does not push if script load fails or component unmounts before load finishes', async () => {
    const { appended, win } = setupMockDom();

    // Load fails
    const failPromise = requestSidebarAdSlot({
      isWideDesktop: true,
      testMode: false,
      adsenseClientId: DEFAULT_ADSENSE_CLIENT_ID,
      adsenseSidebarSlot: '9876543210'
    });
    appended[0]!.onerror?.();
    await expect(failPromise).resolves.toBe(false);
    expect(win.adsbygoogle).toBeUndefined();

    // Unmounted before load resolves
    resetAdSenseLoaderForTests();
    const { appended: appended2, win: win2 } = setupMockDom();
    let alive = true;
    const unmountPromise = requestSidebarAdSlot({
      isWideDesktop: true,
      testMode: false,
      adsenseClientId: DEFAULT_ADSENSE_CLIENT_ID,
      adsenseSidebarSlot: '9876543210',
      isAlive: () => alive
    });
    alive = false;
    appended2[0]!.onload?.();
    await expect(unmountPromise).resolves.toBe(false);
    expect(win2.adsbygoogle).toBeUndefined();
  });
});
