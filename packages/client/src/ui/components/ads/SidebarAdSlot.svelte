<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { adManager } from '../../../ads/AdManager.svelte.js';
  import { requestSidebarAdSlot } from '../../../ads/adsenseLoader.js';

  let isWideDesktop = $state(false);
  let pushedOnce = false;

  onMount(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    let destroyed = false;
    const mq = window.matchMedia('(min-width: 1280px)');
    const sync = () => {
      isWideDesktop = mq.matches;
      if (
        isWideDesktop &&
        !adManager.config.testMode &&
        adManager.config.adsenseSidebarSlot &&
        !pushedOnce
      ) {
        pushedOnce = true;
        void requestSidebarAdSlot({
          isWideDesktop,
          testMode: adManager.config.testMode,
          adsenseClientId: adManager.config.adsenseClientId,
          adsenseSidebarSlot: adManager.config.adsenseSidebarSlot,
          isAlive: () => !destroyed && mq.matches,
          afterLoad: () => tick()
        });
      }
    };
    sync();
    mq.addEventListener('change', sync);
    return () => {
      destroyed = true;
      mq.removeEventListener('change', sync);
    };
  });
</script>

{#if isWideDesktop}
  <aside class="sidebar-ad-rail" aria-label="Publicidad">
    <span class="ad-label">PUBLICIDAD</span>
    {#if !adManager.config.testMode && adManager.config.adsenseSidebarSlot}
      <ins
        class="adsbygoogle"
        style="display:block;width:160px;height:600px"
        data-ad-client={adManager.config.adsenseClientId}
        data-ad-slot={adManager.config.adsenseSidebarSlot}
        data-ad-format="auto"
      ></ins>
    {:else}
      <div class="ad-test-box">
        <span class="ad-test-tag">ADSENSE · TEST</span>
        <strong>Espacio lateral</strong>
        <p>Solo visible en Lobby escritorio (≥1280px). Se oculta al entrar a partido.</p>
      </div>
    {/if}
  </aside>
{/if}

<style>
  .sidebar-ad-rail {
    display: none;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 168px;
    padding: 8px 4px;
    border-radius: 12px;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.2);
    box-sizing: border-box;
    min-height: 0;
  }

  @media (min-width: 1280px) {
    .sidebar-ad-rail {
      display: flex;
    }
  }

  .ad-label {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.6rem;
    letter-spacing: 0.08em;
    color: var(--ui-text-secondary-dark, #94a3b8);
  }

  .ad-test-box {
    flex: 1;
    width: 100%;
    min-height: 220px;
    border-radius: 8px;
    border: 1px dashed rgba(0, 229, 255, 0.28);
    background: #050811;
    padding: 12px 10px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    text-align: center;
    color: #94a3b8;
    font-size: 0.72rem;
  }

  .ad-test-tag {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.58rem;
    color: #00e5ff;
    padding: 2px 6px;
    border-radius: 4px;
    background: rgba(0, 229, 255, 0.1);
  }

  .ad-test-box strong {
    color: #e2e8f0;
    font-size: 0.78rem;
  }

  .ad-test-box p {
    margin: 0;
    line-height: 1.4;
    font-size: 0.68rem;
  }
</style>
