<script lang="ts">
  import { onMount } from 'svelte';
  import type { PublicClubProfileDto } from '@legacyx/core';
  import { apiFetch } from '../../net/apiClient.js';
  import { buildPublicClubUrl, savePendingReferral } from '../../routing/referralContext.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import PublicPageShell from '../components/PublicPageShell.svelte';
  import PublicClubRosterCard from '../components/PublicClubRosterCard.svelte';
  import PublicClubSidebar from '../components/PublicClubSidebar.svelte';

  const {
    acronym = '',
    onNavigate
  }: {
    acronym?: string;
    onNavigate?: (href: string) => void;
  } = $props();

  let club = $state<PublicClubProfileDto | null>(null);
  let loading = $state(true);
  let notFound = $state(false);
  let actionBusy = $state(false);
  let actionMessage = $state<string | null>(null);
  let actionError = $state<string | null>(null);
  let copiedMain = $state(false);
  let copiedSide = $state(false);

  const isLoggedVerified = $derived(
    Boolean(userProfile.isAuthenticated && !userProfile.isGuest && userProfile.isVerified)
  );
  const alreadyInClub = $derived(Boolean(clubStore.myClub));
  const isThisMyClub = $derived(Boolean(club && clubStore.myClub?.id === club.id));
  const hasPendingRequest = $derived(
    Boolean(club && clubStore.myPendingRequestClubIds.includes(club.id))
  );

  const shareUrl = $derived.by(() => {
    const code = club?.acronym || acronym || 'CLUB';
    const ref =
      isLoggedVerified && userProfile.username
        ? userProfile.username
        : (club?.roster[0]?.username ?? null);
    return buildPublicClubUrl(code, ref);
  });

  const displayShareUrl = $derived(shareUrl.replace(/^https?:\/\//i, ''));

  function recruitmentLabel(mode: string): string {
    if (mode === 'open') return 'Reclutamiento Abierto';
    if (mode === 'approval') return 'Solicitud de Ingreso';
    return 'Solo por Invitación';
  }

  async function loadClub(targetAcronym: string) {
    const clean = targetAcronym.trim().toUpperCase();
    if (!clean) {
      notFound = true;
      loading = false;
      return;
    }
    loading = true;
    notFound = false;
    try {
      const res = await apiFetch('/api/public/clubs/:acronym', { params: { acronym: clean } });
      if (res.ok && res.data?.success && res.data?.club) {
        club = res.data.club;
      } else {
        club = null;
        notFound = true;
      }
    } catch {
      club = null;
      notFound = true;
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void loadClub(acronym);
    if (isLoggedVerified) {
      void clubStore.loadClubState();
    }
  });

  $effect(() => {
    if (typeof window !== 'undefined' && acronym) {
      void loadClub(acronym);
    }
  });

  async function copyUrl(which: 'main' | 'side') {
    try {
      await navigator.clipboard?.writeText(shareUrl);
    } catch {
      // Clipboard fallback ignored
    }
    if (which === 'main') {
      copiedMain = true;
      setTimeout(() => (copiedMain = false), 2000);
    } else {
      copiedSide = true;
      setTimeout(() => (copiedSide = false), 2000);
    }
  }

  async function handlePrimaryClubAction() {
    if (!club) return;
    actionError = null;
    actionMessage = null;

    if (!isLoggedVerified) {
      savePendingReferral({
        referrerUsername: club.roster[0]?.username ?? null,
        clubAcronym: club.acronym,
        inviteCode: null,
        sourceType: 'club'
      });
      if (onNavigate) {
        onNavigate(`/play?club=${encodeURIComponent(club.acronym)}`);
      } else if (typeof window !== 'undefined') {
        window.location.href = `/play?club=${encodeURIComponent(club.acronym)}`;
      }
      return;
    }

    if (isThisMyClub || alreadyInClub) {
      if (onNavigate) onNavigate('/play');
      else if (typeof window !== 'undefined') window.location.href = '/play';
      return;
    }

    actionBusy = true;
    try {
      if (club.recruitmentMode === 'open') {
        const res = await clubStore.joinOpenClub(club.id);
        if (res.ok) {
          actionMessage = `¡Te uniste a [${club.acronym}] ${club.name}!`;
          await loadClub(club.acronym);
        } else {
          actionError = res.error || 'No se pudo unir al club.';
        }
      } else if (club.recruitmentMode === 'approval') {
        const res = await clubStore.submitJoinRequest(club.id, '');
        if (res.ok) {
          actionMessage = 'Solicitud enviada. Los capitanes la revisarán pronto.';
        } else {
          actionError = res.error || 'No se pudo enviar la solicitud.';
        }
      }
    } finally {
      actionBusy = false;
    }
  }
</script>

<PublicPageShell
  breadcrumbSection="Clubes"
  breadcrumbCurrent={club ? `[${club.acronym}] ${club.name}` : `[${acronym.toUpperCase()}]`}
>
  {#if loading}
    <section class="club-state-card">
      <p>Cargando perfil del club [{acronym.toUpperCase()}]...</p>
    </section>
  {:else if notFound || !club}
    <section class="club-state-card">
      <h1>Club no encontrado</h1>
      <p>
        No encontramos ningún club oficial con el acrónimo <strong>[{acronym.toUpperCase()}]</strong
        >.
      </p>
      <a class="cta-main" href="/play">Entrar a LegacyX-GO</a>
    </section>
  {:else}
    <!-- Hero Banner Card -->
    <section class="hero-card" data-testid="public-club-hero">
      <div class="hero-left">
        <div
          class="crest-box"
          style:border-color={club.accentColor || '#ee9800'}
          style:background={club.secondaryColor || '#0a0e17'}
        >
          <div class="crest-inner" style:border-color={club.primaryColor || '#00e5ff'}></div>
          <span class="crest-shield" style:color={club.accentColor || '#ffb95f'} aria-hidden="true"
            >🛡</span
          >
          <span class="crest-tag" style:color={club.primaryColor || '#00e5ff'}
            >[{club.acronym}]</span
          >
        </div>

        <div class="hero-info">
          <div class="hero-title-row">
            <h1>{club.name}</h1>
            <span
              class="recruit-pill"
              class:is-open={club.recruitmentMode === 'open'}
              class:is-approval={club.recruitmentMode === 'approval'}
            >
              <span class="pill-dot"></span>
              {recruitmentLabel(club.recruitmentMode)}
            </span>
          </div>
          <p class="hero-desc">
            {club.description || 'Club competitivo oficial de LegacyX-GO · 60 Hz'}
          </p>
          <div class="stats-row">
            <span class="stat-chip is-elo">🏆 {club.clubElo.toLocaleString('es-ES')} ELO</span>
            <span class="stat-chip">{club.matchesPlayed} PJ</span>
            <span class="stat-chip">{club.wins} V</span>
            <span class="stat-chip">{club.memberCount} Miembros</span>
          </div>
        </div>
      </div>

      <div class="hero-actions">
        {#if isThisMyClub}
          <a class="cta-main" href="/play">Entrar al vestuario del club</a>
        {:else if club.recruitmentMode === 'open'}
          <button
            type="button"
            class="cta-main"
            disabled={actionBusy || (isLoggedVerified && alreadyInClub)}
            onclick={handlePrimaryClubAction}
          >
            {actionBusy
              ? 'Procesando...'
              : isLoggedVerified && alreadyInClub
                ? 'Ya estás en un club'
                : 'Unirse al club'}
          </button>
        {:else if club.recruitmentMode === 'approval'}
          <button
            type="button"
            class="cta-main"
            disabled={actionBusy || hasPendingRequest || (isLoggedVerified && alreadyInClub)}
            onclick={handlePrimaryClubAction}
          >
            {hasPendingRequest
              ? 'Solicitud pendiente'
              : actionBusy
                ? 'Enviando...'
                : 'Solicitar ingreso'}
          </button>
        {:else}
          <a class="cta-main" href={`/play?club=${encodeURIComponent(club.acronym)}`}>
            Jugar en LegacyX-GO
          </a>
        {/if}

        <button type="button" class="cta-secondary" onclick={() => copyUrl('main')}>
          {copiedMain ? '¡Enlace copiado!' : 'Copiar enlace de invitación'}
        </button>

        <p class="hero-helper">Tu invitación conecta tu cuenta automáticamente al registrarte</p>

        {#if actionMessage}
          <p class="feedback ok">{actionMessage}</p>
        {/if}
        {#if actionError}
          <p class="feedback err">{actionError}</p>
        {/if}
      </div>
    </section>

    <!-- Main Two-Column Content Area -->
    <div class="content-grid">
      <PublicClubRosterCard memberCount={club.memberCount} roster={club.roster} />
      <PublicClubSidebar
        clubName={club.name}
        {displayShareUrl}
        copied={copiedSide}
        onCopy={() => copyUrl('side')}
      />
    </div>
  {/if}
</PublicPageShell>

<style>
  .club-state-card {
    background: #1b2029;
    border: 1px solid #3b494c;
    border-radius: 10px;
    padding: 2rem;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.9rem;
  }

  .hero-card {
    background: #1b2029;
    border: 1px solid #3b494c;
    border-radius: 10px;
    padding: 1.6rem 1.8rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.75rem;
    flex-wrap: wrap;
  }

  .hero-left {
    display: flex;
    align-items: center;
    gap: 1.35rem;
    min-width: 0;
    flex: 1 1 280px;
  }

  .crest-box {
    position: relative;
    width: 96px;
    height: 96px;
    border-radius: 10px;
    border: 2px solid #ee9800;
    box-shadow: 0 0 14px rgba(238, 152, 0, 0.22);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.2rem;
    flex-shrink: 0;
  }

  .crest-inner {
    position: absolute;
    inset: 4px;
    border-radius: 6px;
    border: 1px solid rgba(0, 229, 255, 0.45);
    pointer-events: none;
  }

  .crest-shield {
    font-size: 1.45rem;
    line-height: 1;
  }

  .crest-tag {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.05rem;
    font-weight: 700;
    letter-spacing: 0.05em;
  }

  .hero-info {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    min-width: 0;
  }

  .hero-title-row {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    flex-wrap: wrap;
  }

  .hero-title-row h1 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: clamp(1.5rem, 2.5vw, 2rem);
    font-weight: 700;
    color: #dfe2f0;
  }

  .recruit-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.24rem 0.65rem;
    border-radius: 6px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.74rem;
    font-weight: 600;
    background: #262a34;
    border: 1px solid #3b494c;
    color: #bac9cc;
  }

  .recruit-pill.is-open {
    background: rgba(168, 255, 210, 0.12);
    border-color: rgba(168, 255, 210, 0.42);
    color: #a8ffd2;
  }

  .recruit-pill.is-approval {
    background: rgba(255, 185, 95, 0.14);
    border-color: rgba(255, 185, 95, 0.45);
    color: #ffb95f;
  }

  .pill-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: currentColor;
  }

  .hero-desc {
    margin: 0;
    color: #bac9cc;
    font-size: 0.96rem;
    line-height: 1.45;
  }

  .stats-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
    padding-top: 0.2rem;
  }

  .stat-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.35rem 0.7rem;
    border-radius: 6px;
    background: #262a34;
    border: 1px solid #3b494c;
    color: #dfe2f0;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.78rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .stat-chip.is-elo {
    background: rgba(255, 185, 95, 0.14);
    border-color: rgba(255, 185, 95, 0.45);
    color: #ffb95f;
  }

  .hero-actions {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    min-width: 265px;
    flex: 0 1 290px;
  }

  .cta-main {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.78rem 1.25rem;
    border-radius: 6px;
    border: none;
    background: #00e5ff;
    color: #00363d;
    text-decoration: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.88rem;
    font-weight: 700;
    cursor: pointer;
    transition: box-shadow 0.15s ease;
  }

  .cta-main:hover:not(:disabled) {
    box-shadow: 0 0 16px rgba(0, 229, 255, 0.3);
  }

  .cta-main:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }

  .cta-secondary {
    padding: 0.68rem 1.1rem;
    border-radius: 6px;
    background: #262a34;
    border: 1px solid #00e5ff;
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
  }

  .cta-secondary:hover {
    background: #31353f;
  }

  .hero-helper {
    margin: 0;
    font-size: 0.74rem;
    color: #bac9cc;
    text-align: center;
  }

  .feedback {
    margin: 0;
    font-size: 0.78rem;
    padding: 0.45rem 0.65rem;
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

  @media (max-width: 900px) {
    .content-grid {
      grid-template-columns: 1fr;
    }
    .hero-card {
      padding: 1.2rem;
    }
    .hero-left {
      flex-wrap: wrap;
      gap: 1rem;
    }
    .hero-actions {
      min-width: 0;
      width: 100%;
      flex: 1 1 100%;
    }
  }
</style>
