<script lang="ts">
  import { onMount } from 'svelte';
  import type { PublicInvitePreviewDto } from '@legacyx/core';
  import { apiFetch } from '../../net/apiClient.js';
  import { savePendingReferral } from '../../routing/referralContext.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import PublicPageShell from '../components/PublicPageShell.svelte';

  const {
    code = '',
    onNavigate
  }: {
    code?: string;
    onNavigate?: (href: string) => void;
  } = $props();

  let invite = $state<PublicInvitePreviewDto | null>(null);
  let loading = $state(true);
  let notFound = $state(false);
  let busy = $state(false);
  let statusMsg = $state<string | null>(null);
  let errorMsg = $state<string | null>(null);

  const isLoggedVerified = $derived(
    Boolean(userProfile.isAuthenticated && !userProfile.isGuest && userProfile.isVerified)
  );

  function invalidReasonText(reason: string | null): string {
    if (reason === 'revoked') return 'Este enlace fue revocado por la directiva del club.';
    if (reason === 'expired') return 'Este enlace de invitación ha expirado.';
    if (reason === 'exhausted') return 'Este enlace alcanzó su límite máximo de usos.';
    return 'Invitación no disponible.';
  }

  async function loadInvite(targetCode: string) {
    const clean = targetCode.trim().toUpperCase();
    if (!clean) {
      notFound = true;
      loading = false;
      return;
    }
    loading = true;
    notFound = false;
    try {
      const res = await apiFetch('/api/public/invites/:code', { params: { code: clean } });
      if (res.ok && res.data?.success && res.data?.invite) {
        invite = res.data.invite;
      } else {
        invite = null;
        notFound = true;
      }
    } catch {
      invite = null;
      notFound = true;
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void loadInvite(code);
  });

  $effect(() => {
    if (typeof window !== 'undefined' && code) {
      void loadInvite(code);
    }
  });

  async function handleAcceptInvite() {
    if (!invite || !invite.valid) return;
    statusMsg = null;
    errorMsg = null;

    if (!isLoggedVerified) {
      savePendingReferral({
        referrerUsername: invite.inviterUsername,
        clubAcronym: invite.club.acronym,
        inviteCode: invite.code,
        sourceType: 'invite'
      });
      const href = `/play?invite=${encodeURIComponent(invite.code)}`;
      if (onNavigate) onNavigate(href);
      else if (typeof window !== 'undefined') window.location.href = href;
      return;
    }

    busy = true;
    try {
      const res = await clubStore.redeemInviteCode(invite.code);
      if (res.ok) {
        statusMsg = `¡Bienvenido a [${invite.club.acronym}] ${invite.club.name}!`;
      } else {
        errorMsg = res.error || 'No se pudo canjear la invitación.';
      }
    } finally {
      busy = false;
    }
  }
</script>

<PublicPageShell
  breadcrumbSection="Invitación"
  breadcrumbCurrent={invite ? `[${invite.club.acronym}] ${invite.club.name}` : code.toUpperCase()}
>
  {#if loading}
    <section class="invite-card">
      <p>Verificando invitación <strong>{code.toUpperCase()}</strong>...</p>
    </section>
  {:else if notFound || !invite}
    <section class="invite-card">
      <h1>Invitación no encontrada</h1>
      <p>El código <strong>{code.toUpperCase()}</strong> no existe o ya no está disponible.</p>
      <a class="cta-main" href="/play">Entrar a LegacyX-GO</a>
    </section>
  {:else}
    <section class="invite-card" data-testid="public-invite-card">
      <div
        class="crest-box"
        style:border-color={invite.club.accentColor || '#ee9800'}
        style:background={invite.club.secondaryColor || '#0a0e17'}
      >
        <span
          class="crest-shield"
          style:color={invite.club.accentColor || '#ffb95f'}
          aria-hidden="true">🛡</span
        >
        <span class="crest-tag" style:color={invite.club.primaryColor || '#00e5ff'}>
          [{invite.club.acronym}]
        </span>
      </div>

      <span class="kicker">
        {#if invite.inviterUsername}
          {invite.inviterUsername} TE INVITÓ A UNIRTE A
        {:else}
          INVITACIÓN OFICIAL DE CLUB
        {/if}
      </span>

      <h1>{invite.club.name}</h1>
      <p class="desc">{invite.club.description || 'Club competitivo de LegacyX-GO · 60 Hz'}</p>

      <div class="stats-row">
        <span class="stat-chip is-elo">🏆 {invite.club.clubElo.toLocaleString('es-ES')} ELO</span>
        <span class="stat-chip">{invite.club.memberCount} Miembros</span>
        <span class="stat-chip">{invite.club.matchesPlayed} PJ · {invite.club.wins} V</span>
      </div>

      {#if !invite.valid}
        <p class="feedback err">{invalidReasonText(invite.invalidReason)}</p>
        <a class="cta-secondary" href={`/club/${encodeURIComponent(invite.club.acronym)}`}>
          Ver perfil del club
        </a>
      {:else}
        <div class="cta-stack">
          <button type="button" class="cta-main" disabled={busy} onclick={handleAcceptInvite}>
            {busy
              ? 'Canjeando...'
              : isLoggedVerified
                ? `Unirse a [${invite.club.acronym}] ahora`
                : 'Aceptar invitación y jugar'}
          </button>
          <a class="cta-secondary" href={`/club/${encodeURIComponent(invite.club.acronym)}`}>
            Ver plantel completo del club
          </a>
        </div>
        <p class="meta-line">
          Código <code>{invite.code}</code> · {invite.usesRemaining} de {invite.maxUses} cupos disponibles
        </p>
      {/if}

      {#if statusMsg}
        <p class="feedback ok">{statusMsg}</p>
        <a class="cta-secondary" href="/play">Ir al Lobby</a>
      {/if}
      {#if errorMsg}
        <p class="feedback err">{errorMsg}</p>
      {/if}
    </section>
  {/if}
</PublicPageShell>

<style>
  .invite-card {
    max-width: 620px;
    width: 100%;
    margin: 1.5rem auto;
    background: #1b2029;
    border: 1px solid #3b494c;
    border-radius: 12px;
    padding: 2rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.9rem;
    box-sizing: border-box;
  }

  .crest-box {
    width: 88px;
    height: 88px;
    border-radius: 10px;
    border: 2px solid #ee9800;
    box-shadow: 0 0 14px rgba(238, 152, 0, 0.22);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.15rem;
  }

  .crest-shield {
    font-size: 1.4rem;
  }

  .crest-tag {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1rem;
    font-weight: 700;
  }

  .kicker {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    letter-spacing: 0.08em;
    color: #00e5ff;
  }

  .invite-card h1 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: clamp(1.6rem, 3vw, 2.1rem);
    color: #dfe2f0;
  }

  .desc {
    margin: 0;
    color: #bac9cc;
    font-size: 0.95rem;
    max-width: 48ch;
  }

  .stats-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.55rem;
  }

  .stat-chip {
    padding: 0.35rem 0.7rem;
    border-radius: 6px;
    background: #262a34;
    border: 1px solid #3b494c;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.78rem;
    font-weight: 600;
  }

  .stat-chip.is-elo {
    background: rgba(255, 185, 95, 0.14);
    border-color: rgba(255, 185, 95, 0.45);
    color: #ffb95f;
  }

  .cta-stack {
    width: 100%;
    max-width: 340px;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    margin-top: 0.4rem;
  }

  .cta-main {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.85rem 1.3rem;
    border-radius: 6px;
    border: none;
    background: #00e5ff;
    color: #00363d;
    text-decoration: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.88rem;
    font-weight: 700;
    cursor: pointer;
  }

  .cta-main:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }

  .cta-secondary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.68rem 1.1rem;
    border-radius: 6px;
    background: #262a34;
    border: 1px solid #00e5ff;
    color: #00e5ff;
    text-decoration: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.82rem;
    font-weight: 600;
  }

  .meta-line {
    margin: 0;
    font-size: 0.76rem;
    color: #849396;
  }

  .meta-line code {
    color: #c3f5ff;
    font-family: 'JetBrains Mono', monospace;
  }

  .feedback {
    margin: 0;
    padding: 0.55rem 0.85rem;
    border-radius: 6px;
    font-size: 0.82rem;
    width: 100%;
    box-sizing: border-box;
  }

  .feedback.ok {
    background: rgba(168, 255, 210, 0.12);
    color: #a8ffd2;
  }

  .feedback.err {
    background: rgba(255, 180, 171, 0.14);
    color: #ffb4ab;
  }
</style>
