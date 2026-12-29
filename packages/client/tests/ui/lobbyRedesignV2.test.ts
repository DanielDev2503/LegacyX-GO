import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render } from 'svelte/server';
import LobbyTopBar from '../../src/ui/components/LobbyTopBar.svelte';
import LobbyBottomDock from '../../src/ui/components/LobbyBottomDock.svelte';
import LobbyTrainingView from '../../src/ui/components/LobbyTrainingView.svelte';
import LobbyMissionsView from '../../src/ui/components/LobbyMissionsView.svelte';
import LobbySoloModesView from '../../src/ui/components/LobbySoloModesView.svelte';
import InboxDrawer from '../../src/ui/components/InboxDrawer.svelte';
import InventoryModal from '../../src/ui/modals/InventoryModal.svelte';
import SettingsModal from '../../src/ui/modals/SettingsModal.svelte';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';
import { presenceStore } from '../../src/ui/state/PresenceStore.svelte.js';
import { clubStore } from '../../src/ui/state/ClubStore.svelte.js';

describe('Lobby Redesign V2 — Sketch Layout, Practice Selector, Inventory, Inbox & Settings VFX', () => {
  beforeEach(() => {
    chatStore.resetForTests();
    gameUI.currentScreen = 'LOBBY';
    gameUI.activeLobbyTab = 'play';
    gameUI.isInventoryModalOpen = false;
    gameUI.isInboxDrawerOpen = false;
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.isVerified = true;
    userProfile.id = 'u-redesign-1';
    userProfile.username = 'CyberAce';
    userProfile.displayName = 'CyberAce';
    userProfile.level = 12;
    userProfile.prestige = 0;
    userProfile.coins = 1000;
    userProfile.equippedTagId = 'tag_novato';
    userProfile.equippedFrameId = 'frame_default';
    userProfile.inventoryIds = ['frame_cyan_grid', 'turbo_lightning', 'pitch_botanical_garden'];
  });

  it('1. gameUI.enterPracticeMode supports all 7 stadium sizes cleanly', () => {
    const cases: Array<[string, string]> = [
      ['individual', 'individual'],
      ['AF 3v3', 'af_3v3'],
      ['small', 'small'],
      ['mediano', 'medium'],
      ['big', 'big'],
      ['7v7', '7v7'],
      ['11v11', '11v11']
    ];
    for (const [input, expectedCanonical] of cases) {
      gameUI.enterPracticeMode(input);
      expect(gameUI.isPracticeMode).toBe(true);
      expect(gameUI.selectedStadiumId).toBe(expectedCanonical);
      expect(gameUI.activeRoom?.id).toBe('LOCAL-PRACTICE');
      expect(gameUI.activeRoom?.stadium).toBe(gameUI.activeStadiumName);
    }
  });

  it('2. LobbyTopBar renders official capsule (tag, Lv, XP, coins, Inventario + 4 icons) and guest fallback', () => {
    const { body: officialHtml } = render(LobbyTopBar, {
      props: { onGoCreateAccount: vi.fn() }
    });
    expect(officialHtml).toContain('CyberAce');
    expect(officialHtml).toContain('Lv. 12');
    expect(officialHtml).toContain('Novato');
    expect(officialHtml).toContain('1000');
    expect(officialHtml).toContain('Inventario');
    expect(officialHtml).toContain('topbar-chat-btn');
    expect(officialHtml).toContain('topbar-friends-btn');
    expect(officialHtml).toContain('topbar-inbox-btn');
    expect(officialHtml).toContain('topbar-settings-btn');
    expect(officialHtml).not.toContain('Cerrar sesión');
    expect(officialHtml).not.toContain('btn-open-tutorial');

    userProfile.isAuthenticated = false;
    userProfile.isGuest = true;
    gameUI.nickname = 'inv_Test';
    const { body: guestHtml } = render(LobbyTopBar, {
      props: { onGoCreateAccount: vi.fn() }
    });
    expect(guestHtml).toContain('Invitado');
    expect(guestHtml).toContain('Iniciar sesión');
    expect(guestHtml).not.toContain('topbar-inventory-btn');
  });

  it('3. LobbyBottomDock, TrainingView, MissionsView & CampaignView render sketch tabs and relocated controls', () => {
    const { body: dockHtml } = render(LobbyBottomDock);
    expect(dockHtml).toContain('Entrenamiento');
    expect(dockHtml).toContain('Campaña');
    expect(dockHtml).toContain('Jugar');
    for (const tabId of [
      'training',
      'replays',
      'shop',
      'missions',
      'ranking',
      'club',
      'campaign',
      'play'
    ]) {
      expect(dockHtml).toContain(`data-testid="dock-tab-${tabId}"`);
    }

    const { body: trainingHtml } = render(LobbyTrainingView, {
      props: { onOpenTutorial: vi.fn() }
    });
    expect(trainingHtml).toContain('data-testid="card-free-practice"');
    expect(trainingHtml).toContain('data-testid="btn-start-engine-tutorial"');
    expect(trainingHtml).toContain('Práctica Libre');
    expect(trainingHtml).toContain('Tutorial');

    const { body: missionsHtml } = render(LobbyMissionsView, {
      props: { onGoCreateAccount: vi.fn() }
    });
    expect(missionsHtml).toContain('OBJETIVOS DIARIOS');
    expect(missionsHtml).toContain('HITOS Y LOGROS');

    const { body: campaignHtml } = render(LobbySoloModesView);
    expect(campaignHtml).toContain('Modo Historia');
    expect(campaignHtml).toContain('Modo Carrera');
    expect(campaignHtml).not.toContain('Entrar a Práctica Libre');
  });

  it('4. InventoryModal filters strictly owned/free items across categories', () => {
    gameUI.openInventoryModal();
    const { body: invHtml } = render(InventoryModal);
    expect(invHtml).toContain('data-testid="inventory-modal"');
    expect(invHtml).toContain('Estándar Cyber');
    expect(invHtml).toContain('Malla Cian'); // in inventoryIds
    expect(invHtml).not.toContain('Prisma Prestigio'); // not owned
  });

  it('5. InboxDrawer unifies notifications, friend requests, and club invites', () => {
    userProfile.notifications = [
      {
        id: 'n-1',
        title: '¡Subiste a Nv.12!',
        body: 'Has desbloqueado progreso.',
        createdAt: 1,
        read: false
      }
    ];
    presenceStore.incomingRequests = [
      {
        friendshipId: 'f-1',
        userId: 'u-friend',
        username: 'AmigoPro',
        level: 8,
        avatarPresetId: 'preset_cyber_01'
      }
    ];
    clubStore.pendingInvites = [
      {
        id: 'ci-1',
        club_id: 'c-1',
        created_at: '2026-12-14T00:00:00Z',
        club: {
          id: 'c-1',
          name: 'FC Cyber',
          acronym: 'CYB',
          crest_id: 'crest_shield',
          primary_color: '#00f5ff',
          accent_color: '#0f172a'
        }
      }
    ];

    gameUI.openInboxDrawer(true);
    const { body: inboxHtml } = render(InboxDrawer, {
      props: { onGoCreateAccount: vi.fn() }
    });
    expect(inboxHtml).toContain('¡Subiste a Nv.12!');
    expect(inboxHtml).toContain('AmigoPro');
    expect(inboxHtml).toContain('[CYB] FC Cyber');
  });

  it('6. SettingsModal renders VFX sections in Visual tab and Cerrar sesión in Account tab', () => {
    gameUI.activeSettingsTab = 'visual';
    const { body: visualHtml } = render(SettingsModal);
    expect(visualHtml).toContain('Estela de Turbo');
    expect(visualHtml).toContain('Estela Curva / Magnus');
    expect(visualHtml).toContain('Explosión de Gol');

    gameUI.activeSettingsTab = 'account';
    const { body: accountHtml } = render(SettingsModal);
    expect(accountHtml).toContain('data-testid="btn-settings-logout"');
    expect(accountHtml).toContain('Cerrar sesión');
  });

  it('7. ChatStore opens unified Lobby chat drawer on DM without dock clutter', () => {
    expect(chatStore.isLobbyDockOpen).toBe(false);
    chatStore.openDmWith('u-peer', 'Striker99');
    expect(chatStore.isMobileLobbyDrawerOpen).toBe(true);
    expect(chatStore.activeLobbyChannel).toBe('dm');
  });
});
