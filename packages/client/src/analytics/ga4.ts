export type FunnelEventName =
  | 'landing_view'
  | 'play_click'
  | 'gatekeeper_pass'
  | 'match_started'
  | 'match_completed';

type GtagFn = (...args: unknown[]) => void;

interface AnalyticsWindow extends Window {
  dataLayer?: unknown[];
  gtag?: GtagFn;
}

let initializedId: string | null = null;
let scriptInjected = false;
let loadScheduled = false;

function readMeasurementId(overrideId?: string): string {
  if (typeof overrideId === 'string') {
    return overrideId.trim();
  }
  try {
    const env = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
    const raw = env?.VITE_GA4_MEASUREMENT_ID;
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

function getAnalyticsWindow(): AnalyticsWindow | null {
  if (typeof window === 'undefined') return null;
  return window as AnalyticsWindow;
}

function ensureGtagShim(win: AnalyticsWindow): GtagFn {
  if (!Array.isArray(win.dataLayer)) {
    win.dataLayer = [];
  }
  if (typeof win.gtag !== 'function') {
    win.gtag = function gtag(...args: unknown[]) {
      win.dataLayer!.push(args);
    };
  }
  return win.gtag;
}

function injectGtagScript(measurementId: string): void {
  if (scriptInjected || typeof document === 'undefined' || !measurementId) return;
  scriptInjected = true;
  const src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  if (document.querySelector(`script[src="${src}"]`)) return;

  const script = document.createElement('script');
  script.async = true;
  script.src = src;
  document.head?.appendChild(script);
}

function scheduleDeferredScriptLoad(win: AnalyticsWindow, measurementId: string): void {
  if (loadScheduled || scriptInjected) return;
  loadScheduled = true;

  let triggered = false;
  const trigger = () => {
    if (triggered) return;
    triggered = true;
    win.removeEventListener?.('pointerdown', trigger);
    win.removeEventListener?.('keydown', trigger);
    injectGtagScript(measurementId);
  };

  win.addEventListener?.('pointerdown', trigger, { passive: true, once: true });
  win.addEventListener?.('keydown', trigger, { passive: true, once: true });

  const scheduleIdle = () => {
    const ric = (win as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }).requestIdleCallback;
    if (typeof ric === 'function') {
      ric(() => setTimeout(trigger, 1500), { timeout: 3000 });
    } else {
      setTimeout(trigger, 1500);
    }
  };

  if (typeof document !== 'undefined' && document.readyState === 'complete') {
    scheduleIdle();
  } else {
    win.addEventListener?.('load', scheduleIdle, { once: true });
  }
}

export function initAnalytics(overrideMeasurementId?: string): boolean {
  const measurementId = readMeasurementId(overrideMeasurementId);
  if (!measurementId) return false;
  const win = getAnalyticsWindow();
  if (!win) return false;

  if (initializedId === measurementId) return true;
  initializedId = measurementId;

  const gtag = ensureGtagShim(win);
  gtag('js', new Date());
  gtag('config', measurementId, {
    send_page_view: true,
    anonymize_ip: true
  });

  scheduleDeferredScriptLoad(win, measurementId);
  return true;
}

export function trackAnalyticsEvent(
  eventName: FunnelEventName | string,
  params?: Record<string, unknown>
): boolean {
  const measurementId = initializedId ?? readMeasurementId();
  if (!measurementId) return false;
  const win = getAnalyticsWindow();
  if (!win) return false;

  if (!initializedId) {
    initAnalytics(measurementId);
  }
  const gtag = ensureGtagShim(win);
  if (params && Object.keys(params).length > 0) {
    gtag('event', eventName, params);
  } else {
    gtag('event', eventName);
  }
  return true;
}

export function resetAnalyticsForTests(): void {
  initializedId = null;
  scriptInjected = false;
  loadScheduled = false;
}
