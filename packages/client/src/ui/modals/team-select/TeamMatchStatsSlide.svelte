<script lang="ts">
  import {
    gameUI,
    type RosterPlayer,
    type MatchStatsSnapshot,
    type PlayerStatEntry
  } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import AvatarWithFrame from '../../components/AvatarWithFrame.svelte';

  const {
    currentSlide,
    canShowStats,
    redTeamName,
    redTeamTag,
    redPrimaryColor,
    redSecondaryColor,
    redKitTertiary,
    redHasOutline,
    redKitBg,
    blueTeamName,
    blueTeamTag,
    bluePrimaryColor,
    blueSecondaryColor,
    blueKitTertiary,
    blueHasOutline,
    blueKitBg,
    onGoToSlide
  }: {
    currentSlide: 0 | 1 | 2 | 3;
    canShowStats: boolean;
    redTeamName: string;
    redTeamTag: string;
    redPrimaryColor: string;
    redSecondaryColor: string;
    redKitTertiary: string;
    redHasOutline: boolean;
    redKitBg: string;
    blueTeamName: string;
    blueTeamTag: string;
    bluePrimaryColor: string;
    blueSecondaryColor: string;
    blueKitTertiary: string;
    blueHasOutline: boolean;
    blueKitBg: string;
    onGoToSlide: (slide: 0 | 1 | 2 | 3) => void;
  } = $props();

  let mobileStatsTeam = $state<'red' | 'blue'>('red');
  let mobileStatsLastKey = '';

  const matchStatsSnapshot = $derived<MatchStatsSnapshot | null>(
    gameUI.lastMatchStats && !Array.isArray(gameUI.lastMatchStats)
      ? (gameUI.lastMatchStats as MatchStatsSnapshot)
      : null
  );
  const matchRedScore = $derived(
    matchStatsSnapshot ? matchStatsSnapshot.redScore : gameUI.redScore
  );
  const matchBlueScore = $derived(
    matchStatsSnapshot ? matchStatsSnapshot.blueScore : gameUI.blueScore
  );
  const matchDurationFormatted = $derived.by(() => {
    if (matchStatsSnapshot && Number.isFinite(matchStatsSnapshot.matchDuration)) {
      const secs = Math.max(0, Math.floor(matchStatsSnapshot.matchDuration));
      return `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
    }
    return gameUI.matchTimeFormatted;
  });

  $effect(() => {
    if (!matchStatsSnapshot) return;
    const key = `${matchStatsSnapshot.redScore}-${matchStatsSnapshot.blueScore}-${matchStatsSnapshot.matchDuration}-${gameUI.redTeamStats.length}-${gameUI.blueTeamStats.length}`;
    if (key !== mobileStatsLastKey) {
      mobileStatsLastKey = key;
      mobileStatsTeam = matchStatsSnapshot.blueScore > matchStatsSnapshot.redScore ? 'blue' : 'red';
    }
  });

  let expandedPlayers = $state<Set<string>>(new Set());

  function getPlayerStatKey(team: 'red' | 'blue', idx: number, player: PlayerStatEntry): string {
    const rawId = (player as any).playerId ?? (player as any).id;
    return String(rawId ?? `${team}:${idx}:${player.nickname || (player as any).playerName || ''}`);
  }

  function isTeamAllExpanded(team: 'red' | 'blue'): boolean {
    const list = team === 'red' ? gameUI.redTeamStats : gameUI.blueTeamStats;
    if (list.length === 0) return false;
    return list.every((player, idx) => expandedPlayers.has(getPlayerStatKey(team, idx, player)));
  }

  function toggleAccordion(key: string) {
    soundFX.playUIClick();
    const next = new Set(expandedPlayers);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    expandedPlayers = next;
  }

  function toggleAllTeam(team: 'red' | 'blue') {
    soundFX.playUIClick();
    const list = team === 'red' ? gameUI.redTeamStats : gameUI.blueTeamStats;
    if (list.length === 0) return;
    const allExpanded = isTeamAllExpanded(team);
    const next = new Set(expandedPlayers);
    list.forEach((player, idx) => {
      const key = getPlayerStatKey(team, idx, player);
      if (allExpanded) next.delete(key);
      else next.add(key);
    });
    expandedPlayers = next;
  }

  function findRosterAvatarForStat(player: PlayerStatEntry): RosterPlayer | undefined {
    return gameUI.rosterPlayers.find(
      (r) => r.name === player.nickname || r.nickname === player.nickname
    );
  }

  function goToSlide(slide: 0 | 1 | 2 | 3) {
    onGoToSlide(slide);
  }
</script>

<div
  class="corridor-slide slide-stats"
  class:is-active={currentSlide === 0}
  class:slide-out-left={currentSlide > 0}
  id="slide-stats"
>
  {#if !gameUI.isMobileLayout}
    <button
      type="button"
      id="btn-goto-menu"
      class="external-nav-tab right-tab"
      aria-label="Ir a Lista de Jugadores"
      onclick={() => goToSlide(1)}
    >
      <span id="stats-to-menu-btn">JUGADORES</span>
      <span class="nav-chevron">&gt;</span>
    </button>
  {/if}

  {#snippet statsBreakdownDrawer(player: PlayerStatEntry)}
    {@const goalsPts = (player.goals ?? 0) * 100}
    {@const powerGoalsPts = ((player as any).powerGoals ?? 0) * 30}
    {@const curveGoalsPts = ((player as any).curveGoals ?? 0) * 30}
    {@const assistsPts = (player.assists ?? 0) * 50}
    {@const curveAssistsPts = ((player as any).curveAssists ?? 0) * 20}
    {@const savesPts = (player.saves ?? 0) * 100}
    {@const shotsPts = (player.shots ?? 0) * 20}
    {@const passesPts = (player.passes ?? 0) * 10}
    {@const hattrickPts = player.hasHattrickBonus ? 100 : 0}
    {@const ownGoalPts = player.ownGoals ? -(player.ownGoals * 50) : 0}
    <div class="accordion-drawer">
      <div class="drawer-grid">
        <div class="drawer-chip">
          <span class="chip-label">Gol (+100)</span>
          <span class="chip-val" class:text-green={goalsPts > 0} class:text-muted={goalsPts === 0}
            >+{goalsPts}</span
          >
        </div>
        <div class="drawer-chip">
          <span class="chip-label">Gol Pot. (+30)</span>
          <span
            class="chip-val"
            class:text-gold={powerGoalsPts > 0}
            class:text-muted={powerGoalsPts === 0}>+{powerGoalsPts}</span
          >
        </div>
        <div class="drawer-chip">
          <span class="chip-label">Gol Ef. (+30)</span>
          <span
            class="chip-val"
            class:text-cyan={curveGoalsPts > 0}
            class:text-muted={curveGoalsPts === 0}>+{curveGoalsPts}</span
          >
        </div>
        <div class="drawer-chip">
          <span class="chip-label">Asist. (+50)</span>
          <span
            class="chip-val"
            class:text-green={assistsPts > 0}
            class:text-muted={assistsPts === 0}>+{assistsPts}</span
          >
        </div>
        <div class="drawer-chip">
          <span class="chip-label">Asist. Ef. (+20)</span>
          <span
            class="chip-val"
            class:text-cyan={curveAssistsPts > 0}
            class:text-muted={curveAssistsPts === 0}>+{curveAssistsPts}</span
          >
        </div>
        <div class="drawer-chip">
          <span class="chip-label">Atajada (+100)</span>
          <span class="chip-val" class:text-green={savesPts > 0} class:text-muted={savesPts === 0}
            >+{savesPts}</span
          >
        </div>
        <div class="drawer-chip">
          <span class="chip-label">Tiro (+20)</span>
          <span class="chip-val" class:text-cyan={shotsPts > 0} class:text-muted={shotsPts === 0}
            >+{shotsPts}</span
          >
        </div>
        <div class="drawer-chip">
          <span class="chip-label">Pase (+10)</span>
          <span class="chip-val" class:text-cyan={passesPts > 0} class:text-muted={passesPts === 0}
            >+{passesPts}</span
          >
        </div>
        <div class="drawer-chip">
          <span class="chip-label">Hattrick (+100)</span>
          <span
            class="chip-val"
            class:text-gold={hattrickPts > 0}
            class:text-muted={hattrickPts === 0}>+{hattrickPts}</span
          >
        </div>
        <div class="drawer-chip">
          <span class="chip-label">Autogol (-50)</span>
          <span
            class="chip-val"
            class:text-error={ownGoalPts < 0}
            class:text-muted={ownGoalPts === 0}>{ownGoalPts}</span
          >
        </div>
      </div>
    </div>
  {/snippet}

  {#snippet statsTeamTable(
    team: 'red' | 'blue',
    teamName: string,
    primaryColor: string,
    _secondaryColor: string,
    tertiaryColor: string,
    hasOutline: boolean,
    statsList: ReadonlyArray<PlayerStatEntry>
  )}
    {@const allExpanded = isTeamAllExpanded(team)}
    {@const headerBg = team === 'red' ? redKitBg : blueKitBg}
    <div
      class="team-table-box {team}-box"
      class:is-mobile-hidden={mobileStatsTeam !== team}
      style={team === 'red'
        ? `--captain-local-primary: ${primaryColor}; --captain-local-glow: ${primaryColor}40; --captain-local-tertiary: ${tertiaryColor};`
        : `--captain-visitor-primary: ${primaryColor}; --captain-visitor-glow: ${primaryColor}40; --captain-visitor-tertiary: ${tertiaryColor};`}
    >
      <div
        class="table-header {team}-header captain-bicolor-header"
        style="background: {headerBg}; border: {hasOutline ? '1.5px solid #000000' : 'none'};"
      >
        <div class="table-header-left">
          <span
            class="col-team-name-hdr"
            style="color: {tertiaryColor}; {hasOutline
              ? '-webkit-text-stroke: 2px #000000; paint-order: stroke fill; text-shadow: -1px -1px 0 #000000, 1px -1px 0 #000000, -1px 1px 0 #000000, 1px 1px 0 #000000;'
              : 'text-shadow: 0 1px 2px rgba(0, 0, 0, 0.65);'}">{teamName}</span
          >
          <button
            type="button"
            class="team-expand-all-btn"
            disabled={statsList.length === 0}
            onclick={() => toggleAllTeam(team)}
          >
            <span>{allExpanded ? 'Contraer todos' : 'Desplegar todos'}</span>
            <span aria-hidden="true">{allExpanded ? '▲' : '▼'}</span>
          </button>
        </div>
        <div
          class="col-headers-right"
          style="color: {tertiaryColor}; {hasOutline
            ? 'text-shadow: -1px -1px 0 #000000, 1px -1px 0 #000000, -1px 1px 0 #000000, 1px 1px 0 #000000;'
            : ''}"
        >
          <span class="col-pts">PTS</span>
          <span class="col-stat">G</span>
          <span class="col-stat">A</span>
          <span class="col-stat">S</span>
          <span class="col-stat">P</span>
          <span class="col-stat">T</span>
          <span class="col-arrow"></span>
        </div>
      </div>

      <div class="table-scroll-body {team === 'red' ? 'custom-scrollbar-red' : 'custom-scrollbar'}">
        {#each statsList as player, idx (getPlayerStatKey(team, idx, player))}
          {@const rowKey = getPlayerStatKey(team, idx, player)}
          {@const isExpanded = expandedPlayers.has(rowKey)}
          {@const statRoster = findRosterAvatarForStat(player)}
          <div class="player-stat-row" class:is-mvp={player.isMvp} class:row-expanded={isExpanded}>
            <div
              class="row-summary accordion-trigger"
              role="button"
              tabindex="0"
              aria-expanded={isExpanded}
              onclick={() => toggleAccordion(rowKey)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleAccordion(rowKey);
                }
              }}
            >
              <span class="col-player bold" class:gold-player={player.isMvp}>
                {#if !statRoster?.isBot}
                  <AvatarWithFrame
                    avatarUrl={statRoster?.isGuest ? null : (statRoster?.avatarUrl ?? null)}
                    avatarPresetId={statRoster?.avatarPresetId ?? 'preset_cyber_01'}
                    fallbackText={String(
                      statRoster?.avatar || player.nickname.slice(0, 2).toUpperCase()
                    )}
                    frameId={statRoster?.isGuest
                      ? 'frame_default'
                      : (statRoster?.frameId ?? 'frame_default')}
                    level={statRoster?.level ?? 1}
                    prestige={statRoster?.prestige ?? 0}
                    size="xs"
                    showLevelBadge={false}
                  />
                {/if}
                {#if player.isMvp}
                  <svg
                    class="crown-svg-sm"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M3 18h18v2H3v-2zm0-2l2-9 5 4 2-6 2 6 5-4 2 9H3z"></path>
                  </svg>
                {:else if player.isCaptain}
                  <span class="badge-cap {team}">C</span>
                {/if}
                {player.nickname}
                {#if player.isHost}
                  <span class="host-tag">(Host)</span>
                {/if}
              </span>
              <span
                class="col-pts"
                class:gold-txt={player.isMvp}
                class:red-txt={!player.isMvp && team === 'red'}
                class:blue-txt={!player.isMvp && team === 'blue'}
              >
                {player.points ?? 0}
              </span>
              <span class="col-stat" class:gold-stat={player.isMvp}>{player.goals ?? 0}</span>
              <span class="col-stat">{player.assists ?? 0}</span>
              <span class="col-stat">{player.saves ?? 0}</span>
              <span class="col-stat">{player.passes ?? 0}</span>
              <span class="col-stat">{player.shots ?? 0}</span>
              <span class="col-arrow chevron-icon">{isExpanded ? '▲' : '▼'}</span>
            </div>

            {#if isExpanded}
              {@render statsBreakdownDrawer(player)}
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/snippet}

  <div class="team-modal-card stats-modal-card">
    {#if gameUI.isMobileLayout && !canShowStats}
      <div class="stats-empty-mobile">
        <div class="stats-empty-badge">ESTADÍSTICAS DEL PARTIDO</div>
        <p class="stats-empty-desc">
          Las estadísticas detalladas, MVP y desglose por jugador aparecerán aquí al finalizar el
          partido.
        </p>
        <button type="button" class="stats-empty-back-btn" onclick={() => goToSlide(1)}>
          Volver a Lista de Jugadores &gt;
        </button>
      </div>
    {:else}
      <header class="stats-header-row">
        <div class="stats-hero-matchup">
          <div class="hero-team-side hero-red">
            <div
              class="stats-acronym-badge red-acronym"
              style="
                      background: {redKitBg};
                      border: {redHasOutline ? '1.5px solid #000000' : 'none'};
                      box-shadow: {redHasOutline ? '0 0 0 1.5px #000000' : 'none'};
                      color: {redKitTertiary};
                      {redHasOutline
                ? '-webkit-text-stroke: 3px #000000; paint-order: stroke fill; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);'
                : '-webkit-text-stroke: 0px transparent; text-shadow: none;'}
                    "
            >
              {redTeamTag}
            </div>
            <span class="hero-team-label">{redTeamName}</span>
          </div>

          <div class="stats-hero-score">
            <span class="stats-score-num" id="post-score-red">{matchRedScore}</span>
            <span class="stats-score-sep">-</span>
            <span class="stats-score-num" id="post-score-blue">{matchBlueScore}</span>
          </div>

          <div class="hero-team-side hero-blue">
            <span class="hero-team-label">{blueTeamName}</span>
            <div
              class="stats-acronym-badge blue-acronym"
              style="
                      background: {blueKitBg};
                      border: {blueHasOutline ? '1.5px solid #000000' : 'none'};
                      box-shadow: {blueHasOutline ? '0 0 0 1.5px #000000' : 'none'};
                      color: {blueKitTertiary};
                      {blueHasOutline
                ? '-webkit-text-stroke: 3px #000000; paint-order: stroke fill; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);'
                : '-webkit-text-stroke: 0px transparent; text-shadow: none;'}
                    "
            >
              {blueTeamTag}
            </div>
          </div>
        </div>

        <div class="stats-center-zone">
          {#if gameUI.mvp}
            <div class="mvp-golden-plaque">
              <svg class="crown-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M3 18h18v2H3v-2zm0-2l2-9 5 4 2-6 2 6 5-4 2 9H3z"></path>
              </svg>
              <span class="mvp-title">MVP: {gameUI.mvp.nickname}</span>
              <span class="mvp-points-chip">({gameUI.mvp.points} pts)</span>
              <span class="mvp-mini-line">
                {gameUI.mvp.goals}G · {gameUI.mvp.assists}A · {(gameUI.mvp as any).saves ?? 0}S
              </span>
            </div>
          {/if}
        </div>

        <div class="match-status-meta">
          <span class="match-result-chip">
            {matchRedScore > matchBlueScore
              ? `VICTORIA ${redTeamTag}`
              : matchBlueScore > matchRedScore
                ? `VICTORIA ${blueTeamTag}`
                : 'EMPATE'}
          </span>
          <span class="match-time-chip">{matchDurationFormatted}</span>
        </div>
      </header>

      <div
        class="stats-mobile-team-tabs"
        role="tablist"
        aria-label="Seleccionar equipo de estadísticas"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileStatsTeam === 'red'}
          class="sm-team-tab is-red"
          class:is-active={mobileStatsTeam === 'red'}
          onclick={() => {
            soundFX.playUIClick();
            mobileStatsTeam = 'red';
          }}
        >
          <span class="sm-tab-dot"></span>
          <span class="sm-tab-label">{redTeamTag} · {gameUI.redTeamStats.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileStatsTeam === 'blue'}
          class="sm-team-tab is-blue"
          class:is-active={mobileStatsTeam === 'blue'}
          onclick={() => {
            soundFX.playUIClick();
            mobileStatsTeam = 'blue';
          }}
        >
          <span class="sm-tab-dot"></span>
          <span class="sm-tab-label">{blueTeamTag} · {gameUI.blueTeamStats.length}</span>
        </button>
        <button
          type="button"
          class="sm-expand-btn"
          disabled={(mobileStatsTeam === 'red' ? gameUI.redTeamStats : gameUI.blueTeamStats)
            .length === 0}
          onclick={() => toggleAllTeam(mobileStatsTeam)}
        >
          {isTeamAllExpanded(mobileStatsTeam) ? 'Contraer ▲' : 'Desplegar ▼'}
        </button>
      </div>

      <div class="tables-parallel-grid">
        {@render statsTeamTable(
          'red',
          redTeamName,
          redPrimaryColor,
          redSecondaryColor,
          redKitTertiary,
          redHasOutline,
          gameUI.redTeamStats
        )}
        {@render statsTeamTable(
          'blue',
          blueTeamName,
          bluePrimaryColor,
          blueSecondaryColor,
          blueKitTertiary,
          blueHasOutline,
          gameUI.blueTeamStats
        )}
      </div>
    {/if}
  </div>
</div>
