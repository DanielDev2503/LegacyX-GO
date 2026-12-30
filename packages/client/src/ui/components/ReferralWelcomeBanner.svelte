<script lang="ts">
  import { onMount } from 'svelte';
  import { apiFetch } from '../../net/apiClient.js';
  import {
    clearPendingReferral,
    readPendingReferral,
    type PendingReferralContext
  } from '../../routing/referralContext.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';

  let pending = $state<PendingReferralContext | null>(null);
  let busy = $state(false);
  let statusMsg = $state<string | null>(null);
  let claimedSent = false;

  const isEligible = $derived(
    Boolean(userProfile.isAuthenticated && !userProfile.isGuest && userProfile.isVerified)
  );

  async function syncPendingReferral() {
    const ref = readPendingReferral();
    if (!ref) return;
    if (
      ref.referrerUsername &&
      userProfile.username &&
      ref.referrerUsername.toLowerCase() === userProfile.username.toLowerCase() &&
      !ref.inviteCode &&
      !ref.clubAcronym
    ) {
      clearPendingReferral();
      return;
    }
    pending = ref;
    if (isEligible && !claimedSent) {
      claimedSent = true;
      const token = (await userProfile.resolveFreshToken().catch(() => null)) || userProfile.jwt;
      if (token) {
        void apiFetch('/api/referrals/claim', {
          method: 'POST',
          token,
          body: {
            referrerUsername: ref.referrerUsername,
            clubAcronym: ref.clubAcronym,
            inviteCode: ref.inviteCode,
            sourceType: ref.sourceType
          }
        });
      }
    }
  }

  onMount(() => {
    void syncPendingReferral();
  });

  $effect(() => {
    if (isEligible) {
      void syncPendingReferral();
    }
  });

  async function handleAcceptAction() {
    if (!pending || busy) return;
    soundFX.playUIClick();
    busy = true;
    statusMsg = null;
    try {
      if (pending.inviteCode) {
        const res = await clubStore.redeemInviteCode(pending.inviteCode);
        if (res.ok) {
          statusMsg = `¡Te uniste al club [${res.acronym ?? pending.clubAcronym ?? 'CLUB'}]!`;
          clearPendingReferral();
          setTimeout(() => (pending = null), 2400);
        } else {
          statusMsg = res.error || 'No se pudo canjear la invitación.';
        }
      } else if (pending.clubAcronym) {
        const pubRes = await apiFetch('/api/public/clubs/:acronym', {
          params: { acronym: pending.clubAcronym }
        });
        const club = pubRes.ok ? pubRes.data?.club : null;
        if (!club?.id) {
          statusMsg = 'Club no encontrado.';
        } else if (club.recruitmentMode === 'open') {
          const res = await clubStore.joinOpenClub(club.id);
          statusMsg = res.ok ? `¡Te uniste a [${club.acronym}]!` : res.error || 'No se pudo unir.';
          if (res.ok) {
            clearPendingReferral();
            setTimeout(() => (pending = null), 2400);
          }
        } else if (club.recruitmentMode === 'approval') {
          const res = await clubStore.submitJoinRequest(club.id, '');
          statusMsg = res.ok
            ? `Solicitud enviada a [${club.acronym}].`
            : res.error || 'No se pudo solicitar.';
          if (res.ok) {
            clearPendingReferral();
            setTimeout(() => (pending = null), 2400);
          }
        } else {
          statusMsg = `El club [${club.acronym}] es solo por invitación.`;
        }
      } else if (pending.referrerUsername) {
        const pubRes = await apiFetch('/api/public/players/:username', {
          params: { username: pending.referrerUsername }
        });
        const player = pubRes.ok ? pubRes.data?.player : null;
        if (!player?.id) {
          statusMsg = 'Jugador no encontrado.';
        } else {
          const res = await presenceStore.sendFriendRequest(player.id, player.username);
          statusMsg = res.ok
            ? `Solicitud de amistad enviada a ${player.username}.`
            : res.error || 'No se pudo enviar solicitud.';
          if (res.ok) {
            clearPendingReferral();
            setTimeout(() => (pending = null), 2400);
          }
        }
      }
    } finally {
      busy = false;
    }
  }

  function dismiss() {
    soundFX.playUIClick();
    clearPendingReferral();
    pending = null;
  }
</script>

{#if isEligible && pending}
  <div class="ref-banner" role="region" aria-label="Invitación pendiente">
    <div class="ref-copy">
      {#if pending.inviteCode}
        <strong>Invitación de club activa ({pending.inviteCode})</strong>
        <span>Canjea tu enlace para unirte al plantel automáticamente.</span>
      {:else if pending.clubAcronym}
        <strong>Llegaste desde el club [{pending.clubAcronym}]</strong>
        <span>Únete o solicita ingreso directamente desde aquí.</span>
      {:else if pending.referrerUsername}
        <strong>Llegaste por invitación de {pending.referrerUsername}</strong>
        <span>Envíale una solicitud de amistad en 1 clic.</span>
      {/if}
      {#if statusMsg}
        <span class="ref-status">{statusMsg}</span>
      {/if}
    </div>
    <div class="ref-acts">
      <button type="button" class="ref-btn primary" disabled={busy} onclick={handleAcceptAction}>
        {#if busy}
          ...
        {:else if pending.inviteCode}
          Aceptar invitación
        {:else if pending.clubAcronym}
          Conectar con club
        {:else}
          Añadir amigo
        {/if}
      </button>
      <button type="button" class="ref-btn" onclick={dismiss}>Cerrar</button>
    </div>
  </div>
{/if}

<style>
  .ref-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.6rem 0.9rem;
    margin: 0.45rem 0.75rem 0;
    border-radius: 8px;
    background: rgba(0, 229, 255, 0.1);
    border: 1px solid rgba(0, 229, 255, 0.42);
    flex-wrap: wrap;
  }

  .ref-copy {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .ref-copy strong {
    font-size: 0.82rem;
    color: #c3f5ff;
  }

  .ref-copy span {
    font-size: 0.72rem;
    color: #cbd5e1;
  }

  .ref-status {
    color: #a8ffd2 !important;
    font-weight: 600;
  }

  .ref-acts {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .ref-btn {
    padding: 0.35rem 0.72rem;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(15, 23, 42, 0.85);
    color: #e2e8f0;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
  }

  .ref-btn.primary {
    border-color: #00e5ff;
    background: #00e5ff;
    color: #00363d;
  }
</style>
