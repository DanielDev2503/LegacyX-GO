<script lang="ts">
  import {
    gameUI,
    LOBBY_TABS,
    COMPACT_LOBBY_MEDIA_QUERY,
    type LobbyTabType
  } from '../state/gameUI.svelte.js';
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
  let isCompactTopBar = $state(false);
  let confirmingMobileLogout = $state(false);
  let logoutConfirmTimer: ReturnType<typeof setTimeout> | null = null;

  function handleLogoutClick() {
    soundFX.playUIClick();
    if (isCompactTopBar && !confirmingMobileLogout) {
      confirmingMobileLogout = true;
      if (logoutConfirmTimer) clearTimeout(logoutConfirmTimer);
      logoutConfirmTimer = setTimeout(() => {
        confirmingMobileLogout = false;
      }, 3000);
      return;
    }
    if (logoutConfirmTimer) clearTimeout(logoutConfirmTimer);
    confirmingMobileLogout = false;
    userProfile.logout();
  }

  $effect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(COMPACT_LOBBY_MEDIA_QUERY);
    const sync = () => {
      isCompactTopBar = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  });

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
      {#each LOBBY_TABS as tab (tab.id)}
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
        size={isCompactTopBar ? 'xs' : 'sm'}
        showLevelBadge={false}
      />
      <div class="acc-meta">
        <div class="acc-name-row">
          <span class="acc-nick">{userProfile.username || gameUI.nickname}</span>
          {#if isOfficialUser}
            <span class="acc-lvl-inline">
              {#if userProfile.prestige > 0}P{userProfile.prestige}·{/if}Nv.{userProfile.level}
            </span>
          {/if}
          {#if isOfficialUser && userProfile.equippedTagId && !isCompactTopBar}
            <span class="acc-tag-wrap">
              <PlayerTagBadge tagId={userProfile.equippedTagId} compact={true} />
            </span>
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
      aria-label="Ver tutorial de controles y modos"
      title="Ver tutorial de controles y modos"
      onclick={() => {
        soundFX.playUIClick();
        onOpenTutorial();
      }}
    >
      <span>?{#if !isCompactTopBar}<span class="tutorial-lbl"> Tutorial</span>{/if}</span>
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
        class:is-confirming={confirmingMobileLogout}
        onclick={handleLogoutClick}
      >
        {isCompactTopBar ? (confirmingMobileLogout ? '¿Salir?' : 'Salir') : 'Cerrar sesión'}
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
        <span>{isCompactTopBar ? 'Entrar' : 'Inicio'}</span>
      </button>
    {/if}
  </div>
</header>

<style>
  .fifa-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 7px 12px;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.2);
    border-radius: 12px;
    flex-shrink: 0;
    flex-wrap: nowrap;
  }

  @media (max-width: 1140px) {
    .fifa-topbar {
      flex-wrap: wrap;
    }
    .topbar-right {
      flex-wrap: wrap;
    }
  }

  .topbar-left {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: nowrap;
    min-width: 0;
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
    gap: 3px;
    flex-wrap: nowrap;
  }

  .top-tab {
    background: transparent;
    border: 1px solid transparent;
    color: #94a3b8;
    font-size: 0.74rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    padding: 6px 9px;
    border-radius: 8px;
    cursor: pointer;
    white-space: nowrap;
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
    flex-wrap: nowrap;
    flex-shrink: 0;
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
    touch-action: pan-y;
  }

  .acc-lvl-inline {
    font-size: 0.65rem;
    font-weight: 800;
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.12);
    padding: 1px 4px;
    border-radius: 4px;
    flex-shrink: 0;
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
    min-width: 72px;
  }

  .acc-name-row {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    overflow: hidden;
  }

  .acc-nick {
    color: #f8fafc;
    font-size: 0.78rem;
    font-weight: 800;
    min-width: 0;
    flex: 1 1 auto;
    max-width: 112px;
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
    border-color: rgba(148, 163, 184, 0.35);
    color: #cbd5e1;
  }

  .login-btn {
    border-color: rgba(0, 229, 255, 0.5);
    color: #00e5ff;
  }

  .logout-btn {
    border-color: rgba(248, 113, 113, 0.42);
    color: #fca5a5;
    margin-left: 4px;
  }

  .logout-btn:hover,
  .logout-btn.is-confirming {
    border-color: rgba(239, 68, 68, 0.75);
    background: rgba(239, 68, 68, 0.16);
    color: #fca5a5;
  }

  .mobile-chat-toggle {
    display: none;
  }

  @media (min-width: 961px) and (max-width: 1380px) {
    .fifa-topbar {
      gap: 8px;
      padding: 6px 10px;
    }
    .topbar-left {
      gap: 6px;
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
    }
    .topbar-right {
      gap: 5px;
      flex-shrink: 0;
    }
    .brand-isotipo {
      padding: 4px 6px;
      flex-shrink: 0;
    }
    .iso-lx {
      font-size: 0.9rem;
    }
    .iso-sub {
      font-size: 0.65rem;
    }
    .topbar-tabs {
      gap: 2px;
      flex-shrink: 0;
    }
    .top-tab {
      font-size: 0.66rem;
      padding: 5px 6px;
      letter-spacing: 0.02em;
    }
    .coins-pill,
    .region-ping-pill {
      padding: 4px 7px;
      font-size: 0.7rem;
      gap: 4px;
    }
    .nav-pill-btn {
      padding: 5px 8px;
      font-size: 0.7rem;
      white-space: nowrap;
    }
    .tutorial-lbl {
      display: none;
    }
    .icon-pill-btn {
      width: 30px;
      height: 30px;
    }
    .account-mini-card {
      gap: 6px;
      padding: 3px 8px 3px 5px;
      max-width: 245px;
      min-width: 0;
      overflow: hidden;
      flex-shrink: 1;
    }
    .acc-tag-wrap {
      display: none;
    }
    .acc-meta {
      min-width: 0;
    }
    .acc-nick {
      max-width: 140px;
      font-size: 0.75rem;
    }
    .acc-lvl-inline {
      font-size: 0.62rem;
      padding: 1px 4px;
    }
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .fifa-topbar {
      padding: 4px 8px;
      gap: 6px;
      flex-wrap: nowrap;
      min-height: 44px;
      border-radius: 10px;
    }
    .topbar-left {
      flex: 1 1 auto;
      min-width: 0;
      gap: 6px;
      flex-wrap: nowrap;
    }
    .topbar-right {
      flex-shrink: 0;
      gap: 6px;
      flex-wrap: nowrap;
    }
    .topbar-tabs {
      display: none;
    }
    .region-ping-pill {
      padding: 4px 8px;
      font-size: 0.68rem;
      white-space: nowrap;
    }
    .brand-isotipo {
      padding: 4px 7px;
      flex-shrink: 0;
    }
    .iso-lx {
      font-size: 0.86rem;
    }
    .iso-sub {
      font-size: 0.64rem;
    }
    .account-mini-card {
      flex: 0 1 auto;
      min-width: 0;
      max-width: 196px;
      padding: 3px 8px 3px 5px;
      gap: 6px;
    }
    .acc-meta {
      min-width: 0;
      gap: 2px;
    }
    .acc-nick {
      max-width: 112px;
      font-size: 0.72rem;
    }
    .coins-pill {
      padding: 4px 8px;
      min-height: 36px;
      box-sizing: border-box;
      font-size: 0.72rem;
      gap: 4px;
    }
    .icon-pill-btn {
      width: 36px;
      height: 36px;
      touch-action: manipulation;
    }
    .notif-badge {
      top: 1px;
      right: 1px;
      min-width: 15px;
      height: 15px;
      font-size: 0.6rem;
    }
    .tutorial-pill-btn {
      width: 36px;
      height: 36px;
      padding: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .nav-pill-btn {
      min-height: 36px;
      padding: 0 9px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 0.72rem;
      white-space: nowrap;
      touch-action: manipulation;
    }
    .mobile-chat-toggle {
      display: inline-flex;
    }
    .notif-dropdown {
      position: fixed;
      top: max(50px, calc(var(--sat, 0px) + 50px));
      right: max(8px, var(--sar, 0px));
      width: min(280px, calc(100vw - 16px));
      max-height: calc(100dvh - max(56px, calc(var(--sat, 0px) + 54px)) - max(8px, var(--sab, 0px)));
      overflow-y: auto;
      touch-action: pan-y;
    }
  }

  @media (max-width: 780px) {
    .region-ping-pill {
      display: none;
    }
  }

  @media (max-width: 540px) {
    .fifa-topbar {
      flex-wrap: wrap;
    }
    .topbar-right {
      flex-wrap: wrap;
      justify-content: flex-end;
    }
  }
</style>
