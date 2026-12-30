import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  COOKIE_PREFS_STORAGE_KEY,
  FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY,
  SESSION_ATTRIBUTION_STORAGE_KEY,
  appendAttributionParamsToHref,
  captureAttributionFromLocation,
  getFirstTouchAttribution,
  getFirstTouchProfileAttribution,
  getSessionAttribution,
  initAnalyticsSync,
  readAnalyticsConsentFromStorage,
  resetAnalyticsForTests,
  trackEventSync,
  updateAnalyticsConsent
} from '../../src/analytics/analytics.js';
import { SOCIAL_LINKS } from '../../src/ui/config/socialLinks.js';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    }
  };
}

describe('GA4 deferred analytics, Consent Mode v2, UTM attribution & official social links', () => {
  beforeEach(() => {
    resetAnalyticsForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('no-ops cleanly when no measurement ID is configured', () => {
    expect(initAnalyticsSync('')).toBe(false);
    expect(trackEventSync('landing_view')).toBe(false);
  });

  it('buffers config and funnel events in dataLayer and defers gtag.js loading', () => {
    const dataLayer: unknown[] = [];
    const listeners = new Map<string, () => void>();
    const fakeWindow: Record<string, unknown> = {
      dataLayer,
      addEventListener: vi.fn((ev: string, fn: () => void) => {
        listeners.set(ev, fn);
      }),
      removeEventListener: vi.fn((ev: string) => {
        listeners.delete(ev);
      })
    };
    const appended: Array<{ src: string; async: boolean }> = [];
    const fakeDoc = {
      readyState: 'complete',
      querySelector: vi.fn(() => null),
      createElement: vi.fn(() => ({ src: '', async: false })),
      head: {
        appendChild: vi.fn((el: { src: string; async: boolean }) => {
          appended.push(el);
        })
      }
    };

    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDoc);

    expect(initAnalyticsSync('G-TEST123456')).toBe(true);
    // Deferred — no script injected synchronously before idle/interaction
    expect(appended).toHaveLength(0);

    expect(trackEventSync('gatekeeper_pass', { auth_mode: 'guest' })).toBe(true);
    expect(trackEventSync('match_started', { room_type: 'casual' })).toBe(true);
    expect(trackEventSync('match_completed', { room_type: 'casual' })).toBe(true);

    // Events buffered in dataLayer
    expect(dataLayer.length).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(dataLayer)).toContain('gatekeeper_pass');
    expect(JSON.stringify(dataLayer)).toContain('match_started');
    expect(JSON.stringify(dataLayer)).toContain('match_completed');

    // First user interaction triggers deferred script load
    listeners.get('pointerdown')?.();
    expect(appended).toHaveLength(1);
    expect(appended[0]!.async).toBe(true);
    expect(appended[0]!.src).toBe('https://www.googletagmanager.com/gtag/js?id=G-TEST123456');
  });

  it('sets Google Consent Mode v2 default to denied before gtag config and updates immediately on consent toggle', () => {
    const dataLayer: unknown[] = [];
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();

    vi.stubGlobal('localStorage', ls);
    vi.stubGlobal('sessionStorage', ss);
    vi.stubGlobal('window', {
      location: { hostname: 'www.legacyxgo.com', pathname: '/play', search: '', hash: '' },
      dataLayer,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal('document', {
      readyState: 'complete',
      referrer: '',
      querySelector: vi.fn(() => null),
      createElement: vi.fn(() => ({ src: '', async: false })),
      head: { appendChild: vi.fn() }
    });

    // Absent legacyx_cookie_prefs_v1 => denied
    expect(readAnalyticsConsentFromStorage()).toBe(false);
    expect(initAnalyticsSync('G-CONSENT01')).toBe(true);

    const consentDefaultIdx = dataLayer.findIndex(
      (entry) => Array.isArray(entry) && entry[0] === 'consent' && entry[1] === 'default'
    );
    const configIdx = dataLayer.findIndex(
      (entry) => Array.isArray(entry) && entry[0] === 'config' && entry[1] === 'G-CONSENT01'
    );
    expect(consentDefaultIdx).toBeGreaterThanOrEqual(0);
    expect(configIdx).toBeGreaterThan(consentDefaultIdx);
    expect((dataLayer[consentDefaultIdx] as unknown[])[2]).toEqual({
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });

    // Saving analytics: false keeps analytics_storage denied
    ls.setItem(COOKIE_PREFS_STORAGE_KEY, JSON.stringify({ essential: true, analytics: false }));
    updateAnalyticsConsent(false);
    // Saving analytics: true emits immediate consent update with granted
    ls.setItem(COOKIE_PREFS_STORAGE_KEY, JSON.stringify({ essential: true, analytics: true }));
    updateAnalyticsConsent(true);

    const consentUpdates = dataLayer.filter(
      (entry) => Array.isArray(entry) && entry[0] === 'consent' && entry[1] === 'update'
    );
    expect(consentUpdates).toHaveLength(2);
    expect((consentUpdates[0] as unknown[])[2]).toMatchObject({ analytics_storage: 'denied' });
    expect((consentUpdates[1] as unknown[])[2]).toMatchObject({ analytics_storage: 'granted' });
  });

  it('starts with analytics_storage granted when legacyx_cookie_prefs_v1 has analytics: true', () => {
    const dataLayer: unknown[] = [];
    const ls = createMemoryStorage();
    ls.setItem(COOKIE_PREFS_STORAGE_KEY, JSON.stringify({ essential: true, analytics: true }));

    vi.stubGlobal('localStorage', ls);
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    vi.stubGlobal('window', {
      location: { hostname: 'www.legacyxgo.com', pathname: '/play', search: '', hash: '' },
      dataLayer,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal('document', {
      readyState: 'complete',
      referrer: '',
      querySelector: vi.fn(() => null),
      createElement: vi.fn(() => ({ src: '', async: false })),
      head: { appendChild: vi.fn() }
    });

    expect(readAnalyticsConsentFromStorage()).toBe(true);
    expect(initAnalyticsSync('G-CONSENT02')).toBe(true);

    const consentDefault = dataLayer.find(
      (entry) => Array.isArray(entry) && entry[0] === 'consent' && entry[1] === 'default'
    ) as unknown[];
    expect(consentDefault).toBeDefined();
    expect(consentDefault[2]).toMatchObject({ analytics_storage: 'granted' });
  });

  it('captures UTMs, ref, referrer_host, and landing_path, keeps first-touch write-once, preserves query params on /play, and attaches attribution to funnel events', () => {
    const dataLayer: unknown[] = [];
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();

    vi.stubGlobal('localStorage', ls);
    vi.stubGlobal('sessionStorage', ss);
    vi.stubGlobal('window', {
      location: {
        origin: 'https://www.legacyxgo.com',
        hostname: 'www.legacyxgo.com',
        pathname: '/',
        search:
          '?utm_source=discord&utm_medium=community&utm_campaign=launch&utm_term=soccer&utm_content=hero&ref=mod_invite&access_token=secret123',
        hash: '#access_token=should_never_store'
      },
      dataLayer,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal('document', {
      readyState: 'complete',
      referrer: 'https://discord.com/channels/123/456',
      querySelector: vi.fn(() => null),
      createElement: vi.fn(() => ({ src: '', async: false })),
      head: { appendChild: vi.fn() }
    });

    const captured = captureAttributionFromLocation();
    expect(captured).toEqual({
      utm_source: 'discord',
      utm_medium: 'community',
      utm_campaign: 'launch',
      utm_term: 'soccer',
      utm_content: 'hero',
      ref: 'mod_invite',
      invite_source: 'mod_invite',
      referrer_host: 'discord.com',
      landing_path: '/'
    });

    // Stored in both sessionStorage and write-once localStorage without tokens
    expect(ss.getItem(SESSION_ATTRIBUTION_STORAGE_KEY)).not.toContain('secret123');
    expect(ls.getItem(FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY)).not.toContain('secret123');

    // Navigating from /?utm_source=discord... to static /play preserves allowlisted UTM/ref params
    const playHref = appendAttributionParamsToHref('/play');
    expect(playHref).toContain('/play?');
    expect(playHref).toContain('utm_source=discord');
    expect(playHref).toContain('utm_campaign=launch');
    expect(playHref).toContain('ref=mod_invite');
    expect(playHref).not.toContain('access_token');

    // Subsequent campaign visit updates session attribution but never overwrites write-once first-touch
    captureAttributionFromLocation({
      location: {
        hostname: 'www.legacyxgo.com',
        pathname: '/play',
        search: '?utm_source=tiktok&utm_campaign=later&room=ROOM42',
        hash: ''
      },
      document: { referrer: 'https://www.tiktok.com/@legacyxgo' }
    });
    expect(getSessionAttribution().utm_source).toBe('tiktok');
    expect(getFirstTouchAttribution().utm_source).toBe('discord');
    expect(getFirstTouchProfileAttribution()).toEqual({
      utm_source: 'discord',
      utm_medium: 'community',
      utm_campaign: 'launch',
      referrer_host: 'discord.com',
      landing_path: '/',
      invite_source: 'mod_invite'
    });

    // Events automatically include normalized attribution fields
    expect(initAnalyticsSync('G-ATTR00001')).toBe(true);
    trackEventSync('play_click', { source: 'landing_hero' });
    trackEventSync('sign_up_started', { method: 'email' });
    trackEventSync('sign_up', { method: 'email' });
    trackEventSync('login', { method: 'email' });
    trackEventSync('guest_enter', { auth_mode: 'guest' });
    trackEventSync('match_started', { room_type: 'casual' });

    const signUpEntry = dataLayer.find(
      (entry) => Array.isArray(entry) && entry[0] === 'event' && entry[1] === 'sign_up'
    ) as unknown[];
    expect(signUpEntry).toBeDefined();
    expect(signUpEntry[2]).toMatchObject({
      method: 'email',
      utm_source: 'tiktok',
      utm_campaign: 'later',
      landing_path: '/',
      referrer_host: 'discord.com'
    });
  });

  it('has Discord, Instagram and TikTok active in SOCIAL_LINKS', () => {
    const discord = SOCIAL_LINKS.find((s) => s.id === 'discord');
    const ig = SOCIAL_LINKS.find((s) => s.id === 'instagram');
    const tk = SOCIAL_LINKS.find((s) => s.id === 'tiktok');

    expect(discord?.url).toBe('https://discord.gg/VBg4fqdY4N');
    expect(discord?.badge).toBe('Activo');
    expect(ig?.url).toBe('https://www.instagram.com/legacyxgo/');
    expect(ig?.badge).toBe('Activo');
    expect(ig?.cta).toBe('Seguir en Instagram');
    expect(tk?.url).toBe('https://www.tiktok.com/@legacyxgo');
    expect(tk?.badge).toBe('Activo');
    expect(tk?.cta).toBe('Seguir en TikTok');
  });
});
