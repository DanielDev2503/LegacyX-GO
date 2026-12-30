<script lang="ts">
  import { gameUI, COMPACT_LOBBY_MEDIA_QUERY } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { chatStore } from '../state/ChatStore.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { musicPlayer } from '../../audio/MusicPlayer.svelte.js';
  import { tooltip } from '../actions/tooltip.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';
  import PlayerTagBadge from './PlayerTagBadge.svelte';
  import LobbyIcons from './LobbyIcons.svelte';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { bootstrapGameplayI18n } from '../../i18n/gameplayBootstrap.js';
  bootstrapGameplayI18n();
  interface Props {
    onGoCreateAccount: () => void;
  }
  const { onGoCreateAccount }: Props = $props();
  let isCompactTopBar = $state(false);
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
  const unreadChatTotal = $derived(
    chatStore.unreadByChannel.global + chatStore.unreadByChannel.club + chatStore.unreadByChannel.dm
  );
  const friendsOnlineCount = $derived(
    presenceStore.friends.filter((f) => presenceStore.isOnline(f.userId)).length
  );
  const inboxBadgeCount = $derived(
    userProfile.unreadNotificationCount +
      presenceStore.pendingCount +
      clubStore.pendingInvites.length
  );
  const isMusicMuted = $derived(!gameUI.settings.musicEnabled);
  function closeSideDrawers() {
    chatStore.toggleMobileDrawer(false);
    presenceStore.openDrawer(false);
    gameUI.openInboxDrawer(false);
  }
  function handleProfileClick() {
    soundFX.playUIClick();
    closeSideDrawers();
    gameUI.openProfileEditor();
  }
  function handleCoinsClick() {
    if (!isOfficialUser) return;
    soundFX.playUIClick();
    closeSideDrawers();
    gameUI.activeLobbyTab = 'shop';
  }

  function handleInventoryClick() {
    if (!isOfficialUser) return;
    soundFX.playUIClick();
    closeSideDrawers();
    gameUI.openInventoryModal();
  }

  function handleToggleChat() {
    soundFX.playUIClick();
    const next = !chatStore.isMobileLobbyDrawerOpen;
    presenceStore.openDrawer(false);
    gameUI.openInboxDrawer(false);
    chatStore.toggleMobileDrawer(next);
  }

  function handleToggleFriends() {
    soundFX.playUIClick();
    const next = !presenceStore.isDrawerOpen;
    chatStore.toggleMobileDrawer(false);
    gameUI.openInboxDrawer(false);
    presenceStore.openDrawer(next);
  }

  function handleToggleInbox() {
    soundFX.playUIClick();
    const next = !gameUI.isInboxDrawerOpen;
    chatStore.toggleMobileDrawer(false);
    presenceStore.openDrawer(false);
    gameUI.openInboxDrawer(next);
  }

  function handleToggleMusic() {
    soundFX.playUIClick();
    musicPlayer.toggleMusicEnabled(false);
  }

  function handleOpenSettings() {
    soundFX.playUIClick();
    closeSideDrawers();
    gameUI.openModal('SETTINGS');
  }
</script>

<header class="hud-topbar">
  <!-- CÁPSULA UNIFICADA SUPERIOR IZQUIERDA (fiel al boceto) -->
  <div class="profile-capsule-shell" class:is-guest={!isOfficialUser}>
    <div class="capsule-top-band">
      <button
        type="button"
        class="profile-main-btn"
        data-testid="topbar-profile-btn"
        onclick={handleProfileClick}
        title={i18nState.lobby.topBarEditProfile}
      >
        <div class="capsule-avatar">
          <AvatarWithFrame
            avatarUrl={isOfficialUser ? userProfile.avatarUrl : null}
            avatarPresetId={isOfficialUser ? userProfile.avatarPresetId : null}
            fallbackText={isOfficialUser
              ? userProfile.username || gameUI.nickname
              : gameUI.avatarValue || 'INV'}
            frameId={isOfficialUser ? userProfile.equippedFrameId : 'frame_default'}
            level={userProfile.level}
            prestige={userProfile.prestige}
            size={isCompactTopBar ? 'sm' : 'md'}
            showLevelBadge={false}
          />
        </div>

        <div class="capsule-identity">
          <div class="capsule-head-row">
            <span class="acc-nick"
              >{userProfile.username || gameUI.nickname || i18nState.lobby.rankingColPlayer}</span
            >
            {#if isOfficialUser}
              <span class="acc-level-pill">
                {#if userProfile.prestige > 0}P{userProfile.prestige}·{/if}Lv. {userProfile.level}
              </span>
            {:else}
              <span class="acc-guest-badge">{i18nState.lobby.topBarGuestBadge}</span>
            {/if}
          </div>

          <div class="capsule-sub-row">
            {#if isOfficialUser}
              {#if userProfile.equippedTagId}
                <span class="acc-tag-wrap">
                  <PlayerTagBadge tagId={userProfile.equippedTagId} compact={true} />
                </span>
              {:else}
                <span class="acc-no-tag">{i18nState.lobby.topBarEditProfile}</span>
              {/if}
            {:else}
              <span class="acc-guest-sub"
                >{i18nState.lobby.topBarGuestBadge} · {i18nState.lobby.topBarEditProfile}</span
              >
            {/if}
          </div>
        </div>
      </button>

      <div class="capsule-divider" aria-hidden="true"></div>

      <div class="capsule-actions-col">
        {#if isOfficialUser}
          <button
            type="button"
            class="coins-tile-btn"
            data-testid="topbar-coins-btn"
            onclick={handleCoinsClick}
            title={i18nState.lobby.topBarCredits}
          >
            <span class="coin-val">{i18nState.formatNumber(userProfile.coins)}</span>
            <span class="coin-gem" aria-hidden="true">◈</span>
          </button>
          <button
            type="button"
            class="inventory-tile-btn"
            data-testid="topbar-inventory-btn"
            onclick={handleInventoryClick}
            title={i18nState.lobby.navInventory}
          >
            <LobbyIcons name="inventory" size={isCompactTopBar ? 13 : 14} />
            <span>{i18nState.lobby.navInventory}</span>
          </button>
        {:else}
          <button
            type="button"
            class="guest-login-cta"
            data-testid="topbar-login-btn"
            onclick={() => {
              soundFX.playUIClick();
              closeSideDrawers();
              onGoCreateAccount();
            }}
          >
            {i18nState.lobby.topBarSignIn}
          </button>
        {/if}
      </div>
    </div>

    {#if isOfficialUser}
      <div
        class="capsule-xp-track"
        title={`${i18nState.formatTemplate(i18nState.lobby.topBarLevel, { level: userProfile.level })} · ${userProfile.levelProgress.xpInLevel}/${userProfile.levelProgress.xpForNextLevel} XP (${userProfile.levelProgress.progressPct}%)`}
      >
        <div class="capsule-xp-fill" style:width="{userProfile.levelProgress.progressPct}%"></div>
      </div>
    {/if}
  </div>

  <!-- BLOQUE DERECHO: 4 Utilidades Rápidas (Chat, Amigos, Buzón, Ajustes) -->
  <nav class="hud-utils" aria-label={i18nState.lobby.navSettings}>
    <button
      type="button"
      class="util-icon-btn"
      class:is-active={chatStore.isMobileLobbyDrawerOpen}
      data-testid="topbar-chat-btn"
      aria-label={i18nState.lobby.chatTitle}
      aria-haspopup="dialog"
      aria-expanded={chatStore.isMobileLobbyDrawerOpen}
      aria-controls="lobby-chat-drawer-dialog"
      use:tooltip={i18nState.lobby.chatTitle}
      onclick={handleToggleChat}
    >
      <LobbyIcons
        name="chat"
        size={isCompactTopBar ? 18 : 20}
        active={chatStore.isMobileLobbyDrawerOpen}
      />
      {#if unreadChatTotal > 0}
        <span class="util-badge is-cyan">{unreadChatTotal > 9 ? '9+' : unreadChatTotal}</span>
      {/if}
    </button>

    <button
      type="button"
      class="util-icon-btn"
      class:is-active={presenceStore.isDrawerOpen}
      data-testid="topbar-friends-btn"
      aria-label={i18nState.lobby.navSocial}
      aria-haspopup="dialog"
      aria-expanded={presenceStore.isDrawerOpen}
      aria-controls="social-drawer-dialog"
      use:tooltip={i18nState.lobby.socialTitle}
      onclick={handleToggleFriends}
    >
      <LobbyIcons
        name="friends"
        size={isCompactTopBar ? 18 : 20}
        active={presenceStore.isDrawerOpen}
      />
      {#if isOfficialUser && friendsOnlineCount > 0}
        <span class="util-badge is-online"
          >{friendsOnlineCount > 9 ? '9+' : friendsOnlineCount}</span
        >
      {/if}
    </button>

    <button
      type="button"
      class="util-icon-btn"
      class:is-active={gameUI.isInboxDrawerOpen}
      data-testid="topbar-inbox-btn"
      aria-label={i18nState.lobby.navInbox}
      aria-haspopup="dialog"
      aria-expanded={gameUI.isInboxDrawerOpen}
      aria-controls="inbox-drawer-dialog"
      use:tooltip={i18nState.lobby.inboxTitle}
      onclick={handleToggleInbox}
    >
      <LobbyIcons name="inbox" size={isCompactTopBar ? 18 : 20} active={gameUI.isInboxDrawerOpen} />
      {#if isOfficialUser && inboxBadgeCount > 0}
        <span class="util-badge">{inboxBadgeCount > 9 ? '9+' : inboxBadgeCount}</span>
      {/if}
    </button>

    <button
      type="button"
      class="util-icon-btn"
      class:is-muted-music={isMusicMuted}
      data-testid="topbar-music-btn"
      aria-label={i18nState.settings.audioMusicVolume}
      aria-pressed={isMusicMuted}
      use:tooltip={i18nState.settings.audioMusicVolume}
      onclick={handleToggleMusic}
    >
      <LobbyIcons
        name={isMusicMuted ? 'music_off' : 'music_on'}
        size={isCompactTopBar ? 18 : 20}
        active={!isMusicMuted}
      />
    </button>

    <button
      type="button"
      class="util-icon-btn"
      data-testid="topbar-settings-btn"
      aria-label={i18nState.lobby.navSettings}
      use:tooltip={i18nState.lobby.navSettings}
      onclick={handleOpenSettings}
    >
      <LobbyIcons name="settings" size={isCompactTopBar ? 18 : 20} />
    </button>
  </nav>
</header>

<style>
  .hud-topbar {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    flex-shrink: 0;
    position: relative;
    z-index: 30;
  }
  .profile-capsule-shell {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px 14px 8px 12px;
    background: linear-gradient(155deg, rgba(14, 24, 42, 0.98) 0%, rgba(8, 14, 26, 0.97) 100%);
    border-right: 1px solid rgba(56, 189, 248, 0.34);
    border-bottom: 1px solid rgba(56, 189, 248, 0.34);
    border-bottom-right-radius: 24px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    min-width: 0;
    max-width: min(560px, 68vw);
  }
  .capsule-top-band {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .profile-main-btn {
    display: flex;
    align-items: center;
    gap: 10px;
    border: none;
    background: transparent;
    padding: 0;
    margin: 0;
    color: #f8fafc;
    cursor: pointer;
    text-align: left;
    min-width: 0;
  }
  .profile-main-btn:hover .acc-nick {
    color: #7dd3fc;
  }
  .capsule-avatar {
    flex-shrink: 0;
  }
  .capsule-identity {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    width: clamp(142px, 19vw, 224px);
  }
  .capsule-head-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .acc-nick {
    font-family: 'Rajdhani', 'Inter', system-ui, sans-serif;
    font-size: 1.08rem;
    line-height: 1.15;
    font-weight: 800;
    letter-spacing: 0.02em;
    color: #f8fafc;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .acc-level-pill {
    flex-shrink: 0;
    font-family: 'Rajdhani', 'Inter', system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
    font-size: 0.76rem;
    font-weight: 800;
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.34);
    border-radius: 6px;
    padding: 1px 7px;
  }

  .acc-guest-badge {
    flex-shrink: 0;
    font-size: 0.64rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #cbd5e1;
    background: rgba(148, 163, 184, 0.14);
    border: 1px solid rgba(148, 163, 184, 0.3);
    border-radius: 5px;
    padding: 1px 6px;
  }

  .capsule-sub-row {
    display: flex;
    align-items: center;
    min-height: 17px;
    overflow: hidden;
  }

  .acc-tag-wrap {
    display: inline-flex;
    max-width: 100%;
  }

  .acc-no-tag,
  .acc-guest-sub {
    font-size: 0.69rem;
    font-weight: 600;
    color: #94a3b8;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .capsule-divider {
    width: 1px;
    align-self: stretch;
    background: rgba(56, 189, 248, 0.24);
    flex-shrink: 0;
  }

  .capsule-actions-col {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .coins-tile-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 25px;
    padding: 1px 10px;
    border-radius: 7px;
    background: rgba(250, 204, 21, 0.13);
    border: 1px solid rgba(250, 204, 21, 0.4);
    color: #fde047;
    font-family: 'Rajdhani', 'Inter', system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
    font-size: 0.94rem;
    font-weight: 800;
    cursor: pointer;
    transition:
      background 0.15s ease,
      border-color 0.15s ease;
  }

  .coins-tile-btn:hover {
    background: rgba(250, 204, 21, 0.22);
    border-color: #facc15;
  }

  .coin-gem {
    color: #facc15;
    font-size: 0.88rem;
    line-height: 1;
  }

  .inventory-tile-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 24px;
    padding: 1px 10px;
    border-radius: 7px;
    background: rgba(0, 229, 255, 0.11);
    border: 1px solid rgba(56, 189, 248, 0.34);
    color: #7dd3fc;
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.02em;
    cursor: pointer;
    transition:
      background 0.15s ease,
      color 0.15s ease,
      border-color 0.15s ease;
  }

  .inventory-tile-btn:hover {
    background: rgba(0, 229, 255, 0.22);
    border-color: #00e5ff;
    color: #f8fafc;
  }

  .guest-login-cta {
    min-height: 34px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid rgba(0, 229, 255, 0.45);
    background: linear-gradient(135deg, rgba(14, 165, 233, 0.28), rgba(0, 229, 255, 0.18));
    color: #f8fafc;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
  }

  .guest-login-cta:hover {
    background: linear-gradient(135deg, #0ea5e9, #00e5ff);
    color: #04101d;
  }

  .capsule-xp-track {
    height: 6px;
    width: calc(100% - 8px);
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.24);
    overflow: hidden;
  }

  .capsule-xp-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #0ea5e9 0%, #00e5ff 60%, #10b981 100%);
    transition: width 0.35s ease;
  }

  .hud-utils {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px 7px 14px;
    background: rgba(10, 17, 29, 0.96);
    border-left: 1px solid rgba(56, 189, 248, 0.26);
    border-bottom: 1px solid rgba(56, 189, 248, 0.26);
    border-bottom-left-radius: 18px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.36);
  }

  .util-icon-btn {
    position: relative;
    width: 38px;
    height: 38px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.88);
    color: #cbd5e1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition:
      border-color 0.15s ease,
      background 0.15s ease,
      color 0.15s ease;
  }

  .util-icon-btn:hover {
    border-color: rgba(0, 229, 255, 0.55);
    color: #f8fafc;
    background: rgba(19, 32, 52, 0.96);
  }

  .util-icon-btn.is-active {
    border-color: #00e5ff;
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.15);
  }

  .util-icon-btn.is-muted-music {
    border-color: rgba(239, 68, 68, 0.55);
    color: #f87171;
    background: rgba(239, 68, 68, 0.14);
  }

  .util-badge {
    position: absolute;
    top: -3px;
    right: -3px;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: #ef4444;
    color: #fff;
    font-size: 0.62rem;
    font-weight: 900;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    outline: 2px solid #09101c;
  }

  .util-badge.is-cyan {
    background: #0ea5e9;
  }

  .util-badge.is-online {
    background: #10b981;
    color: #03150e;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .hud-topbar {
      gap: 6px;
    }

    .profile-capsule-shell {
      gap: 3px;
      padding: 5px 12px 6px 8px;
      border-bottom-right-radius: 18px;
    }

    .capsule-top-band {
      gap: 7px;
    }

    .profile-main-btn {
      gap: 7px;
    }

    .capsule-identity {
      width: clamp(132px, 27vw, 190px);
      gap: 2px;
    }

    .acc-nick {
      font-size: 0.92rem;
    }

    .acc-level-pill {
      font-size: 0.68rem;
      padding: 0 5px;
    }

    .capsule-sub-row {
      min-height: 14px;
    }

    .acc-no-tag,
    .acc-guest-sub {
      font-size: 0.62rem;
    }

    .capsule-actions-col {
      gap: 3px;
    }

    .coins-tile-btn {
      min-height: 21px;
      padding: 1px 8px;
      font-size: 0.78rem;
    }

    .inventory-tile-btn {
      min-height: 20px;
      padding: 1px 7px;
      font-size: 0.64rem;
    }

    .guest-login-cta {
      min-height: 28px;
      padding: 0 9px;
      font-size: 0.7rem;
    }

    .capsule-xp-track {
      height: 5px;
      width: calc(100% - 6px);
    }

    .hud-utils {
      gap: 4px;
      padding: 5px 6px 5px 8px;
      border-bottom-left-radius: 14px;
    }

    .util-icon-btn {
      width: 31px;
      height: 31px;
      border-radius: 8px;
      touch-action: manipulation;
    }

    .util-badge {
      top: -2px;
      right: -2px;
      min-width: 15px;
      height: 15px;
      font-size: 0.58rem;
    }
  }
</style>
