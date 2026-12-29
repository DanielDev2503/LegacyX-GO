// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/svelte';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DEFAULT_SETTINGS, gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { SoundFX } from '../../src/audio/SoundFX.js';
import {
  DiscRenderer,
  activePitchEmotes,
  clearPitchEmotes
} from '../../src/renderer/DiscRenderer.js';
import RoomCreator from '../../src/ui/screens/RoomCreator.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import SettingsModal from '../../src/ui/modals/SettingsModal.svelte';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import ReplayViewerModal from '../../src/ui/modals/ReplayViewerModal.svelte';

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    }
  };
}

describe('Wave-4 UI & Client Features', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', makeMemoryStorage());
    clearPitchEmotes();
    gameUI.onPlayerEmote = null;
    gameUI.resetRoomSession();
    gameUI.saveSettings({
      ...DEFAULT_SETTINGS,
      localKit: { ...DEFAULT_SETTINGS.localKit },
      visitorKit: { ...DEFAULT_SETTINGS.visitorKit },
      emoteTriggers: [...DEFAULT_SETTINGS.emoteTriggers]
    });
  });

  afterEach(() => {
    clearPitchEmotes();
    gameUI.onPlayerEmote = null;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('defaults all sound volumes to 1.0 (100%) across DEFAULT_SETTINGS and SoundFX', () => {
    expect(DEFAULT_SETTINGS.masterVolume).toBe(1.0);
    expect(DEFAULT_SETTINGS.chatVolume).toBe(1.0);
    expect(DEFAULT_SETTINGS.sfxVolume).toBe(1.0);
    expect(DEFAULT_SETTINGS.envVolume).toBe(1.0);
    expect(DEFAULT_SETTINGS.crowdVolume).toBe(1.0);

    const sfx = new SoundFX();
    expect(sfx.volume).toBe(1.0);
  });

  it('enforces 1500ms chat cooldown to prevent spam and recovers after >= 1500ms', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    expect(gameUI.canSendChatNow(10_000)).toBe(true);
    gameUI.markChatSent(10_000);
    expect(gameUI.canSendChatNow(10_200)).toBe(false);
    expect(gameUI.canSendChatNow(11_499)).toBe(false);
    expect(gameUI.canSendChatNow(11_500)).toBe(true);
  });

  it('triggers pitch emote and forwards recording callback via gameUI.triggerPlayerEmote / onPlayerEmote', () => {
    const recordedEmotes: Array<{ playerId: number; emoji: string }> = [];
    gameUI.onPlayerEmote = (playerId, emoji) => {
      recordedEmotes.push({ playerId, emoji });
    };

    gameUI.triggerPlayerEmote(7, '🔥');

    const active = activePitchEmotes.get(7);
    expect(active).toBeDefined();
    expect(active?.emoji).toBe('🔥');
    expect(recordedEmotes).toEqual([{ playerId: 7, emoji: '🔥' }]);

    clearPitchEmotes();
    gameUI.settings.showPitchEmotes = false;
    gameUI.triggerPlayerEmote(7, '⚽');

    expect(activePitchEmotes.has(7)).toBe(false);
    expect(recordedEmotes).toEqual([
      { playerId: 7, emoji: '🔥' },
      { playerId: 7, emoji: '⚽' }
    ]);
  });

  it('omits avatar text/emoji when DiscRenderer.showPlayerAvatars is false and typing bubble when showTypingIndicator is false', () => {
    const renderer = new DiscRenderer();
    renderer.showPlayerAvatars = false;
    renderer.showTypingIndicator = false;

    const fillTexts: string[] = [];
    const mockCtx: any = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      arc: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      rect: vi.fn(),
      roundRect: vi.fn(),
      ellipse: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillText: (text: string) => fillTexts.push(text)
    };

    const discs = [
      {
        id: 1,
        team: 1,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 15,
        avatar: '7',
        isTyping: true,
        isDashing: false,
        isTurbo: false,
        kicking: false,
        stamina: 100
      } as any
    ];

    renderer.render(mockCtx, discs, 1);
    expect(fillTexts).toEqual([]);
  });

  it('renders RoomCreator (advanced room settings), Lobby (disconnect notice modal), SettingsModal, InGameHUD, and ReplayViewerModal cleanly', async () => {
    const roomCreatorView = render(RoomCreator);
    expect(roomCreatorView.getByText(/Más ajustes de sala/i)).toBeInTheDocument();
    roomCreatorView.unmount();

    gameUI.currentScreen = 'LOBBY';
    gameUI.roomDisconnectNotice = {
      kind: 'closed',
      title: 'Desconectado de la sala',
      message: 'El anfitrión cerró la sala.'
    };
    const lobbyView = render(Lobby);
    expect(lobbyView.getByText('Desconectado de la sala')).toBeInTheDocument();
    expect(lobbyView.getByText('El anfitrión cerró la sala.')).toBeInTheDocument();
    const dismissBtn = lobbyView.container.querySelector('.room-disconnect-modal button');
    if (dismissBtn) {
      await fireEvent.click(dismissBtn);
    }
    lobbyView.unmount();
    gameUI.roomDisconnectNotice = null;

    const settingsView = render(SettingsModal);
    expect(settingsView.getByRole('navigation')).toBeInTheDocument();
    settingsView.unmount();

    gameUI.currentScreen = 'IN_GAME';
    const hudView = render(InGameHUD);
    expect(hudView.container.firstElementChild).not.toBeNull();
    hudView.unmount();

    const replayView = render(ReplayViewerModal);
    expect(replayView.getByRole('dialog')).toBeInTheDocument();
    replayView.unmount();
  });
});
