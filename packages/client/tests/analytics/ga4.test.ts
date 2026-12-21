import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  initAnalytics,
  trackAnalyticsEvent,
  resetAnalyticsForTests
} from '../../src/analytics/ga4.js';
import { SOCIAL_LINKS } from '../../src/ui/config/socialLinks.js';

describe('GA4 deferred analytics & official social links', () => {
  beforeEach(() => {
    resetAnalyticsForTests();
    vi.restoreAllMocks();
  });

  it('no-ops cleanly when no measurement ID is configured', () => {
    expect(initAnalytics('')).toBe(false);
    expect(trackAnalyticsEvent('landing_view')).toBe(false);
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

    expect(initAnalytics('G-TEST123456')).toBe(true);
    // Deferred — no script injected synchronously before idle/interaction
    expect(appended).toHaveLength(0);

    expect(trackAnalyticsEvent('gatekeeper_pass', { auth_mode: 'guest' })).toBe(true);
    expect(trackAnalyticsEvent('match_started', { room_type: 'casual' })).toBe(true);
    expect(trackAnalyticsEvent('match_completed', { room_type: 'casual' })).toBe(true);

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

    vi.unstubAllGlobals();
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
