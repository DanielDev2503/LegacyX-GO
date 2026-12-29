import { describe, it, expect, beforeEach } from 'vitest';
import { render } from 'svelte/server';
import {
  resolveAppRoute,
  resolvePublicClubAcronym,
  resolvePublicInviteCode,
  resolvePublicProfileUsername
} from '../../src/routing/appRoutes.js';
import {
  buildPublicClubUrl,
  buildPublicInviteUrl,
  buildPublicProfileUrl,
  captureReferralFromLocation,
  clearPendingReferral,
  readPendingReferral
} from '../../src/routing/referralContext.js';
import { getLiveSocialLinks, type SocialLinkEntry } from '../../src/ui/config/socialLinks.js';
import SocialLinksSection from '../../src/ui/components/SocialLinksSection.svelte';
import PublicClubPage from '../../src/ui/screens/PublicClubPage.svelte';
import PublicProfilePage from '../../src/ui/screens/PublicProfilePage.svelte';
import PublicInvitePage from '../../src/ui/screens/PublicInvitePage.svelte';

describe('Public profile, club, and invite client routing, referrals, and rendering', () => {
  const memoryStorage = new Map<string, string>();

  beforeEach(() => {
    memoryStorage.clear();
    if (typeof globalThis.localStorage === 'undefined') {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => memoryStorage.get(k) ?? null,
          setItem: (k: string, v: string) => {
            memoryStorage.set(k, String(v));
          },
          removeItem: (k: string) => {
            memoryStorage.delete(k);
          },
          clear: () => {
            memoryStorage.clear();
          }
        }
      });
    }
    clearPendingReferral();
  });

  it('resolves /u/:username, /club/:acronym, and /invite/:code in resolveAppRoute', () => {
    expect(resolveAppRoute('/u/Kael_10')).toEqual({ view: 'publicProfile', redirectTo: null });
    expect(resolveAppRoute('/club/LXG')).toEqual({ view: 'publicClub', redirectTo: null });
    expect(resolveAppRoute('/invite/LXG-AB12CD34')).toEqual({
      view: 'publicInvite',
      redirectTo: null
    });

    expect(resolvePublicProfileUsername('/u/Kael_10')).toBe('Kael_10');
    expect(resolvePublicClubAcronym('/club/lxg')).toBe('LXG');
    expect(resolvePublicInviteCode('/invite/lxg-ab12cd34')).toBe('LXG-AB12CD34');
  });

  it('persists referral and invite context from public URLs and builds shareable URLs', () => {
    captureReferralFromLocation('/club/LXG', '?ref=Kael_10');
    expect(readPendingReferral()).toMatchObject({
      referrerUsername: 'Kael_10',
      clubAcronym: 'LXG',
      inviteCode: null,
      sourceType: 'club'
    });

    captureReferralFromLocation('/invite/LXG-AB12CD34', '?ref=NikoGK');
    expect(readPendingReferral()).toMatchObject({
      referrerUsername: 'NikoGK',
      inviteCode: 'LXG-AB12CD34',
      sourceType: 'invite'
    });

    captureReferralFromLocation('/u/Kael_10', '');
    expect(readPendingReferral()).toMatchObject({
      referrerUsername: 'Kael_10',
      sourceType: 'profile'
    });

    expect(buildPublicProfileUrl('Kael_10')).toContain('/u/Kael_10?ref=Kael_10');
    expect(buildPublicClubUrl('lxg', 'Kael_10')).toContain('/club/LXG?ref=Kael_10');
    expect(buildPublicInviteUrl('lxg-1234')).toContain('/invite/LXG-1234');
  });

  it('filters out url: null social cards by default', () => {
    const sample: SocialLinkEntry[] = [
      {
        id: 'discord',
        label: 'Discord',
        description: 'Live',
        cta: 'Join',
        badge: 'Activo',
        url: 'https://discord.gg/VBg4fqdY4N',
        accentColor: '#5865f2',
        iconKind: 'discord'
      },
      {
        id: 'upcoming',
        label: 'Unlaunched',
        description: 'Soon',
        cta: 'Próximamente',
        badge: 'Pronto',
        url: null,
        accentColor: '#e1306c',
        iconKind: 'instagram'
      }
    ];
    expect(getLiveSocialLinks(sample)).toHaveLength(1);
    expect(getLiveSocialLinks(sample)[0]?.id).toBe('discord');

    const rendered = render(SocialLinksSection);
    expect(rendered.body).not.toContain('is-upcoming');
    expect(rendered.body).not.toContain('aria-disabled="true"');
  });

  it('SSR renders PublicClubPage, PublicProfilePage, and PublicInvitePage without backdrop-filter blur', () => {
    const clubRender = render(PublicClubPage, { props: { acronym: 'LXG' } });
    expect(clubRender.body).toContain('LegacyX-GO');
    expect(clubRender.head).not.toContain('backdrop-filter');

    const profileRender = render(PublicProfilePage, { props: { username: 'Kael_10' } });
    expect(profileRender.body).toContain('Kael_10');
    expect(profileRender.head).not.toContain('backdrop-filter');

    const inviteRender = render(PublicInvitePage, { props: { code: 'LXG-AB12CD34' } });
    expect(inviteRender.body).toContain('LXG-AB12CD34');
    expect(inviteRender.head).not.toContain('backdrop-filter');
  });
});
