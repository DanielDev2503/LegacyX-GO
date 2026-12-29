// @vitest-environment happy-dom
import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPACT_LOBBY_MEDIA_QUERY, LOBBY_TABS, gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { clubStore } from '../../src/ui/state/ClubStore.svelte.js';
import { presenceStore } from '../../src/ui/state/PresenceStore.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import LobbyTopBar from '../../src/ui/components/LobbyTopBar.svelte';
import LobbyBottomDock from '../../src/ui/components/LobbyBottomDock.svelte';
import LobbyTrainingView from '../../src/ui/components/LobbyTrainingView.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import ShopView from '../../src/ui/components/ShopView.svelte';
import ClubView from '../../src/ui/components/ClubView.svelte';
import SocialDrawer from '../../src/ui/components/SocialDrawer.svelte';

describe('Unified Lobby Redesign (TopBar, BottomDock & Subviews Rendered DOM)', () => {
  beforeEach(() => {
    vi.spyOn(clubStore, 'loadClubState').mockResolvedValue(undefined);
    gameUI.currentScreen = 'LOBBY';
    gameUI.activeLobbyTab = 'play';
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.username = 'LobbyTester';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defines canonical 8 Lobby tabs in sketch order and unified compact media query', () => {
    expect(LOBBY_TABS).toHaveLength(8);
    expect(LOBBY_TABS.map((t) => t.id)).toEqual([
      'training',
      'replays',
      'shop',
      'missions',
      'ranking',
      'club',
      'campaign',
      'play'
    ]);
    expect(LOBBY_TABS.map((t) => t.tier)).toEqual([
      'raised',
      'base',
      'base',
      'base',
      'base',
      'base',
      'raised',
      'hero'
    ]);
    expect(COMPACT_LOBBY_MEDIA_QUERY).toContain('960px');
    expect(COMPACT_LOBBY_MEDIA_QUERY).toContain('540px');
  });

  it('renders LobbyTopBar utility buttons without legacy region/latency block', () => {
    const { getByTestId, container } = render(LobbyTopBar);
    expect(getByTestId('topbar-inventory-btn')).toBeInTheDocument();
    expect(getByTestId('topbar-chat-btn')).toBeInTheDocument();
    expect(getByTestId('topbar-friends-btn')).toBeInTheDocument();
    expect(getByTestId('topbar-inbox-btn')).toBeInTheDocument();
    expect(getByTestId('topbar-settings-btn')).toBeInTheDocument();
    expect(container.textContent).not.toContain('Región y latencia');
  });

  it('renders LobbyTrainingView test IDs, LobbyBottomDock tabs, ShopView, ClubView, and SocialDrawer cleanly', () => {
    const trainingView = render(LobbyTrainingView);
    expect(trainingView.getByTestId('btn-start-engine-tutorial')).toBeInTheDocument();
    expect(trainingView.getByTestId('card-free-practice')).toBeInTheDocument();
    trainingView.unmount();

    const dockView = render(LobbyBottomDock);
    expect(dockView.container.querySelectorAll('button').length).toBeGreaterThanOrEqual(8);
    dockView.unmount();

    const lobbyView = render(Lobby);
    expect(lobbyView.container.firstElementChild).not.toBeNull();
    lobbyView.unmount();

    const shopView = render(ShopView);
    expect(shopView.container.querySelectorAll('.shop-inline-card').length).toBeGreaterThan(0);
    shopView.unmount();

    const clubView = render(ClubView);
    expect(clubView.container.firstElementChild).not.toBeNull();
    clubView.unmount();

    presenceStore.openDrawer(true);
    const socialView = render(SocialDrawer);
    expect(socialView.container.firstElementChild).not.toBeNull();
    socialView.unmount();
    presenceStore.openDrawer(false);
  });
});
