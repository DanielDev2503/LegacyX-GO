<script lang="ts">
  import { gameUI, type TeamSlot, type MatchStatsSnapshot } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from '../components/AvatarWithFrame.svelte';
  import PlayerTagBadge from '../components/PlayerTagBadge.svelte';
  import { playerCardStore } from '../state/playerCardStore.svelte.js';
  import { getKitPatternCss } from '../utils/kitPatterns.js';

  function findRosterMeta(nickname: string) {
    return gameUI.players.find((p) => (p.name || p.nickname) === nickname) ?? null;
  }

  function openPostMatchPlayerCard(e: MouseEvent, nickname: string) {
    e.stopPropagation();
    soundFX.playUIClick();
    const meta = findRosterMeta(nickname);
    if (meta) {
      void playerCardStore.openFromRosterPlayer(meta, { x: e.clientX, y: e.clientY });
      return;
    }
    void playerCardStore.open(
      {
        nickname,
        isGuest: /^inv_/i.test(nickname)
      },
      { x: e.clientX, y: e.clientY }
    );
  }

  let currentSlide = $state<0 | 1>(0);
  let expandedPlayers = $state<Set<string>>(new Set());
  let mobileStatsTeam = $state<'red' | 'blue'>('red');
  let mobileStatsLastKey = '';
  $effect(() => {
    const snap =
      gameUI.lastMatchStats && !Array.isArray(gameUI.lastMatchStats)
        ? (gameUI.lastMatchStats as MatchStatsSnapshot)
        : null;
    if (!snap) return;
    const key = `${snap.redScore}-${snap.blueScore}-${snap.matchDuration}-${gameUI.redTeamStats.length}-${gameUI.blueTeamStats.length}`;
    if (key !== mobileStatsLastKey) {
      mobileStatsLastKey = key;
      mobileStatsTeam = snap.blueScore > snap.redScore ? 'blue' : 'red';
    }
  });

  const redPlayers = $derived(gameUI.players.filter((p) => p.team === 'red'));
  const specPlayers = $derived(gameUI.players.filter((p) => p.team === 'spectator'));
  const bluePlayers = $derived(gameUI.players.filter((p) => p.team === 'blue'));

  const redCaptain = $derived(redPlayers[0]);
  const blueCaptain = $derived(bluePlayers[0]);
  const redActiveKit = $derived(gameUI.redCaptainKit);
  const blueActiveKit = $derived(gameUI.blueCaptainKit);

  const redTeamName = $derived(redActiveKit?.name || gameUI.redTeamKit?.name || 'Equipo Rojo');
  const redTeamTag = $derived(redActiveKit?.tag || gameUI.redTeamKit?.tag || 'RED');
  const redPrimaryColor = $derived(
    redActiveKit?.primaryColor || gameUI.redTeamKit?.primaryColor || '#e74c3c'
  );
  const redSecondaryColor = $derived(
    redActiveKit?.secondaryColor || gameUI.redTeamKit?.secondaryColor || '#b02a1c'
  );
  const redKitTertiary = $derived(
    redActiveKit?.tertiaryColor || gameUI.redTeamKit?.tertiaryColor || '#ffffff'
  );
  const redOutlineColor = $derived(
    redActiveKit?.outlineColor || gameUI.redTeamKit?.outlineColor || '#000000'
  );
  const redHasOutline = $derived(
    Boolean(redActiveKit?.outline === true || redActiveKit?.hasOutline === true)
  );

  const blueTeamName = $derived(blueActiveKit?.name || gameUI.blueTeamKit?.name || 'Equipo Azul');
  const blueTeamTag = $derived(blueActiveKit?.tag || gameUI.blueTeamKit?.tag || 'BLUE');
  const bluePrimaryColor = $derived(
    blueActiveKit?.primaryColor || gameUI.blueTeamKit?.primaryColor || '#3498db'
  );
  const blueSecondaryColor = $derived(
    blueActiveKit?.secondaryColor || gameUI.blueTeamKit?.secondaryColor || '#217dbb'
  );
  const blueKitTertiary = $derived(
    blueActiveKit?.tertiaryColor || gameUI.blueTeamKit?.tertiaryColor || '#ffffff'
  );
  const blueOutlineColor = $derived(
    blueActiveKit?.outlineColor || gameUI.blueTeamKit?.outlineColor || '#000000'
  );
  const blueHasOutline = $derived(
    Boolean(blueActiveKit?.outline === true || blueActiveKit?.hasOutline === true)
  );

  const redResolvedKit = $derived(redActiveKit ?? gameUI.redTeamKit);
  const blueResolvedKit = $derived(blueActiveKit ?? gameUI.blueTeamKit);
  const redKitBg = $derived(getKitPatternCss(redResolvedKit, redPrimaryColor));
  const blueKitBg = $derived(getKitPatternCss(blueResolvedKit, bluePrimaryColor));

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
  const matchDurationFormatted = $derived(
    matchStatsSnapshot
      ? `${String(Math.floor(matchStatsSnapshot.matchDuration / 60)).padStart(2, '0')}:${String(matchStatsSnapshot.matchDuration % 60).padStart(2, '0')}`
      : gameUI.matchTimeFormatted
  );

  const isMatchStopped = $derived(gameUI.fsmPhase === 'STOPPED' || gameUI.matchPhase === 0);

  function toggleAccordion(id: string) {
    soundFX.playUIClick();
    const next = new Set(expandedPlayers);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    expandedPlayers = next;
  }

  function toggleAllTeam(team: 'red' | 'blue') {
    soundFX.playUIClick();
    const list = team === 'red' ? gameUI.redTeamStats : gameUI.blueTeamStats;
    const allOpen = list.length > 0 && list.every((p) => expandedPlayers.has(p.nickname));
    const next = new Set(expandedPlayers);
    for (const p of list) {
      if (allOpen) {
        next.delete(p.nickname);
      } else {
        next.add(p.nickname);
      }
    }
    expandedPlayers = next;
  }

  function goToSlide(slide: 0 | 1) {
    soundFX.playUIClick();
    currentSlide = slide;
    gameUI.postMatchSlide = slide as any;
  }

  function handleReturnToRoom() {
    soundFX.playUIClick();
    gameUI.fsmPhase = 'STOPPED';
    gameUI.matchPhase = 0;
    goToSlide(1);
  }

  function handleStartMatch() {
    soundFX.playUIClick();
    gameUI.startMatch();
    gameUI.showPostMatchCarousel = false;
    gameUI.closeOverlay();
  }

  function handleStopMatch() {
    soundFX.playUIClick();
    gameUI.stopMatch();
  }

  function handlePauseToggle() {
    soundFX.playUIClick();
    gameUI.togglePause();
  }

  function handleLeaveRoom() {
    soundFX.playUIClick();
    gameUI.leaveRoom();
  }

  function joinTeam(team: TeamSlot) {
    soundFX.playUIClick();
    gameUI.changeTeam(gameUI.localPlayerId, team);
  }

  function movePlayer(playerId: number, team: TeamSlot) {
    if (!gameUI.isAdmin && !gameUI.isHost) return;
    soundFX.playUIClick();
    gameUI.changeTeam(playerId, team);
  }

  function copyRoomLink() {
    soundFX.playUIClick();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
    }
  }

  function openSettings() {
    soundFX.playUIClick();
    gameUI.openOverlay('SETTINGS');
  }

  function openModifiers() {
    soundFX.playUIClick();
    gameUI.openOverlay('PHYSICS_MODIFIERS');
  }

  function openStadiumSelect() {
    soundFX.playUIClick();
    gameUI.openOverlay('STADIUM_SELECT');
  }
</script>

<div class="carousel-root">
  <!-- Viewport Panorámico (100vw, Full-Viewport) -->
  <div class="carousel-viewport">
    <div
      class="carousel-track"
      id="carousel-track"
      style="transform: translateX(-{currentSlide * 100}vw);"
    >
      <!-- ======================================================== -->
      <!-- DIAPOSITIVA 0: ESTADÍSTICAS Y MVP (ANCHO COMPLETO: 100VW) -->
      <!-- ======================================================== -->
      <div class="carousel-slide-item" id="slide-stats">
        <div class="slide-card-stage">
          <!-- BOTÓN FLOTANTE EXTERIOR [ Menú > ] (A la derecha fuera de la tarjeta) -->
          <button
            type="button"
            id="btn-goto-menu"
            class="external-nav-tab floating-nav-btn right-btn right-tab"
            aria-label="Ir a Menú de Sala"
            onclick={() => goToSlide(1)}
          >
            <span id="stats-to-menu-btn">Menú</span>
            <span class="nav-chevron">&gt;</span>
          </button>

          <!-- Tarjeta Central de Stats (Regla canónica ** Invariant) -->
          <div class="stats-card team-modal-card">
            <!-- Cabecera de Stats & Marcador Final en 3 Zonas Horizontales -->
            <div class="stats-header-row">
              <!-- Zona Izquierda: Marcador Homologado con HUD y Colores del Capitán -->
              <div class="stats-scoreboard-banner">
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
                <span class="stats-score-num" id="post-score-red">{matchRedScore}</span>
                <span class="stats-score-sep">-</span>
                <span class="stats-score-num" id="post-score-blue">{matchBlueScore}</span>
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

              <!-- Zona Centro: Placa Dorada Destacada MVP con Glow Neón (#ffd700) -->
              <div class="stats-center-zone">
                {#if gameUI.mvp}
                  {@const mvpMeta = findRosterMeta(gameUI.mvp.nickname)}
                  <div class="mvp-golden-plaque">
                    <AvatarWithFrame
                      avatarUrl={mvpMeta && !mvpMeta.isGuest ? mvpMeta.avatarUrl : null}
                      avatarPresetId={mvpMeta?.avatarPresetId ?? 'preset_cyber_01'}
                      fallbackText={mvpMeta?.avatar || gameUI.mvp.nickname}
                      frameId={mvpMeta && !mvpMeta.isGuest
                        ? (mvpMeta.frameId ?? 'frame_default')
                        : 'frame_default'}
                      level={mvpMeta?.level ?? 1}
                      prestige={mvpMeta?.prestige ?? 0}
                      size="xs"
                      showLevelBadge={false}
                    />
                    <svg
                      class="crown-svg"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M3 18h18v2H3v-2zm0-2l2-9 5 4 2-6 2 6 5-4 2 9H3z"></path>
                    </svg>
                    <button
                      type="button"
                      class="mvp-name-btn"
                      onclick={(e) => openPostMatchPlayerCard(e, gameUI.mvp!.nickname)}
                    >
                      <span class="mvp-title">MVP: {gameUI.mvp.nickname}</span>
                    </button>
                    {#if mvpMeta && !mvpMeta.isGuest && mvpMeta.tagId}
                      <PlayerTagBadge tagId={mvpMeta.tagId} compact={true} />
                    {/if}
                    <span class="mvp-points-chip">({gameUI.mvp.points} pts)</span>
                  </div>
                {/if}
              </div>

              <!-- Zona Derecha: Duración del Partido -->
              <div class="match-status-meta">
                <span class="match-time-chip">{matchDurationFormatted}</span>
              </div>
            </div>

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
                {(mobileStatsTeam === 'red' ? gameUI.redTeamStats : gameUI.blueTeamStats).length >
                  0 &&
                (mobileStatsTeam === 'red' ? gameUI.redTeamStats : gameUI.blueTeamStats).every(
                  (p) => expandedPlayers.has(p.nickname)
                )
                  ? 'Contraer ▲'
                  : 'Desplegar ▼'}
              </button>
            </div>

            <!-- Tablas Duales Paralelas RED y BLUE con Cabeceras Bicolor Suave y Nombres de Capitán -->
            <div class="tables-parallel-grid">
              <!-- TABLA RED -->
              <div
                class="team-table-box red-box"
                class:is-mobile-hidden={mobileStatsTeam !== 'red'}
                style="--captain-local-primary: {redPrimaryColor}; --captain-local-glow: {redPrimaryColor}40; --captain-local-tertiary: {redKitTertiary};"
              >
                <div
                  class="table-header red-header captain-bicolor-header"
                  style="background: {redKitBg}; border: {redHasOutline
                    ? '1.5px solid #000000'
                    : 'none'};"
                >
                  <span
                    class="col-team-name-hdr"
                    style="color: {redKitTertiary}; {redHasOutline
                      ? '-webkit-text-stroke: 2px #000000; paint-order: stroke fill; text-shadow: -1px -1px 0 #000000, 1px -1px 0 #000000, -1px 1px 0 #000000, 1px 1px 0 #000000;'
                      : 'text-shadow: 0 1px 2px rgba(0, 0, 0, 0.65);'}">{redTeamName}</span
                  >
                  <div
                    class="col-headers-right"
                    style="color: {redKitTertiary}; {redHasOutline
                      ? 'text-shadow: -1px -1px 0 #000000, 1px -1px 0 #000000, -1px 1px 0 #000000, 1px 1px 0 #000000;'
                      : ''}"
                  >
                    <span class="col-pts">PTS</span>
                    <span class="col-stat" title="Goles">G</span>
                    <span class="col-stat" title="Asistencias">A</span>
                    <span class="col-stat" title="Atajadas">S</span>
                    <span class="col-stat" title="Pases">P</span>
                    <span class="col-stat" title="Tiros">T</span>
                    <button
                      type="button"
                      class="btn-toggle-all"
                      title="Alternar todos los desgloses"
                      onclick={(e) => {
                        e.stopPropagation();
                        toggleAllTeam('red');
                      }}
                    >
                      {gameUI.redTeamStats.length > 0 &&
                      gameUI.redTeamStats.every((p) => expandedPlayers.has(p.nickname))
                        ? '▲'
                        : '▼'}
                    </button>
                  </div>
                </div>
                <div class="table-scroll-body custom-scrollbar">
                  {#each gameUI.redTeamStats as player}
                    {@const isExpanded = expandedPlayers.has(player.nickname)}
                    {@const rMeta = findRosterMeta(player.nickname)}
                    <div class="player-stat-row" class:row-expanded={isExpanded}>
                      <!-- svelte-ignore a11y_click_events_have_key_events -->
                      <!-- svelte-ignore a11y_interactive_supports_focus -->
                      <div
                        class="row-summary accordion-trigger"
                        role="button"
                        tabindex="0"
                        onclick={() => toggleAccordion(player.nickname)}
                      >
                        <span class="col-player bold">
                          {#if player.isCaptain}
                            <span class="badge-cap red">C</span>
                          {/if}
                          {#if rMeta && !rMeta.isBot}
                            <AvatarWithFrame
                              avatarUrl={rMeta.isGuest ? null : rMeta.avatarUrl}
                              avatarPresetId={rMeta.avatarPresetId ?? 'preset_cyber_01'}
                              fallbackText={rMeta.avatar || player.nickname}
                              frameId={rMeta.isGuest
                                ? 'frame_default'
                                : (rMeta.frameId ?? 'frame_default')}
                              level={rMeta.level ?? 1}
                              prestige={rMeta.prestige ?? 0}
                              size="xs"
                              showLevelBadge={false}
                            />
                          {/if}
                          <button
                            type="button"
                            class="player-card-name-btn"
                            onclick={(e) => openPostMatchPlayerCard(e, player.nickname)}
                          >
                            {player.nickname}
                          </button>
                        </span>
                        <span class="col-pts red-txt">{player.points}</span>
                        <span class="col-stat">{player.goals}</span>
                        <span class="col-stat">{player.assists}</span>
                        <span class="col-stat">{player.saves || 0}</span>
                        <span class="col-stat">{player.passes}</span>
                        <span class="col-stat">{player.shots}</span>
                        <span class="col-arrow chevron-icon">{isExpanded ? '▲' : '▼'}</span>
                      </div>

                      <!-- Desglose de Puntos Acumulativos (Acordeón Interactivo) -->
                      {#if isExpanded}
                        <div class="accordion-drawer">
                          <div class="drawer-grid">
                            <div class="drawer-chip">
                              <span class="chip-label">Gol (+100)</span>
                              <span class="chip-val text-green">+{player.goals * 100}</span>
                            </div>
                            {#if player.powerGoals}
                              <div class="drawer-chip">
                                <span class="chip-label">Gol Pot. (+30)</span>
                                <span class="chip-val text-cyan">+{player.powerGoals * 30}</span>
                              </div>
                            {/if}
                            {#if player.curveGoals}
                              <div class="drawer-chip">
                                <span class="chip-label">Gol Ef. (+30)</span>
                                <span class="chip-val text-purple">+{player.curveGoals * 30}</span>
                              </div>
                            {/if}
                            <div class="drawer-chip">
                              <span class="chip-label">Asistencia (+50)</span>
                              <span class="chip-val text-cyan">+{player.assists * 50}</span>
                            </div>
                            {#if player.curveAssists}
                              <div class="drawer-chip">
                                <span class="chip-label">Asist. Ef. (+20)</span>
                                <span class="chip-val text-purple">+{player.curveAssists * 20}</span
                                >
                              </div>
                            {/if}
                            <div class="drawer-chip">
                              <span class="chip-label">Atajada (+100)</span>
                              <span class="chip-val text-gold">+{(player.saves || 0) * 100}</span>
                            </div>
                            <div class="drawer-chip">
                              <span class="chip-label">Tiro (+20)</span>
                              <span class="chip-val text-cyan">+{player.shots * 20}</span>
                            </div>
                            <div class="drawer-chip">
                              <span class="chip-label">Pase (+10)</span>
                              <span class="chip-val text-cyan">+{player.passes * 10}</span>
                            </div>
                            {#if player.hasHattrickBonus}
                              <div class="drawer-chip">
                                <span class="chip-label">Hattrick (+100)</span>
                                <span class="chip-val text-gold">+100</span>
                              </div>
                            {/if}
                            {#if player.ownGoals}
                              <div class="drawer-chip">
                                <span class="chip-label">Autogol (-50)</span>
                                <span class="chip-val text-error">-{player.ownGoals * 50}</span>
                              </div>
                            {/if}
                          </div>
                        </div>
                      {/if}
                    </div>
                  {/each}
                </div>
              </div>

              <!-- TABLA BLUE -->
              <div
                class="team-table-box blue-box"
                class:is-mobile-hidden={mobileStatsTeam !== 'blue'}
                style="--captain-visitor-primary: {bluePrimaryColor}; --captain-visitor-glow: {bluePrimaryColor}40; --captain-visitor-tertiary: {blueKitTertiary};"
              >
                <div
                  class="table-header blue-header captain-bicolor-header"
                  style="background: {blueKitBg}; border: {blueHasOutline
                    ? '1.5px solid #000000'
                    : 'none'};"
                >
                  <span
                    class="col-team-name-hdr"
                    style="color: {blueKitTertiary}; {blueHasOutline
                      ? '-webkit-text-stroke: 2px #000000; paint-order: stroke fill; text-shadow: -1px -1px 0 #000000, 1px -1px 0 #000000, -1px 1px 0 #000000, 1px 1px 0 #000000;'
                      : 'text-shadow: 0 1px 2px rgba(0, 0, 0, 0.65);'}">{blueTeamName}</span
                  >
                  <div
                    class="col-headers-right"
                    style="color: {blueKitTertiary}; {blueHasOutline
                      ? 'text-shadow: -1px -1px 0 #000000, 1px -1px 0 #000000, -1px 1px 0 #000000, 1px 1px 0 #000000;'
                      : ''}"
                  >
                    <span class="col-pts">PTS</span>
                    <span class="col-stat" title="Goles">G</span>
                    <span class="col-stat" title="Asistencias">A</span>
                    <span class="col-stat" title="Atajadas">S</span>
                    <span class="col-stat" title="Pases">P</span>
                    <span class="col-stat" title="Tiros">T</span>
                    <button
                      type="button"
                      class="btn-toggle-all"
                      title="Alternar todos los desgloses"
                      onclick={(e) => {
                        e.stopPropagation();
                        toggleAllTeam('blue');
                      }}
                    >
                      {gameUI.blueTeamStats.length > 0 &&
                      gameUI.blueTeamStats.every((p) => expandedPlayers.has(p.nickname))
                        ? '▲'
                        : '▼'}
                    </button>
                  </div>
                </div>
                <div class="table-scroll-body custom-scrollbar">
                  {#each gameUI.blueTeamStats as player}
                    {@const isExpanded = expandedPlayers.has(player.nickname)}
                    {@const bMeta = findRosterMeta(player.nickname)}
                    <div
                      class="player-stat-row"
                      class:is-mvp={player.isMvp}
                      class:row-expanded={isExpanded}
                    >
                      <!-- svelte-ignore a11y_click_events_have_key_events -->
                      <!-- svelte-ignore a11y_interactive_supports_focus -->
                      <div
                        class="row-summary accordion-trigger"
                        role="button"
                        tabindex="0"
                        onclick={() => toggleAccordion(player.nickname)}
                      >
                        <span class="col-player bold" class:gold-player={player.isMvp}>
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
                            <span class="badge-cap blue">C</span>
                          {/if}
                          {#if bMeta && !bMeta.isBot}
                            <AvatarWithFrame
                              avatarUrl={bMeta.isGuest ? null : bMeta.avatarUrl}
                              avatarPresetId={bMeta.avatarPresetId ?? 'preset_cyber_01'}
                              fallbackText={bMeta.avatar || player.nickname}
                              frameId={bMeta.isGuest
                                ? 'frame_default'
                                : (bMeta.frameId ?? 'frame_default')}
                              level={bMeta.level ?? 1}
                              prestige={bMeta.prestige ?? 0}
                              size="xs"
                              showLevelBadge={false}
                            />
                          {/if}
                          <button
                            type="button"
                            class="player-card-name-btn"
                            onclick={(e) => openPostMatchPlayerCard(e, player.nickname)}
                          >
                            {player.nickname}
                          </button>
                          {#if player.isHost}
                            <span class="host-tag">(Host)</span>
                          {/if}
                        </span>
                        <span
                          class="col-pts"
                          class:gold-txt={player.isMvp}
                          class:blue-txt={!player.isMvp}
                        >
                          {player.points}
                        </span>
                        <span class="col-stat" class:gold-stat={player.isMvp}>{player.goals}</span>
                        <span class="col-stat">{player.assists}</span>
                        <span class="col-stat">{player.saves || 0}</span>
                        <span class="col-stat">{player.passes}</span>
                        <span class="col-stat">{player.shots}</span>
                        <span class="col-arrow chevron-icon">{isExpanded ? '▲' : '▼'}</span>
                      </div>

                      <!-- Desglose de Puntos Acumulativos (Acordeón Interactivo) -->
                      {#if isExpanded}
                        <div class="accordion-drawer">
                          <div class="drawer-grid">
                            <div class="drawer-chip">
                              <span class="chip-label">Gol (+100)</span>
                              <span class="chip-val text-gold">+{player.goals * 100}</span>
                            </div>
                            {#if player.powerGoals}
                              <div class="drawer-chip">
                                <span class="chip-label">Gol Pot. (+30)</span>
                                <span class="chip-val text-cyan">+{player.powerGoals * 30}</span>
                              </div>
                            {/if}
                            {#if player.curveGoals}
                              <div class="drawer-chip">
                                <span class="chip-label">Gol Ef. (+30)</span>
                                <span class="chip-val text-purple">+{player.curveGoals * 30}</span>
                              </div>
                            {/if}
                            <div class="drawer-chip">
                              <span class="chip-label">Asistencia (+50)</span>
                              <span class="chip-val text-cyan">+{player.assists * 50}</span>
                            </div>
                            {#if player.curveAssists}
                              <div class="drawer-chip">
                                <span class="chip-label">Asist. Ef. (+20)</span>
                                <span class="chip-val text-purple">+{player.curveAssists * 20}</span
                                >
                              </div>
                            {/if}
                            <div class="drawer-chip">
                              <span class="chip-label">Atajada (+100)</span>
                              <span class="chip-val text-gold">+{(player.saves || 0) * 100}</span>
                            </div>
                            <div class="drawer-chip">
                              <span class="chip-label">Tiro (+20)</span>
                              <span class="chip-val text-cyan">+{player.shots * 20}</span>
                            </div>
                            <div class="drawer-chip">
                              <span class="chip-label">Pase (+10)</span>
                              <span class="chip-val text-cyan">+{player.passes * 10}</span>
                            </div>
                            {#if player.hasHattrickBonus}
                              <div class="drawer-chip">
                                <span class="chip-label">Hattrick (+100)</span>
                                <span class="chip-val text-gold">+100</span>
                              </div>
                            {/if}
                            {#if player.ownGoals}
                              <div class="drawer-chip">
                                <span class="chip-label">Autogol (-50)</span>
                                <span class="chip-val text-error">-{player.ownGoals * 50}</span>
                              </div>
                            {/if}
                          </div>
                        </div>
                      {/if}
                    </div>
                  {/each}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ======================================================== -->
      <!-- DIAPOSITIVA 1: MENÚ DE SALA / ROOM LOBBY (100VW)         -->
      <!-- ======================================================== -->
      <div class="carousel-slide-item" id="slide-lobby">
        <div class="slide-card-stage">
          <!-- BOTÓN FLOTANTE EXTERIOR [ < STATS ] (A la izquierda fuera de la tarjeta) -->
          <button
            type="button"
            id="btn-goto-stats"
            class="external-nav-tab floating-nav-btn left-btn left-tab"
            aria-label="Volver a Stats"
            onclick={() => goToSlide(0)}
          >
            <span class="nav-chevron">&lt;</span>
            <span id="lobby-to-stats-btn">STATS</span>
          </button>

          <!-- Tarjeta Central del Menú de Sala (Regla canónica ** Invariant) -->
          <div class="lobby-card team-modal-card">
            <!-- Cabecera de Sala -->
            <div class="lobby-header-row">
              <div class="room-title-identity">
                <span class="pulse-live-dot"></span>
                {#if gameUI.isPracticeMode}
                  <h2 class="room-title-text">MODO ENTRENAMIENTO (OFFLINE)</h2>
                {:else}
                  <h2 class="room-title-text">
                    [ {gameUI.activeRoomName || 'Torneo Nocturno'} - ID:
                    <span class="text-cyan">{gameUI.matchId || 'CTNYRS'}</span> ]
                  </h2>
                {/if}
              </div>
              <div class="header-action-group">
                {#if !gameUI.isPracticeMode}
                  <button
                    type="button"
                    class="btn-hdr-action"
                    title="Copiar enlace de sala"
                    onclick={copyRoomLink}
                  >
                    <span>Copiar Link</span>
                  </button>
                {/if}
                <button
                  type="button"
                  class="btn-hdr-action"
                  title="Ajustes Generales"
                  onclick={openSettings}
                >
                  <span>Ajustes</span>
                </button>
                <button
                  type="button"
                  class="btn-hdr-danger"
                  title="Salir de la sala"
                  onclick={handleLeaveRoom}
                >
                  <span>Salir</span>
                </button>
              </div>
            </div>

            <!-- Cuerpo Asimétrico en 2 Columnas -->
            <div class="lobby-body-cols">
              <!-- Zona Izquierda: Reglas y Operación FSM (42%) -->
              <div class="rules-fsm-col">
                <div class="rules-scroll-section custom-scrollbar">
                  <!-- Cuadrícula 2x2 de Reglas -->
                  <div class="rules-grid-2x2">
                    <div class="rule-select-field">
                      <label for="slide-dur-select" class="rule-lbl">DURACIÓN</label>
                      <select
                        id="slide-dur-select"
                        class="cyber-select"
                        value={gameUI.timeLimitMinutes}
                        disabled={!gameUI.isHost}
                        onchange={(e) => {
                          const val = Number((e.currentTarget as HTMLSelectElement).value);
                          gameUI.timeLimitMinutes = val;
                          gameUI.physicsModifiers.matchTimeMinutes = val;
                          gameUI.onRoomConfigChanged?.({ timeLimit: val });
                        }}
                      >
                        {#each Array.from({ length: 16 }, (_, i) => i) as t}
                          <option value={t}>{t === 0 ? '0 (Indefinido)' : `${t} min`}</option>
                        {/each}
                      </select>
                    </div>

                    <div class="rule-select-field">
                      <label for="slide-goal-select" class="rule-lbl">LÍMITE GOL</label>
                      <select
                        id="slide-goal-select"
                        class="cyber-select"
                        value={gameUI.scoreLimitGoals}
                        disabled={!gameUI.isHost}
                        onchange={(e) => {
                          const val = Number((e.currentTarget as HTMLSelectElement).value);
                          gameUI.scoreLimitGoals = val;
                          gameUI.physicsModifiers.goalLimit = val;
                          gameUI.onRoomConfigChanged?.({ scoreLimit: val });
                        }}
                      >
                        {#each Array.from({ length: 16 }, (_, i) => i) as g}
                          <option value={g}
                            >{g === 0
                              ? '0 (Sin límite)'
                              : `${g} ${g === 1 ? 'gol' : 'goles'}`}</option
                          >
                        {/each}
                      </select>
                    </div>

                    {#if !gameUI.isPracticeMode}
                      <!-- Toggle Equipos Libres -->
                      <div class="teams-lock-toggle-box">
                        <span class="toggle-text">Equipos Libres</span>
                        <button
                          type="button"
                          class="mini-switch"
                          class:is-active={!gameUI.teamsLocked}
                          disabled={!gameUI.isHost}
                          onclick={() => gameUI.toggleTeamsLock()}
                          aria-label="Bloquear o desbloquear equipos"
                        >
                          <span class="switch-thumb"></span>
                        </button>
                      </div>
                    {/if}

                    <!-- Botón Modificadores Físicos -->
                    <button type="button" class="btn-open-modifiers" onclick={openModifiers}>
                      <span>Modifiers</span>
                    </button>
                  </div>

                  <!-- Selector de Estadio -->
                  <button type="button" class="stadium-selector-banner" onclick={openStadiumSelect}>
                    <div class="stadium-meta">
                      <span class="stadium-lbl">ESTADIO SELECCIONADO</span>
                      <span class="stadium-name"
                        >{gameUI.activeStadiumName || 'AF 3v3 Official'}</span
                      >
                    </div>
                    <span class="stadium-chevron">▾</span>
                  </button>

                  {#if !gameUI.isPracticeMode}
                    <!-- Ajustes Rápidos de Sala -->
                    <div class="room-quick-params-card">
                      <span class="params-title">Ajustes de Sala</span>
                      <div class="param-row">
                        <span class="param-lbl">Capacidad:</span>
                        <div class="capacity-stepper">
                          <button
                            type="button"
                            class="step-btn"
                            disabled={!gameUI.isHost || (gameUI.activeRoom?.maxPlayers ?? 12) <= 2}
                            onclick={() => {
                              if (gameUI.activeRoom)
                                gameUI.activeRoom.maxPlayers = Math.max(
                                  2,
                                  gameUI.activeRoom.maxPlayers - 2
                                );
                            }}>[-]</button
                          >
                          <span class="cap-val">{gameUI.activeRoom?.maxPlayers ?? 12}</span>
                          <button
                            type="button"
                            class="step-btn"
                            disabled={!gameUI.isHost || (gameUI.activeRoom?.maxPlayers ?? 12) >= 30}
                            onclick={() => {
                              if (gameUI.activeRoom)
                                gameUI.activeRoom.maxPlayers = Math.min(
                                  30,
                                  gameUI.activeRoom.maxPlayers + 2
                                );
                            }}>[+]</button
                          >
                        </div>
                      </div>
                    </div>
                  {/if}
                </div>

                <!-- Subpanel inferior anclado FSM (Iniciar, Detener, Pausar) -->
                <div class="fsm-actions-sticky">
                  <button
                    type="button"
                    id="btn-fsm-start"
                    class="btn-start-match-cta"
                    disabled={!gameUI.isHost}
                    onclick={handleStartMatch}
                  >
                    <span>INICIAR PARTIDO</span>
                  </button>
                  <div class="fsm-secondary-grid">
                    <button
                      type="button"
                      class="btn-fsm-stop"
                      disabled={!gameUI.isHost}
                      onclick={handleStopMatch}
                    >
                      DETENER
                    </button>
                    <button
                      type="button"
                      class="btn-fsm-pause"
                      disabled={!gameUI.isHost}
                      onclick={handlePauseToggle}
                    >
                      PAUSAR
                    </button>
                  </div>
                </div>
              </div>

              <!-- Zona Derecha: Banquillos de Jugadores (3 Columnas Paralelas: 58%) -->
              <div class="roster-benches-grid">
                <!-- Columna RED -->
                <div class="bench-col red-bench">
                  <div class="bench-hdr red">
                    <button
                      type="button"
                      class="join-team-hdr"
                      disabled={gameUI.teamsLocked && !gameUI.isHost}
                      onclick={() => joinTeam('red')}
                    >
                      Red
                    </button>
                    <span class="count-chip red">{redPlayers.length}</span>
                  </div>
                  <div class="bench-player-list custom-scrollbar">
                    {#each redPlayers as p (p.id)}
                      <div class="bench-item red-border">
                        <div class="bench-avatar red">{p.avatar || p.number}</div>
                        <div class="bench-meta">
                          <span class="b-name">{p.name || p.nickname}</span>
                          {#if p.isAdmin}<span class="b-role red">Capitán C</span>{:else}<span
                              class="b-role muted">Player</span
                            >{/if}
                        </div>
                      </div>
                    {:else}
                      <div class="empty-bench-note">Sin jugadores</div>
                    {/each}
                  </div>
                </div>

                <!-- Columna SPECTATORS -->
                <div class="bench-col spec-bench">
                  <div class="bench-hdr spec">
                    <button
                      type="button"
                      class="join-team-hdr spec-hdr"
                      onclick={() => joinTeam('spectator')}
                    >
                      Spec
                    </button>
                    <span class="count-chip spec">{specPlayers.length}</span>
                  </div>
                  <div class="bench-player-list custom-scrollbar">
                    {#each specPlayers as p (p.id)}
                      <div class="bench-item spec-border">
                        <div class="bench-avatar spec">{p.avatar || p.number}</div>
                        <div class="bench-meta">
                          <span class="b-name">{p.name || p.nickname}</span>
                          <span class="b-role muted">Viewer</span>
                        </div>
                      </div>
                    {:else}
                      <div class="empty-bench-note">Sin espectadores</div>
                    {/each}
                  </div>
                </div>

                <!-- Columna BLUE -->
                <div class="bench-col blue-bench">
                  <div class="bench-hdr blue">
                    <button
                      type="button"
                      class="join-team-hdr blue-hdr"
                      disabled={gameUI.teamsLocked && !gameUI.isHost}
                      onclick={() => joinTeam('blue')}
                    >
                      Blue
                    </button>
                    <span class="count-chip blue">{bluePlayers.length}</span>
                  </div>
                  <div class="bench-player-list custom-scrollbar">
                    {#each bluePlayers as p (p.id)}
                      <div class="bench-item blue-border" class:is-host-gold={p.isHost}>
                        <div class="bench-avatar" class:gold={p.isHost} class:blue={!p.isHost}>
                          {p.avatar || p.number || 'H'}
                        </div>
                        <div class="bench-meta">
                          <span class="b-name" class:gold-text={p.isHost}
                            >{p.name || p.nickname}</span
                          >
                          {#if p.isHost}
                            <span class="b-role gold">Host</span>
                          {:else if p.isAdmin}
                            <span class="b-role blue">Capitán C</span>
                          {:else}
                            <span class="b-role muted">Player</span>
                          {/if}
                        </div>
                      </div>
                    {:else}
                      <div class="empty-bench-note">Sin jugadores</div>
                    {/each}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>

<style>
  .carousel-root {
    position: fixed;
    inset: 0;
    z-index: 110;
    width: 100vw;
    height: 100vh;
    background: rgba(5, 8, 17, 0.88);
    pointer-events: auto;
    user-select: none;
    overflow: hidden;
  }

  /* Viewport Panorámico */
  .carousel-viewport {
    position: fixed;
    top: 52px;
    bottom: 20px;
    left: 0;
    width: 100vw;
    overflow: hidden;
    z-index: 20;
  }

  .carousel-track {
    display: flex;
    width: 200vw;
    height: 100%;
    transition: transform 0.45s cubic-bezier(0.25, 1, 0.5, 1);
    will-change: transform;
  }

  .carousel-slide-item {
    width: 100vw;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    flex-shrink: 0;
    box-sizing: border-box;
    padding: 1rem;
  }

  .slide-card-stage {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    max-width: 100%;
  }

  /* Botones Flotantes Exteriores Sólidos Desacoplados */
  .floating-nav-btn {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    z-index: 40;
    padding: 14px 14px;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    border-radius: 8px;
    display: flex;
    align-items: center;
    gap: 0.45rem;
    cursor: pointer;
    transition: all 0.2s ease;
    outline: none;
    white-space: nowrap;
    pointer-events: auto;
  }

  .floating-nav-btn:active {
    transform: translateY(-50%) scale(0.96);
  }

  .right-btn {
    right: -85px;
    background: #00e5ff;
    color: #0a101a;
    border: 2px solid #a5f3fc;
    box-shadow:
      0 0 20px rgba(0, 229, 255, 0.65),
      0 0 40px rgba(0, 229, 255, 0.35);
  }

  .right-btn:hover {
    background: #38bdf8;
    box-shadow:
      0 0 25px rgba(0, 229, 255, 0.85),
      0 0 50px rgba(0, 229, 255, 0.5);
    transform: translateY(-50%) scale(1.05);
  }

  .left-btn {
    left: -85px;
    background: #ffd700;
    color: #0a101a;
    border: 2px solid #fff275;
    box-shadow:
      0 0 20px rgba(255, 215, 0, 0.65),
      0 0 40px rgba(255, 215, 0, 0.35);
  }

  .left-btn:hover {
    background: #ffe033;
    box-shadow:
      0 0 25px rgba(255, 215, 0, 0.85),
      0 0 50px rgba(255, 215, 0, 0.5);
    transform: translateY(-50%) scale(1.05);
  }

  .nav-chevron {
    font-size: 0.85rem;
  }

  @media (max-width: 1080px) {
    .right-btn {
      right: 10px;
    }

    .left-btn {
      left: 10px;
    }
  }

  /* Tarjeta Central Invariant (Regla canónica **) */
  .team-modal-card {
    width: min(94vw, 880px);
    max-height: calc(100vh - 120px);
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid #00e5ff;
    border-radius: 10px;
    box-shadow:
      0 0 24px rgba(0, 229, 255, 0.35),
      inset 0 0 12px rgba(0, 229, 255, 0.15);
    padding: 1.25rem 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    box-sizing: border-box;
    overflow: hidden;
    color: #dde2f1;
  }

  .lobby-card.team-modal-card {
    width: min(94vw, 920px);
  }

  /* CABECERA DE STATS (SLIDE 0) */
  .stats-header-row {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    border-bottom: 1px solid rgba(0, 229, 255, 0.25);
    padding-bottom: 0.75rem;
    flex-shrink: 0;
    gap: 0.75rem;
  }

  /* Banner Homologado de Marcador de Estadísticas */
  .stats-scoreboard-banner {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 0.65rem;
    background: rgba(10, 16, 26, 0.9);
    border: 1px solid rgba(0, 229, 255, 0.35);
    border-radius: 0.5rem;
    padding: 0.25rem 0.65rem;
    box-shadow: 0 0 12px rgba(0, 229, 255, 0.15);
  }

  .stats-center-zone {
    justify-self: center;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .stats-acronym-badge {
    min-width: 68px;
    height: 36px;
    padding: 0 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 0.375rem;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.95rem;
    font-weight: 900;
    letter-spacing: 0.08em;
    user-select: none;
    line-height: 1;
    paint-order: stroke fill;
    box-shadow: 0 0 8px rgba(0, 0, 0, 0.6);
    box-sizing: border-box;
  }

  .stats-score-num {
    font-family: 'JetBrains Mono', monospace;
    font-size: 1.35rem;
    font-weight: 800;
    color: #ffffff;
    min-width: 1.2rem;
    text-align: center;
    line-height: 1;
  }

  .stats-score-sep {
    font-family: 'JetBrains Mono', monospace;
    font-size: 1rem;
    font-weight: 700;
    color: #849396;
    line-height: 1;
  }

  .match-status-meta {
    justify-self: end;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
  }

  .match-time-chip {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.8rem;
    color: #ffe16d;
    background: #080e18;
    padding: 0.2rem 0.5rem;
    border-radius: 0.25rem;
    border: 1px solid rgba(255, 219, 60, 0.3);
  }

  /* Placa MVP */
  .mvp-golden-plaque {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    background: rgba(255, 219, 60, 0.12);
    border: 1px solid #ffe16d;
    padding: 0.3rem 0.75rem;
    border-radius: 0.375rem;
    box-shadow: 0 0 16px rgba(255, 215, 0, 0.4);
  }

  .crown-svg {
    width: 1.05rem;
    height: 1.05rem;
    color: #ffe16d;
    flex-shrink: 0;
  }

  .crown-svg-sm {
    width: 0.85rem;
    height: 0.85rem;
    color: #ffe16d;
    flex-shrink: 0;
  }

  .mvp-title {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.85rem;
    font-weight: 800;
    color: #ffe16d;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .mvp-points-chip {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
    font-weight: 700;
    color: #ffe16d;
    background: rgba(255, 219, 60, 0.2);
    padding: 0.1rem 0.35rem;
    border-radius: 0.2rem;
  }

  /* Tablas Duales */
  .tables-parallel-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.75rem;
    flex: 1;
    min-height: 0;
  }

  .team-table-box {
    background: rgba(8, 14, 24, 0.85);
    border-radius: 0.5rem;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .team-table-box.red-box {
    border: 1px solid var(--captain-local-primary, #e74c3c);
    box-shadow: 0 0 16px var(--captain-local-glow, rgba(231, 76, 60, 0.25));
  }

  .team-table-box.blue-box {
    border: 1px solid var(--captain-visitor-primary, #3498db);
    box-shadow: 0 0 16px var(--captain-visitor-glow, rgba(52, 152, 219, 0.25));
  }

  .table-header {
    display: flex;
    align-items: center;
    padding: 0.45rem 0.65rem;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.75rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    flex-shrink: 0;
  }

  .captain-bicolor-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.5rem 0.75rem;
    text-shadow:
      0 1px 3px rgba(0, 0, 0, 0.9),
      0 0 6px rgba(0, 0, 0, 0.8);
    border-bottom: 1px solid rgba(255, 255, 255, 0.15);
  }

  .col-team-name-hdr {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.8rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1;
  }

  .col-headers-right {
    display: flex;
    align-items: center;
  }

  .red-header .col-headers-right {
    color: var(--captain-local-tertiary, #ffffff);
  }

  .blue-header .col-headers-right {
    color: var(--captain-visitor-tertiary, #ffffff);
  }

  .table-header.red-header {
    background: rgba(255, 71, 87, 0.2);
    border-bottom: 1px solid rgba(255, 71, 87, 0.4);
    color: #ff4757;
  }

  .table-header.blue-header {
    background: rgba(0, 229, 255, 0.2);
    border-bottom: 1px solid rgba(0, 229, 255, 0.4);
    color: #00e5ff;
  }

  .col-player {
    flex: 1;
    text-align: left;
  }
  .col-pts {
    width: 44px;
    text-align: right;
  }
  .col-stat {
    width: 26px;
    text-align: center;
  }
  .col-arrow {
    width: 22px;
    text-align: center;
  }

  .btn-toggle-all {
    background: transparent;
    border: none;
    color: inherit;
    cursor: pointer;
    font-size: 0.65rem;
    padding: 0;
    width: 22px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    opacity: 0.85;
    transition:
      opacity 0.15s ease,
      transform 0.15s ease;
  }
  .btn-toggle-all:hover {
    opacity: 1;
    transform: scale(1.15);
  }

  .table-scroll-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    padding: 0.4rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    max-height: 280px;
  }

  .stats-mobile-team-tabs {
    display: none;
  }

  .player-stat-row {
    flex-shrink: 0;
    background: rgba(22, 28, 38, 0.7);
    border-radius: 0.375rem;
    border: 1px solid transparent;
    transition: all 0.15s ease;
    overflow: hidden;
  }

  .player-stat-row:hover {
    border-color: rgba(0, 229, 255, 0.3);
    background: rgba(30, 38, 50, 0.8);
  }

  .player-stat-row.is-mvp {
    border-color: rgba(255, 219, 60, 0.5);
    background: rgba(255, 219, 60, 0.08);
    box-shadow: 0 0 10px rgba(255, 219, 60, 0.15);
  }

  .row-summary {
    display: flex;
    align-items: center;
    padding: 0.45rem 0.65rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
    cursor: pointer;
  }

  .col-player.bold {
    font-weight: 700;
    color: #ffffff;
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }

  .col-player.gold-player {
    color: #ffe16d;
    font-weight: 800;
  }

  .badge-cap {
    font-weight: 900;
    font-size: 0.7rem;
  }

  .badge-cap.red {
    color: #ff4757;
  }
  .badge-cap.blue {
    color: #00e5ff;
  }

  .host-tag {
    font-size: 0.65rem;
    color: #849396;
    font-weight: normal;
  }

  .col-pts.red-txt {
    color: #ff4757;
    font-weight: 800;
  }
  .col-pts.blue-txt {
    color: #00e5ff;
    font-weight: 800;
  }
  .col-pts.gold-txt {
    color: #ffe16d;
    font-weight: 900;
  }

  .gold-stat {
    color: #ffe16d;
    font-weight: 800;
  }

  .chevron-icon {
    font-size: 0.65rem;
    color: #849396;
  }

  /* Acordeón Interactivo de Desglose */
  .accordion-drawer {
    padding: 0.45rem 0.65rem;
    background: rgba(8, 14, 24, 0.95);
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }

  .drawer-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(80px, 1fr));
    gap: 0.35rem;
    text-align: center;
  }

  .drawer-chip {
    background: #161c26;
    padding: 0.25rem 0.2rem;
    border-radius: 0.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .chip-label {
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.65rem;
    color: #849396;
  }

  .chip-val {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
    font-weight: 800;
  }

  .text-cyan {
    color: #00e5ff;
  }
  .text-green {
    color: #2ecc71;
  }
  .text-gold {
    color: #ffe16d;
  }
  .text-purple {
    color: #d070ff;
  }
  .text-error {
    color: #ff4757;
  }

  /* CABECERA DE SALA (SLIDE 1) */
  .lobby-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid rgba(0, 229, 255, 0.25);
    padding-bottom: 0.75rem;
    flex-shrink: 0;
  }

  .room-title-identity {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .pulse-live-dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 9999px;
    background: #00e5ff;
    box-shadow: 0 0 8px #00e5ff;
  }

  .room-title-text {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.95rem;
    font-weight: 800;
    color: #ffffff;
    margin: 0;
  }

  .header-action-group {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .btn-hdr-action {
    padding: 0.3rem 0.65rem;
    background: #161c26;
    border: 1px solid rgba(0, 229, 255, 0.3);
    color: #00e5ff;
    border-radius: 0.25rem;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s;
  }

  .btn-hdr-action:hover {
    background: rgba(0, 229, 255, 0.18);
    border-color: #00e5ff;
  }

  .btn-hdr-danger {
    padding: 0.3rem 0.65rem;
    background: rgba(255, 71, 87, 0.15);
    border: 1px solid rgba(255, 71, 87, 0.4);
    color: #ff4757;
    border-radius: 0.25rem;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s;
  }

  .btn-hdr-danger:hover {
    background: #ff4757;
    color: #ffffff;
    box-shadow: 0 0 10px rgba(255, 71, 87, 0.4);
  }

  /* CUERPO ASIMÉTRICO DE SALA (SLIDE 1) */
  .lobby-body-cols {
    display: flex;
    gap: 1rem;
    flex: 1;
    min-height: 0;
  }

  .rules-fsm-col {
    width: 42%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    height: 100%;
  }

  .rules-scroll-section {
    overflow-y: auto;
    max-height: 270px;
    padding-right: 0.35rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .rules-grid-2x2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
  }

  .rule-select-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .rule-lbl {
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.65rem;
    color: #849396;
    letter-spacing: 0.05em;
  }

  .cyber-select {
    background: #161c26;
    border: 1px solid rgba(0, 229, 255, 0.3);
    color: #00e5ff;
    padding: 0.3rem 0.5rem;
    border-radius: 0.25rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
    outline: none;
  }

  .teams-lock-toggle-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: rgba(22, 28, 38, 0.7);
    padding: 0.4rem 0.6rem;
    border-radius: 0.25rem;
    border: 1px solid rgba(255, 255, 255, 0.08);
  }

  .toggle-text {
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.7rem;
    font-weight: 700;
  }

  .mini-switch {
    width: 2rem;
    height: 1.1rem;
    background: #242a35;
    border-radius: 9999px;
    border: none;
    position: relative;
    cursor: pointer;
    transition: background 0.2s;
  }

  .mini-switch.is-active {
    background: #00e5ff;
  }

  .switch-thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 0.85rem;
    height: 0.85rem;
    background: #ffffff;
    border-radius: 9999px;
    transition: transform 0.2s;
  }

  .mini-switch.is-active .switch-thumb {
    transform: translateX(0.9rem);
  }

  .btn-open-modifiers {
    background: rgba(0, 229, 255, 0.1);
    border: 1px solid rgba(0, 229, 255, 0.35);
    color: #00e5ff;
    border-radius: 0.25rem;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.7rem;
    font-weight: 800;
    cursor: pointer;
    transition: all 0.15s;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .btn-open-modifiers:hover {
    background: #00e5ff;
    color: #00363d;
  }

  .stadium-selector-banner {
    background: #161c26;
    border: 1px solid rgba(0, 229, 255, 0.3);
    border-radius: 0.25rem;
    padding: 0.45rem 0.75rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    cursor: pointer;
    transition: border-color 0.15s;
  }

  .stadium-selector-banner:hover {
    border-color: #00e5ff;
  }

  .stadium-meta {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .stadium-lbl {
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.6rem;
    color: #849396;
  }

  .stadium-name {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
    color: #ffffff;
    font-weight: 700;
  }

  .stadium-chevron {
    color: #00e5ff;
    font-size: 0.8rem;
  }

  .room-quick-params-card {
    background: rgba(22, 28, 38, 0.5);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.25rem;
    padding: 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .params-title {
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.7rem;
    color: #00e5ff;
    font-weight: 700;
    text-transform: uppercase;
  }

  .param-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
  }

  .param-lbl {
    color: #849396;
  }

  .capacity-stepper {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    background: #080e18;
    padding: 0.15rem 0.5rem;
    border-radius: 0.25rem;
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  .step-btn {
    background: none;
    border: none;
    color: #00e5ff;
    font-weight: 900;
    cursor: pointer;
  }

  .step-btn:disabled {
    color: #4a5568;
    cursor: not-allowed;
  }

  .cap-val {
    color: #ffffff;
    font-weight: 800;
  }

  /* FSM Actions Sticky Bottom */
  .fsm-actions-sticky {
    padding-top: 0.5rem;
    border-top: 1px solid rgba(0, 229, 255, 0.2);
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  .btn-start-match-cta {
    width: 100%;
    padding: 0.6rem;
    background: #2ecc71;
    color: #05150c;
    border: none;
    border-radius: 0.375rem;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.85rem;
    font-weight: 900;
    letter-spacing: 0.06em;
    cursor: pointer;
    box-shadow: 0 0 14px rgba(46, 204, 113, 0.4);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    transition: all 0.15s;
  }

  .btn-start-match-cta:hover:not(:disabled) {
    background: #27ae60;
    box-shadow: 0 0 20px rgba(46, 204, 113, 0.6);
  }

  .btn-start-match-cta:disabled {
    background: #1a2f23;
    color: #557762;
    cursor: not-allowed;
    box-shadow: none;
  }

  .fsm-secondary-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.4rem;
  }

  .btn-fsm-stop {
    padding: 0.35rem;
    background: rgba(255, 71, 87, 0.15);
    border: 1px solid rgba(255, 71, 87, 0.4);
    color: #ff4757;
    border-radius: 0.25rem;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.75rem;
    font-weight: 800;
    cursor: pointer;
  }

  .btn-fsm-stop:hover:not(:disabled) {
    background: #ff4757;
    color: #ffffff;
  }

  .btn-fsm-stop:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .btn-fsm-pause {
    padding: 0.35rem;
    background: rgba(255, 219, 60, 0.15);
    border: 1px solid rgba(255, 219, 60, 0.4);
    color: #ffe16d;
    border-radius: 0.25rem;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.75rem;
    font-weight: 800;
    cursor: pointer;
  }

  .btn-fsm-pause:hover:not(:disabled) {
    background: #ffe16d;
    color: #050811;
  }

  .btn-fsm-pause:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  /* BANQUILLOS DE JUGADORES (58%) */
  .roster-benches-grid {
    width: 58%;
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 0.5rem;
    height: 100%;
  }

  .bench-col {
    background: rgba(8, 14, 24, 0.85);
    border-radius: 0.375rem;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .bench-col.red-bench {
    border: 1px solid rgba(255, 71, 87, 0.4);
  }
  .bench-col.spec-bench {
    border: 1px solid rgba(255, 255, 255, 0.15);
  }
  .bench-col.blue-bench {
    border: 1px solid rgba(0, 229, 255, 0.4);
  }

  .bench-hdr {
    padding: 0.35rem 0.5rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
  }

  .bench-hdr.red {
    background: rgba(255, 71, 87, 0.2);
    border-bottom: 1px solid rgba(255, 71, 87, 0.4);
  }
  .bench-hdr.spec {
    background: rgba(255, 255, 255, 0.08);
    border-bottom: 1px solid rgba(255, 255, 255, 0.15);
  }
  .bench-hdr.blue {
    background: rgba(0, 229, 255, 0.2);
    border-bottom: 1px solid rgba(0, 229, 255, 0.4);
  }

  .join-team-hdr {
    background: none;
    border: none;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.75rem;
    font-weight: 800;
    text-transform: uppercase;
    cursor: pointer;
  }

  .bench-hdr.red .join-team-hdr {
    color: #ff4757;
  }
  .bench-hdr.blue .join-team-hdr {
    color: #00e5ff;
  }
  .bench-hdr.spec .join-team-hdr {
    color: #849396;
  }

  .count-chip {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.1rem 0.35rem;
    border-radius: 0.2rem;
  }

  .count-chip.red {
    background: rgba(255, 71, 87, 0.25);
    color: #ff4757;
  }
  .count-chip.blue {
    background: rgba(0, 229, 255, 0.25);
    color: #00e5ff;
  }
  .count-chip.spec {
    background: rgba(255, 255, 255, 0.1);
    color: #849396;
  }

  .bench-player-list {
    flex: 1;
    overflow-y: auto;
    padding: 0.35rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    max-height: 290px;
  }

  .bench-item {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    background: rgba(22, 28, 38, 0.7);
    padding: 0.35rem;
    border-radius: 0.25rem;
    border-left: 2px solid transparent;
  }

  .bench-item.red-border {
    border-left-color: #ff4757;
  }
  .bench-item.blue-border {
    border-left-color: #00e5ff;
  }
  .bench-item.spec-border {
    border-left-color: #849396;
  }
  .bench-item.is-host-gold {
    background: rgba(255, 219, 60, 0.1);
    border-left-color: #ffe16d;
    box-shadow: 0 0 6px rgba(255, 219, 60, 0.2);
  }

  .bench-avatar {
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 9999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.65rem;
    font-weight: 800;
    flex-shrink: 0;
  }

  .bench-avatar.red {
    background: #ff4757;
    color: #ffffff;
  }
  .bench-avatar.blue {
    background: #00e5ff;
    color: #00363d;
  }
  .bench-avatar.spec {
    background: #3b494c;
    color: #ffffff;
  }
  .bench-avatar.gold {
    background: #ffe16d;
    color: #050811;
  }

  .bench-meta {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .b-name {
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.75rem;
    font-weight: 700;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .b-name.gold-text {
    color: #ffe16d;
  }

  .b-role {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.6rem;
  }

  .b-role.red {
    color: #ff4757;
    font-weight: 700;
  }
  .b-role.blue {
    color: #00e5ff;
    font-weight: 700;
  }
  .b-role.gold {
    color: #ffe16d;
    font-weight: 700;
  }
  .b-role.muted {
    color: #849396;
  }

  .empty-bench-note {
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.7rem;
    color: #849396;
    text-align: center;
    padding: 1rem 0;
    font-style: italic;
  }

  /* Scrollbar */
  .custom-scrollbar::-webkit-scrollbar {
    width: 4px;
  }
  .custom-scrollbar::-webkit-scrollbar-track {
    background: rgba(8, 14, 24, 0.6);
  }
  .custom-scrollbar::-webkit-scrollbar-thumb {
    background: rgba(0, 229, 255, 0.4);
    border-radius: 4px;
  }

  .mvp-name-btn,
  .player-card-name-btn {
    background: none;
    border: none;
    padding: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-align: left;
  }

  .player-card-name-btn:hover {
    text-decoration: underline;
    color: #00e5ff;
  }

  @media (max-width: 960px), (max-height: 520px) {
    .team-modal-card {
      width: min(96vw, 920px);
      height: calc(
        100dvh - 18px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)
      );
      max-height: calc(
        100dvh - 18px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)
      );
      padding: 0.55rem 0.65rem;
      gap: 0.38rem;
    }

    .stats-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: nowrap;
      gap: 0.4rem;
      padding-bottom: 0.35rem;
    }

    .stats-mobile-team-tabs {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      flex-shrink: 0;
    }

    .sm-team-tab {
      flex: 1;
      min-width: 0;
      height: 30px;
      padding: 0 0.55rem;
      border-radius: 7px;
      border: 1px solid rgba(148, 163, 184, 0.25);
      background: rgba(12, 19, 32, 0.92);
      color: #94a3b8;
      font-family: 'Space Grotesk', system-ui, sans-serif;
      font-size: 0.72rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.32rem;
      cursor: pointer;
    }

    .sm-tab-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
      flex-shrink: 0;
    }

    .sm-tab-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sm-team-tab.is-red.is-active {
      border-color: rgba(255, 71, 87, 0.75);
      background: rgba(255, 71, 87, 0.2);
      color: #fecdd3;
    }

    .sm-team-tab.is-blue.is-active {
      border-color: rgba(0, 229, 255, 0.75);
      background: rgba(0, 229, 255, 0.18);
      color: #cffafe;
    }

    .sm-expand-btn {
      flex-shrink: 0;
      height: 30px;
      padding: 0 0.55rem;
      border-radius: 7px;
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: rgba(12, 19, 32, 0.92);
      color: #e2e8f0;
      font-size: 0.66rem;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }

    .tables-parallel-grid {
      grid-template-columns: 1fr;
      gap: 0;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }

    .team-table-box {
      height: 100%;
      min-height: 0;
      flex: 1;
    }

    .team-table-box.is-mobile-hidden {
      display: none;
    }

    .table-header {
      padding: 0.34rem 0.9rem 0.34rem 0.55rem;
      flex-shrink: 0;
    }

    .btn-toggle-all {
      display: none;
    }

    .col-pts {
      width: 40px;
      font-size: 0.68rem;
      flex-shrink: 0;
    }
    .col-stat {
      width: 24px;
      font-size: 0.68rem;
      flex-shrink: 0;
    }
    .col-arrow {
      width: 18px;
      flex-shrink: 0;
    }

    .table-scroll-body {
      max-height: none;
      flex: 1;
      min-height: 0;
      padding: 0.36rem 0.4rem 0.75rem;
    }

    .player-stat-row {
      flex-shrink: 0;
    }

    .row-summary {
      min-height: 38px;
      padding: 0.42rem 0.5rem;
      font-size: 0.74rem;
    }

    .col-player {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
</style>
