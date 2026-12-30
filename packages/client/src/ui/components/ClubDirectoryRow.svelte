<script lang="ts">
  import { clubStore, type ClubRecord } from '../state/ClubStore.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';

  interface Props {
    row: ClubRecord;
  }

  const { row }: Props = $props();
  let busy = $state(false);
  let feedback = $state<string | null>(null);

  const mode = $derived(row.recruitment_mode ?? 'invite_only');
  const canJoinOrApply = $derived(
    Boolean(
      !clubStore.myClub &&
      !userProfile.isGuest &&
      userProfile.isAuthenticated &&
      userProfile.isVerified
    )
  );
  const isPending = $derived(clubStore.myPendingRequestClubIds.includes(row.id));

  async function handleJoin() {
    soundFX.playUIClick();
    busy = true;
    feedback = null;
    try {
      const res = await clubStore.joinOpenClub(row.id);
      if (!res.ok) feedback = res.error || 'No se pudo unir.';
    } finally {
      busy = false;
    }
  }

  async function handleApply() {
    soundFX.playUIClick();
    busy = true;
    feedback = null;
    try {
      const res = await clubStore.submitJoinRequest(row.id, '');
      feedback = res.ok ? 'Solicitud enviada' : res.error || 'No se pudo solicitar.';
    } finally {
      busy = false;
    }
  }
</script>

<div class="dir-row">
  <span class="dir-acr" style:border-color={row.primary_color}>{row.acronym}</span>
  <div class="dir-info">
    <div class="dir-title-line">
      <a
        class="dir-name"
        href={`/club/${encodeURIComponent(row.acronym)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {row.name}
      </a>
      <span
        class="dir-pill"
        class:is-open={mode === 'open'}
        class:is-approval={mode === 'approval'}
      >
        {mode === 'open' ? 'Abierto' : mode === 'approval' ? 'Solicitud' : 'Invitación'}
      </span>
    </div>
    <span class="dir-sub">
      {row.description || 'Club competitivo LegacyX'} · {row.matches_played} PJ · {row.wins} V
    </span>
    {#if feedback}
      <span class="dir-fb">{feedback}</span>
    {/if}
  </div>

  <div class="dir-acts">
    {#if canJoinOrApply && mode === 'open'}
      <button type="button" class="dir-btn primary" disabled={busy} onclick={handleJoin}>
        {busy ? '...' : 'Unirse'}
      </button>
    {:else if canJoinOrApply && mode === 'approval'}
      <button
        type="button"
        class="dir-btn apply"
        disabled={busy || isPending}
        onclick={handleApply}
      >
        {isPending ? 'Pendiente' : busy ? '...' : 'Solicitar'}
      </button>
    {/if}
    <span class="dir-elo">{row.club_elo} ELO</span>
  </div>
</div>

<style>
  .dir-row {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.58rem 0.72rem;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.76);
    border: 1px solid rgba(148, 163, 184, 0.14);
  }

  .dir-acr {
    padding: 0.22rem 0.45rem;
    border-radius: 6px;
    border: 1.5px solid #00e5ff;
    background: #0a0e17;
    color: #f8fafc;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 800;
    flex-shrink: 0;
  }

  .dir-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .dir-title-line {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .dir-name {
    color: #f8fafc;
    font-weight: 700;
    font-size: 0.84rem;
    text-decoration: none;
  }

  .dir-name:hover {
    color: #00e5ff;
  }

  .dir-pill {
    padding: 0.08rem 0.4rem;
    border-radius: 4px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.62rem;
    font-weight: 700;
    background: rgba(148, 163, 184, 0.14);
    color: #94a3b8;
  }

  .dir-pill.is-open {
    background: rgba(168, 255, 210, 0.14);
    color: #a8ffd2;
  }

  .dir-pill.is-approval {
    background: rgba(255, 185, 95, 0.16);
    color: #ffb95f;
  }

  .dir-sub {
    font-size: 0.7rem;
    color: #94a3b8;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dir-fb {
    font-size: 0.68rem;
    color: #a8ffd2;
  }

  .dir-acts {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-shrink: 0;
  }

  .dir-btn {
    padding: 0.3rem 0.62rem;
    border-radius: 6px;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
    border: 1px solid transparent;
  }

  .dir-btn.primary {
    background: #00e5ff;
    color: #00363d;
  }

  .dir-btn.apply {
    background: rgba(255, 185, 95, 0.16);
    border-color: rgba(255, 185, 95, 0.48);
    color: #ffb95f;
  }

  .dir-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .dir-elo {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.76rem;
    font-weight: 700;
    color: #ffd700;
    white-space: nowrap;
  }
</style>
