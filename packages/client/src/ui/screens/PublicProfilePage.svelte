<script lang="ts">
  import { onMount } from 'svelte';
  import type { PublicPlayerProfileDto } from '@legacyx/core';
  import { apiFetch } from '../../net/apiClient.js';
  import { buildPublicProfileUrl, savePendingReferral } from '../../routing/referralContext.js';
  import { getLiveSocialLinks } from '../config/socialLinks.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import PublicPageShell from '../components/PublicPageShell.svelte';
  import AvatarWithFrame from '../components/AvatarWithFrame.svelte';

  const {
    username = '',
    onNavigate
  }: {
    username?: string;
    onNavigate?: (href: string) => void;
  } = $props();

  let player = $state<PublicPlayerProfileDto | null>(null);
  let loading = $state(true);
  let notFound = $state(false);
  let busy = $state(false);
  let feedback = $state<string | null>(null);
  let errorMsg = $state<string | null>(null);
  let copied = $state(false);

  const liveLinks = $derived(getLiveSocialLinks());
  const isLoggedVerified = $derived(
    Boolean(userProfile.isAuthenticated && !userProfile.isGuest && userProfile.isVerified)
  );
  const isSelf = $derived(Boolean(player && userProfile.id && player.id === userProfile.id));
  const relation = $derived(
    player && isLoggedVerified ? presenceStore.getRelationshipStatus(player.id) : 'none'
  );
  const shareUrl = $derived(buildPublicProfileUrl(player?.username || username));
  const winRate = $derived(
    player && player.matchesPlayed > 0 ? Math.round((player.wins / player.matchesPlayed) * 100) : 0
  );

  async function loadProfile(targetUsername: string) {
    const clean = targetUsername.trim();
    if (!clean) {
      notFound = true;
      loading = false;
      return;
    }
    loading = true;
    notFound = false;
    try {
      const res = await apiFetch('/api/public/players/:username', { params: { username: clean } });
      if (res.ok && res.data?.success && res.data?.player) {
        player = res.data.player;
      } else {
        player = null;
        notFound = true;
      }
    } catch {
      player = null;
      notFound = true;
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void loadProfile(username);
  });

  $effect(() => {
    if (typeof window !== 'undefined' && username) {
      void loadProfile(username);
    }
  });

  async function copyProfileLink() {
    try {
      await navigator.clipboard?.writeText(shareUrl);
    } catch {
      // Ignore clipboard fallback
    }
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }

  async function handleAddFriendOrPlay() {
    if (!player) return;
    feedback = null;
    errorMsg = null;

    if (!isLoggedVerified) {
      savePendingReferral({
        referrerUsername: player.username,
        clubAcronym: player.club?.acronym ?? null,
        inviteCode: null,
        sourceType: 'profile'
      });
      const target = `/play?ref=${encodeURIComponent(player.username)}`;
      if (onNavigate) onNavigate(target);
      else if (typeof window !== 'undefined') window.location.href = target;
      return;
    }

    if (isSelf || relation === 'friends' || relation === 'outgoing') return;
    busy = true;
    try {
      const res = await presenceStore.sendFriendRequest(player.id, player.username);
      if (res.ok) {
        feedback = `Solicitud de amistad enviada a ${player.username}.`;
      } else {
        errorMsg = res.error || 'No se pudo enviar la solicitud.';
      }
    } finally {
      busy = false;
    }
  }
</script>

<PublicPageShell
  breadcrumbSection="Jugadores"
  breadcrumbCurrent={player ? player.username : username}
>
  {#if loading}
    <section class="state-card">
      <p>Cargando perfil de {username}...</p>
    </section>
  {:else if notFound || !player}
    <section class="state-card">
      <h1>Jugador no encontrado</h1>
      <p>No encontramos ningún perfil verificado con el usuario <strong>{username}</strong>.</p>
      <a class="cta-main" href="/play">Entrar a LegacyX-GO</a>
    </section>
  {:else}
    <section class="hero-card" data-testid="public-profile-hero">
      <div class="hero-left">
        <AvatarWithFrame
          avatarUrl={player.avatarUrl}
          avatarPresetId={player.avatarPresetId}
          fallbackText={player.username}
          frameId={player.equippedFrameId}
          level={player.level}
          prestige={player.prestige}
          size="lg"
          showLevelBadge={true}
        />

        <div class="hero-info">
          <div class="title-row">
            <h1>{player.username}</h1>
            <span class="lvl-pill"
              >Nvl {player.level}{player.prestige > 0 ? ` · P${player.prestige}` : ''}</span
            >
          </div>
          {#if player.club}
            <a class="club-link" href={`/club/${encodeURIComponent(player.club.acronym)}`}>
              <span class="club-tag" style:border-color={player.club.primaryColor}
                >[{player.club.acronym}]</span
              >
              <span>{player.club.name}</span>
              <span class="club-elo">{player.club.clubElo} ELO</span>
            </a>
          {:else}
            <p class="free-agent">Agente libre · Disponible para clubes</p>
          {/if}
          <div class="stats-row">
            <span class="stat-chip is-elo">🏆 {player.elo.toLocaleString('es-ES')} ELO</span>
            <span class="stat-chip">{player.matchesPlayed} PJ</span>
            <span class="stat-chip">{player.wins} V ({winRate}%)</span>
            <span class="stat-chip">{player.goals} Goles</span>
          </div>
        </div>
      </div>

      <div class="hero-actions">
        {#if isSelf}
          <a class="cta-main" href="/play">Volver al Lobby</a>
        {:else if isLoggedVerified}
          <button
            type="button"
            class="cta-main"
            disabled={busy || relation === 'friends' || relation === 'outgoing'}
            onclick={handleAddFriendOrPlay}
          >
            {relation === 'friends'
              ? 'Ya son amigos ✓'
              : relation === 'outgoing'
                ? 'Solicitud enviada'
                : busy
                  ? 'Enviando...'
                  : 'Añadir amigo'}
          </button>
        {:else}
          <button type="button" class="cta-main" onclick={handleAddFriendOrPlay}>
            Añadir amigo y jugar
          </button>
        {/if}
        <button type="button" class="cta-secondary" onclick={copyProfileLink}>
          {copied ? '¡Enlace copiado!' : 'Copiar enlace de perfil'}
        </button>
        <p class="helper">Al registrarte quedarás conectado con {player.username}</p>
        {#if feedback}<p class="feedback ok">{feedback}</p>{/if}
        {#if errorMsg}<p class="feedback err">{errorMsg}</p>{/if}
      </div>
    </section>

    <div class="content-grid">
      <section class="stats-card">
        <h2>Estadísticas competitivas</h2>
        <div class="metrics-grid">
          <div class="metric-tile">
            <span>Partidos Jugados</span><strong>{player.matchesPlayed}</strong>
          </div>
          <div class="metric-tile"><span>Victorias</span><strong>{player.wins}</strong></div>
          <div class="metric-tile">
            <span>Empates / Derrotas</span><strong
              >{player.draws ?? 0} / {player.losses ?? 0}</strong
            >
          </div>
          <div class="metric-tile"><span>Goles</span><strong>{player.goals ?? 0}</strong></div>
          <div class="metric-tile">
            <span>Asistencias</span><strong>{player.assists ?? 0}</strong>
          </div>
          <div class="metric-tile"><span>Atajadas</span><strong>{player.saves ?? 0}</strong></div>
          <div class="metric-tile">
            <span>Premios MVP</span><strong>{player.mvpCount ?? 0}</strong>
          </div>
          <div class="metric-tile"><span>Efectividad</span><strong>{winRate}%</strong></div>
        </div>
      </section>

      <aside class="side-col">
        <section class="side-card">
          <h2>Comunidad Activa</h2>
          <div class="comm-list">
            {#each liveLinks as item (item.id)}
              {#if item.url}
                <a class="comm-link" href={item.url} target="_blank" rel="noopener noreferrer">
                  <div>
                    <strong>{item.label}</strong>
                    <span>{item.cta}</span>
                  </div>
                  <span aria-hidden="true">↗</span>
                </a>
              {/if}
            {/each}
          </div>
        </section>
      </aside>
    </div>
  {/if}
</PublicPageShell>

<style>
  .state-card,
  .hero-card,
  .stats-card,
  .side-card {
    background: #1b2029;
    border: 1px solid #3b494c;
    border-radius: 10px;
    padding: 1.5rem;
  }

  .state-card {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.9rem;
  }

  .hero-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
  }

  .hero-left {
    display: flex;
    align-items: center;
    gap: 1.25rem;
    flex: 1 1 420px;
  }

  .hero-info {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .title-row h1 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: clamp(1.5rem, 2.5vw, 2rem);
    color: #dfe2f0;
  }

  .lvl-pill {
    padding: 0.22rem 0.6rem;
    border-radius: 6px;
    background: rgba(0, 229, 255, 0.14);
    border: 1px solid rgba(0, 229, 255, 0.4);
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.74rem;
    font-weight: 600;
  }

  .club-link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    text-decoration: none;
    color: #dfe2f0;
    font-size: 0.9rem;
    font-weight: 600;
  }

  .club-link:hover {
    color: #00e5ff;
  }

  .club-tag {
    padding: 0.14rem 0.45rem;
    border-radius: 4px;
    border: 1px solid #00e5ff;
    background: #0a0e17;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.74rem;
    color: #00e5ff;
  }

  .club-elo {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.76rem;
    color: #ffb95f;
  }

  .free-agent {
    margin: 0;
    color: #bac9cc;
    font-size: 0.88rem;
  }

  .stats-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .stat-chip {
    padding: 0.34rem 0.68rem;
    border-radius: 6px;
    background: #262a34;
    border: 1px solid #3b494c;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.76rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .stat-chip.is-elo {
    background: rgba(255, 185, 95, 0.14);
    border-color: rgba(255, 185, 95, 0.42);
    color: #ffb95f;
  }

  .hero-actions {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    min-width: 250px;
    flex: 0 1 280px;
  }

  .cta-main {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.78rem 1.2rem;
    border-radius: 6px;
    border: none;
    background: #00e5ff;
    color: #00363d;
    text-decoration: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.86rem;
    font-weight: 700;
    cursor: pointer;
  }

  .cta-main:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }

  .cta-secondary {
    padding: 0.65rem 1rem;
    border-radius: 6px;
    background: #262a34;
    border: 1px solid #00e5ff;
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }

  .helper {
    margin: 0;
    font-size: 0.74rem;
    color: #bac9cc;
    text-align: center;
  }

  .feedback {
    margin: 0;
    font-size: 0.78rem;
    padding: 0.45rem 0.6rem;
    border-radius: 6px;
    text-align: center;
  }

  .feedback.ok {
    background: rgba(168, 255, 210, 0.12);
    color: #a8ffd2;
  }

  .feedback.err {
    background: rgba(255, 180, 171, 0.14);
    color: #ffb4ab;
  }

  .content-grid {
    display: grid;
    grid-template-columns: minmax(0, 8fr) minmax(260px, 4fr);
    gap: 1.5rem;
    align-items: start;
  }

  .stats-card h2,
  .side-card h2 {
    margin: 0 0 1rem;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.08rem;
    color: #dfe2f0;
  }

  .metrics-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 0.75rem;
  }

  .metric-tile {
    background: #171c25;
    border: 1px solid #262a34;
    border-radius: 8px;
    padding: 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .metric-tile span {
    font-size: 0.74rem;
    color: #bac9cc;
  }

  .metric-tile strong {
    font-family: 'JetBrains Mono', monospace;
    font-size: 1.25rem;
    color: #dfe2f0;
    font-variant-numeric: tabular-nums;
  }

  .comm-list {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .comm-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 0.9rem;
    border-radius: 8px;
    background: #171c25;
    border: 1px solid #3b494c;
    text-decoration: none;
    color: inherit;
  }

  .comm-link:hover {
    border-color: #00e5ff;
    background: #262a34;
  }

  .comm-link div {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
  }

  .comm-link strong {
    font-size: 0.86rem;
    color: #dfe2f0;
  }

  .comm-link span {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    color: #a8ffd2;
  }

  @media (max-width: 900px) {
    .content-grid {
      grid-template-columns: 1fr;
    }
    .hero-actions {
      width: 100%;
      flex: 1 1 100%;
    }
  }
</style>
