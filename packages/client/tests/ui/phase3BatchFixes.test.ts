// @vitest-environment happy-dom
import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sharedSignaling } from '../../src/net/SignalingClient.js';
import { musicPlayer } from '../../src/audio/MusicPlayer.svelte.js';
import { soundFX } from '../../src/audio/SoundFX.js';
import {
  buildReplayPlayerInfos,
  normalizeReplayMinimapSize
} from '../../src/recorder/ReplayHudCompositor.js';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import RoomCreator from '../../src/ui/screens/RoomCreator.svelte';
import ShopView from '../../src/ui/components/ShopView.svelte';
import LobbyRankingView from '../../src/ui/components/LobbyRankingView.svelte';
import LobbyReplaysView from '../../src/ui/components/LobbyReplaysView.svelte';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import UnifiedChat from '../../src/ui/components/UnifiedChat.svelte';
import ChatBox from '../../src/ui/hud/ChatBox.svelte';
import TutorialModal from '../../src/ui/modals/TutorialModal.svelte';

describe('Phase 3 Batch Fixes Verification', () => {
  beforeEach(() => {
    chatStore.resetForTests();
    userProfile.id = 'user-alpha';
    userProfile.username = 'AlphaPlayer';
    userProfile.isGuest = false;
    userProfile.isAuthenticated = true;
    userProfile.isVerified = true;
    userProfile.level = 6;
    vi.spyOn(sharedSignaling, 'ensureConnected').mockResolvedValue(true as any);
    vi.spyOn(sharedSignaling, 'send').mockImplementation(() => true as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    gameUI.settings.musicInMatch = true;
    gameUI.settings.masterVolume = 1;
    gameUI.settings.musicVolume = 0.6;
  });

  it('supports canal_1/canal_2/canal_3 switching and resets DM state on account switch', () => {
    chatStore.syncSessionOwner('user-alpha');
    chatStore.setGlobalRegion('canal_2');
    expect(chatStore.globalRegion).toBe('canal_2');
    chatStore.setGlobalRegion('canal_3');
    expect(chatStore.globalRegion).toBe('canal_3');

    // Seed DM message owned by user-alpha
    chatStore.dmThreadsByUserId = {
      'user-beta': [
        {
          id: 'm1',
          senderId: 'user-alpha',
          senderUsername: 'AlphaPlayer',
          receiverId: 'user-beta',
          content: 'secreto A-B',
          createdAt: Date.now()
        }
      ]
    };
    chatStore.activeDmPeerId = 'user-beta';
    expect(chatStore.dmThreadsByUserId['user-beta']).toHaveLength(1);

    // Switch account to user-gamma -> previous DMs must not leak
    userProfile.id = 'user-gamma';
    chatStore.syncSessionOwner('user-gamma');
    expect(chatStore.dmContacts).toEqual([]);
    expect(chatStore.dmThreadsByUserId).toEqual({});
    expect(chatStore.activeDmPeerId).toBeNull();
  });

  it('halves MusicPlayer target volume during active matches and switches context safely', async () => {
    gameUI.settings.masterVolume = 0.8;
    gameUI.settings.musicVolume = 0.5;
    gameUI.settings.musicInMatch = true;

    const lobbyVol = musicPlayer.computeTargetVolume(false);
    const matchVol = musicPlayer.computeTargetVolume(true);

    expect(lobbyVol).toBeCloseTo(0.4, 3);
    expect(matchVol).toBeCloseTo(0.2, 3);
    expect(matchVol).toBeCloseTo(lobbyVol * 0.5, 3);

    musicPlayer.lobbyTracks = [
      { name: 'Lobby Track', title: 'Lobby Track', url: '/music/lobby.mp3' }
    ];
    musicPlayer.matchTracks = [
      { name: 'Match Track', title: 'Match Track', url: '/music/match.mp3' }
    ];
    await expect(musicPlayer.setPlaybackContext('match')).resolves.toBeUndefined();
    await expect(musicPlayer.setPlaybackContext('lobby')).resolves.toBeUndefined();
  });

  it('handles SoundFX.setTurboActive and playDashWhoosh cleanly in headless test env', () => {
    expect(() => soundFX.setTurboActive(true, 'turbo_lightning')).not.toThrow();
    expect(() => soundFX.setTurboActive(false)).not.toThrow();
    expect(() => soundFX.playDashWhoosh()).not.toThrow();
  });

  it('maps string minimap sizes safely and copies VFX loadout in buildReplayPlayerInfos', () => {
    expect(normalizeReplayMinimapSize('small', 190)).toBeLessThan(
      normalizeReplayMinimapSize('medium', 190)
    );
    expect(normalizeReplayMinimapSize('medium', 190)).toBeLessThan(
      normalizeReplayMinimapSize('large', 190)
    );

    const infos = buildReplayPlayerInfos({
      magic: 'LXR1',
      version: 1,
      createdAt: '2026-01-01T00:00:00Z',
      roomName: 'Test Replay',
      stadiumId: 'classic_2v2',
      durationSeconds: 60,
      redScore: 1,
      blueScore: 0,
      redKit: {},
      blueKit: {},
      players: [
        {
          id: 7,
          nickname: 'Striker',
          team: 'red',
          avatar: 'ST',
          turboSkinId: 'turbo_solar_fire',
          magnusSkinId: 'magnus_helix',
          goalExplosionId: 'explosion_supernova',
          position: 'ST'
        }
      ],
      frames: [],
      goals: []
    });

    const p7 = infos.get(7);
    expect(p7).toBeDefined();
    expect(p7?.turboSkinId).toBe('turbo_solar_fire');
    expect(p7?.magnusSkinId).toBe('magnus_helix');
    expect(p7?.position).toBe('ST');
  });

  it('mounts modified Svelte 5 components cleanly in happy-dom', () => {
    const components: Array<{ Component: any; props?: Record<string, any> }> = [
      { Component: RoomCreator },
      { Component: ShopView },
      { Component: LobbyRankingView },
      { Component: LobbyReplaysView },
      { Component: InGameHUD },
      { Component: UnifiedChat },
      { Component: ChatBox },
      { Component: TutorialModal, props: { isOpen: true, onClose: () => {} } }
    ];

    for (const { Component, props } of components) {
      const view = render(Component, props ? { props } : undefined);
      expect(view.container.firstElementChild).not.toBeNull();
      view.unmount();
    }
  });
});
