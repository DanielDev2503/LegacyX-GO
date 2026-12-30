<script lang="ts">
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { chatStore } from '../state/ChatStore.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { gameUI, type RoomInfo } from '../state/gameUI.svelte.js';
  import { gameApp } from '../../net/GameApp.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';
  import SocialShareLinkBox from './SocialShareLinkBox.svelte';
  import { accessibleDialog } from '../actions/accessibleDialog.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import {
    resolveAnalyticsPlatform,
    resolveRoomMode,
    trackEvent
  } from '../../analytics/analytics.js';

  const { onGoCreateAccount }: { onGoCreateAccount?: () => void } = $props();

  let searchQuery = $state('');
  let searchResults = $state<
    Array<{
      id: string;
      username: string;
      avatar_url: string | null;
      avatar_preset_id: string;
      equipped_frame_id: string;
      equipped_tag_id: string | null;
      level: number;
      prestige: number;
      elo: number;
    }>
  >([]);
  let isSearching = $state(false);
  let searchStatus = $state<string | null>(null);
  let expandedFriendId = $state<string | null>(null);
  let confirmRemoveId = $state<string | null>(null);
  let removeTimer: ReturnType<typeof setTimeout> | null = null;

  function handleRemoveFriendClick(userId: string) {
    soundFX.playUIClick();
    if (confirmRemoveId !== userId) {
      confirmRemoveId = userId;
      if (removeTimer) clearTimeout(removeTimer);
      removeTimer = setTimeout(() => {
        confirmRemoveId = null;
      }, 3200);
      return;
    }
    if (removeTimer) clearTimeout(removeTimer);
    confirmRemoveId = null;
    void presenceStore.removeFriend(userId);
  }

  async function handlePlayerSearch(e: SubmitEvent) {
    e.preventDefault();
    searchStatus = null;
    const clean = searchQuery.trim();
    if (clean.length < 2) {
      searchResults = [];
      searchStatus = 'Escribe al menos 2 caracteres para buscar.';
      return;
    }
    isSearching = true;
    try {
      const list = await presenceStore.searchPlayers(clean);
      searchResults = list.filter((p) => p.id !== userProfile.id);
      if (searchResults.length === 0) {
        searchStatus = `No se encontraron jugadores con "${clean}".`;
      }
    } finally {
      isSearching = false;
    }
  }

  async function handleQuickAddFriend(targetId: string, targetUsername: string) {
    soundFX.playUIClick();
    searchStatus = null;
    const res = await presenceStore.sendFriendRequest(targetId, targetUsername);
    searchStatus = res.ok
      ? `Solicitud enviada a ${targetUsername}.`
      : res.error || 'No se pudo enviar la solicitud.';
  }

  async function handlePrivacyChange(mode: 'all' | 'friends' | 'none') {
    soundFX.playUIClick();
    const res = await presenceStore.updateDmPrivacy(mode);
    if (!res.ok) {
      searchStatus = res.error || 'No se pudo guardar privacidad de DM.';
    }
  }

  function findOpenRoom(roomId?: string): RoomInfo | null {
    if (!roomId) return null;
    return gameUI.rooms.find((r) => r.id === roomId) ?? null;
  }

  async function joinFriendRoom(roomId: string) {
    soundFX.playUIClick();
    presenceStore.openDrawer(false);
    const room = findOpenRoom(roomId);
    if (room?.isPrivate) {
      gameUI.pendingPasswordRoom = room;
      gameUI.openModal('PASSWORD_PROMPT');
      return;
    }
    const ok = await gameApp.joinRoom(roomId);
    if (ok) {
      trackEvent('join_room', {
        mode: resolveRoomMode(room?.maxPlayers ?? 12),
        is_private: Boolean(room?.isPrivate),
        stadium: room?.stadium || 'mediano',
        platform: resolveAnalyticsPlatform()
      });
      gameUI.navigateTo('IN_GAME');
      gameUI.clearModalStack();
      gameUI.openModal('TEAM_SELECT');
    } else {
      gameUI.lobbyError = gameApp.lastJoinError || 'No se pudo unir a la sala del amigo.';
    }
  }
</script>

{#if presenceStore.isDrawerOpen}
  <div
    class="social-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) presenceStore.openDrawer(false);
    }}
  >
    <div
      id="social-drawer-dialog"
      class="social-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={i18nState.lobby.socialTitle || 'Panel social'}
      use:accessibleDialog={{ modal: true, onClose: () => presenceStore.openDrawer(false) }}
    >
      <header class="sd-head">
        <div>
          <span class="sd-kicker">{i18nState.lobby.navSocial.toUpperCase()}</span>
          <h3>{i18nState.lobby.socialTitle}</h3>
        </div>
        <button
          type="button"
          class="sd-close"
          aria-label={i18nState.lobby.close || 'Cerrar panel social'}
          onclick={() => presenceStore.openDrawer(false)}>✕</button
        >
      </header>

      <div class="sd-body custom-scrollbar">
        {#if userProfile.isGuest || !userProfile.isAuthenticated}
          <div class="sd-guest-box">
            <strong>{i18nState.lobby.socialTitle}</strong>
            <p>{i18nState.lobby.missionsGuestNotice}</p>
            {#if onGoCreateAccount}
              <button
                type="button"
                class="sd-btn ok"
                onclick={() => {
                  soundFX.playUIClick();
                  presenceStore.openDrawer(false);
                  onGoCreateAccount?.();
                }}
              >
                Iniciar sesión / Crear cuenta
              </button>
            {/if}
          </div>
        {:else}
          <SocialShareLinkBox />
          <section class="sd-sec">
            <h4>Buscar Jugador</h4>
            <form class="sd-search-form" onsubmit={handlePlayerSearch}>
              <input
                type="text"
                maxlength="15"
                placeholder="Buscar nick para agregar..."
                bind:value={searchQuery}
              />
              <button type="submit" class="sd-btn ok" disabled={isSearching}>
                {isSearching ? '...' : 'Buscar'}
              </button>
            </form>
            {#if searchStatus}
              <p class="sd-feedback">{searchStatus}</p>
            {/if}
            {#if searchResults.length > 0}
              <div class="sd-search-list">
                {#each searchResults as p (p.id)}
                  {@const rel = presenceStore.getRelationshipStatus(p.id)}
                  <div class="sd-row">
                    <AvatarWithFrame
                      avatarUrl={p.avatar_url}
                      avatarPresetId={p.avatar_preset_id}
                      fallbackText={p.username}
                      frameId={p.equipped_frame_id}
                      level={p.level}
                      prestige={p.prestige}
                      size="xs"
                      showLevelBadge={false}
                    />
                    <div class="sd-info">
                      <strong>{p.username}</strong>
                      <span>Nv.{p.level} · {p.elo} ELO</span>
                    </div>
                    <div class="sd-acts">
                      {#if rel === 'friends'}
                        <span class="sd-chip">Amigos ✓</span>
                        <button
                          type="button"
                          class="sd-btn ok"
                          onclick={() => {
                            chatStore.openDmWith(p.id, p.username);
                            presenceStore.openDrawer(false);
                          }}>💬</button
                        >
                      {:else if rel === 'outgoing'}
                        <span class="sd-chip">Enviada</span>
                      {:else if rel === 'incoming'}
                        <span class="sd-chip">Pendiente</span>
                      {:else if rel !== 'blocked'}
                        <button
                          type="button"
                          class="sd-btn ok"
                          onclick={() => handleQuickAddFriend(p.id, p.username)}
                        >
                          Añadir
                        </button>
                      {/if}
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </section>

          {#if clubStore.pendingInvites.length > 0}
            <section class="sd-sec">
              <h4>Invitaciones de Club ({clubStore.pendingInvites.length})</h4>
              {#each clubStore.pendingInvites as inv (inv.id)}
                <div class="sd-row">
                  <div class="sd-info">
                    <strong>[{inv.club?.acronym ?? 'CLB'}] {inv.club?.name ?? 'Club'}</strong>
                    <span>Te invitaron a unirte</span>
                  </div>
                  <div class="sd-acts">
                    <button
                      type="button"
                      class="sd-btn ok"
                      onclick={() => clubStore.respondClubInvite(inv.id, true)}
                    >
                      Aceptar
                    </button>
                    <button
                      type="button"
                      class="sd-btn"
                      onclick={() => clubStore.respondClubInvite(inv.id, false)}
                    >
                      Rechazar
                    </button>
                  </div>
                </div>
              {/each}
            </section>
          {/if}

          {#if presenceStore.incomingRequests.length > 0}
            <section class="sd-sec">
              <h4>Solicitudes de Amistad ({presenceStore.incomingRequests.length})</h4>
              {#each presenceStore.incomingRequests as req (req.friendshipId)}
                <div class="sd-row">
                  <div class="sd-info">
                    <strong>{req.username}</strong>
                    <span>Nv. {req.level}</span>
                  </div>
                  <div class="sd-acts">
                    <button
                      type="button"
                      class="sd-btn ok"
                      onclick={() =>
                        presenceStore.respondFriendRequest(req.friendshipId, 'accept', req.userId)}
                    >
                      Aceptar
                    </button>
                    <button
                      type="button"
                      class="sd-btn"
                      onclick={() =>
                        presenceStore.respondFriendRequest(req.friendshipId, 'reject', req.userId)}
                    >
                      Rechazar
                    </button>
                  </div>
                </div>
              {/each}
            </section>
          {/if}

          <section class="sd-sec">
            <h4>Amigos ({presenceStore.friends.length})</h4>
            {#if presenceStore.friends.length === 0}
              <p class="sd-empty">
                Aún no tienes amigos añadidos. Haz clic en cualquier jugador para agregarlo.
              </p>
            {:else}
              {#each presenceStore.friends as f (f.userId)}
                {@const pres = presenceStore.getPresence(f.userId)}
                {@const joinable = Boolean(
                  pres && pres.status === 'in_room' && pres.roomId && !pres.isFull
                )}
                <div class="sd-friend-wrap">
                  <div class="sd-row">
                    <AvatarWithFrame
                      avatarUrl={f.avatarUrl}
                      avatarPresetId={f.avatarPresetId}
                      fallbackText={f.username}
                      frameId={f.equippedFrameId}
                      level={f.level}
                      prestige={f.prestige}
                      size="xs"
                      showLevelBadge={false}
                    />
                    <div class="sd-info">
                      <strong>
                        <span class="pres-dot" class:is-online={Boolean(pres)}></span>
                        {f.username}
                      </strong>
                      <span>
                        {#if !pres}
                          Desconectado
                        {:else if pres.status === 'in_room'}
                          En Sala: {pres.roomName || pres.roomId}
                        {:else if pres.status === 'training'}
                          Entrenando
                        {:else}
                          En Lobby
                        {/if}
                      </span>
                    </div>
                    <div class="sd-acts">
                      <button
                        type="button"
                        class="sd-btn ok"
                        title="Enviar mensaje privado"
                        onclick={() => {
                          soundFX.playUIClick();
                          chatStore.openDmWith(f.userId, f.username);
                          presenceStore.openDrawer(false);
                        }}
                      >
                        💬
                      </button>
                      {#if joinable && pres?.roomId}
                        <button
                          type="button"
                          class="sd-btn join"
                          onclick={() => joinFriendRoom(pres.roomId!)}
                        >
                          Unirse
                        </button>
                      {/if}
                      <button
                        type="button"
                        class="sd-btn more"
                        class:is-open={expandedFriendId === f.userId}
                        aria-label="Gestionar amigo"
                        onclick={() => {
                          soundFX.playUIClick();
                          expandedFriendId = expandedFriendId === f.userId ? null : f.userId;
                          confirmRemoveId = null;
                        }}
                      >
                        ⋯
                      </button>
                    </div>
                  </div>
                  {#if expandedFriendId === f.userId}
                    <div class="sd-friend-more">
                      <button
                        type="button"
                        class="sd-btn warn"
                        class:is-confirming={confirmRemoveId === f.userId}
                        onclick={() => handleRemoveFriendClick(f.userId)}
                      >
                        {confirmRemoveId === f.userId ? '¿Confirmar quitar amigo?' : 'Quitar amigo'}
                      </button>
                    </div>
                  {/if}
                </div>
              {/each}
            {/if}
          </section>

          {#if presenceStore.outgoingRequests.length > 0}
            <section class="sd-sec">
              <h4>Solicitudes Enviadas ({presenceStore.outgoingRequests.length})</h4>
              {#each presenceStore.outgoingRequests as req (req.friendshipId)}
                <div class="sd-row">
                  <div class="sd-info">
                    <strong>{req.username}</strong>
                    <span>Esperando respuesta</span>
                  </div>
                  <button
                    type="button"
                    class="sd-btn warn"
                    onclick={() => presenceStore.removeFriend(req.userId)}
                  >
                    Cancelar
                  </button>
                </div>
              {/each}
            </section>
          {/if}

          {#if presenceStore.blockedUsers.length > 0}
            <section class="sd-sec">
              <h4>Bloqueados ({presenceStore.blockedUsers.length})</h4>
              {#each presenceStore.blockedUsers as blk (blk.userId)}
                <div class="sd-row">
                  <div class="sd-info">
                    <strong>{blk.username}</strong>
                  </div>
                  <button
                    type="button"
                    class="sd-btn"
                    onclick={() => presenceStore.unblockUser(blk.userId)}
                  >
                    Desbloquear
                  </button>
                </div>
              {/each}
            </section>
          {/if}

          <section class="sd-sec sd-sec-privacy">
            <h4>Privacidad de Privados (DM)</h4>
            <div class="sd-privacy-row">
              <button
                type="button"
                class="sd-btn"
                class:ok={userProfile.allowDmFrom === 'all'}
                onclick={() => handlePrivacyChange('all')}>Todos</button
              >
              <button
                type="button"
                class="sd-btn"
                class:ok={userProfile.allowDmFrom === 'friends'}
                onclick={() => handlePrivacyChange('friends')}>Solo amigos</button
              >
              <button
                type="button"
                class="sd-btn"
                class:ok={userProfile.allowDmFrom === 'none'}
                onclick={() => handlePrivacyChange('none')}>Nadie</button
              >
            </div>
          </section>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .social-backdrop {
    position: fixed;
    inset: 0;
    z-index: 85;
    background: rgba(3, 7, 15, 0.8);
    display: flex;
    justify-content: flex-end;
  }
  .social-drawer {
    width: min(380px, 94vw);
    height: 100%;
    height: 100dvh;
    max-height: 100dvh;
    box-sizing: border-box;
    background: #0a101a;
    border-left: 1px solid rgba(0, 229, 255, 0.35);
    display: flex;
    flex-direction: column;
    padding: max(8px, var(--sat, 0px)) max(12px, var(--sar, 0px)) max(8px, var(--sab, 0px)) 12px;
    gap: 6px;
    color: #f8fafc;
  }
  .sd-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .sd-kicker {
    display: block;
    font-size: 0.64rem;
    font-weight: 800;
    color: #00e5ff;
  }
  .sd-head h3 {
    margin: 2px 0 0;
    font-size: 0.98rem;
  }
  .sd-close {
    min-width: 36px;
    min-height: 36px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.85);
    color: #cbd5e1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    touch-action: manipulation;
  }

  .sd-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .sd-sec h4 {
    margin: 0 0 4px;
    font-size: 0.68rem;
    color: #94a3b8;
    text-transform: uppercase;
  }

  .sd-empty {
    margin: 0;
    font-size: 0.76rem;
    color: var(--ui-text-secondary-dark, #94a3b8);
  }

  .sd-guest-box {
    background: rgba(15, 23, 42, 0.85);
    border: 1px dashed rgba(56, 189, 248, 0.35);
    border-radius: 10px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sd-guest-box p {
    margin: 0;
    font-size: 0.76rem;
    line-height: 1.4;
    color: #94a3b8;
  }

  .sd-friend-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 4px;
  }

  .sd-friend-wrap .sd-row {
    margin-bottom: 0;
  }

  .sd-friend-more {
    display: flex;
    justify-content: flex-end;
    padding: 4px 8px;
    border-radius: 7px;
    background: rgba(15, 23, 42, 0.95);
    border: 1px solid rgba(239, 68, 68, 0.25);
  }

  .sd-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.16);
    margin-bottom: 4px;
  }

  .sd-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .sd-info strong {
    font-size: 0.8rem;
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .sd-info span {
    font-size: 0.7rem;
    color: #94a3b8;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pres-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: #64748b;
  }

  .pres-dot.is-online {
    background: #22c55e;
  }

  .sd-acts {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .sd-btn {
    min-height: 30px;
    padding: 4px 9px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(30, 41, 59, 0.8);
    color: #cbd5e1;
    font-size: 0.72rem;
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
  }

  .sd-btn.more {
    min-width: 30px;
    padding: 4px 6px;
  }

  .sd-btn.more.is-open {
    border-color: #00e5ff;
    color: #00e5ff;
  }

  .sd-sec-privacy {
    padding-top: 5px;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  .sd-btn.ok,
  .sd-btn.join {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.16);
    color: #e0f2fe;
  }

  .sd-btn.warn {
    border-color: rgba(239, 68, 68, 0.32);
    color: #fca5a5;
  }

  .sd-btn.warn:hover,
  .sd-btn.warn.is-confirming {
    border-color: #ef4444;
    background: rgba(239, 68, 68, 0.22);
    color: #ffffff;
  }

  .sd-search-form {
    display: flex;
    gap: 6px;
    margin-bottom: 6px;
  }

  .sd-search-form input {
    flex: 1;
    min-width: 0;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: #060b16;
    color: #f8fafc;
    font-size: 0.76rem;
  }

  .sd-feedback {
    margin: 4px 0 6px;
    font-size: 0.72rem;
    color: #38bdf8;
  }

  .sd-search-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .sd-chip {
    font-size: 0.68rem;
    color: #94a3b8;
    font-weight: 700;
    padding: 3px 6px;
    border-radius: 5px;
    background: rgba(148, 163, 184, 0.14);
  }

  .sd-privacy-row {
    display: flex;
    gap: 6px;
  }

  .sd-privacy-row .sd-btn {
    flex: 1;
  }
</style>
