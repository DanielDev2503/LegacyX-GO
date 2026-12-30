<script lang="ts">
  import { PLAYER_POSITIONS, type PlayerPosition } from '@legacyx/core';
  import { gameUI, type TeamSlot } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import {
    playerCardStore,
    computePopoverPosition,
    type ReportReason
  } from '../state/playerCardStore.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { chatStore } from '../state/ChatStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';
  import PlayerTagBadge from './PlayerTagBadge.svelte';
  import CountryFlagSvg from './CountryFlagSvg.svelte';
  import StatusBanner from './StatusBanner.svelte';
  import { accessibleDialog } from '../actions/accessibleDialog.js';

  let popoverEl = $state<HTMLDivElement | null>(null);
  let reportReason = $state<ReportReason>('toxic_chat');
  let reportDetails = $state('');
  let socialStatus = $state<string | null>(null);

  const target = $derived(playerCardStore.target);
  const card = $derived(playerCardStore.cardData);

  const isGuestTarget = $derived(
    Boolean(
      target &&
      (target.isGuest || target.isBot || !target.accountId || /^inv_/i.test(target.nickname))
    )
  );

  const isSelf = $derived(
    Boolean(
      target &&
      ((target.accountId && userProfile.id && target.accountId === userProfile.id) ||
        (target.playerId !== undefined &&
          target.playerId !== null &&
          gameUI.currentScreen === 'IN_GAME' &&
          target.playerId === gameUI.localPlayerId))
    )
  );

  const isTargetMuted = $derived(
    Boolean(target && playerCardStore.isMuted(target.accountId ?? null, target.nickname))
  );

  const canUseSocialActions = $derived(
    Boolean(
      !userProfile.isGuest &&
      userProfile.isAuthenticated &&
      userProfile.isVerified &&
      !isGuestTarget &&
      !isSelf &&
      target?.accountId
    )
  );

  const relationship = $derived(
    target?.accountId ? presenceStore.getRelationshipStatus(target.accountId) : 'none'
  );

  const targetPresence = $derived(
    target?.accountId ? presenceStore.getPresence(target.accountId) : null
  );

  const canInviteToClub = $derived(
    Boolean(canUseSocialActions && clubStore.myClub && clubStore.canManageClub && !card?.club)
  );

  async function handleFriendAction() {
    if (!target?.accountId) return;
    soundFX.playUIClick();
    socialStatus = null;
    if (relationship === 'none') {
      const res = await presenceStore.sendFriendRequest(target.accountId, target.nickname);
      socialStatus = res.ok ? 'Solicitud enviada' : res.error || 'Error';
    } else if (relationship === 'incoming') {
      const req = presenceStore.incomingRequests.find((r) => r.userId === target.accountId);
      if (req) {
        const res = await presenceStore.respondFriendRequest(
          req.friendshipId,
          'accept',
          req.userId
        );
        socialStatus = res.ok ? 'Ahora son amigos' : res.error || 'Error';
      }
    }
  }

  function handleOpenDm() {
    if (!target?.accountId) return;
    soundFX.playUIClick();
    const openDm = (chatStore as { openDmWith?: (id: string, name: string) => void }).openDmWith;
    openDm?.call(chatStore, target.accountId, card?.username || target.nickname);
    playerCardStore.close();
  }

  async function handleClubInvite() {
    if (!target?.accountId) return;
    soundFX.playUIClick();
    const res = await clubStore.inviteToClub(target.accountId);
    socialStatus = res.ok ? 'Invitación al club enviada' : res.error || 'Error invitando.';
  }

  async function handleBlockToggle() {
    if (!target?.accountId) return;
    soundFX.playUIClick();
    if (relationship === 'blocked') {
      const res = await presenceStore.unblockUser(target.accountId);
      socialStatus = res.ok ? 'Usuario desbloqueado' : res.error || 'Error';
    } else {
      const res = await presenceStore.blockUser(target.accountId, target.nickname);
      socialStatus = res.ok ? 'Usuario bloqueado en todos los canales' : res.error || 'Error';
    }
  }

  const inRoomAdminContext = $derived(
    Boolean(
      gameUI.currentScreen === 'IN_GAME' &&
      target?.playerId !== undefined &&
      target?.playerId !== null &&
      (gameUI.isHost || gameUI.isAdmin)
    )
  );

  const canAssignTargetPos = $derived(
    Boolean(
      gameUI.currentScreen === 'IN_GAME' &&
      target?.playerId !== undefined &&
      target?.playerId !== null &&
      (target.team === 'red' || target.team === 'blue') &&
      gameUI.canManageTeamPositions(target.team)
    )
  );

  const isTargetImmutableHost = $derived(Boolean(target?.isHost || target?.playerId === 1));

  const pos = $derived.by(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const reservedRight = gameUI.currentScreen === 'LOBBY' && vw > 960 ? 340 : 0;
    return computePopoverPosition(
      playerCardStore.anchorX,
      playerCardStore.anchorY,
      328,
      430,
      vw,
      vh,
      reservedRight
    );
  });

  // Cierre automático al iniciar partido
  $effect(() => {
    if (gameUI.currentScreen === 'IN_GAME' && gameUI.matchPhase !== 0 && playerCardStore.visible) {
      playerCardStore.close();
    }
  });

  // Cierre automático al hacer clic fuera o iniciar dragstart
  $effect(() => {
    if (!playerCardStore.visible || typeof window === 'undefined') return;
    const onPointerDown = (e: PointerEvent) => {
      const node = e.target as Node | null;
      if (popoverEl && node && !popoverEl.contains(node)) {
        playerCardStore.close();
      }
    };
    const onDragStart = () => {
      playerCardStore.close();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('dragstart', onDragStart, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('dragstart', onDragStart, true);
    };
  });

  function handleRoomMoveTeam(team: TeamSlot) {
    if (!target?.playerId || (!gameUI.isHost && !gameUI.isAdmin)) return;
    soundFX.playUIClick();
    gameUI.changeTeam(target.playerId, team);
    playerCardStore.close();
  }

  function handleRoomPosition(pos: PlayerPosition) {
    if (!target?.playerId) return;
    soundFX.playUIClick();
    gameUI.changePlayerPosition(target.playerId, pos);
    playerCardStore.close();
  }

  function handleToggleAdmin() {
    if (!target?.playerId || isTargetImmutableHost) return;
    soundFX.playUIClick();
    gameUI.togglePlayerAdmin(target.playerId);
    playerCardStore.close();
  }

  function handleKick(ban: boolean) {
    if (!target?.playerId || isTargetImmutableHost) return;
    soundFX.playUIClick();
    if (ban) gameUI.banPlayer(target.playerId);
    else gameUI.kickPlayer(target.playerId);
    playerCardStore.close();
  }
</script>

{#if playerCardStore.visible && target}
  <div
    bind:this={popoverEl}
    class="player-card-popover"
    data-testid="player-card-popover"
    role="dialog"
    aria-label="Tarjeta de jugador"
    style:left="{pos.left}px"
    style:top="{pos.top}px"
    use:accessibleDialog={{ modal: false, onClose: () => playerCardStore.close() }}
  >
    <header class="pc-header">
      <AvatarWithFrame
        avatarUrl={isGuestTarget ? null : (card?.avatarUrl ?? target.avatarUrl ?? null)}
        avatarPresetId={card?.avatarPresetId ?? target.avatarPresetId ?? 'preset_cyber_01'}
        fallbackText={target.nickname.slice(0, 2)}
        frameId={isGuestTarget
          ? 'frame_default'
          : (card?.equippedFrameId ?? target.frameId ?? 'frame_default')}
        level={isGuestTarget ? 1 : (card?.level ?? target.level ?? 1)}
        prestige={isGuestTarget ? 0 : (card?.prestige ?? target.prestige ?? 0)}
        size="md"
        showLevelBadge={!isGuestTarget}
      />

      <div class="pc-id">
        <div class="pc-name-row">
          {#if target.isHost}
            <span class="role-icon" title="Anfitrión">👑</span>
          {:else if target.isAdmin}
            <span class="role-icon" title="Administrador">🛡️</span>
          {/if}
          {#if target.isCaptain}
            <span class="cap-badge" title="Capitán">C</span>
          {/if}
          <strong class="pc-nick">{card?.username || target.nickname}</strong>
          {#if card?.club}
            <span class="club-chip">[{card.club.acronym}] {card.club.name}</span>
          {/if}
          {#if targetPresence}
            <span class="pres-chip"
              >🟢 {targetPresence.status === 'in_room'
                ? 'En Sala'
                : targetPresence.status === 'training'
                  ? 'Entrenando'
                  : 'En Línea'}</span
            >
          {/if}
          {#if target.countryCode}
            <CountryFlagSvg code={target.countryCode} size={15} />
          {/if}
        </div>
        <div class="pc-badges-row">
          {#if isGuestTarget}
            <span class="guest-pill">Jugador Invitado</span>
          {:else}
            <PlayerTagBadge tagId={card?.equippedTagId ?? target.tagId ?? null} />
            {#if card?.club}
              <span class="club-pill">[{card.club.acronym}]</span>
            {/if}
          {/if}
        </div>
      </div>

      <button
        type="button"
        class="pc-close"
        aria-label="Cerrar tarjeta"
        onclick={() => playerCardStore.close()}>✕</button
      >
    </header>

    {#if playerCardStore.isLoading}
      <StatusBanner message="Cargando ficha competitiva..." tone="status" class="pc-loading" />
    {:else if isGuestTarget}
      <div class="pc-guest-box">
        <p>Cuenta de invitado temporal. No acumula ELO, XP, nivel ni estadísticas persistentes.</p>
      </div>
    {:else if playerCardStore.error}
      <StatusBanner message={playerCardStore.error} tone="alert" class="pc-guest-box" />
    {:else if card}
      <div class="pc-stats-section">
        <div class="pc-stats-header">
          <span class="elo-pill">ELO {card.elo}</span>
          {#if target.roomStats}
            <div class="scope-toggle">
              <button
                type="button"
                class:is-active={playerCardStore.statsScope === 'global'}
                onclick={() => (playerCardStore.statsScope = 'global')}>Global</button
              >
              <button
                type="button"
                class:is-active={playerCardStore.statsScope === 'room'}
                onclick={() => (playerCardStore.statsScope = 'room')}>En esta sala</button
              >
            </div>
          {/if}
        </div>

        {#if playerCardStore.statsScope === 'room' && target.roomStats}
          <div class="stats-grid">
            <div><span>PTS</span><strong>{target.roomStats.points}</strong></div>
            <div><span>Goles</span><strong>{target.roomStats.goals}</strong></div>
            <div><span>Asist.</span><strong>{target.roomStats.assists}</strong></div>
            <div><span>Ataj.</span><strong>{target.roomStats.saves}</strong></div>
            <div><span>Pases</span><strong>{target.roomStats.passes}</strong></div>
            <div><span>Tiros</span><strong>{target.roomStats.shots}</strong></div>
          </div>
        {:else}
          <div class="stats-grid">
            <div><span>Partidos</span><strong>{card.matchesPlayed}</strong></div>
            <div><span>Victorias</span><strong>{card.wins}</strong></div>
            <div><span>Goles</span><strong>{card.goals}</strong></div>
            <div><span>Asist.</span><strong>{card.assists}</strong></div>
            <div><span>Ataj.</span><strong>{card.saves}</strong></div>
            <div><span>MVPs</span><strong>{card.mvpCount}</strong></div>
          </div>
        {/if}
      </div>
    {/if}

    <div class="pc-actions">
      {#if isSelf}
        <button
          type="button"
          class="pc-btn primary"
          onclick={() => {
            soundFX.playUIClick();
            playerCardStore.close();
            gameUI.openProfileEditor();
          }}
        >
          Personalizar perfil
        </button>
      {:else}
        <button
          type="button"
          class="pc-btn"
          class:is-active={isTargetMuted}
          onclick={() => {
            soundFX.playUIClick();
            playerCardStore.toggleMute(target.accountId ?? null, target.nickname);
          }}
        >
          {isTargetMuted ? 'Quitar silencio local' : 'Silenciar local'}
        </button>

        <button
          type="button"
          class="pc-btn danger"
          onclick={() => {
            soundFX.playUIClick();
            playerCardStore.showReportPanel = !playerCardStore.showReportPanel;
          }}
        >
          Reportar
        </button>
      {/if}
    </div>

    {#if canUseSocialActions}
      <div class="pc-social-actions">
        {#if relationship === 'friends'}
          <span class="pc-social-chip">Amigos ✓</span>
        {:else if relationship === 'outgoing'}
          <span class="pc-social-chip">Solicitud enviada</span>
        {:else if relationship === 'incoming'}
          <button type="button" class="pc-btn primary" onclick={handleFriendAction}
            >Aceptar solicitud</button
          >
        {:else if relationship !== 'blocked'}
          <button type="button" class="pc-btn primary" onclick={handleFriendAction}
            >Añadir amigo</button
          >
        {/if}

        {#if relationship !== 'blocked'}
          <button type="button" class="pc-btn" onclick={handleOpenDm}>Escribir</button>
        {/if}

        {#if canInviteToClub}
          <button type="button" class="pc-btn" onclick={handleClubInvite}>Invitar al Club</button>
        {/if}

        <button type="button" class="pc-btn danger" onclick={handleBlockToggle}>
          {relationship === 'blocked' ? 'Desbloquear' : 'Bloquear'}
        </button>
      </div>
      {#if socialStatus}
        <StatusBanner message={socialStatus} tone="status" class="pc-report-status" tag="p" />
      {/if}
    {/if}

    {#if playerCardStore.showReportPanel && !isSelf}
      <div class="pc-report-box">
        <select bind:value={reportReason}>
          <option value="toxic_chat">Chat tóxico / ofensivo</option>
          <option value="offensive_avatar">Avatar inapropiado</option>
          <option value="cheating">Uso de trampas</option>
          <option value="griefing_afk">Sabotaje / AFK intencional</option>
          <option value="other">Otro motivo</option>
        </select>
        <input
          type="text"
          maxlength="200"
          placeholder="Detalles opcionales..."
          bind:value={reportDetails}
        />
        <button
          type="button"
          class="pc-btn danger"
          disabled={playerCardStore.isSubmittingReport}
          onclick={async () => {
            const res = await playerCardStore.submitReport(reportReason, reportDetails);
            if (res.ok) reportDetails = '';
          }}
        >
          {playerCardStore.isSubmittingReport ? 'Enviando...' : 'Enviar reporte'}
        </button>
      </div>
    {/if}

    {#if playerCardStore.reportStatus}
      <StatusBanner message={playerCardStore.reportStatus} class="pc-report-status" tag="p" />
    {/if}

    {#if inRoomAdminContext || canAssignTargetPos}
      <div class="pc-admin-section">
        <div class="pc-admin-title">
          {inRoomAdminContext ? 'ADMINISTRACIÓN DE SALA' : 'POSICIÓN EN CANCHA'}
        </div>
        {#if inRoomAdminContext}
          <div class="pc-admin-row">
            <button type="button" class="mini-btn red" onclick={() => handleRoomMoveTeam('red')}
              >Rojo</button
            >
            <button
              type="button"
              class="mini-btn spec"
              onclick={() => handleRoomMoveTeam('spectator')}>Espec.</button
            >
            <button type="button" class="mini-btn blue" onclick={() => handleRoomMoveTeam('blue')}
              >Azul</button
            >
          </div>
        {/if}
        {#if (target.team === 'red' || target.team === 'blue') && (inRoomAdminContext || canAssignTargetPos)}
          <div class="pc-admin-row">
            {#each PLAYER_POSITIONS as posOpt}
              <button type="button" class="mini-btn" onclick={() => handleRoomPosition(posOpt)}
                >{posOpt}</button
              >
            {/each}
          </div>
        {/if}
        {#if inRoomAdminContext && !isTargetImmutableHost}
          <div class="pc-admin-row">
            <button type="button" class="mini-btn" onclick={handleToggleAdmin}>
              {target.isAdmin ? 'Quitar Admin' : 'Dar Admin'}
            </button>
            <button type="button" class="mini-btn warn" onclick={() => handleKick(false)}
              >Expulsar</button
            >
            <button type="button" class="mini-btn danger" onclick={() => handleKick(true)}
              >Banear</button
            >
          </div>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .player-card-popover {
    position: fixed;
    z-index: 1500;
    width: 328px;
    background: rgba(10, 16, 26, 0.98);
    border: 1px solid rgba(0, 229, 255, 0.45);
    border-radius: 10px;
    box-shadow:
      0 14px 36px rgba(0, 0, 0, 0.78),
      0 0 18px rgba(0, 229, 255, 0.14);
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    color: #dde2f1;
    font-family: 'Chivo', system-ui, sans-serif;
    pointer-events: auto;
  }

  .pc-header {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .pc-id {
    flex: 1;
    min-width: 0;
  }

  .pc-name-row {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }

  .pc-nick {
    font-family: 'Space Grotesk', sans-serif;
    font-size: 0.96rem;
    color: #ffffff;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cap-badge {
    padding: 1px 4px;
    border-radius: 3px;
    background: rgba(255, 215, 0, 0.2);
    border: 1px solid #ffd700;
    color: #ffd700;
    font-size: 0.65rem;
    font-weight: 800;
  }

  .pc-badges-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 3px;
    flex-wrap: wrap;
  }

  .guest-pill {
    font-size: 0.7rem;
    padding: 2px 6px;
    border-radius: 4px;
    background: rgba(148, 163, 184, 0.14);
    color: #cbd5e1;
  }

  .pc-close {
    width: 26px;
    height: 26px;
    border-radius: 5px;
    border: 1px solid rgba(255, 255, 255, 0.15);
    background: #161c26;
    color: #cbd5e1;
    cursor: pointer;
  }

  .player-card-popover :global(.pc-loading),
  .pc-guest-box,
  .player-card-popover :global(.pc-guest-box) {
    padding: 10px;
    border-radius: 6px;
    background: #161c26;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .pc-guest-box p {
    margin: 0;
  }

  .pc-stats-section {
    background: #0e141e;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 8px;
    padding: 9px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .pc-stats-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .elo-pill {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
    font-weight: 700;
    color: #ffd700;
  }

  .scope-toggle {
    display: inline-flex;
    gap: 4px;
  }

  .scope-toggle button {
    padding: 3px 7px;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: #161c26;
    color: #94a3b8;
    font-size: 0.68rem;
    cursor: pointer;
  }

  .scope-toggle button.is-active {
    border-color: #00e5ff;
    color: #00e5ff;
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .stats-grid div {
    background: #161c26;
    border-radius: 5px;
    padding: 5px 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .stats-grid span {
    font-size: 0.65rem;
    color: #94a3b8;
  }

  .stats-grid strong {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.82rem;
    color: #f8fafc;
  }

  .pc-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .pc-btn {
    flex: 1;
    padding: 6px 9px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: #161c26;
    color: #e2e8f0;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .pc-btn.primary {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
  }

  .pc-btn.is-active {
    border-color: #f59e0b;
    color: #fde68a;
  }

  .pc-btn.danger {
    border-color: rgba(255, 71, 87, 0.5);
    color: #ffb4ab;
  }

  .pc-report-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 6px;
    background: #161c26;
  }

  .pc-report-box select,
  .pc-report-box input {
    padding: 6px 8px;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: #080e18;
    color: #f8fafc;
    font-size: 0.74rem;
  }

  .player-card-popover :global(.pc-report-status) {
    margin: 0;
    font-size: 0.72rem;
    color: #9cf0ff;
  }

  .pc-admin-section {
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    padding-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .pc-admin-title {
    font-size: 0.66rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #94a3b8;
  }

  .pc-admin-row {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
  }

  .mini-btn {
    flex: 1;
    padding: 4px 6px;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: #161c26;
    color: #e2e8f0;
    font-size: 0.68rem;
    font-weight: 600;
    cursor: pointer;
  }

  .mini-btn.red {
    border-color: rgba(231, 76, 60, 0.55);
    color: #fca5a5;
  }
  .mini-btn.blue {
    border-color: rgba(52, 152, 219, 0.55);
    color: #93c5fd;
  }
  .mini-btn.warn {
    border-color: rgba(245, 158, 11, 0.55);
    color: #fde68a;
  }
  .mini-btn.danger {
    border-color: rgba(255, 71, 87, 0.6);
    color: #ffb4ab;
  }

  .pc-social-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .pc-social-chip,
  .club-chip,
  .pres-chip {
    padding: 2px 6px;
    border-radius: 5px;
    font-size: 0.66rem;
    font-weight: 800;
    background: rgba(0, 229, 255, 0.14);
    border: 1px solid rgba(0, 229, 255, 0.35);
    color: #7dd3fc;
  }

  .pres-chip {
    background: rgba(34, 197, 94, 0.14);
    border-color: rgba(34, 197, 94, 0.4);
    color: #86efac;
  }
</style>
