<script lang="ts">
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { gameUI, type RoomInfo } from '../state/gameUI.svelte.js';
  import { gameApp } from '../../net/GameApp.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';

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
    <aside class="social-drawer" aria-label="Amigos, solicitudes y bloqueos">
      <header class="sd-head">
        <div>
          <span class="sd-kicker">SISTEMA SOCIAL</span>
          <h3>AMIGOS Y PRESENCIA</h3>
        </div>
        <button type="button" class="sd-close" onclick={() => presenceStore.openDrawer(false)}>✕</button>
      </header>

      <div class="sd-body custom-scrollbar">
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
                  <button type="button" class="sd-btn ok" onclick={() => clubStore.respondClubInvite(inv.id, true)}>
                    Aceptar
                  </button>
                  <button type="button" class="sd-btn" onclick={() => clubStore.respondClubInvite(inv.id, false)}>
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
                    onclick={() => presenceStore.respondFriendRequest(req.friendshipId, 'accept')}
                  >
                    Aceptar
                  </button>
                  <button
                    type="button"
                    class="sd-btn"
                    onclick={() => presenceStore.respondFriendRequest(req.friendshipId, 'reject')}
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
            <p class="sd-empty">Aún no tienes amigos añadidos. Haz clic en cualquier jugador para agregarlo.</p>
          {:else}
            {#each presenceStore.friends as f (f.userId)}
              {@const pres = presenceStore.getPresence(f.userId)}
              {@const joinable = Boolean(pres && pres.status === 'in_room' && pres.roomId && !pres.isFull)}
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
                  {#if joinable && pres?.roomId}
                    <button type="button" class="sd-btn join" onclick={() => joinFriendRoom(pres.roomId!)}>
                      Unirse a sala
                    </button>
                  {/if}
                  <button type="button" class="sd-btn warn" onclick={() => presenceStore.removeFriend(f.userId)}>
                    Quitar
                  </button>
                </div>
              </div>
            {/each}
          {/if}
        </section>

        {#if presenceStore.blockedUsers.length > 0}
          <section class="sd-sec">
            <h4>Bloqueados ({presenceStore.blockedUsers.length})</h4>
            {#each presenceStore.blockedUsers as blk (blk.userId)}
              <div class="sd-row">
                <div class="sd-info">
                  <strong>{blk.username}</strong>
                </div>
                <button type="button" class="sd-btn" onclick={() => presenceStore.unblockUser(blk.userId)}>
                  Desbloquear
                </button>
              </div>
            {/each}
          </section>
        {/if}
      </div>
    </aside>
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
    background: #0a101a;
    border-left: 1px solid rgba(0, 229, 255, 0.35);
    display: flex;
    flex-direction: column;
    padding: 14px;
    gap: 12px;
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
    width: 28px;
    height: 28px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: transparent;
    color: #cbd5e1;
    cursor: pointer;
  }

  .sd-body {
    flex: 1;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .sd-sec h4 {
    margin: 0 0 6px;
    font-size: 0.74rem;
    color: #94a3b8;
    text-transform: uppercase;
  }

  .sd-empty {
    margin: 0;
    font-size: 0.76rem;
    color: #64748b;
  }

  .sd-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.16);
    margin-bottom: 6px;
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
    gap: 5px;
  }

  .sd-btn {
    padding: 4px 8px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(30, 41, 59, 0.8);
    color: #cbd5e1;
    font-size: 0.7rem;
    font-weight: 800;
    cursor: pointer;
  }

  .sd-btn.ok,
  .sd-btn.join {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.16);
    color: #e0f2fe;
  }

  .sd-btn.warn:hover {
    border-color: #ef4444;
    color: #fca5a5;
  }
</style>
