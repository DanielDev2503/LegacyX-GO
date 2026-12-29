// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveApiUrl } from '../../src/net/apiBase.js';
import { resolveAppRoute, hasPlayDeepLinkParams } from '../../src/routing/appRoutes.js';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import IntroVideoOverlay from '../../src/ui/components/IntroVideoOverlay.svelte';
import Gatekeeper from '../../src/ui/screens/Gatekeeper.svelte';
import TeamSelectModal from '../../src/ui/modals/TeamSelectModal.svelte';
import PostMatchCarousel from '../../src/ui/hud/PostMatchCarousel.svelte';

describe('Mobile & Android 6-goal regression suite', () => {
  beforeEach(() => {
    gameUI.currentScreen = 'IN_GAME';
    gameUI.isHost = true;
    gameUI.isAdmin = true;
    gameUI.matchPhase = 0;
    gameUI.hasCompletedMatch = true;
    gameUI.activeSlide = 'STATS';
    gameUI.activeModal = 'STATS';
    gameUI.showPostMatchCarousel = true;
    gameUI.setViewportEnvironment(844, 390, true, false, true, true);
    userProfile.gatekeeperTab = 'register';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
  });

  it('Goal 1: IntroVideoOverlay renders skip overlay and invokes onFinish when tapped/clicked', async () => {
    const onFinish = vi.fn();
    const { container } = render(IntroVideoOverlay, {
      props: {
        onFinish
      }
    });
    const overlay = container.firstElementChild as HTMLElement | null;
    expect(overlay).not.toBeNull();
    await fireEvent.click(overlay!);
    expect(onFinish).toHaveBeenCalled();
  });

  it('Goal 2: Native Google OAuth routes through /play?native_oauth=start deep link', () => {
    expect(hasPlayDeepLinkParams('?native_oauth=start', '')).toBe(true);
    expect(resolveAppRoute('/', '?native_oauth=start', '', false)).toEqual({
      view: 'play',
      redirectTo: '/play?native_oauth=start'
    });
  });

  it('Goal 3: Gatekeeper renders registration fields cleanly on compact mobile viewports', () => {
    const { container } = render(Gatekeeper);
    expect(container.querySelector('.reg-fields-2col')).not.toBeNull();
    expect(container.textContent).toContain('Política de Privacidad');
  });

  it('Goal 5: resolveApiUrl maps native localhost to https://www.legacyxgo.com and preserves external URLs', () => {
    expect(resolveApiUrl('/api/clubs')).toBe('/api/clubs');

    vi.stubGlobal('window', {
      location: { protocol: 'https:', hostname: 'localhost', port: '' }
    });
    expect(resolveApiUrl('/api/clubs')).toBe('https://www.legacyxgo.com/api/clubs');
    expect(resolveApiUrl('/api/social/state')).toBe('https://www.legacyxgo.com/api/social/state');
    expect(resolveApiUrl('https://other.example/x')).toBe('https://other.example/x');
  });

  it('Goal 6: Mobile Stats in TeamSelectModal and PostMatchCarousel render interactive team tabs', async () => {
    const redPlayer = {
      nickname: 'RojoUno',
      goals: 2,
      assists: 1,
      saves: 0,
      passes: 4,
      shots: 3,
      points: 250
    };
    const bluePlayer = {
      nickname: 'AzulUno',
      goals: 1,
      assists: 0,
      saves: 2,
      passes: 3,
      shots: 2,
      points: 180
    };
    gameUI.redTeamStats = [redPlayer];
    gameUI.blueTeamStats = [bluePlayer];
    gameUI.lastMatchStats = {
      redScore: 2,
      blueScore: 1,
      matchDuration: 120,
      winner: 'red',
      winnerTeamName: 'RED',
      redTeamName: 'RED',
      blueTeamName: 'BLUE',
      redAcronym: 'RED',
      blueAcronym: 'BLU',
      mvpPlayerId: null,
      mvpName: 'RojoUno',
      mvpScore: 250,
      players: [redPlayer, bluePlayer]
    };

    const teamSelectView = render(TeamSelectModal);
    const tsTabs = teamSelectView.container.querySelector('.stats-mobile-team-tabs');
    expect(tsTabs).not.toBeNull();
    const tsTabButtons = tsTabs!.querySelectorAll('button');
    expect(tsTabButtons.length).toBeGreaterThanOrEqual(2);
    await fireEvent.click(tsTabButtons[1]!);
    expect(teamSelectView.container.querySelectorAll('.is-mobile-hidden').length).toBeGreaterThan(
      0
    );
    teamSelectView.unmount();

    const carouselView = render(PostMatchCarousel);
    const pmTabs = carouselView.container.querySelector('.stats-mobile-team-tabs');
    expect(pmTabs).not.toBeNull();
    const pmTabButtons = pmTabs!.querySelectorAll('button');
    expect(pmTabButtons.length).toBeGreaterThanOrEqual(2);
    await fireEvent.click(pmTabButtons[1]!);
    expect(carouselView.container.querySelectorAll('.is-mobile-hidden').length).toBeGreaterThan(0);
    carouselView.unmount();
  });
});
