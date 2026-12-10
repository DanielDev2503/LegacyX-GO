<script lang="ts">
  import { userProfile, type LeaderboardCategory, type LeaderboardEntry } from '../state/userProfile.svelte.js';
  import { playerCardStore } from '../state/playerCardStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';
  import PlayerTagBadge from './PlayerTagBadge.svelte';

  interface Props {
    onGoCreateAccount: () => void;
  }

  let { onGoCreateAccount }: Props = $props();

  const rankingTabs: ReadonlyArray<{ id: LeaderboardCategory; label: string; unit: string }> = [
    { id: 'elo', label: 'Mayor ELO', unit: 'ELO' },
    { id: 'goals', label: 'Goles', unit: 'GOL' },
    { id: 'assists', label: 'Asistencias', unit: 'ASIST' },
    { id: 'saves', label: 'Atajadas', unit: 'ATAJ' }
  ];

  const activeCategory = $derived(userProfile.leaderboardCategory);
  const activeUnit = $derived(rankingTabs.find((t) => t.id === activeCategory)?.unit ?? 'ELO');
  const activeEntries = $derived(userProfile.leaderboardByCategory[activeCategory] ?? []);
  const isColdLoading = $derived(
    userProfile.isLeaderboardLoading && !userProfile.leaderboardLoadedByCategory[activeCategory]
  );
  const podiumEntries = $derived(activeEntries.slice(0, 3));

  function selectCategory(cat: LeaderboardCategory) {
    soundFX.playUIClick();
    userProfile.selectLeaderboardCategory(cat);
  }

  function inspectPlayer(entry: LeaderboardEntry, e: MouseEvent) {
    soundFX.playUIClick();
    playerCardStore.open(
      {
        accountId: entry.playerId,
        nickname: entry.username,
        avatarUrl: entry.avatarUrl ?? null,
        avatarPresetId: entry.avatarPresetId ?? 'preset_cyber_01',
        frameId: entry.equippedFrameId ?? 'frame_default',
        tagId: entry.equippedTagId ?? null,
        level: entry.level ?? 1,
        prestige: entry.prestige ?? 0
      },
      { x: e.clientX, y: e.clientY }
    );
  }

  function personalMetricText(): string {
    const p = userProfile.personalRankByCategory[activeCategory] ?? userProfile.personalRank;
    if (!p) return `- ${activeUnit}`;
    if (activeCategory === 'goals') return `${p.goals} GOL`;
    if (activeCategory === 'assists') return `${p.assists} ASIST`;
    if (activeCategory === 'saves') return `${p.saves} ATAJ`;
    return `${p.elo} ELO`;
  }
</script>

<section class="ranking-view" aria-label="Ranking oficial">
  <header class="rank-header">
    <div>
      <span class="rank-kicker">TEMPORADA OFICIAL</span>
      <h2 class="rank-title">RANKING GLOBAL</h2>
    </div>
    <div class="rank-tabs" role="tablist" aria-label="Categorías del Ranking">
      {#each rankingTabs as tab (tab.id)}
        <button
          type="button"
          role="tab"
          aria-selected={activeCategory === tab.id}
          class="rank-tab"
          class:is-active={activeCategory === tab.id}
          onclick={() => selectCategory(tab.id)}
        >
          {tab.label}
        </button>
      {/each}
    </div>
  </header>

  {#if !isColdLoading && podiumEntries.length > 0}
    <div class="podium-grid">
      {#each podiumEntries as pod (pod.playerId)}
        <button
          type="button"
          class="podium-card pos-{pod.position}"
          onclick={(e) => inspectPlayer(pod, e)}
        >
          <span class="pod-rank">#{pod.position}</span>
          <AvatarWithFrame
            avatarUrl={pod.avatarUrl ?? null}
            avatarPresetId={pod.avatarPresetId ?? 'preset_cyber_01'}
            fallbackText={pod.username}
            frameId={pod.equippedFrameId ?? 'frame_default'}
            level={pod.level ?? 1}
            prestige={pod.prestige ?? 0}
            size="md"
            showLevelBadge={true}
          />
          <strong class="pod-name">{pod.username}</strong>
          {#if pod.equippedTagId}
            <PlayerTagBadge tagId={pod.equippedTagId} compact={true} />
          {/if}
          <span class="pod-val">{pod.metricValue} {activeUnit}</span>
        </button>
      {/each}
    </div>
  {/if}

  <div class="rank-table-wrap custom-scrollbar">
    {#if isColdLoading}
      {#each [1, 2, 3, 4, 5, 6] as sk (sk)}
        <div class="rank-skeleton-row"></div>
      {/each}
    {:else if activeEntries.length === 0}
      <div class="rank-empty">Aún no hay partidas Ranked registradas en esta categoría.</div>
    {:else}
      {#each activeEntries as entry (entry.playerId)}
        <button
          type="button"
          class="rank-row"
          class:is-me={userProfile.id !== null && entry.playerId === userProfile.id}
          onclick={(e) => inspectPlayer(entry, e)}
        >
          <span class="r-pos">#{entry.position}</span>
          <AvatarWithFrame
            avatarUrl={entry.avatarUrl ?? null}
            avatarPresetId={entry.avatarPresetId ?? 'preset_cyber_01'}
            fallbackText={entry.username}
            frameId={entry.equippedFrameId ?? 'frame_default'}
            level={entry.level ?? 1}
            prestige={entry.prestige ?? 0}
            size="xs"
            showLevelBadge={false}
          />
          <div class="r-user">
            <span class="r-name">{entry.username}</span>
            {#if entry.equippedTagId}
              <PlayerTagBadge tagId={entry.equippedTagId} compact={true} />
            {/if}
          </div>
          <span class="r-lv">Nv.{entry.level ?? 1}</span>
          <span class="r-val">{entry.metricValue} <small>{activeUnit}</small></span>
        </button>
      {/each}
    {/if}
  </div>

  <footer class="rank-sticky-footer">
    {#if !userProfile.isGuest && userProfile.isAuthenticated}
      <div class="personal-row">
        <span class="personal-pos">
          #{(userProfile.personalRankByCategory[activeCategory] ?? userProfile.personalRank)?.position ?? '-'}
        </span>
        <span class="personal-name">{userProfile.username}</span>
        <span class="personal-val">{personalMetricText()}</span>
      </div>
    {:else}
      <button type="button" class="cta-account-btn" onclick={onGoCreateAccount}>
        Crea tu cuenta para aparecer en el ranking
      </button>
    {/if}
  </footer>
</section>

<style>
  .ranking-view {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100%;
    min-height: 0;
  }

  .rank-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.22);
    border-radius: 12px;
    padding: 12px 14px;
  }

  .rank-kicker {
    display: block;
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #ffd700;
  }

  .rank-title {
    margin: 2px 0 0;
    font-size: 1.05rem;
    font-weight: 900;
    color: #f8fafc;
  }

  .rank-tabs {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .rank-tab {
    padding: 6px 11px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.22);
    background: rgba(15, 23, 42, 0.85);
    color: #94a3b8;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
  }

  .rank-tab.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
  }

  .podium-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }

  .podium-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.25);
    border-radius: 12px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    color: #f8fafc;
  }

  .podium-card.pos-1 {
    border-color: rgba(255, 215, 0, 0.55);
  }

  .podium-card.pos-2 {
    border-color: rgba(203, 213, 225, 0.45);
  }

  .podium-card.pos-3 {
    border-color: rgba(217, 119, 6, 0.45);
  }

  .pod-rank {
    font-size: 0.72rem;
    font-weight: 900;
    color: #ffd700;
  }

  .pod-name {
    font-size: 0.82rem;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pod-val {
    font-size: 0.78rem;
    font-weight: 800;
    color: #00e5ff;
  }

  .rank-table-wrap {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.2);
    border-radius: 12px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .rank-skeleton-row {
    height: 36px;
    border-radius: 8px;
    background: rgba(30, 41, 59, 0.65);
  }

  .rank-empty {
    padding: 24px;
    text-align: center;
    font-size: 0.82rem;
    color: #64748b;
  }

  .rank-row {
    display: grid;
    grid-template-columns: 44px auto 1fr auto auto;
    align-items: center;
    gap: 10px;
    padding: 7px 10px;
    border-radius: 8px;
    border: 1px solid transparent;
    background: rgba(15, 23, 42, 0.72);
    color: #f1f5f9;
    cursor: pointer;
    text-align: left;
  }

  .rank-row:hover {
    border-color: rgba(0, 229, 255, 0.4);
    background: rgba(15, 23, 42, 0.95);
  }

  .rank-row.is-me {
    border-color: rgba(255, 215, 0, 0.5);
    background: rgba(250, 204, 21, 0.08);
  }

  .r-pos {
    font-weight: 900;
    font-size: 0.8rem;
    color: #94a3b8;
  }

  .r-user {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .r-name {
    font-weight: 800;
    font-size: 0.82rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .r-lv {
    font-size: 0.72rem;
    color: #94a3b8;
    font-weight: 700;
  }

  .r-val {
    font-size: 0.82rem;
    font-weight: 900;
    color: #00e5ff;
  }

  .rank-sticky-footer {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.25);
    border-radius: 10px;
    padding: 8px 12px;
  }

  .personal-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.82rem;
    font-weight: 800;
    color: #f8fafc;
  }

  .personal-pos {
    color: #ffd700;
  }

  .personal-val {
    color: #00e5ff;
  }

  .cta-account-btn {
    width: 100%;
    padding: 7px;
    border-radius: 7px;
    border: 1px solid rgba(0, 229, 255, 0.45);
    background: rgba(0, 229, 255, 0.12);
    color: #00e5ff;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
  }
</style>
