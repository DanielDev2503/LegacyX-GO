// @vitest-environment happy-dom
import { tick } from 'svelte';
import { render, fireEvent } from '@testing-library/svelte';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ariaAnnouncer } from '../../src/ui/state/ariaAnnouncer.svelte.js';
import LiveRegion from '../../src/ui/components/LiveRegion.svelte';
import StatusBanner from '../../src/ui/components/StatusBanner.svelte';
import App from '../../src/App.svelte';
import UnifiedChat from '../../src/ui/components/UnifiedChat.svelte';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import PlayerCardPopover from '../../src/ui/components/PlayerCardPopover.svelte';
import ClubView from '../../src/ui/components/ClubView.svelte';
import LobbyDailyMissionsTile from '../../src/ui/components/LobbyDailyMissionsTile.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';
import { clubStore } from '../../src/ui/state/ClubStore.svelte.js';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { playerCardStore } from '../../src/ui/state/playerCardStore.svelte.js';
import { gameApp } from '../../src/net/GameApp.js';

async function flushNextFrame(): Promise<void> {
  await new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
  await tick();
}

describe('Shared Svelte 5 ariaAnnouncer, LiveRegion, StatusBanner, and Chat Logs', () => {
  beforeEach(() => {
    ariaAnnouncer.clear();
    chatStore.resetForTests();
    gameUI.activeModal = 'NONE';
    gameUI.pendingPasswordRoom = null;
    gameUI.lobbyError = null;
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
    userProfile.isAuthenticated = false;
    userProfile.isGuest = true;
    userProfile.isVerified = false;
    userProfile.id = null;
    userProfile.dailyMissions = [];
    clubStore.myClub = null;
    playerCardStore.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    ariaAnnouncer.clear();
  });

  describe('1. ariaAnnouncer Svelte 5 store', () => {
    it('queues polite and assertive announcements on the next frame with monotonic nonces', async () => {
      const startPoliteNonce = ariaAnnouncer.politeNonce;
      const startAssertiveNonce = ariaAnnouncer.assertiveNonce;

      ariaAnnouncer.announcePolite('  Recompensa reclamada  ');
      expect(ariaAnnouncer.politeNonce).toBe(startPoliteNonce + 1);
      expect(ariaAnnouncer.politeMessage).toBe('');

      ariaAnnouncer.announceAssertive('Contraseña incorrecta.');
      expect(ariaAnnouncer.assertiveNonce).toBe(startAssertiveNonce + 1);
      expect(ariaAnnouncer.assertiveMessage).toBe('');

      await flushNextFrame();
      expect(ariaAnnouncer.politeMessage).toBe('Recompensa reclamada');
      expect(ariaAnnouncer.assertiveMessage).toBe('Contraseña incorrecta.');
    });

    it('ignores blank or whitespace-only messages without incrementing nonces', () => {
      const startPolite = ariaAnnouncer.politeNonce;
      const startAssertive = ariaAnnouncer.assertiveNonce;

      ariaAnnouncer.announcePolite('   ');
      ariaAnnouncer.announceAssertive('');

      expect(ariaAnnouncer.politeNonce).toBe(startPolite);
      expect(ariaAnnouncer.assertiveNonce).toBe(startAssertive);
    });

    it('clears and re-applies text on the next frame when identical messages repeat', async () => {
      const startNonce = ariaAnnouncer.assertiveNonce;

      ariaAnnouncer.announceAssertive('Contraseña incorrecta.');
      await flushNextFrame();
      expect(ariaAnnouncer.assertiveMessage).toBe('Contraseña incorrecta.');
      expect(ariaAnnouncer.assertiveNonce).toBe(startNonce + 1);

      // Repeat identical error message
      ariaAnnouncer.announceAssertive('Contraseña incorrecta.');
      expect(ariaAnnouncer.assertiveMessage).toBe('');
      expect(ariaAnnouncer.assertiveNonce).toBe(startNonce + 2);

      await flushNextFrame();
      expect(ariaAnnouncer.assertiveMessage).toBe('Contraseña incorrecta.');
    });

    it('drops stale queued announcements when superseded in the same frame', async () => {
      const startNonce = ariaAnnouncer.politeNonce;

      ariaAnnouncer.announcePolite('Primer mensaje');
      ariaAnnouncer.announcePolite('Segundo mensaje');
      expect(ariaAnnouncer.politeNonce).toBe(startNonce + 2);

      await flushNextFrame();
      expect(ariaAnnouncer.politeMessage).toBe('Segundo mensaje');
    });
  });

  describe('2. LiveRegion & App.svelte startup mount', () => {
    it('LiveRegion renders persistent polite and assertive sr-only containers', async () => {
      const view = render(LiveRegion);
      const statusRegion = view.container.querySelector('[role="status"]');
      const alertRegion = view.container.querySelector('[role="alert"]');

      expect(statusRegion).not.toBeNull();
      expect(statusRegion?.getAttribute('aria-live')).toBe('polite');
      expect(statusRegion?.getAttribute('aria-atomic')).toBe('true');
      expect(statusRegion?.classList.contains('sr-only')).toBe(true);

      expect(alertRegion).not.toBeNull();
      expect(alertRegion?.getAttribute('aria-live')).toBe('assertive');
      expect(alertRegion?.getAttribute('aria-atomic')).toBe('true');
      expect(alertRegion?.classList.contains('sr-only')).toBe(true);

      ariaAnnouncer.announcePolite('Solicitud enviada');
      ariaAnnouncer.announceAssertive('Error de red');
      await flushNextFrame();

      expect(statusRegion?.textContent?.trim()).toBe('Solicitud enviada');
      expect(alertRegion?.textContent?.trim()).toBe('Error de red');
      view.unmount();
    });

    it('App.svelte mounts LiveRegion once at startup with both live regions present', () => {
      const view = render(App);
      const statusRegions = view.container.querySelectorAll(
        '.sr-only[role="status"][aria-live="polite"][aria-atomic="true"]'
      );
      const alertRegions = view.container.querySelectorAll(
        '.sr-only[role="alert"][aria-live="assertive"][aria-atomic="true"]'
      );

      expect(statusRegions.length).toBe(1);
      expect(alertRegions.length).toBe(1);
      view.unmount();
    });
  });

  describe('3. StatusBanner primitive', () => {
    it('dispatches polite/assertive announcements without placing aria-live or role on the visible element', async () => {
      const view = render(StatusBanner, {
        props: {
          message: 'Guardado',
          tone: 'status',
          class: 'custom-banner',
          tag: 'p'
        }
      });

      const el = view.container.querySelector('p.custom-banner');
      expect(el).not.toBeNull();
      expect(el?.textContent).toBe('Guardado');
      expect(el?.hasAttribute('aria-live')).toBe(false);
      expect(el?.hasAttribute('role')).toBe(false);

      await flushNextFrame();
      expect(ariaAnnouncer.politeMessage).toBe('Guardado');

      await view.rerender({
        message: 'Error crítico',
        tone: 'alert',
        class: 'custom-banner',
        tag: 'p',
        nonce: 1
      });
      await flushNextFrame();
      expect(ariaAnnouncer.assertiveMessage).toBe('Error crítico');

      const nonceBeforeRepeat = ariaAnnouncer.assertiveNonce;
      await view.rerender({
        message: 'Error crítico',
        tone: 'alert',
        class: 'custom-banner',
        tag: 'p',
        nonce: 2
      });
      expect(ariaAnnouncer.assertiveNonce).toBe(nonceBeforeRepeat + 1);
      await flushNextFrame();
      expect(ariaAnnouncer.assertiveMessage).toBe('Error crítico');

      view.unmount();
    });
  });

  describe('4. Chat log regions and chat error banners', () => {
    it('UnifiedChat exposes role="log" aria-live="polite" aria-relevant="additions" on Global, Club, and DM streams and routes errors through StatusBanner', async () => {
      // Global channel
      chatStore.lastGlobalError = 'Espera 3s antes de escribir';
      const globalView = render(UnifiedChat, { props: { channelOverride: 'global' } });
      const globalLog = globalView.container.querySelector('.uc-messages');
      expect(globalLog?.getAttribute('role')).toBe('log');
      expect(globalLog?.getAttribute('aria-live')).toBe('polite');
      expect(globalLog?.getAttribute('aria-relevant')).toBe('additions');

      const globalErr = globalView.container.querySelector('.uc-error');
      expect(globalErr?.textContent).toBe('Espera 3s antes de escribir');
      expect(globalErr?.hasAttribute('aria-live')).toBe(false);
      await flushNextFrame();
      expect(ariaAnnouncer.assertiveMessage).toBe('Espera 3s antes de escribir');
      globalView.unmount();

      // Club channel
      clubStore.myClub = {
        id: 'club-1',
        name: 'Legacy FC',
        acronym: 'LFC',
        description: '',
        primary_color: '#00e5ff',
        secondary_color: '#0f172a',
        accent_color: '#ffd700',
        club_elo: 1200,
        matches_played: 0,
        wins: 0,
        kit_home: null,
        kit_away: null
      } as any;
      chatStore.lastClubError = 'Error en chat de club';
      const clubView = render(UnifiedChat, { props: { channelOverride: 'club' } });
      const clubLog = clubView.container.querySelector('.uc-messages');
      expect(clubLog?.getAttribute('role')).toBe('log');
      expect(clubLog?.getAttribute('aria-live')).toBe('polite');
      expect(clubLog?.getAttribute('aria-relevant')).toBe('additions');

      const clubErr = clubView.container.querySelector('.uc-error');
      expect(clubErr?.textContent).toBe('Error en chat de club');
      expect(clubErr?.hasAttribute('aria-live')).toBe(false);
      await flushNextFrame();
      expect(ariaAnnouncer.assertiveMessage).toBe('Error en chat de club');
      clubView.unmount();

      // DM channel
      chatStore.lastDmError = 'No puedes enviar mensajes privados a este jugador';
      const dmView = render(UnifiedChat, { props: { channelOverride: 'dm' } });
      const dmLog = dmView.container.querySelector('.uc-messages');
      expect(dmLog?.getAttribute('role')).toBe('log');
      expect(dmLog?.getAttribute('aria-live')).toBe('polite');
      expect(dmLog?.getAttribute('aria-relevant')).toBe('additions');

      const dmErr = dmView.container.querySelector('.uc-error');
      expect(dmErr?.textContent).toBe('No puedes enviar mensajes privados a este jugador');
      expect(dmErr?.hasAttribute('aria-live')).toBe(false);
      await flushNextFrame();
      expect(ariaAnnouncer.assertiveMessage).toBe(
        'No puedes enviar mensajes privados a este jugador'
      );
      dmView.unmount();
    });

    it('InGameHUD exposes role="log" aria-live="polite" aria-relevant="additions" on chat stream and announces channel errors assertively', async () => {
      chatStore.activeInGameChannel = 'global';
      chatStore.lastGlobalError = 'Modo lento activo';

      const view = render(InGameHUD);
      const chatLog = view.container.querySelector('.chat-messages-scroll');
      expect(chatLog).not.toBeNull();
      expect(chatLog?.getAttribute('role')).toBe('log');
      expect(chatLog?.getAttribute('aria-live')).toBe('polite');
      expect(chatLog?.getAttribute('aria-relevant')).toBe('additions');

      const errEl = view.container.querySelector('.chat-system-notice');
      expect(errEl?.textContent).toBe('Modo lento activo');
      expect(errEl?.hasAttribute('aria-live')).toBe(false);

      await flushNextFrame();
      expect(ariaAnnouncer.assertiveMessage).toBe('Modo lento activo');
      view.unmount();
    });
  });

  describe('5. StatusBanner adoption in Lobby, PlayerCardPopover, ClubView, and LobbyDailyMissionsTile', () => {
    it('Lobby password modal triggers two distinct assertive announcements on repeated invalid password without moving focus', async () => {
      const liveView = render(LiveRegion);
      const alertRegion = liveView.container.querySelector('[role="alert"]');

      vi.spyOn(gameApp, 'joinRoom').mockImplementation(async () => {
        gameApp.lastJoinError = 'Contraseña incorrecta.';
        return false;
      });

      gameUI.pendingPasswordRoom = {
        id: 'room-priv-1',
        name: 'Sala Privada Test',
        isPrivate: true,
        roomType: 'casual',
        players: 1,
        maxPlayers: 8,
        stadium: 'Classic'
      } as any;
      gameUI.activeModal = 'PASSWORD_PROMPT';

      const lobbyView = render(Lobby);
      await tick();

      const input = lobbyView.container.querySelector<HTMLInputElement>('.modal-password-input');
      expect(input).not.toBeNull();
      input!.focus();
      expect(document.activeElement).toBe(input);

      const startNonce = ariaAnnouncer.assertiveNonce;

      // First invalid password submission via Enter on input
      await fireEvent.input(input!, { target: { value: 'wrong-1' } });
      await fireEvent.keyDown(input!, { key: 'Enter' });
      await tick();
      await flushNextFrame();

      expect(ariaAnnouncer.assertiveNonce).toBe(startNonce + 1);
      expect(alertRegion?.textContent?.trim()).toBe('Contraseña incorrecta.');
      expect(document.activeElement).toBe(input);

      const errorEl = lobbyView.container.querySelector('.error-msg');
      expect(errorEl?.hasAttribute('aria-live')).toBe(false);

      // Second invalid password submission with identical error message
      await fireEvent.input(input!, { target: { value: 'wrong-2' } });
      await fireEvent.keyDown(input!, { key: 'Enter' });
      await tick();
      await flushNextFrame();

      expect(ariaAnnouncer.assertiveNonce).toBe(startNonce + 2);
      expect(alertRegion?.textContent?.trim()).toBe('Contraseña incorrecta.');
      expect(document.activeElement).toBe(input);

      lobbyView.unmount();
      liveView.unmount();
    });

    it('LobbyDailyMissionsTile announces claim success politely and claim errors assertively', async () => {
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      userProfile.dailyMissions = [
        {
          id: 'm1',
          title: 'Anota 1 gol',
          description: 'Marca en cualquier partido',
          progress: 1,
          targetValue: 1,
          rewardXp: 50,
          rewardCoins: 25,
          claimed: false
        }
      ] as any;

      const claimSpy = vi
        .spyOn(userProfile, 'claimDailyMission')
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: false, error: 'Misión ya reclamada' });

      const view = render(LobbyDailyMissionsTile, {
        props: { onGoCreateAccount: () => {} }
      });

      const claimBtn = view.container.querySelector<HTMLButtonElement>('.claim-btn');
      expect(claimBtn).not.toBeNull();

      await fireEvent.click(claimBtn!);
      await tick();
      await flushNextFrame();

      expect(claimSpy).toHaveBeenCalledTimes(1);
      expect(ariaAnnouncer.politeMessage).toBe('Recompensa reclamada');
      expect(view.container.querySelector('.mission-feedback')?.hasAttribute('aria-live')).toBe(
        false
      );

      await fireEvent.click(claimBtn!);
      await tick();
      await flushNextFrame();

      expect(claimSpy).toHaveBeenCalledTimes(2);
      expect(ariaAnnouncer.assertiveMessage).toBe('Misión ya reclamada');
      view.unmount();
    });

    it('PlayerCardPopover announces loading politely, error assertively, and reportStatus politely', async () => {
      playerCardStore.visible = true;
      playerCardStore.target = {
        nickname: 'Striker99',
        accountId: 'acc-99',
        isGuest: false
      } as any;
      playerCardStore.isLoading = true;
      playerCardStore.error = null;
      playerCardStore.reportStatus = null;

      const view = render(PlayerCardPopover);
      await flushNextFrame();
      expect(ariaAnnouncer.politeMessage).toBe('Cargando ficha competitiva...');
      expect(view.container.querySelector('.pc-loading')?.hasAttribute('aria-live')).toBe(false);

      playerCardStore.isLoading = false;
      playerCardStore.error = 'No se pudo cargar el perfil';
      await tick();
      await flushNextFrame();
      expect(ariaAnnouncer.assertiveMessage).toBe('No se pudo cargar el perfil');

      playerCardStore.reportStatus = 'Reporte enviado correctamente';
      await tick();
      await flushNextFrame();
      expect(ariaAnnouncer.politeMessage).toBe('Reporte enviado correctamente');

      view.unmount();
    });

    it('ClubView announces create-club formError assertively without duplicate aria-live', async () => {
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      vi.spyOn(clubStore, 'loadClubState').mockResolvedValue(undefined);
      vi.spyOn(clubStore, 'createClub').mockResolvedValue({
        ok: false,
        error: 'Nombre de club ya registrado'
      });

      const view = render(ClubView);
      const createBtn = view.container.querySelector<HTMLButtonElement>('.c-btn.primary');
      expect(createBtn).not.toBeNull();

      await fireEvent.click(createBtn!);
      await tick();

      const submitBtn = view.container.querySelector<HTMLButtonElement>(
        '.create-club-modal .c-btn.primary'
      );
      expect(submitBtn).not.toBeNull();

      await fireEvent.click(submitBtn!);
      await tick();
      await flushNextFrame();

      const errEl = view.container.querySelector('.err-txt');
      expect(errEl?.textContent).toBe('Nombre de club ya registrado');
      expect(errEl?.hasAttribute('aria-live')).toBe(false);
      expect(ariaAnnouncer.assertiveMessage).toBe('Nombre de club ya registrado');

      view.unmount();
    });
  });
});
