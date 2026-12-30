<script lang="ts">
  import { onMount } from 'svelte';
  import {
    userProfile,
    type LeaderboardCategory,
    type LeaderboardEntry,
    type PersonalRankSummary
  } from '../state/userProfile.svelte.js';
  import { playerCardStore } from '../state/playerCardStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import {
    isPlayGamesAvailable,
    openPlayGamesAchievements,
    openPlayGamesLeaderboards
  } from '../../native/playGames.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';
  import PlayerTagBadge from './PlayerTagBadge.svelte';
  import LobbyIcons, { type LobbyIconName } from './LobbyIcons.svelte';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { bootstrapGameplayI18n } from '../../i18n/gameplayBootstrap.js';
  bootstrapGameplayI18n();
  interface Props {
    onGoCreateAccount: () => void;
  }
  const { onGoCreateAccount }: Props = $props();
  const FILTER_CARDS = $derived<
    ReadonlyArray<{
      id: LeaderboardCategory;
      label: string;
      unit: string;
      icon: LobbyIconName;
    }>
  >([
    { id: 'elo', label: i18nState.lobby.rankingColElo, unit: 'ELO', icon: 'trophy_elo' },
    { id: 'goals', label: i18nState.lobby.rankingColGoals, unit: 'G', icon: 'ball_goals' },
    { id: 'assists', label: i18nState.lobby.rankingColAssists, unit: 'A', icon: 'boot_assists' },
    { id: 'saves', label: i18nState.lobby.rankingColSaves, unit: 'S', icon: 'glove_saves' }
  ]);
  const activeCategory = $derived(userProfile.leaderboardCategory);
  const activeUnit = $derived(FILTER_CARDS.find((t) => t.id === activeCategory)?.unit ?? 'ELO');
  const seasonEntries = $derived(userProfile.seasonLeaderboardByCategory[activeCategory] ?? []);
  const seasonPodium = $derived.by(() => {
    const first = seasonEntries[0] ?? null;
    const second = seasonEntries[1] ?? null;
    const third = seasonEntries[2] ?? null;
    // Orden escalonado visual #2 (izquierda), #1 (centro elevado), #3 (derecha)
    return [
      { rank: 2, entry: second, tier: 'silver' as const },
      { rank: 1, entry: first, tier: 'gold' as const },
      { rank: 3, entry: third, tier: 'bronze' as const }
    ];
  });
  const seasonRestEntries = $derived(seasonEntries.slice(3));
  const allTimeEntries = $derived(userProfile.leaderboardByCategory[activeCategory] ?? []);
  const isColdLoading = $derived(
    userProfile.isLeaderboardLoading &&
      !userProfile.leaderboardLoadedByCategory[activeCategory] &&
      !userProfile.seasonLeaderboardLoadedByCategory[activeCategory]
  );
  const personalSeason = $derived(userProfile.personalSeasonRankByCategory[activeCategory] ?? null);
  const personalAllTime = $derived(
    userProfile.personalRankByCategory[activeCategory] ?? userProfile.personalRank
  );
  onMount(() => {
    userProfile.selectLeaderboardCategory(userProfile.leaderboardCategory);
  });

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

  function formatMetricValue(summary: PersonalRankSummary | null): string {
    if (!summary) return `-- ${activeUnit}`;
    if (activeCategory === 'goals') return `${summary.goals} GOL`;
    if (activeCategory === 'assists') return `${summary.assists} ASIST`;
    if (activeCategory === 'saves') return `${summary.saves} ATAJ`;
    return `${summary.elo} ELO`;
  }
</script>

<section class="ranking-sketch-root" aria-label={i18nState.lobby.rankingTitle}>
  <!-- COLUMNA IZQUIERDA: PRE-TEMPORADA (PODIO ESCALONADO + LISTA #4+) -->
  <div class="rank-panel season-panel">
    <header class="panel-head">
      <span class="panel-kicker">{i18nState.lobby.rankingTitle}</span>
      <h2 class="panel-title">{userProfile.activeSeasonName}</h2>
    </header>

    <div class="stepped-podium" aria-label="Podio de temporada">
      {#each seasonPodium as slot (slot.rank)}
        {#if slot.entry}
          <button
            type="button"
            class="podium-step tier-{slot.tier}"
            onclick={(e) => inspectPlayer(slot.entry!, e)}
          >
            {#if slot.rank === 1}
              <span class="podium-crown" aria-hidden="true">
                <LobbyIcons name="crown" size={16} active={true} />
              </span>
            {/if}
            <span class="step-rank">#{slot.rank}</span>
            <AvatarWithFrame
              avatarUrl={slot.entry.avatarUrl ?? null}
              avatarPresetId={slot.entry.avatarPresetId ?? 'preset_cyber_01'}
              fallbackText={slot.entry.username}
              frameId={slot.entry.equippedFrameId ?? 'frame_default'}
              level={slot.entry.level ?? 1}
              prestige={slot.entry.prestige ?? 0}
              size={slot.rank === 1 ? 'md' : 'sm'}
              showLevelBadge={false}
            />
            <strong class="step-name">{slot.entry.username}</strong>
            <span class="step-metric">{slot.entry.metricValue} {activeUnit}</span>
          </button>
        {:else}
          <div class="podium-step is-empty tier-{slot.tier}">
            <span class="step-rank">#{slot.rank}</span>
            <span class="step-empty-txt">Vacante</span>
          </div>
        {/if}
      {/each}
    </div>

    <div class="panel-list custom-scrollbar">
      {#if isColdLoading && seasonEntries.length === 0}
        {#each [4, 5, 6] as sk (sk)}
          <div class="rank-skeleton-row"></div>
        {/each}
      {:else if seasonEntries.length === 0}
        <div class="empty-note">
          Juega partidas Clasificatorias (Ranked) en JUGAR para aparecer aquí.
        </div>
      {:else if seasonRestEntries.length === 0}
        <div class="empty-note">Más jugadores aparecerán a partir del puesto #4.</div>
      {:else}
        {#each seasonRestEntries as entry (entry.playerId)}
          <button
            type="button"
            class="compact-rank-row"
            class:is-me={userProfile.id !== null && entry.playerId === userProfile.id}
            onclick={(e) => inspectPlayer(entry, e)}
          >
            <span class="row-pos">#{entry.position}</span>
            <AvatarWithFrame
              avatarUrl={entry.avatarUrl ?? null}
              avatarPresetId={entry.avatarPresetId ?? 'preset_cyber_01'}
              fallbackText={entry.username}
              frameId={entry.equippedFrameId ?? 'frame_default'}
              size="xs"
              showLevelBadge={false}
            />
            <span class="row-name">{entry.username}</span>
            <span class="row-val">{entry.metricValue} <small>{activeUnit}</small></span>
          </button>
        {/each}
      {/if}
    </div>
  </div>

  <!-- COLUMNA CENTRAL: FILTROS 2x2 TEMPORADA + TARJETA "#?? Yo" -->
  <div class="center-column">
    <div class="rank-panel filter-card">
      <div class="filter-head">
        <span class="filter-season-pill">{userProfile.activeSeasonName}</span>
        <span class="filter-sub">AMBOS RANKINGS</span>
      </div>
      <div class="filter-grid-2x2" role="tablist" aria-label="Categorías del Ranking">
        {#each FILTER_CARDS as tab (tab.id)}
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === tab.id}
            class="filter-tile-btn"
            class:is-active={activeCategory === tab.id}
            onclick={() => selectCategory(tab.id)}
          >
            <LobbyIcons name={tab.icon} size={15} active={activeCategory === tab.id} />
            <span>{tab.label}</span>
          </button>
        {/each}
      </div>
    </div>

    <div class="rank-panel me-season-card">
      {#if !userProfile.isGuest && userProfile.isAuthenticated}
        <div class="me-head">
          <span class="me-pos-badge">#{personalSeason?.position ?? '??'}</span>
          <span class="me-yo-tag">Yo · Temporada</span>
        </div>
        <div class="me-identity">
          <AvatarWithFrame
            avatarUrl={userProfile.avatarUrl}
            avatarPresetId={userProfile.avatarPresetId}
            fallbackText={userProfile.username || 'Yo'}
            frameId={userProfile.equippedFrameId}
            level={userProfile.level}
            prestige={userProfile.prestige}
            size="sm"
            showLevelBadge={true}
          />
          <div class="me-copy">
            <strong>{userProfile.username}</strong>
            {#if userProfile.equippedTagId}
              <PlayerTagBadge tagId={userProfile.equippedTagId} compact={true} />
            {/if}
          </div>
        </div>
        <div class="me-metric-big">{formatMetricValue(personalSeason)}</div>
      {:else}
        <span class="me-guest-label">#?? Yo</span>
        <p class="me-guest-desc">Inicia sesión para escalar en {userProfile.activeSeasonName}.</p>
        <button type="button" class="cta-account-btn" onclick={onGoCreateAccount}>
          Crear cuenta
        </button>
      {/if}
    </div>

    {#if isPlayGamesAvailable()}
      <div class="play-games-actions" aria-label="Google Play Games">
        <button
          type="button"
          class="pg-action-btn"
          onclick={() => {
            soundFX.playUIClick();
            void openPlayGamesAchievements();
          }}
        >
          Logros Play
        </button>
        <button
          type="button"
          class="pg-action-btn"
          onclick={() => {
            soundFX.playUIClick();
            void openPlayGamesLeaderboards();
          }}
        >
          Marcadores Play
        </button>
      </div>
    {/if}
  </div>

  <!-- COLUMNA DERECHA: ALL-TIME (#1 CON CORONA..#5+ Y PIE "#?? Yo") -->
  <div class="rank-panel alltime-panel">
    <header class="panel-head">
      <span class="panel-kicker">HISTÓRICO GLOBAL</span>
      <h2 class="panel-title">ALL-TIME</h2>
    </header>

    <div class="panel-list custom-scrollbar">
      {#if isColdLoading && allTimeEntries.length === 0}
        {#each [1, 2, 3, 4, 5] as sk (sk)}
          <div class="rank-skeleton-row"></div>
        {/each}
      {:else if allTimeEntries.length === 0}
        <div class="empty-note">
          Juega partidas Clasificatorias (Ranked) en JUGAR para aparecer aquí.
        </div>
      {:else}
        {#each allTimeEntries as entry (entry.playerId)}
          <button
            type="button"
            class="compact-rank-row"
            class:pos-1={entry.position === 1}
            class:is-me={userProfile.id !== null && entry.playerId === userProfile.id}
            onclick={(e) => inspectPlayer(entry, e)}
          >
            <span class="row-pos">
              {#if entry.position === 1}
                <span class="mini-crown" aria-hidden="true">
                  <LobbyIcons name="crown" size={13} active={true} />
                </span>
              {/if}
              #{entry.position}
            </span>
            <AvatarWithFrame
              avatarUrl={entry.avatarUrl ?? null}
              avatarPresetId={entry.avatarPresetId ?? 'preset_cyber_01'}
              fallbackText={entry.username}
              frameId={entry.equippedFrameId ?? 'frame_default'}
              size="xs"
              showLevelBadge={false}
            />
            <span class="row-name">{entry.username}</span>
            <span class="row-val">{entry.metricValue} <small>{activeUnit}</small></span>
          </button>
        {/each}
      {/if}
    </div>

    <footer class="alltime-me-footer">
      {#if !userProfile.isGuest && userProfile.isAuthenticated}
        <span class="me-foot-pos">#{personalAllTime?.position ?? '??'}</span>
        <span class="me-foot-name">{userProfile.username} (Yo)</span>
        <span class="me-foot-val">{formatMetricValue(personalAllTime)}</span>
      {:else}
        <span class="me-foot-pos">#??</span>
        <span class="me-foot-name">Yo</span>
        <span class="me-foot-val">-- {activeUnit}</span>
      {/if}
    </footer>
  </div>
</section>

<style>
  .ranking-sketch-root {
    display: grid;
    grid-template-columns: minmax(0, 1.28fr) minmax(196px, 0.78fr) minmax(0, 1.02fr);
    gap: 10px;
    height: 100%;
    min-height: 0;
  }

  .rank-panel {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.24);
    border-radius: 12px;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
  }

  .panel-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
    padding-bottom: 6px;
    flex-shrink: 0;
  }

  .panel-kicker {
    font-size: 0.6rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #00e5ff;
  }

  .panel-title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 900;
    color: #f8fafc;
    letter-spacing: 0.04em;
  }

  /* Stepped Olympic Podium #2 - #1 - #3 */
  .stepped-podium {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    align-items: end;
    gap: 7px;
    padding: 6px 2px 2px;
    flex-shrink: 0;
  }

  .podium-step {
    background: #060b14;
    border: 1px solid rgba(148, 163, 184, 0.25);
    border-radius: 10px;
    padding: 8px 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    cursor: pointer;
    min-width: 0;
  }

  .podium-step.tier-gold {
    min-height: 148px;
    border-color: rgba(250, 204, 21, 0.58);
    background: linear-gradient(180deg, rgba(250, 204, 21, 0.14) 0%, #060b14 75%);
  }

  .podium-step.tier-silver {
    min-height: 124px;
    border-color: rgba(203, 213, 225, 0.45);
  }

  .podium-step.tier-bronze {
    min-height: 112px;
    border-color: rgba(217, 119, 6, 0.45);
  }

  .podium-crown {
    color: #facc15;
  }

  .step-rank {
    font-size: 0.72rem;
    font-weight: 900;
    color: #facc15;
  }

  .podium-step.tier-silver .step-rank {
    color: #cbd5e1;
  }

  .podium-step.tier-bronze .step-rank {
    color: #f59e0b;
  }

  .step-name {
    max-width: 100%;
    font-size: 0.75rem;
    font-weight: 800;
    color: #f8fafc;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .step-metric {
    font-size: 0.7rem;
    font-weight: 800;
    color: #00e5ff;
  }

  .step-empty-txt {
    font-size: 0.68rem;
    color: var(--ui-text-secondary-dark, #94a3b8);
  }

  .panel-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding-right: 2px;
  }

  .compact-rank-row {
    width: 100%;
    display: grid;
    grid-template-columns: 44px auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    padding: 6px 9px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.16);
    background: #070d18;
    color: #e2e8f0;
    cursor: pointer;
    text-align: left;
  }

  .compact-rank-row:hover {
    border-color: rgba(0, 229, 255, 0.45);
  }

  .compact-rank-row.pos-1 {
    border-color: rgba(250, 204, 21, 0.55);
    background: rgba(250, 204, 21, 0.08);
  }

  .compact-rank-row.is-me {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.11);
  }

  .row-pos {
    font-size: 0.76rem;
    font-weight: 900;
    color: #00e5ff;
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }

  .row-name {
    font-size: 0.78rem;
    font-weight: 700;
    color: #f8fafc;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-val {
    font-size: 0.76rem;
    font-weight: 900;
    color: #f8fafc;
    white-space: nowrap;
  }

  .row-val small {
    font-size: 0.62rem;
    color: #94a3b8;
  }

  .center-column {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
  }

  .filter-card {
    flex-shrink: 0;
  }

  .filter-head {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }

  .filter-season-pill {
    font-size: 0.74rem;
    font-weight: 900;
    color: #facc15;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .filter-sub {
    font-size: 0.6rem;
    font-weight: 800;
    color: var(--ui-text-secondary-dark, #94a3b8);
    letter-spacing: 0.08em;
  }

  .filter-grid-2x2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .filter-tile-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 8px 6px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: #060b14;
    color: #94a3b8;
    font-size: 0.74rem;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    transition:
      border-color 0.14s ease,
      color 0.14s ease,
      background 0.14s ease;
  }

  .filter-tile-btn.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.18);
    color: #00e5ff;
  }

  .me-season-card {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    box-sizing: border-box;
    justify-content: center;
    align-items: center;
    text-align: center;
    border-color: rgba(0, 229, 255, 0.34);
  }

  .me-head {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 5px;
    max-width: 100%;
  }

  .me-pos-badge {
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(0, 229, 255, 0.16);
    color: #00e5ff;
    font-weight: 900;
    font-size: 0.82rem;
  }

  .me-yo-tag {
    font-size: 0.68rem;
    font-weight: 800;
    color: #94a3b8;
    white-space: nowrap;
  }

  .me-identity {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    min-width: 0;
  }

  .me-copy {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    max-width: 100%;
    min-width: 0;
  }

  .me-copy strong {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.82rem;
    color: #f8fafc;
  }

  .me-metric-big {
    font-size: 0.95rem;
    font-weight: 900;
    color: #fde047;
  }

  .me-guest-label {
    font-size: 0.9rem;
    font-weight: 900;
    color: #00e5ff;
  }

  .me-guest-desc {
    margin: 0;
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .cta-account-btn {
    width: 100%;
    padding: 7px 10px;
    border-radius: 7px;
    border: 1px solid rgba(0, 229, 255, 0.45);
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
    font-size: 0.75rem;
    font-weight: 800;
    cursor: pointer;
  }

  .alltime-me-footer {
    border-top: 1px solid rgba(0, 229, 255, 0.3);
    padding-top: 7px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.78rem;
    font-weight: 800;
    flex-shrink: 0;
  }

  .me-foot-pos {
    color: #facc15;
  }

  .me-foot-name {
    color: #f8fafc;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .me-foot-val {
    color: #00e5ff;
  }

  .rank-skeleton-row {
    height: 36px;
    border-radius: 8px;
    background: rgba(30, 41, 59, 0.65);
  }

  .empty-note {
    padding: 16px 8px;
    text-align: center;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  @media (max-width: 960px) {
    .rank-panel {
      padding: 6px 7px;
      gap: 4px;
    }
    .ranking-sketch-root {
      grid-template-columns: minmax(0, 1.06fr) minmax(186px, 0.86fr) minmax(0, 0.96fr);
      gap: 5px;
    }
    .panel-title {
      font-size: 0.78rem;
    }
    .stepped-podium {
      gap: 4px;
    }
    .podium-step.tier-gold {
      min-height: 112px;
    }
    .podium-step.tier-silver {
      min-height: 98px;
    }
    .podium-step.tier-bronze {
      min-height: 90px;
    }
    .step-name {
      font-size: 0.66rem;
    }
    .step-metric {
      font-size: 0.62rem;
    }
    .filter-tile-btn {
      padding: 4px 3px;
      font-size: 0.61rem;
      gap: 2px;
    }
    .me-season-card {
      padding: 6px 6px;
      gap: 3px;
    }
    .me-pos-badge {
      font-size: 0.74rem;
      padding: 1px 6px;
    }
    .me-yo-tag {
      font-size: 0.62rem;
    }
    .me-copy strong {
      font-size: 0.74rem;
    }
    .me-metric-big {
      font-size: 0.82rem;
    }
  }

  .play-games-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .pg-action-btn {
    border: 1px solid rgba(0, 229, 255, 0.42);
    background: rgba(10, 16, 26, 0.96);
    color: #7df3ff;
    border-radius: 10px;
    padding: 7px 8px;
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.03em;
    cursor: pointer;
    transition:
      border-color 0.16s ease,
      background-color 0.16s ease,
      transform 0.12s ease;
  }

  .pg-action-btn:hover {
    border-color: #2ecc71;
    color: #ffffff;
    transform: translateY(-1px);
  }

  @media (max-width: 640px) {
    .ranking-sketch-root {
      grid-template-columns: 1fr;
      overflow-y: auto;
    }
    .rank-panel {
      min-height: 190px;
    }
  }
</style>
