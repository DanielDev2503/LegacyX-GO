<script lang="ts">
  import { onMount } from 'svelte';
  import { adManager } from '../../../ads/AdManager.svelte.js';
  import { userProfile } from '../../state/userProfile.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';

  const {
    onGoCreateAccount,
    compact = false
  }: {
    onGoCreateAccount: () => void;
    compact?: boolean;
  } = $props();

  const isOfficial = $derived(!userProfile.isGuest && userProfile.isAuthenticated);
  const formattedCooldown = $derived.by(() => {
    const s = Math.max(0, adManager.cooldownSecondsLeft);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  });

  onMount(() => {
    if (isOfficial) {
      void adManager.refreshRewardedStatus();
    }
  });

  async function handleClick(): Promise<void> {
    soundFX.playUIClick();
    if (!isOfficial) {
      onGoCreateAccount();
      return;
    }
    await adManager.watchRewardedAdForCoins();
  }
</script>

<div class="reward-ad-wrap" class:is-compact={compact}>
  <button
    type="button"
    class="reward-ad-btn"
    class:is-guest={!isOfficial}
    disabled={isOfficial && !adManager.canClaimRewarded}
    data-testid="rewarded-coins-btn"
    onclick={handleClick}
    title={isOfficial
      ? `Ver anuncio corto para ganar +${adManager.rewardAmount} Créditos Legacy`
      : 'Crea una cuenta para ganar monedas gratis'}
  >
    <span class="reward-coin">+{adManager.rewardAmount} ◈</span>
    <span class="reward-label">
      {#if !isOfficial}
        {compact ? 'Cuenta' : 'Inicia sesión para +50'}
      {:else if adManager.isShowingAd}
        Abriendo...
      {:else if adManager.remainingToday <= 0}
        Límite {adManager.usedToday}/{adManager.dailyLimit}
      {:else if adManager.cooldownSecondsLeft > 0}
        {formattedCooldown}
      {:else}
        {compact
          ? `${adManager.usedToday}/${adManager.dailyLimit}`
          : `Ver anuncio (${adManager.usedToday}/${adManager.dailyLimit} hoy)`}
      {/if}
    </span>
  </button>

  {#if !compact && adManager.lastNotice}
    <span class="reward-msg is-ok">{adManager.lastNotice}</span>
  {:else if !compact && adManager.lastError}
    <span class="reward-msg is-err">{adManager.lastError}</span>
  {/if}
</div>

<style>
  .reward-ad-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
  }

  .reward-ad-wrap.is-compact {
    width: auto;
  }

  .reward-ad-btn {
    width: 100%;
    min-height: 36px;
    padding: 5px 10px;
    border-radius: 9px;
    border: 1px solid rgba(46, 204, 113, 0.55);
    background: rgba(46, 204, 113, 0.14);
    color: #86efac;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
    touch-action: manipulation;
  }

  .is-compact .reward-ad-btn {
    min-height: 30px;
    padding: 3px 8px;
    font-size: 0.68rem;
  }

  .reward-ad-btn.is-guest {
    border-color: rgba(250, 204, 21, 0.45);
    background: rgba(250, 204, 21, 0.1);
    color: #fde047;
  }

  .reward-ad-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .reward-coin {
    font-family: 'JetBrains Mono', monospace;
    font-weight: 700;
    color: #00e5ff;
  }

  .reward-msg {
    font-size: 0.68rem;
    text-align: center;
  }

  .reward-msg.is-ok {
    color: #86efac;
  }

  .reward-msg.is-err {
    color: #fca5a5;
  }
</style>
