// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BOT_PRACTICE_SETUP,
  gameUI,
  type RoomInfo
} from '../../src/ui/state/gameUI.svelte.js';
import { clubStore } from '../../src/ui/state/ClubStore.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { gameApp } from '../../src/net/GameApp.js';
import Lobby from '../../src/ui/screens/Lobby.svelte';

function makeRoom(overrides: Partial<RoomInfo> & { id: string; name: string }): RoomInfo {
  return {
    playersCount: 2,
    maxPlayers: 8,
    ping: 40,
    countryCode: 'ES',
    roomType: 'casual',
    isPrivate: false,
    stadium: 'Mediano (3v3)',
    ...overrides
  };
}

describe('Quick Play, Post-Tutorial Bot Practice & Country Code Room Search', () => {
  beforeEach(() => {
    vi.spyOn(clubStore, 'loadClubState').mockResolvedValue(undefined);
    gameUI.resetRoomSession();
    gameUI.currentScreen = 'LOBBY';
    gameUI.activeLobbyTab = 'play';
    gameUI.rooms = [];
    gameUI.roomFilterQuery = '';
    gameUI.filterLockedOnly = false;
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.username = 'QuickPlayTester';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('matches rooms by countryCode case-insensitively in gameUI.filteredRooms', () => {
    gameUI.rooms = [
      makeRoom({ id: 'R-100', name: 'Bogota Arena', countryCode: 'CO' }),
      makeRoom({ id: 'R-200', name: 'Sao Paulo Cup', countryCode: 'BR' }),
      makeRoom({ id: 'R-300', name: 'Neutral Arena', countryCode: undefined })
    ];

    gameUI.roomFilterQuery = 'co';
    expect(gameUI.filteredRooms.map((r) => r.id)).toEqual(['R-100']);

    gameUI.roomFilterQuery = 'BR';
    expect(gameUI.filteredRooms.map((r) => r.id)).toEqual(['R-200']);

    gameUI.roomFilterQuery = '  br ';
    expect(gameUI.filteredRooms.map((r) => r.id)).toEqual(['R-200']);

    gameUI.roomFilterQuery = 'R-300';
    expect(gameUI.filteredRooms.map((r) => r.id)).toEqual(['R-300']);
  });

  it('Quick Play joins an open public room from gameUI.rooms even when search query hides all visible rooms', async () => {
    const openRoom = makeRoom({
      id: 'R-BOT-247',
      name: 'LegacyX Arena 24/7 [Bots + Humanos]',
      countryCode: 'CO',
      playersCount: 1,
      maxPlayers: 10,
      ping: 35
    });
    gameUI.rooms = [openRoom];
    gameUI.roomFilterQuery = 'zzz-non-matching-filter';
    expect(gameUI.filteredRooms).toHaveLength(0);

    const joinSpy = vi.spyOn(gameApp, 'joinRoom').mockResolvedValue(true);
    const practiceSpy = vi.spyOn(gameUI, 'enterPracticeMode');

    const { container, unmount } = render(Lobby);
    const quickPlayBtn = container.querySelector('header .quick-play-btn') as HTMLButtonElement;
    expect(quickPlayBtn).toBeTruthy();

    await fireEvent.click(quickPlayBtn);

    expect(joinSpy).toHaveBeenCalledTimes(1);
    expect(joinSpy).toHaveBeenCalledWith(openRoom.id, undefined);
    expect(practiceSpy).not.toHaveBeenCalled();
    unmount();
  });

  it('Quick Play launches a 3v3 medium-difficulty bot practice match when no open public rooms exist', async () => {
    gameUI.rooms = [
      makeRoom({ id: 'R-PRIV', name: 'Private Scrim', isPrivate: true }),
      makeRoom({ id: 'R-FULL', name: 'Full Room', playersCount: 8, maxPlayers: 8 })
    ];

    const practiceSpy = vi.spyOn(gameUI, 'enterPracticeMode');

    const { container, unmount } = render(Lobby);
    const quickPlayBtn = container.querySelector('header .quick-play-btn') as HTMLButtonElement;
    expect(quickPlayBtn).toBeTruthy();

    await fireEvent.click(quickPlayBtn);

    expect(practiceSpy).toHaveBeenCalledWith(DEFAULT_BOT_PRACTICE_SETUP);
    expect(gameUI.isPracticeMode).toBe(true);
    expect(gameUI.practiceSetup?.format).toBe('3v3');
    expect(gameUI.practiceSetup?.botDifficulty).toBe('medium');
    expect(gameUI.rosterPlayers.length).toBe(6);
    expect(gameUI.rosterPlayers.filter((p) => p.isBot).length).toBe(5);
    unmount();
  });

  it('DEFAULT_BOT_PRACTICE_SETUP spawns 3v3 medium AI bots instead of zero-bot solo mode', () => {
    gameUI.enterPracticeMode(DEFAULT_BOT_PRACTICE_SETUP);
    expect(gameUI.isPracticeMode).toBe(true);
    expect(gameUI.practiceSetup).toEqual({
      stadiumId: 'mediano',
      scoreLimit: 3,
      timeLimitMinutes: 3,
      format: '3v3',
      botDifficulty: 'medium'
    });
    expect(gameUI.rosterPlayers.filter((p) => p.isBot)).toHaveLength(5);
  });
});
