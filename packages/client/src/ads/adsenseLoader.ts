import { Capacitor } from '@capacitor/core';

export const DEFAULT_ADSENSE_CLIENT_ID = 'ca-pub-9584137317826819';
export const ADSENSE_SCRIPT_BASE_URL =
  'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
const DEFAULT_LOAD_TIMEOUT_MS = 8_000;

let adSenseLoadPromise: Promise<boolean> | null = null;

function isNativePlatformSafe(): boolean {
  try {
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function buildAdSenseScriptUrl(clientId: string): string {
  return `${ADSENSE_SCRIPT_BASE_URL}?client=${encodeURIComponent(clientId)}`;
}

export interface LoadAdSenseOptions {
  timeoutMs?: number;
  isNative?: () => boolean;
}

/**
 * Injects Google AdSense (`adsbygoogle.js`) on demand at most once per page session.
 * Always resolves (never rejects): `true` if loaded or already present, `false` otherwise.
 */
export function loadAdSenseScript(
  clientId: string = DEFAULT_ADSENSE_CLIENT_ID,
  options: LoadAdSenseOptions = {}
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }

  const isNative = options.isNative ? options.isNative() : isNativePlatformSafe();
  if (isNative) {
    return Promise.resolve(false);
  }

  const trimmedClientId = typeof clientId === 'string' ? clientId.trim() : '';
  if (!trimmedClientId) {
    return Promise.resolve(false);
  }

  if (adSenseLoadPromise) {
    return adSenseLoadPromise;
  }

  try {
    const existing = document.querySelector?.(`script[src*="${ADSENSE_SCRIPT_BASE_URL}"]`);
    if (existing) {
      adSenseLoadPromise = Promise.resolve(true);
      return adSenseLoadPromise;
    }
  } catch {
    // Ignore selector errors and proceed to injection
  }

  const timeoutMs =
    typeof options.timeoutMs === 'number' &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_LOAD_TIMEOUT_MS;

  adSenseLoadPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = (loaded: boolean) => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      resolve(loaded);
    };

    try {
      const parent = document.head ?? document.documentElement;
      if (!parent || typeof document.createElement !== 'function') {
        finish(false);
        return;
      }

      const script = document.createElement('script');
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.src = buildAdSenseScriptUrl(trimmedClientId);
      script.onload = () => finish(true);
      script.onerror = () => finish(false);

      timer = setTimeout(() => finish(false), timeoutMs);
      parent.appendChild(script);
    } catch {
      finish(false);
    }
  });

  return adSenseLoadPromise;
}

export interface SidebarAdSlotRequestOptions {
  isWideDesktop: boolean;
  testMode: boolean;
  adsenseClientId: string;
  adsenseSidebarSlot: string;
  isNative?: boolean;
  isAlive?: () => boolean;
  afterLoad?: () => Promise<void> | void;
  loadScript?: (clientId: string) => Promise<boolean>;
}

/**
 * Loads AdSense on demand and pushes the desktop sidebar ad slot once all guardrails pass.
 */
export async function requestSidebarAdSlot(options: SidebarAdSlotRequestOptions): Promise<boolean> {
  const {
    isWideDesktop,
    testMode,
    adsenseClientId,
    adsenseSidebarSlot,
    isNative = isNativePlatformSafe(),
    isAlive = () => true,
    afterLoad,
    loadScript = (id) => loadAdSenseScript(id)
  } = options;

  if (!isWideDesktop || testMode || isNative || !adsenseSidebarSlot.trim()) {
    return false;
  }

  let loaded = false;
  try {
    loaded = await loadScript(adsenseClientId);
  } catch {
    loaded = false;
  }

  if (!loaded || !isAlive()) {
    return false;
  }

  if (afterLoad) {
    try {
      await afterLoad();
    } catch {
      // Ignore post-load tick errors
    }
    if (!isAlive()) {
      return false;
    }
  }

  try {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as { adsbygoogle?: unknown[] };
    w.adsbygoogle = w.adsbygoogle || [];
    w.adsbygoogle.push({});
    return true;
  } catch {
    // Ignore adblock / script errors
    return false;
  }
}

export function resetAdSenseLoaderForTests(): void {
  adSenseLoadPromise = null;
}
