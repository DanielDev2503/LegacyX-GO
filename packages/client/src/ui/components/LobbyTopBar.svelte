<script lang="ts">
  import { gameUI, type LobbyTabType } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { chatStore } from '../state/ChatStore.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';
  import PlayerTagBadge from './PlayerTagBadge.svelte';

  interface Props {
    onOpenTutorial: () => void;
    onGoCreateAccount: () => void;
    onToggleMobileChat?: () => void;
    averagePingMs?: number | null;
  }

  let {
    onOpenTutorial,
    onGoCreateAccount,
    onToggleMobileChat,
    averagePingMs = null
  }: Props = $props();

  let showNotifications = $state(false);

  const tabs: ReadonlyArray<{ id: LobbyTabType; label: string }> = [
    { id: 'play', label: 'JUGAR' },
    { id: 'solo', label: 'MODOS SOLO' },
    { id: 'club', label: 'CLUB' },
    { id: 'shop', label: 'TIENDA' },
    { id: 'ranking', label: 'RANKING' },
    { id: 'replays', label: 'REPLAYS' }
  ];

  const isOfficialUser = $derived(!userProfile.isGuest && userProfile.isAuthenticated);
  const unreadCount = $derived(userProfile.unreadNotificationCount);
  const unreadChatTotal = $derived(chatStore.unreadByChannel.global + chatStore.unreadByChannel.dm);
  const socialPendingCount = $derived(presenceStore.pendingCount + clubStore.pendingInvites.length);

  function selectTab(tab: LobbyTabType) {
    soundFX.playUIClick();
    gameUI.activeLobbyTab = tab;
    showNotifications = false;
  }

  function toggleNotifications() {
    soundFX.playUIClick();
    showNotifications = !showNotifications;
    if (showNotifications && unreadCount > 0) {
      userProfile.markNotificationsRead();
    }
  }

  function openProfileEditor() {
    soundFX.playUIClick();
    showNotifications = false;
    gameUI.openProfileEditor();
  }

  function openSettings() {
    soundFX.playUIClick();
    showNotifications = false;
    gameUI.openModal('SETTINGS');
  }

  function handleWindowClick(e: MouseEvent) {
    if (!showNotifications) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('.notif-wrap')) return;
    showNotifications = false;
  }
</script>

<svelte:window onclick={handleWindowClick} />

<header class="fifa-topbar">
  <div class="topbar-left">
    <div class="brand-isotipo" aria-label="LegacyX-GO">
      <span class="iso-lx">LX</span>
      <span class="iso-sub">GO</span>
    </div>

    <div class="topbar-tabs" role="tablist" aria-label="Navegación principal del Lobby">
      {#each tabs as tab (tab.id)}
        <button
          type="button"
          role="tab"
          aria-selected={gameUI.activeLobbyTab === tab.id}
          class="top-tab"
          class:is-active={gameUI.activeLobbyTab === tab.id}
          onclick={() => selectTab(tab.id)}
        >
          {tab.label}
        </button>
      {/each}
    </div>
  </div>

  <div class="topbar-right">
    <!-- Créditos Legacy -->
    <div class="coins-pill" title="Créditos Legacy">
      <span class="coin-dot" aria-hidden="true">◈</span>
      <span class="coin-val">{userProfile.coins}</span>
    </div>

    <!-- Región y Ping -->
    <div class="region-ping-pill" title="Región y latencia">
      <span class="rp-region">{chatStore.globalRegion}</span>
      <span class="rp-sep">·</span>
      <span class="rp-ping">{averagePingMs && averagePingMs > 0 ? `${averagePingMs} ms` : `${gameUI.onlineUsersCount} online`}</span>
    </div>

    <!-- Campana de Notificaciones -->
    {#if isOfficialUser}
      <button
        type="button"
        class="icon-pill-btn"
        aria-label="Amigos y Club"
        title="Amigos, solicitudes y presencia"
        onclick={() => {
          soundFX.playUIClick();
          presenceStore.openDrawer(true);
        }}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
          <circle cx="9" cy="7" r="4"></circle>
          <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
          <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
        </svg>
        {#if socialPendingCount > 0}
          <span class="notif-badge">{socialPendingCount > 9 ? '9+' : socialPendingCount}</span>
        {/if}
      </button>
    {/if}

    <div class="notif-wrap">
      <button
        type="button"
        class="icon-pill-btn"
        aria-label="Notificaciones"
        title="Notificaciones"
        onclick={toggleNotifications}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
        </svg>
        {#if unreadCount > 0}
          <span class="notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
        {/if}
      </button>

      {#if showNotifications}
        <div class="notif-dropdown" role="dialog" aria-label="Centro de notificaciones">
          <div class="notif-head">
            <span>Notificaciones</span>
            {#if userProfile.notifications.length > 0}
              <button type="button" class="notif-mark-btn" onclick={() => userProfile.markNotificationsRead()}>
                Marcar leídas
              </button>
            {/if}
          </div>
          {#if userProfile.notifications.length === 0}
            <p class="notif-empty">Sin novedades recientes.</p>
          {:else}
            <ul class="notif-list">
              {#each userProfile.notifications.slice(0, 8) as n (n.id)}
                <li class="notif-item" class:is-unread={!n.read}>
                  <strong>{n.title}</strong>
                  <span>{n.body}</span>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
    </div>

    <!-- Mini-Tarjeta de Cuenta -->
    <button
      type="button"
      class="account-mini-card"
      onclick={openProfileEditor}
      title={isOfficialUser ? 'Editar perfil, foto y cosméticos' : 'Personalizar avatar en cancha'}
    >
      <AvatarWithFrame
        avatarUrl={isOfficialUser ? userProfile.avatarUrl : null}
        avatarPresetId={userProfile.avatarPresetId}
        fallbackText={gameUI.avatarValue || gameUI.nickname}
        frameId={isOfficialUser ? userProfile.equippedFrameId : 'frame_default'}
        level={userProfile.level}
        prestige={userProfile.prestige}
        size="sm"
        showLevelBadge={isOfficialUser}
      />
      <div class="acc-meta">
        <div class="acc-name-row">
          <span class="acc-nick">{userProfile.username || gameUI.nickname}</span>
          {#if isOfficialUser && userProfile.equippedTagId}
            <PlayerTagBadge tagId={userProfile.equippedTagId} compact={true} />
          {/if}
        </div>
        {#if isOfficialUser}
          <div class="acc-xp-bar" title={`Nv. ${userProfile.level} · ${userProfile.levelProgress.xpInLevel}/${userProfile.levelProgress.xpForNextLevel} XP`}>
            <div class="acc-xp-fill" style:width="{userProfile.levelProgress.progressPct}%"></div>
          </div>
        {:else}
          <span class="acc-guest-hint">Invitado</span>
        {/if}
      </div>
    </button>

    <!-- Toggle Chat Móvil -->
    {#if onToggleMobileChat}
      <button
        type="button"
        class="icon-pill-btn mobile-chat-toggle"
        aria-label="Abrir chat"
        title="Abrir Chat"
        onclick={() => {
          soundFX.playUIClick();
          onToggleMobileChat?.();
        }}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
        {#if unreadChatTotal > 0}
          <span class="notif-badge">{unreadChatTotal > 9 ? '9+' : unreadChatTotal}</span>
        {/if}
      </button>
    {/if}

    <!-- Tutorial -->
    <button
      type="button"
      class="nav-pill-btn tutorial-pill-btn"
      data-testid="btn-open-tutorial"
      title="Ver tutorial de controles y modos"
      onclick={() => {
        soundFX.playUIClick();
        onOpenTutorial();
      }}
    >
      <span>? Tutorial</span>
    </button>

    <!-- Ajustes -->
    <button
      type="button"
      class="icon-pill-btn"
      aria-label="Ajustes"
      title="Ajustes"
      onclick={openSettings}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>
    </button>

    <!-- Autenticación -->
    {#if isOfficialUser}
      <button
        type="button"
        class="nav-pill-btn logout-btn"
        onclick={() => {
          soundFX.playUIClick();
          userProfile.logout();
        }}
      >
        Cerrar sesión
      </button>
    {:else}
      <button
        type="button"
        class="nav-pill-btn login-btn"
        onclick={() => {
          soundFX.playUIClick();
          onGoCreateAccount();
        }}
      >
        <span>Inicio</span>
      </button>
    {/if}
  </div>
</header>

<style>
  .fifa-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 14px;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.2);
    border-radius: 12px;
    flex-shrink: 0;
    flex-wrap: wrap;
  }

  .topbar-left {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
  }

  .brand-isotipo {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    padding: 4px 10px;
    border-radius: 8px;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.35);
    font-weight: 900;
    letter-spacing: 0.06em;
  }

  .iso-lx {
    color: #00e5ff;
    font-size: 1rem;
  }

  .iso-sub {
    color: #ffd700;
    font-size: 0.72rem;
  }

  .topbar-tabs {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .top-tab {
    background: transparent;
    border: 1px solid transparent;
    color: #94a3b8;
    font-size: 0.78rem;
    font-weight: 800;
    letter-spacing: 0.05em;
    padding: 7px 11px;
    border-radius: 8px;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }

  .top-tab:hover {
    color: #e2e8f0;
    background: rgba(255, 255, 255, 0.04);
  }

  .top-tab.is-active {
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.12);
    border-color: rgba(0, 229, 255, 0.45);
  }

  .topbar-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .coins-pill,
  .region-ping-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(255, 255, 255, 0.08);
    font-size: 0.76rem;
    font-weight: 700;
    color: #cbd5e1;
  }

  .coin-dot {
    color: #ffd700;
    font-size: 0.85rem;
  }

  .coin-val {
    color: #fef08a;
  }

  .rp-region {
    color: #38bdf8;
    font-weight: 800;
  }

  .rp-sep {
    color: #475569;
  }

  .notif-wrap {
    position: relative;
  }

  .icon-pill-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.9);
    color: #cbd5e1;
    cursor: pointer;
  }

  .icon-pill-btn:hover {
    border-color: #00e5ff;
    color: #ffffff;
  }

  .notif-badge {
    position: absolute;
    top: -4px;
    right: -4px;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: #ef4444;
    color: #ffffff;
    font-size: 0.65rem;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .notif-dropdown {
    position: absolute;
    right: 0;
    top: calc(100% + 8px);
    width: 280px;
    background: #0d1524;
    border: 1px solid rgba(0, 229, 255, 0.35);
    border-radius: 10px;
    box-shadow: 0 14px 30px rgba(0, 0, 0, 0.65);
    z-index: 60;
    padding: 10px;
  }

  .notif-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.78rem;
    font-weight: 800;
    color: #e2e8f0;
    margin-bottom: 8px;
  }

  .notif-mark-btn {
    background: none;
    border: none;
    color: #38bdf8;
    font-size: 0.72rem;
    cursor: pointer;
  }

  .notif-empty {
    margin: 8px 0;
    color: #64748b;
    font-size: 0.76rem;
    text-align: center;
  }

  .notif-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 240px;
    overflow-y: auto;
  }

  .notif-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 7px 8px;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.03);
    font-size: 0.74rem;
    color: #94a3b8;
  }

  .notif-item.is-unread {
    background: rgba(0, 229, 255, 0.09);
    border-left: 2px solid #00e5ff;
  }

  .notif-item strong {
    color: #f8fafc;
    font-size: 0.76rem;
  }

  .account-mini-card {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 4px 10px 4px 6px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.95);
    border: 1px solid rgba(56, 189, 248, 0.28);
    cursor: pointer;
    text-align: left;
  }

  .account-mini-card:hover {
    border-color: #00e5ff;
  }

  .acc-meta {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 84px;
  }

  .acc-name-row {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .acc-nick {
    color: #f8fafc;
    font-size: 0.78rem;
    font-weight: 800;
    max-width: 110px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .acc-xp-bar {
    width: 100%;
    height: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
  }

  .acc-xp-fill {
    height: 100%;
    background: linear-gradient(90deg, #00e5ff, #ffd700);
  }

  .acc-guest-hint {
    font-size: 0.68rem;
    color: #94a3b8;
    font-weight: 700;
  }

  .nav-pill-btn {
    padding: 6px 11px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.92);
    color: #e2e8f0;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
  }

  .tutorial-pill-btn {
    border-color: rgba(56, 189, 248, 0.45);
    color: #67e8f9;
  }

  .login-btn {
    border-color: rgba(0, 229, 255, 0.5);
    color: #00e5ff;
  }

  .logout-btn:hover {
    border-color: rgba(239, 68, 68, 0.65);
    color: #fca5a5;
  }

  .mobile-chat-toggle {
    display: none;
  }

  @media (max-width: 1080px) {
    .mobile-chat-toggle {
      display: inline-flex;
    }
    .region-ping-pill {
      display: none;
    }
  }
</style>
