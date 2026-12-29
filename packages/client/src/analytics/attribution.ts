import {
  ATTRIBUTION_QUERY_KEYS,
  hasAttributionData,
  sanitizeAttributionValue,
  sanitizeClientAttribution,
  sanitizeLandingPath,
  sanitizeProfileAttribution,
  sanitizeReferrerHost,
  type ClientAttribution,
  type ProfileAttribution
} from '@legacyx/core';

export const COOKIE_PREFS_STORAGE_KEY = 'legacyx_cookie_prefs_v1';
export const SESSION_ATTRIBUTION_STORAGE_KEY = 'legacyx_attribution_session_v1';
export const FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY = 'legacyx_attribution_first_touch_v1';

export interface ConsentModePayload {
  analytics_storage: 'granted' | 'denied';
  ad_storage: 'denied';
  ad_user_data: 'denied';
  ad_personalization: 'denied';
}

let sessionAttributionCache: ClientAttribution | null = null;
let firstTouchAttributionCache: ClientAttribution | null = null;

function safeLocalStorage(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

function safeSessionStorage(): Storage | null {
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage;
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

export function buildConsentModePayload(analyticsGranted: boolean): ConsentModePayload {
  return {
    analytics_storage: analyticsGranted ? 'granted' : 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied'
  };
}

export function readAnalyticsConsentFromStorage(): boolean {
  const storage = safeLocalStorage();
  if (!storage) return false;
  try {
    const raw = storage.getItem(COOKIE_PREFS_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { analytics?: unknown } | null;
    return parsed?.analytics === true;
  } catch {
    return false;
  }
}

function readAttributionFromStorage(
  storage: Storage | null,
  key: string
): ClientAttribution | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const clean = sanitizeClientAttribution(parsed);
    return hasAttributionData(clean) ? clean : null;
  } catch {
    return null;
  }
}

function writeAttributionToStorage(
  storage: Storage | null,
  key: string,
  attr: ClientAttribution
): void {
  if (!storage || !hasAttributionData(attr)) return;
  try {
    storage.setItem(key, JSON.stringify(attr));
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

function hasCampaignOrInviteTags(attr: ClientAttribution): boolean {
  return Boolean(
    attr.utm_source ||
    attr.utm_medium ||
    attr.utm_campaign ||
    attr.utm_term ||
    attr.utm_content ||
    attr.ref ||
    attr.invite_source
  );
}

export function captureAttributionFromLocation(winOverride?: {
  location?: { pathname?: string; search?: string; hash?: string; hostname?: string };
  document?: { referrer?: string };
}): ClientAttribution {
  const loc =
    winOverride?.location ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (!loc) return getSessionAttribution();

  const pathname = typeof loc.pathname === 'string' ? loc.pathname : '';
  const search = typeof loc.search === 'string' ? loc.search : '';
  const hash = typeof loc.hash === 'string' ? loc.hash : '';
  const currentHost = (typeof loc.hostname === 'string' ? loc.hostname : '').toLowerCase();

  const raw: Record<string, unknown> = {};
  let hasRoomInvite = false;
  if (search) {
    try {
      const params = new URLSearchParams(search);
      for (const key of ATTRIBUTION_QUERY_KEYS) {
        const val = params.get(key);
        if (val) raw[key] = val;
      }
      if (params.get('room')) hasRoomInvite = true;
    } catch {
      // Ignore malformed query string
    }
  }
  if (!hasRoomInvite && hash && (/(?:^#|&)room=/i.test(hash) || /^#\/?room\//i.test(hash))) {
    hasRoomInvite = true;
  }

  if (raw.ref) {
    raw.invite_source = raw.ref;
  } else if (hasRoomInvite) {
    raw.invite_source = 'room_invite';
  }

  const rawReferrer =
    winOverride?.document?.referrer ??
    (typeof document !== 'undefined' && typeof document.referrer === 'string'
      ? document.referrer
      : '');
  if (rawReferrer) {
    const refHost = sanitizeReferrerHost(rawReferrer);
    if (refHost && (!currentHost || refHost !== currentHost)) {
      raw.referrer_host = refHost;
    }
  }

  if (pathname) {
    const landingPath = sanitizeLandingPath(pathname);
    if (landingPath) raw.landing_path = landingPath;
  }

  const captured = sanitizeClientAttribution(raw);

  const sStorage = safeSessionStorage();
  const existingSession =
    sessionAttributionCache ??
    readAttributionFromStorage(sStorage, SESSION_ATTRIBUTION_STORAGE_KEY);

  let nextSession: ClientAttribution;
  if (!existingSession) {
    nextSession = captured;
  } else if (hasCampaignOrInviteTags(captured)) {
    nextSession = sanitizeClientAttribution({
      ...existingSession,
      ...captured,
      landing_path: existingSession.landing_path ?? captured.landing_path,
      referrer_host: existingSession.referrer_host ?? captured.referrer_host
    });
  } else {
    nextSession = existingSession;
  }

  if (hasAttributionData(nextSession)) {
    sessionAttributionCache = nextSession;
    writeAttributionToStorage(sStorage, SESSION_ATTRIBUTION_STORAGE_KEY, nextSession);
  }

  const lStorage = safeLocalStorage();
  const existingFirstTouch =
    firstTouchAttributionCache ??
    readAttributionFromStorage(lStorage, FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY);
  if (!existingFirstTouch && hasAttributionData(captured)) {
    firstTouchAttributionCache = captured;
    writeAttributionToStorage(lStorage, FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY, captured);
  } else if (existingFirstTouch) {
    firstTouchAttributionCache = existingFirstTouch;
  }

  return sessionAttributionCache ?? {};
}

export function getSessionAttribution(): ClientAttribution {
  if (sessionAttributionCache && hasAttributionData(sessionAttributionCache)) {
    return { ...sessionAttributionCache };
  }
  const fromStorage = readAttributionFromStorage(
    safeSessionStorage(),
    SESSION_ATTRIBUTION_STORAGE_KEY
  );
  if (fromStorage) {
    sessionAttributionCache = fromStorage;
    return { ...fromStorage };
  }
  return {};
}

export function getFirstTouchAttribution(): ClientAttribution {
  if (firstTouchAttributionCache && hasAttributionData(firstTouchAttributionCache)) {
    return { ...firstTouchAttributionCache };
  }
  const fromStorage = readAttributionFromStorage(
    safeLocalStorage(),
    FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY
  );
  if (fromStorage) {
    firstTouchAttributionCache = fromStorage;
    return { ...fromStorage };
  }
  return {};
}

export function getFirstTouchProfileAttribution(): ProfileAttribution {
  const firstTouch = getFirstTouchAttribution();
  if (hasAttributionData(firstTouch)) {
    return sanitizeProfileAttribution(firstTouch);
  }
  return sanitizeProfileAttribution(getSessionAttribution());
}

export function getNormalizedAttributionParams(): Record<string, string> {
  const session = getSessionAttribution();
  const source = hasAttributionData(session) ? session : getFirstTouchAttribution();
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === 'string' && value.length > 0) {
      out[key] = value;
    }
  }
  return out;
}

export function appendAttributionParamsToHref(href: string, currentSearch?: string): string {
  try {
    const base =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://legacyxgo.local';
    const targetUrl = new URL(href, base);
    const searchStr =
      currentSearch ?? (typeof window !== 'undefined' ? window.location?.search || '' : '');
    const currentParams = searchStr ? new URLSearchParams(searchStr) : null;
    const session = getSessionAttribution();

    for (const key of ATTRIBUTION_QUERY_KEYS) {
      if (targetUrl.searchParams.has(key)) continue;
      const fromCurrent = currentParams
        ? sanitizeAttributionValue(currentParams.get(key))
        : undefined;
      const fromSession = sanitizeAttributionValue(session[key]);
      const value = fromCurrent ?? fromSession;
      if (value) targetUrl.searchParams.set(key, value);
    }

    return `${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`;
  } catch {
    return href;
  }
}

export function resetAttributionForTests(): void {
  sessionAttributionCache = null;
  firstTouchAttributionCache = null;
}
