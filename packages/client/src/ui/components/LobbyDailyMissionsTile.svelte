<script lang="ts">
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import StatusBanner from './StatusBanner.svelte';

  interface Props {
    onGoCreateAccount: () => void;
  }

  const { onGoCreateAccount }: Props = $props();

  let claimingId = $state<string | null>(null);
  let feedbackMsg = $state<string | null>(null);
  let feedbackTone = $state<'status' | 'alert'>('status');

  const isGuest = $derived(userProfile.isGuest || !userProfile.isAuthenticated);

  async function handleClaim(missionId: string) {
    if (isGuest || claimingId) return;
    soundFX.playUIClick();
    claimingId = missionId;
    feedbackMsg = null;
    try {
      const res = await userProfile.claimDailyMission(missionId);
      if (res.ok) {
        feedbackTone = 'status';
        feedbackMsg = 'Recompensa reclamada';
      } else if (res.error) {
        feedbackTone = 'alert';
        feedbackMsg = res.error;
      }
    } finally {
      claimingId = null;
    }
  }
</script>

<section class="missions-tile" aria-label="Objetivos diarios">
  <header class="tile-header">
    <div>
      <span class="tile-kicker">REINICIO UTC</span>
      <h3 class="tile-title">OBJETIVOS DIARIOS</h3>
    </div>
    {#if feedbackMsg}
      <StatusBanner message={feedbackMsg} tone={feedbackTone} class="mission-feedback" tag="span" />
    {/if}
  </header>

  {#if isGuest}
    <div class="guest-missions-box">
      <p>
        Crea o inicia tu cuenta oficial para registrar misiones diarias y acumular XP y Créditos
        Legacy.
      </p>
      <button type="button" class="guest-cta-btn" onclick={onGoCreateAccount}>
        Crear cuenta gratis
      </button>
    </div>
  {:else}
    <div class="missions-list custom-scrollbar">
      {#each userProfile.dailyMissions as mission (mission.id)}
        {@const safeProgress = Number.isFinite(Number(mission.progress))
          ? Number(mission.progress)
          : 0}
        {@const safeTarget = Math.max(
          1,
          Number.isFinite(Number(mission.targetValue)) ? Number(mission.targetValue) : 1
        )}
        {@const ratio = Math.min(100, Math.round((safeProgress / safeTarget) * 100))}
        {@const ready = safeProgress >= safeTarget && !mission.claimed}
        <div class="mission-row" class:is-claimed={mission.claimed}>
          <div class="mission-top">
            <div class="mission-text">
              <strong>{mission.title}</strong>
              <span>{mission.description}</span>
            </div>
            <div class="mission-rewards">
              <span class="rew-xp">+{mission.rewardXp} XP</span>
              <span class="rew-coin">+{mission.rewardCoins} ◈</span>
            </div>
          </div>

          <div class="mission-bottom">
            <div class="prog-wrap">
              <div class="prog-bar">
                <div class="prog-fill" style:width="{ratio}%"></div>
              </div>
              <span class="prog-num">{Math.min(safeProgress, safeTarget)}/{safeTarget}</span>
            </div>

            {#if mission.claimed}
              <span class="claimed-chip">Reclamada ✓</span>
            {:else if ready}
              <button
                type="button"
                class="claim-btn is-ready"
                disabled={claimingId === mission.id}
                onclick={() => handleClaim(mission.id)}
              >
                {claimingId === mission.id ? '...' : 'Reclamar'}
              </button>
            {:else}
              <span class="mission-pending-lbl">En curso</span>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .missions-tile {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.22);
    border-radius: 12px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .tile-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .tile-kicker {
    display: block;
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #38bdf8;
  }

  .tile-title {
    margin: 0;
    font-size: 0.9rem;
    font-weight: 900;
    color: #f8fafc;
    letter-spacing: 0.04em;
  }

  .missions-tile :global(.mission-feedback) {
    font-size: 0.72rem;
    color: #4ade80;
    font-weight: 700;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .missions-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .mission-row {
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.16);
    border-radius: 9px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mission-row.is-claimed {
    opacity: 0.62;
  }

  .mission-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }

  .mission-text {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .mission-text strong {
    font-size: 0.78rem;
    color: #f1f5f9;
  }

  .mission-text span {
    font-size: 0.7rem;
    color: #94a3b8;
  }

  .mission-rewards {
    display: flex;
    gap: 4px;
    flex-shrink: 0;
  }

  .rew-xp,
  .rew-coin {
    font-size: 0.68rem;
    font-weight: 800;
    padding: 2px 6px;
    border-radius: 999px;
  }

  .rew-xp {
    background: rgba(0, 229, 255, 0.14);
    color: #67e8f9;
  }

  .rew-coin {
    background: rgba(250, 204, 21, 0.14);
    color: #fde047;
  }

  .mission-bottom {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .prog-wrap {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .prog-bar {
    flex: 1;
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }

  .prog-fill {
    height: 100%;
    background: linear-gradient(90deg, #38bdf8, #00e5ff);
  }

  .prog-num {
    font-size: 0.7rem;
    font-weight: 700;
    color: #cbd5e1;
  }

  .claim-btn {
    padding: 4px 10px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(30, 41, 59, 0.8);
    color: var(--ui-text-secondary-dark, #94a3b8);
    font-size: 0.72rem;
    font-weight: 800;
    cursor: not-allowed;
  }

  .claim-btn.is-ready {
    border-color: #ffd700;
    background: rgba(250, 204, 21, 0.18);
    color: #fef08a;
    cursor: pointer;
  }

  .claimed-chip {
    font-size: 0.72rem;
    font-weight: 800;
    color: #4ade80;
  }

  .mission-pending-lbl {
    font-size: 0.68rem;
    font-weight: 700;
    color: #94a3b8;
    white-space: nowrap;
  }

  .guest-missions-box {
    background: rgba(15, 23, 42, 0.85);
    border: 1px dashed rgba(56, 189, 248, 0.3);
    border-radius: 9px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .guest-missions-box p {
    margin: 0;
    font-size: 0.76rem;
    color: #94a3b8;
    line-height: 1.4;
  }

  .guest-cta-btn {
    align-self: flex-start;
    padding: 6px 12px;
    border-radius: 7px;
    border: 1px solid rgba(0, 229, 255, 0.5);
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
    font-size: 0.75rem;
    font-weight: 800;
    cursor: pointer;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .missions-tile {
      flex: 1;
      height: 100%;
      min-height: 0;
      padding: 6px 8px;
      gap: 4px;
      box-sizing: border-box;
      border-radius: 10px;
    }
    .tile-header:not(:has(:global(.mission-feedback))) {
      display: none;
    }
    .tile-kicker,
    .tile-title {
      display: none;
    }
    .missions-list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      touch-action: pan-y;
      gap: 4px;
      padding-right: 2px;
    }
    .mission-row {
      padding: 4px 7px;
      gap: 2px;
    }
    .mission-text {
      min-width: 0;
    }
    .mission-text strong {
      font-size: 0.7rem;
    }
    .mission-text span {
      display: block;
      font-size: 0.64rem;
      line-height: 1.22;
      color: #b6c5d8;
      white-space: normal;
    }
    .rew-xp,
    .rew-coin {
      font-size: 0.62rem;
      padding: 1px 5px;
    }
    .mission-bottom {
      gap: 6px;
    }
    .claim-btn {
      padding: 4px 10px;
      min-height: 30px;
      font-size: 0.7rem;
      touch-action: manipulation;
    }
    .guest-missions-box {
      padding: 8px 10px;
      gap: 6px;
    }
    .guest-missions-box p {
      font-size: 0.72rem;
      line-height: 1.3;
    }
  }

  @media (max-width: 740px) {
    .missions-list {
      padding-bottom: 10px;
      -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 88%, transparent 100%);
      mask-image: linear-gradient(to bottom, #000 0%, #000 88%, transparent 100%);
    }
  }
</style>
