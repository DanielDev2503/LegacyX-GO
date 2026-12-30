import { Capacitor } from '@capacitor/core';
import {
  buildConsentModePayload,
  getNormalizedAttributionParams,
  readAnalyticsConsentFromStorage,
  resetAttributionForTests
} from './attribution.js';

export {
  COOKIE_PREFS_STORAGE_KEY,
  FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY,
  SESSION_ATTRIBUTION_STORAGE_KEY,
  appendAttributionParamsToHref,
  captureAttributionFromLocation,
  getFirstTouchAttribution,
  getFirstTouchProfileAttribution,
  getSessionAttribution,
  readAnalyticsConsentFromStorage,
  type ConsentModePayload
} from './attribution.js';

export type AnalyticsPlatform = 'web' | 'android';

export type AnalyticsEventName =
  | 'page_view'
  | 'landing_view'
  | 'play_click'
  | 'sign_up_started'
  | 'sign_up'
  | 'login'
  | 'guest_enter'
  | 'signup_completed'
  | 'gatekeeper_pass'
  | 'create_room'
  | 'join_room'
  | 'match_started'
  | 'match_end'
  | 'match_completed'
  | 'ad_rewarded_completed'
  | 'download_app_click';

export type AnalyticsParams = Record<string, string | number | boolean>;

type GtagFn = (...args: unknown[]) => void;

interface AnalyticsWindow extends Window {
  dataLayer?: unknown[];
  gtag?: GtagFn;
}

interface NativeAnalyticsClient {
  setCollectionEnabled(options: { enabled: boolean }): Promise<void>;
  setScreenName(options: { screenName: string; nameOverride?: string }): Promise<void>;
  logEvent(options: { name: string; params: AnalyticsParams }): Promise<void>;
  setUserProperty(options: { name: string; value: string }): Promise<void>;
}

let initializedWebId: string | null = null;
let nativeInitialized = false;
let scriptInjected = false;
let loadScheduled = false;
let nativeClientPromise: Promise<NativeAnalyticsClient | null> | null = null;

function isDevEnv(): boolean {
  return Boolean(import.meta.env?.DEV);
}

function logDevWarn(message: string, err?: unknown): void {
  if (isDevEnv()) {
    console.warn(`[analytics] ${message}`, err);
  }
}

function isNativePlatformSafe(): boolean {
  try {
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function resolveAnalyticsPlatform(): AnalyticsPlatform {
  return isNativePlatformSafe() ? 'android' : 'web';
}

export function resolveRoomMode(maxPlayers: number): '1v1' | '3v3' | '4v4' | 'custom' {
  const n = Math.round(maxPlayers || 0);
  if (n > 0 && n <= 2) return '1v1';
  if (n > 2 && n <= 6) return '3v3';
  if (n > 6 && n <= 8) return '4v4';
  return 'custom';
}

function readMeasurementId(overrideId?: string): string {
  if (typeof overrideId === 'string') {
    return overrideId.trim();
  }
  const raw = import.meta.env?.VITE_GA4_MEASUREMENT_ID;
  return typeof raw === 'string' ? raw.trim() : '';
}

function isDebugEnabled(): boolean {
  const raw = import.meta.env?.VITE_GA4_DEBUG;
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'true';
}

function isLocalhostHost(win: AnalyticsWindow): boolean {
  const host = (win.location?.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function getAnalyticsWindow(): AnalyticsWindow | null {
  if (typeof window === 'undefined') return null;
  return window as AnalyticsWindow;
}

function sanitizeParams(params?: AnalyticsParams): AnalyticsParams {
  const clean: AnalyticsParams = {};
  if (!params) return clean;
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string' || typeof v === 'boolean') {
      clean[k] = v;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      clean[k] = v;
    }
  }
  return clean;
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
  try {
    if (document.querySelector?.(`script[src="${src}"]`)) return;
    const script = document.createElement('script');
    script.async = true;
    script.src = src;
    document.head?.appendChild(script);
  } catch (err) {
    logDevWarn('Failed to inject gtag.js', err);
  }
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
    const ric = (
      win as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }
    ).requestIdleCallback;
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

function getNativeAnalyticsClient(): Promise<NativeAnalyticsClient | null> {
  if (!nativeClientPromise) {
    nativeClientPromise = import('@capacitor-community/firebase-analytics')
      .then((mod) => (mod?.FirebaseAnalytics ?? null) as NativeAnalyticsClient | null)
      .catch((err) => {
        logDevWarn('Failed to load @capacitor-community/firebase-analytics', err);
        return null;
      });
  }
  return nativeClientPromise;
}

export function initAnalyticsSync(overrideMeasurementId?: string): boolean {
  try {
    if (isNativePlatformSafe()) {
      if (!nativeInitialized) {
        nativeInitialized = true;
        void getNativeAnalyticsClient().then((client) =>
          client?.setCollectionEnabled({ enabled: true }).catch((err) => {
            logDevWarn('setCollectionEnabled failed', err);
          })
        );
      }
      return true;
    }

    const measurementId = readMeasurementId(overrideMeasurementId);
    if (!measurementId) return false;
    const win = getAnalyticsWindow();
    if (!win) return false;

    if (overrideMeasurementId === undefined && isLocalhostHost(win) && !isDebugEnabled()) {
      return false;
    }

    if (initializedWebId === measurementId) return true;
    initializedWebId = measurementId;

    const gtag = ensureGtagShim(win);
    const analyticsGranted = readAnalyticsConsentFromStorage();
    gtag('consent', 'default', buildConsentModePayload(analyticsGranted));
    gtag('js', new Date());
    gtag('config', measurementId, {
      send_page_view: false,
      anonymize_ip: true
    });

    scheduleDeferredScriptLoad(win, measurementId);
    return true;
  } catch (err) {
    logDevWarn('initAnalytics failed', err);
    return false;
  }
}

export async function initAnalytics(overrideMeasurementId?: string): Promise<void> {
  try {
    if (isNativePlatformSafe()) {
      if (nativeInitialized) return;
      nativeInitialized = true;
      const client = await getNativeAnalyticsClient();
      if (client) {
        await client.setCollectionEnabled({ enabled: true });
      }
      return;
    }
    initAnalyticsSync(overrideMeasurementId);
  } catch (err) {
    logDevWarn('async initAnalytics failed', err);
  }
}

export function updateAnalyticsConsent(analyticsGranted: boolean): void {
  try {
    const granted = Boolean(analyticsGranted);
    if (isNativePlatformSafe()) {
      void getNativeAnalyticsClient().then((client) =>
        client?.setCollectionEnabled({ enabled: granted }).catch((err) => {
          logDevWarn('Native updateAnalyticsConsent failed', err);
        })
      );
      return;
    }

    const win = getAnalyticsWindow();
    if (!win) return;
    if (
      initializedWebId ||
      typeof win.gtag === 'function' ||
      Array.isArray(win.dataLayer) ||
      readMeasurementId()
    ) {
      const gtag = ensureGtagShim(win);
      gtag('consent', 'update', buildConsentModePayload(granted));
    }
  } catch (err) {
    logDevWarn('updateAnalyticsConsent failed', err);
  }
}

export function trackEventSync(
  name: AnalyticsEventName | string,
  params?: AnalyticsParams
): boolean {
  try {
    const attributionParams = getNormalizedAttributionParams();
    const cleanParams = sanitizeParams({ ...attributionParams, ...params });
    if (isNativePlatformSafe()) {
      void getNativeAnalyticsClient().then((client) =>
        client?.logEvent({ name, params: cleanParams }).catch((err) => {
          logDevWarn(`Native logEvent(${name}) failed`, err);
        })
      );
      return true;
    }

    const measurementId = initializedWebId ?? readMeasurementId();
    if (!measurementId) return false;
    const win = getAnalyticsWindow();
    if (!win) return false;

    if (!initializedWebId) {
      const ok = initAnalyticsSync(measurementId);
      if (!ok) return false;
    }

    const gtag = ensureGtagShim(win);
    if (Object.keys(cleanParams).length > 0) {
      gtag('event', name, cleanParams);
    } else {
      gtag('event', name);
    }
    return true;
  } catch (err) {
    logDevWarn(`trackEvent(${name}) failed`, err);
    return false;
  }
}

export function trackEvent(name: AnalyticsEventName, params?: AnalyticsParams): void {
  trackEventSync(name, params);
}

export function trackPageView(path: string, title?: string): void {
  try {
    const cleanPath = (path || '/').trim() || '/';
    const cleanTitle = (title ?? (typeof document !== 'undefined' ? document.title : '')).trim();
    if (isNativePlatformSafe()) {
      void getNativeAnalyticsClient().then(async (client) => {
        if (!client) return;
        try {
          await client.setScreenName({
            screenName: cleanPath,
            nameOverride: cleanTitle || undefined
          });
          await client.logEvent({
            name: 'page_view',
            params: {
              page_path: cleanPath,
              page_title: cleanTitle
            }
          });
        } catch (err) {
          logDevWarn('Native trackPageView failed', err);
        }
      });
      return;
    }

    trackEventSync('page_view', {
      page_path: cleanPath,
      page_title: cleanTitle
    });
  } catch (err) {
    logDevWarn('trackPageView failed', err);
  }
}

export function setAnalyticsUserProperty(name: string, value: string): void {
  try {
    if (!name || typeof value !== 'string') return;
    if (isNativePlatformSafe()) {
      void getNativeAnalyticsClient().then((client) =>
        client?.setUserProperty({ name, value }).catch((err) => {
          logDevWarn(`Native setUserProperty(${name}) failed`, err);
        })
      );
      return;
    }

    const measurementId = initializedWebId ?? readMeasurementId();
    if (!measurementId) return;
    const win = getAnalyticsWindow();
    if (!win) return;
    if (!initializedWebId && !initAnalyticsSync(measurementId)) return;
    const gtag = ensureGtagShim(win);
    gtag('set', 'user_properties', { [name]: value });
  } catch (err) {
    logDevWarn(`setAnalyticsUserProperty(${name}) failed`, err);
  }
}

export function resetAnalyticsForTests(): void {
  initializedWebId = null;
  nativeInitialized = false;
  scriptInjected = false;
  loadScheduled = false;
  nativeClientPromise = null;
  resetAttributionForTests();
}
