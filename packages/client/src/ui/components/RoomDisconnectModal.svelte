<script lang="ts">
  import { getDisconnectBadgeLabel, getDisconnectVariant } from '../state/lobbyAuthHydration.js';
  import type { RoomDisconnectNotice } from '../state/gameUI.svelte.js';

  interface Props {
    notice: RoomDisconnectNotice;
    onDismiss: () => void;
  }

  const { notice, onDismiss }: Props = $props();
  const variant = $derived(getDisconnectVariant(notice.kind));
</script>

<div
  class="modal-backdrop disconnect-backdrop"
  role="presentation"
  onclick={(e) => {
    if (e.target === e.currentTarget) onDismiss();
  }}
>
  <div
    id="room-disconnect-modal"
    class="disconnect-modal-card variant-{variant}"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="disconnect-modal-title"
    aria-describedby="disconnect-modal-message"
  >
    <div class="disconnect-top-bar" aria-hidden="true"></div>
    <span class="disconnect-kind-chip">{getDisconnectBadgeLabel(notice.kind)}</span>

    {#if notice.roomName}
      <div class="disconnect-room-pill">
        <span class="room-pill-label">SALA</span>
        <strong class="room-pill-name">{notice.roomName}</strong>
      </div>
    {/if}

    <h3 id="disconnect-modal-title" class="disconnect-title">{notice.title}</h3>
    <p id="disconnect-modal-message" class="disconnect-message">{notice.message}</p>

    <button type="button" class="disconnect-confirm-btn" onclick={onDismiss}> ENTENDIDO </button>
  </div>
</div>

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 90;
    background: rgba(3, 7, 15, 0.86);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .disconnect-modal-card {
    width: min(400px, 92vw);
    max-height: 92dvh;
    overflow-y: auto;
    touch-action: pan-y;
    box-sizing: border-box;
    background: #0d1524;
    border: 1px solid rgba(0, 229, 255, 0.4);
    border-radius: 12px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    color: #f8fafc;
  }

  .disconnect-confirm-btn {
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
    border: 1px solid #00e5ff;
    background: rgba(0, 229, 255, 0.2);
    color: #e0f2fe;
  }

  .disconnect-top-bar {
    height: 3px;
    border-radius: 2px;
    background: #00e5ff;
  }

  .disconnect-kind-chip {
    align-self: flex-start;
    font-size: 0.68rem;
    font-weight: 900;
    padding: 3px 8px;
    border-radius: 999px;
    background: rgba(239, 68, 68, 0.18);
    color: #fca5a5;
  }

  .disconnect-room-pill {
    display: inline-flex;
    gap: 6px;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .disconnect-title {
    margin: 0;
    font-size: 1rem;
  }

  .disconnect-message {
    margin: 0;
    font-size: 0.82rem;
    color: #cbd5e1;
  }
</style>
