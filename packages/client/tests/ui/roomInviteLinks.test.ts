// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PENDING_INVITE_STORAGE_KEY, gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import Gatekeeper from '../../src/ui/screens/Gatekeeper.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import TeamSelectModal from '../../src/ui/modals/TeamSelectModal.svelte';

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

describe('Room Invite Links (#room=ID / ?room=ID) & Gatekeeper/Lobby Integration', () => {
  let localStorageMock: ReturnType<typeof makeMemoryStorage>;
  let sessionStorageMock: ReturnType<typeof makeMemoryStorage>;

  beforeEach(() => {
    localStorageMock = makeMemoryStorage();
    sessionStorageMock = makeMemoryStorage();
    vi.stubGlobal('localStorage', localStorageMock);
    vi.stubGlobal('sessionStorage', sessionStorageMock);

    gameUI.pendingInviteRoomId = null;
    gameUI.pendingPasswordRoom = null;
    gameUI.lobbyError = null;
    gameUI.closeModal();
    gameUI.currentScreen = 'GATEKEEPER';
    gameUI.rooms = [];

    userProfile.isAuthenticated = false;
    userProfile.isGuest = true;
    userProfile.username = '';
  });

  afterEach(() => {
    gameUI.pendingInviteRoomId = null;
    gameUI.pendingPasswordRoom = null;
    gameUI.lobbyError = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('1. Invite URL extraction edge cases', () => {
    it('extracts room ID from #room=XYZ, #/room/XYZ, #room/XYZ and ?room=XYZ', () => {
      expect(
        gameUI.extractRoomIdFromLocation({ pathname: '/room/TEST01', hash: '', search: '' })
      ).toBe('TEST01');
      expect(
        gameUI.extractRoomIdFromLocation({ pathname: '/room/Copa_2026-A/', hash: '', search: '' })
      ).toBe('Copa_2026-A');
      expect(
        gameUI.extractRoomIdFromLocation({ pathname: '/room/ab', hash: '', search: '' })
      ).toBeNull();
      expect(
        gameUI.extractRoomIdFromLocation({ pathname: '/room/bad/extra', hash: '', search: '' })
      ).toBeNull();
      expect(gameUI.extractRoomIdFromLocation({ hash: '#room=XYZ-01', search: '' })).toBe('XYZ-01');
      expect(gameUI.extractRoomIdFromLocation({ hash: '#foo=1&room=ABC_99', search: '' })).toBe(
        'ABC_99'
      );
      expect(gameUI.extractRoomIdFromLocation({ hash: '#/room/COPA2026', search: '' })).toBe(
        'COPA2026'
      );
      expect(gameUI.extractRoomIdFromLocation({ hash: '#room/COPA2026?x=1', search: '' })).toBe(
        'COPA2026'
      );
      expect(gameUI.extractRoomIdFromLocation({ hash: '', search: '?room=SALA_77' })).toBe(
        'SALA_77'
      );
      expect(
        gameUI.extractRoomIdFromLocation({ hash: '', search: '?mode=fast&room=R-8821&ref=share' })
      ).toBe('R-8821');
    });

    it('ignores OAuth callback #access_token=... fragments and invalid room IDs', () => {
      expect(
        gameUI.extractRoomIdFromLocation({
          hash: '#access_token=eyJhbGci&token_type=bearer&room=SHOULD_IGNORE',
          search: ''
        })
      ).toBeNull();

      expect(gameUI.extractRoomIdFromLocation({ hash: '#room=ab', search: '' })).toBeNull();
      expect(gameUI.extractRoomIdFromLocation({ hash: '', search: '?room=bad/char' })).toBeNull();
      expect(gameUI.extractRoomIdFromLocation({ hash: '', search: '' })).toBeNull();
    });
  });

  describe('2. OAuth sessionStorage persistence & clearRoomInviteUrl', () => {
    it('persists pendingInviteRoomId to sessionStorage and restores it across OAuth redirect', () => {
      gameUI.pendingInviteRoomId = 'ROOM_OAUTH_42';
      gameUI.persistPendingInviteRoomId();

      expect(sessionStorageMock.getItem(PENDING_INVITE_STORAGE_KEY)).toBe('ROOM_OAUTH_42');

      // Simulate OAuth callback return where URL hash holds #access_token=... instead of #room=
      vi.stubGlobal('window', {
        location: {
          href: 'https://legacyx.test/#access_token=mock_jwt&token_type=bearer',
          pathname: '/',
          search: '',
          hash: '#access_token=mock_jwt&token_type=bearer'
        },
        history: {
          state: null,
          replaceState: vi.fn()
        }
      });

      gameUI.pendingInviteRoomId = null;
      gameUI.loadPersistedState();
      expect(gameUI.pendingInviteRoomId).toBe('ROOM_OAUTH_42');

      gameUI.persistPendingInviteRoomId(null);
      expect(sessionStorageMock.getItem(PENDING_INVITE_STORAGE_KEY)).toBeNull();
    });

    it('clearRoomInviteUrl clears sessionStorage and strips ?room= and #room= via history.replaceState', () => {
      const replaceStateMock = vi.fn();
      sessionStorageMock.setItem(PENDING_INVITE_STORAGE_KEY, 'ROOM_77');

      vi.stubGlobal('window', {
        location: {
          href: 'https://legacyx.test/play?foo=bar&room=ROOM_77#room=ROOM_77',
          pathname: '/play',
          search: '?foo=bar&room=ROOM_77',
          hash: '#room=ROOM_77'
        },
        history: {
          state: { page: 1 },
          replaceState: replaceStateMock
        }
      });

      gameUI.clearRoomInviteUrl();

      expect(sessionStorageMock.getItem(PENDING_INVITE_STORAGE_KEY)).toBeNull();
      expect(replaceStateMock).toHaveBeenCalledTimes(1);
      const [, , nextUrl] = replaceStateMock.mock.calls[0]!;
      expect(nextUrl).toBe('/play?foo=bar');
      expect(String(nextUrl)).not.toContain('room=');
    });

    it('clearRoomInviteUrl strips #/room/ID while preserving #access_token=...', () => {
      const replaceStateMock = vi.fn();
      vi.stubGlobal('window', {
        location: {
          href: 'https://legacyx.test/?room=R99#access_token=tok123',
          pathname: '/',
          search: '?room=R99',
          hash: '#access_token=tok123'
        },
        history: {
          state: null,
          replaceState: replaceStateMock
        }
      });

      gameUI.clearRoomInviteUrl();
      expect(replaceStateMock).toHaveBeenCalledWith(null, '', '/#access_token=tok123');

      replaceStateMock.mockClear();
      vi.stubGlobal('window', {
        location: {
          href: 'https://legacyx.test/#/room/R99',
          pathname: '/',
          search: '',
          hash: '#/room/R99'
        },
        history: {
          state: null,
          replaceState: replaceStateMock
        }
      });

      gameUI.clearRoomInviteUrl();
      expect(replaceStateMock).toHaveBeenCalledWith(null, '', '/');

      replaceStateMock.mockClear();
      vi.stubGlobal('window', {
        location: {
          href: 'https://legacyx.test/room/TEST01?ref=wa',
          pathname: '/room/TEST01',
          search: '?ref=wa',
          hash: ''
        },
        history: {
          state: null,
          replaceState: replaceStateMock
        }
      });

      gameUI.clearRoomInviteUrl();
      expect(replaceStateMock).toHaveBeenCalledWith(null, '', '/play?ref=wa');
    });
  });

  describe('3. Gatekeeper.svelte invite banner & Google OAuth persistence', () => {
    it('renders the invite context banner only when gameUI.pendingInviteRoomId is set', () => {
      gameUI.pendingInviteRoomId = null;
      const defaultView = render(Gatekeeper);
      expect(defaultView.container.querySelector('.invite-context-banner')).toBeNull();
      expect(defaultView.container.textContent).not.toContain('INVITACIÓN A SALA');
      defaultView.unmount();

      gameUI.pendingInviteRoomId = 'CUP-909';
      const inviteView = render(Gatekeeper);
      expect(inviteView.container.querySelector('.invite-context-banner')).not.toBeNull();
      expect(inviteView.container.textContent).toContain('INVITACIÓN A SALA');
      expect(inviteView.container.textContent).toContain('#CUP-909');
      expect((inviteView.container.textContent ?? '').replace(/\s+/g, ' ')).toContain(
        'Inicia sesión o elige un nickname de invitado para unirte automáticamente'
      );
      inviteView.unmount();
    });

    it('persists pending invite room ID before Google OAuth redirect when clicking Google login', async () => {
      gameUI.pendingInviteRoomId = 'CUP-777';
      userProfile.gatekeeperTab = 'login';
      const persistSpy = vi.spyOn(gameUI, 'persistPendingInviteRoomId');
      const googleSpy = vi
        .spyOn(userProfile, 'loginWithGoogle')
        .mockResolvedValue(undefined as any);

      const { getByRole } = render(Gatekeeper);
      const googleBtn = getByRole('button', { name: /Google/i });
      await fireEvent.click(googleBtn);

      expect(persistSpy).toHaveBeenCalled();
      expect(googleSpy).toHaveBeenCalled();
    });
  });

  describe('4. Lobby.svelte PASSWORD_PROMPT modal rendering', () => {
    it('renders Lobby cleanly and displays PASSWORD_PROMPT modal when pendingPasswordRoom is set', () => {
      gameUI.currentScreen = 'LOBBY';
      gameUI.pendingPasswordRoom = {
        id: 'PRIV-123',
        name: 'Sala PRIV-123',
        playersCount: 1,
        maxPlayers: 12,
        ping: 0,
        roomType: 'casual',
        isPrivate: true,
        stadium: 'mediano'
      };
      gameUI.activeModal = 'PASSWORD_PROMPT';

      const { container } = render(Lobby);
      expect(container.textContent).toContain('SALA PRIVADA');
      expect(container.textContent).toContain('Sala PRIV-123');
    });
  });

  describe('5. TeamSelectModal canonical /room/:id copy link', () => {
    it('copies canonical /room/<roomCode> link when clicking INVITAR', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText }
      });

      gameUI.matchId = 'TEST01';
      gameUI.players = [{ id: 1, name: 'HostPlayer', team: 0, isAdmin: true } as any];
      gameUI.localPlayerId = 1;

      const { container } = render(TeamSelectModal);
      const inviteBtn = container.querySelector('#btn-header-copy-link') as HTMLButtonElement;
      expect(inviteBtn).not.toBeNull();
      await fireEvent.click(inviteBtn);

      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText.mock.calls[0]?.[0]).toMatch(/\/room\/TEST01$/);
      expect(writeText.mock.calls[0]?.[0]).not.toContain('#room=');
    });
  });
});
