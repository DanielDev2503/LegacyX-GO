<script lang="ts">
  import { gameUI } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { lobbyEs } from '../../i18n/namespaces/lobby/es.js';
  import { accessibleDialog } from '../actions/accessibleDialog.js';

  const lb = $derived(i18nState.lobby ?? lobbyEs);

  interface Props {
    onGoCreateAccount: () => void;
  }

  const { onGoCreateAccount }: Props = $props();

  const isGuest = $derived(userProfile.isGuest || !userProfile.isAuthenticated);
  const unreadNotifs = $derived(userProfile.unreadNotificationCount);
  const totalItems = $derived(
    clubStore.pendingInvites.length +
      presenceStore.incomingRequests.length +
      userProfile.notifications.length
  );

  function closeDrawer() {
    soundFX.playUIClick();
    gameUI.openInboxDrawer(false);
  }
</script>

{#if gameUI.isInboxDrawerOpen}
  <div
    class="inbox-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) closeDrawer();
    }}
  >
    <div
      id="inbox-drawer-dialog"
      class="inbox-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={lb.inboxTitle}
      use:accessibleDialog={{ modal: true, onClose: closeDrawer }}
    >
      <header class="inb-head">
        <div>
          <span class="inb-kicker">{lb.inboxTitle}</span>
          <h3>{lb.inboxTitle} ({i18nState.formatNumber(totalItems)})</h3>
        </div>
        <button type="button" class="inb-close" aria-label={lb.close} onclick={closeDrawer}>
          ✕
        </button>
      </header>

      <div class="inb-body custom-scrollbar">
        {#if isGuest}
          <div class="inb-guest-card">
            <strong>Buzón exclusivo de cuentas oficiales</strong>
            <p>
              Inicia sesión o regístrate para recibir invitaciones a clubes, solicitudes de amistad
              y avisos de progreso.
            </p>
            <button
              type="button"
              class="inb-cta-btn"
              onclick={() => {
                closeDrawer();
                onGoCreateAccount();
              }}
            >
              Iniciar sesión / Crear cuenta
            </button>
          </div>
        {:else}
          {#if clubStore.pendingInvites.length > 0}
            <section class="inb-sec">
              <h4>Invitaciones de Club ({clubStore.pendingInvites.length})</h4>
              {#each clubStore.pendingInvites as inv (inv.id)}
                <div class="inb-row">
                  <div class="inb-info">
                    <strong>[{inv.club?.acronym ?? 'CLB'}] {inv.club?.name ?? 'Club'}</strong>
                    <span>Te han invitado a unirte a este club</span>
                  </div>
                  <div class="inb-acts">
                    <button
                      type="button"
                      class="inb-btn ok"
                      onclick={() => {
                        soundFX.playUIClick();
                        void clubStore.respondClubInvite(inv.id, true);
                      }}
                    >
                      {lb.socialAccept}
                    </button>
                    <button
                      type="button"
                      class="inb-btn"
                      onclick={() => {
                        soundFX.playUIClick();
                        void clubStore.respondClubInvite(inv.id, false);
                      }}
                    >
                      {lb.socialDecline}
                    </button>
                  </div>
                </div>
              {/each}
            </section>
          {/if}

          {#if presenceStore.incomingRequests.length > 0}
            <section class="inb-sec">
              <h4>Solicitudes de Amistad ({presenceStore.incomingRequests.length})</h4>
              {#each presenceStore.incomingRequests as req (req.friendshipId)}
                <div class="inb-row">
                  <div class="inb-info">
                    <strong>{req.username}</strong>
                    <span>Nv. {req.level} · Quiere ser tu amigo</span>
                  </div>
                  <div class="inb-acts">
                    <button
                      type="button"
                      class="inb-btn ok"
                      onclick={() => {
                        soundFX.playUIClick();
                        void presenceStore.respondFriendRequest(
                          req.friendshipId,
                          'accept',
                          req.userId
                        );
                      }}
                    >
                      {lb.socialAccept}
                    </button>
                    <button
                      type="button"
                      class="inb-btn"
                      onclick={() => {
                        soundFX.playUIClick();
                        void presenceStore.respondFriendRequest(
                          req.friendshipId,
                          'reject',
                          req.userId
                        );
                      }}
                    >
                      {lb.socialDecline}
                    </button>
                  </div>
                </div>
              {/each}
            </section>
          {/if}

          <section class="inb-sec">
            <div class="inb-sec-head">
              <h4>Notificaciones del Sistema</h4>
              {#if unreadNotifs > 0}
                <button
                  type="button"
                  class="inb-mark-btn"
                  onclick={() => {
                    soundFX.playUIClick();
                    userProfile.markNotificationsRead();
                  }}
                >
                  {lb.inboxMarkRead}
                </button>
              {/if}
            </div>

            {#if userProfile.notifications.length === 0}
              <p class="inb-empty">{lb.inboxEmpty}</p>
            {:else}
              <ul class="inb-notif-list">
                {#each userProfile.notifications.slice(0, 12) as n (n.id)}
                  <li class="inb-notif-item" class:is-unread={!n.read}>
                    <strong>{n.title}</strong>
                    <span>{n.body}</span>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .inbox-backdrop {
    position: fixed;
    inset: 0;
    z-index: 86;
    background: rgba(3, 7, 15, 0.8);
    display: flex;
    justify-content: flex-end;
  }

  .inbox-drawer {
    width: min(390px, 94vw);
    height: 100%;
    height: 100dvh;
    max-height: 100dvh;
    box-sizing: border-box;
    background: #0a101a;
    border-left: 1px solid rgba(0, 229, 255, 0.35);
    display: flex;
    flex-direction: column;
    padding: max(10px, var(--sat, 0px)) max(12px, var(--sar, 0px)) max(10px, var(--sab, 0px)) 14px;
    gap: 10px;
    color: #f8fafc;
  }

  .inb-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .inb-kicker {
    display: block;
    font-size: 0.64rem;
    font-weight: 800;
    color: #00e5ff;
  }

  .inb-head h3 {
    margin: 2px 0 0;
    font-size: 0.98rem;
  }

  .inb-close {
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

  .inb-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .inb-guest-card {
    background: rgba(15, 23, 42, 0.85);
    border: 1px dashed rgba(56, 189, 248, 0.35);
    border-radius: 10px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .inb-guest-card p {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.4;
    color: #94a3b8;
  }

  .inb-cta-btn {
    padding: 8px 12px;
    border-radius: 8px;
    border: none;
    background: linear-gradient(135deg, #00e5ff, #10b981);
    color: #04101d;
    font-size: 0.78rem;
    font-weight: 900;
    cursor: pointer;
  }

  .inb-sec h4 {
    margin: 0 0 6px;
    font-size: 0.68rem;
    color: #94a3b8;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .inb-sec-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }

  .inb-sec-head h4 {
    margin: 0;
  }

  .inb-mark-btn {
    background: transparent;
    border: none;
    color: #38bdf8;
    font-size: 0.72rem;
    font-weight: 800;
    cursor: pointer;
    padding: 0;
  }

  .inb-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.88);
    border: 1px solid rgba(148, 163, 184, 0.18);
    margin-bottom: 6px;
  }

  .inb-info {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .inb-info strong {
    font-size: 0.8rem;
    color: #f8fafc;
  }

  .inb-info span {
    font-size: 0.7rem;
    color: #94a3b8;
  }

  .inb-acts {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
  }

  .inb-btn {
    min-height: 30px;
    padding: 4px 10px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(30, 41, 59, 0.85);
    color: #cbd5e1;
    font-size: 0.72rem;
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
  }

  .inb-btn.ok {
    border-color: #10b981;
    background: rgba(16, 185, 129, 0.18);
    color: #6ee7b7;
  }

  .inb-empty {
    margin: 0;
    font-size: 0.76rem;
    color: var(--ui-text-secondary-dark, #94a3b8);
  }

  .inb-notif-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .inb-notif-item {
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.78);
    border: 1px solid rgba(148, 163, 184, 0.14);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .inb-notif-item.is-unread {
    border-color: rgba(0, 229, 255, 0.42);
    background: rgba(0, 229, 255, 0.08);
  }

  .inb-notif-item strong {
    font-size: 0.78rem;
    color: #f8fafc;
  }

  .inb-notif-item span {
    font-size: 0.71rem;
    color: #94a3b8;
    line-height: 1.35;
  }
</style>
