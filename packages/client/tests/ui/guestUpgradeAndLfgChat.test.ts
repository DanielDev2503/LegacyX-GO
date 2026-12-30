// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sharedSignaling } from '../../src/net/SignalingClient.js';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';
import {
  CLUB_CREATION_COST_COINS,
  CLUB_CREATION_MIN_LEVEL,
  clubStore
} from '../../src/ui/state/ClubStore.svelte.js';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { presenceStore } from '../../src/ui/state/PresenceStore.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import ClubView from '../../src/ui/components/ClubView.svelte';
import GuestUpgradeModal from '../../src/ui/components/GuestUpgradeModal.svelte';
import UnifiedChat from '../../src/ui/components/UnifiedChat.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';

describe('GuestUpgradeModal, LFG Quick-Chat & Lowered Club Threshold', () => {
  beforeEach(() => {
    chatStore.resetForTests();
    presenceStore.friends = [];
    presenceStore.blockedUsers = [];
    clubStore.myClub = null;
    clubStore.directory = [];
    clubStore.leaderboard = [];
    gameUI.currentScreen = 'LOBBY';
    gameUI.activeLobbyTab = 'play';
    gameUI.lobbyError = null;

    userProfile.id = null;
    userProfile.username = 'inv_Tester';
    userProfile.isGuest = true;
    userProfile.isAuthenticated = false;
    userProfile.isVerified = false;
    userProfile.role = 'jugador';
    userProfile.level = 1;
    userProfile.prestige = 0;
    userProfile.coins = 0;
    userProfile.jwt = null;
    userProfile.authError = null;
    userProfile.authNotice = null;
    userProfile.isLoading = false;

    vi.spyOn(sharedSignaling, 'ensureConnected').mockResolvedValue(true as any);
    vi.spyOn(sharedSignaling, 'send').mockImplementation(() => true as any);
    vi.spyOn(sharedSignaling, 'setUserId').mockImplementation(() => {});
    vi.spyOn(clubStore, 'loadClubState').mockResolvedValue();
    vi.spyOn(presenceStore, 'loadSocialState').mockResolvedValue();
    vi.spyOn(presenceStore, 'broadcastPresence').mockImplementation(() => {});
    vi.spyOn(presenceStore, 'requestPresenceSnapshot').mockImplementation(() => {});
    vi.spyOn(userProfile, 'loadProgressionAndInventory').mockResolvedValue();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lowers club creation threshold to Level 3 and 250 Legacy Credits', () => {
    expect(CLUB_CREATION_MIN_LEVEL).toBe(3);
    expect(CLUB_CREATION_COST_COINS).toBe(250);

    userProfile.id = 'u-lvl3';
    userProfile.username = 'FundadorPro';
    userProfile.isGuest = false;
    userProfile.isAuthenticated = true;
    userProfile.isVerified = true;
    userProfile.level = 3;
    userProfile.coins = 250;
    expect(clubStore.canCreateClub).toBe(true);

    userProfile.coins = 249;
    expect(clubStore.canCreateClub).toBe(false);

    userProfile.coins = 250;
    userProfile.level = 2;
    expect(clubStore.canCreateClub).toBe(false);
  });

  it('shows guest Create Club CTA in ClubView and triggers club_create context', async () => {
    const onOpenGuestUpgrade = vi.fn();
    const view = render(ClubView, { props: { onOpenGuestUpgrade } });

    const btn = view.container.querySelector('.guest-create-club-btn');
    expect(btn).not.toBeNull();
    await fireEvent.click(btn!);

    expect(onOpenGuestUpgrade).toHaveBeenCalledWith('club_create');
    view.unmount();
  });

  it('wires guest CTAs in UnifiedChat across Global, Club, and DM without showing LFG chips to guests', async () => {
    const onOpenGuestUpgrade = vi.fn();
    chatStore.activeLobbyChannel = 'global';
    const view = render(UnifiedChat, { props: { onOpenGuestUpgrade } });

    expect(view.container.querySelector('.uc-lfg-bar')).toBeNull();
    const globalCta = view.container.querySelector('.uc-guest-cta-btn');
    expect(globalCta).not.toBeNull();
    await fireEvent.click(globalCta!);
    expect(onOpenGuestUpgrade).toHaveBeenCalledWith('global_chat');

    // Switch to Club tab
    const tabs = view.container.querySelectorAll('.uc-tab');
    await fireEvent.click(tabs[1]!);
    const clubCta = view.container.querySelector('.uc-guest-cta-btn');
    expect(clubCta).not.toBeNull();
    await fireEvent.click(clubCta!);
    expect(onOpenGuestUpgrade).toHaveBeenCalledWith('club_chat');

    // Switch to DM tab
    await fireEvent.click(tabs[2]!);
    const dmCta = view.container.querySelector('.uc-guest-cta-btn');
    expect(dmCta).not.toBeNull();
    await fireEvent.click(dmCta!);
    expect(onOpenGuestUpgrade).toHaveBeenCalledWith('dm_chat');

    view.unmount();
  });

  it('shows LFG quick-chat chips for verified Level 1-2 players, sends presetKey with 10s cooldown, and keeps free-text locked', async () => {
    userProfile.id = 'u-lvl1';
    userProfile.username = 'NovatoVerif';
    userProfile.isGuest = false;
    userProfile.isAuthenticated = true;
    userProfile.isVerified = true;
    userProfile.level = 1;
    userProfile.prestige = 0;
    userProfile.jwt = 'jwt-lvl1';
    chatStore.activeLobbyChannel = 'global';
    chatStore.globalRegion = 'canal_2';

    expect(chatStore.canWriteGlobal).toBe(false);
    expect(chatStore.canSendGlobalLfgQuickChat).toBe(true);

    const view = render(UnifiedChat);
    const chips = view.container.querySelectorAll('.uc-lfg-chip');
    expect(chips).toHaveLength(3);
    expect(chips[0]?.textContent?.trim()).toBe('Busco 2v2 Casual');

    const input = view.container.querySelector('.uc-form input') as HTMLInputElement | null;
    expect(input?.disabled).toBe(true);
    expect(input?.placeholder).toBe('Chat libre desde Nivel 3');

    await fireEvent.click(chips[0]!);
    await new Promise((r) => setTimeout(r, 0));

    expect(sharedSignaling.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'GLOBAL_CHAT_SEND',
        region: 'canal_2',
        text: 'Busco 2v2 Casual',
        presetKey: 'busco_2v2_casual'
      })
    );
    expect(chatStore.slowModeUntilMs).toBeGreaterThan(Date.now() + 8000);

    // Second immediate click is blocked by 10s cooldown
    const secondRes = chatStore.sendGlobalLfgPreset('sala_abierta');
    expect(secondRes.ok).toBe(false);

    view.unmount();
  });

  it('completes register -> OTP verify and login flows inside GuestUpgradeModal', async () => {
    const onClose = vi.fn();
    const onAuthenticated = vi.fn();

    vi.spyOn(userProfile, 'register').mockImplementation(async () => {
      userProfile.pendingVerificationEmail = 'nuevo@legacyx.gg';
      return { ok: true };
    });
    vi.spyOn(userProfile, 'verifyCode').mockImplementation(async () => {
      userProfile.id = 'u-new';
      userProfile.username = 'Kaelen_LX';
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      userProfile.isVerified = true;
      userProfile.jwt = 'jwt-new';
      return { ok: true };
    });

    const view = render(GuestUpgradeModal, {
      props: { context: 'club_create', onClose, onAuthenticated }
    });

    expect(view.container.textContent).toContain('ACCESO DE CLUB');
    expect(view.container.textContent).toContain('Crea tu cuenta para fundar un Club');

    const userInput = view.container.querySelector('#gu-reg-user') as HTMLInputElement;
    const emailInput = view.container.querySelector('#gu-reg-email') as HTMLInputElement;
    const passInput = view.container.querySelector('#gu-reg-pass') as HTMLInputElement;
    await fireEvent.input(userInput, { target: { value: 'Kaelen_LX' } });
    await fireEvent.input(emailInput, { target: { value: 'nuevo@legacyx.gg' } });
    await fireEvent.input(passInput, { target: { value: 'SuperSegura123' } });

    const form = view.container.querySelector('form')!;
    await fireEvent.submit(form);

    await waitFor(() => {
      expect(view.container.querySelectorAll('.gu-otp-cell')).toHaveLength(6);
    });

    const otpInputs = view.container.querySelectorAll('.gu-otp-cell');
    for (let i = 0; i < 6; i++) {
      await fireEvent.input(otpInputs[i]!, { target: { value: String(i + 1) } });
    }
    await fireEvent.submit(view.container.querySelector('form')!);

    await waitFor(() => {
      expect(onAuthenticated).toHaveBeenCalledTimes(1);
    });
    view.unmount();
  });

  it('preserves Lobby Club tab when upgrading a guest inline via GuestUpgradeModal', async () => {
    gameUI.activeLobbyTab = 'club';
    vi.spyOn(userProfile, 'login').mockImplementation(async () => {
      userProfile.id = 'u-upgraded';
      userProfile.username = 'ClubFounder';
      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      userProfile.isVerified = true;
      userProfile.jwt = 'jwt-upgraded';
      return { ok: true };
    });

    const view = render(Lobby);
    const guestBtn = view.container.querySelector('.guest-create-club-btn');
    expect(guestBtn).not.toBeNull();
    await fireEvent.click(guestBtn!);

    const dialog = view.container.querySelector('[data-upgrade-context="club_create"]');
    expect(dialog).not.toBeNull();
    expect(gameUI.currentScreen).toBe('LOBBY');

    // Switch to login and submit
    const switchBtn = view.container.querySelector('.gu-link-btn')!;
    await fireEvent.click(switchBtn);

    const idInput = view.container.querySelector('#gu-login-id') as HTMLInputElement;
    const passInput = view.container.querySelector('#gu-login-pass') as HTMLInputElement;
    await fireEvent.input(idInput, { target: { value: 'ClubFounder' } });
    await fireEvent.input(passInput, { target: { value: 'Password123' } });
    await fireEvent.submit(view.container.querySelector('.gu-form')!);

    await waitFor(() => {
      expect(view.container.querySelector('[data-upgrade-context]')).toBeNull();
    });
    expect(gameUI.currentScreen).toBe('LOBBY');
    expect(gameUI.activeLobbyTab).toBe('club');
    view.unmount();
  });

  it('avoids backdrop-filter blur in GuestUpgradeModal', () => {
    const src = readFileSync(
      resolve(__dirname, '../../src/ui/components/GuestUpgradeModal.svelte'),
      'utf8'
    );
    expect(src).not.toMatch(/backdrop-filter/i);
  });
});
