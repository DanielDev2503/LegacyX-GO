<script lang="ts">
  import { untrack } from 'svelte';
  import { LEGAL_OPERATOR, getLegalHref } from '../../legal/legalContent.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';

  let loginIdentifier = $state('');
  let loginPassword = $state('');
  let localLoginError = $state<string | null>(null);
  let isSigningIn = $state(false);

  let confirmText = $state('');
  let isDeleting = $state(false);
  let deleteError = $state<string | null>(null);
  let deletedSuccess = $state(false);

  const isOfficialAccount = $derived(Boolean(userProfile.isAuthenticated && !userProfile.isGuest));
  const canConfirmDelete = $derived(
    isOfficialAccount && confirmText.trim().toUpperCase() === 'ELIMINAR' && !isDeleting
  );

  // Clear previous transient auth errors on mount so the standalone page starts clean
  untrack(() => {
    userProfile.authError = null;
  });

  async function handleInlineLogin(e: SubmitEvent) {
    e.preventDefault();
    if (isSigningIn) return;
    soundFX.ensureContext();
    soundFX.playUIClick();
    localLoginError = null;
    isSigningIn = true;
    try {
      const res = await userProfile.login(loginIdentifier, loginPassword);
      if (!res.ok) {
        localLoginError = res.error || userProfile.authError || 'No se pudo iniciar sesión.';
      } else {
        loginPassword = '';
      }
    } catch (err: unknown) {
      localLoginError = err instanceof Error ? err.message : 'Error al iniciar sesión.';
    } finally {
      isSigningIn = false;
    }
  }

  function handleGoogleSignIn() {
    soundFX.ensureContext();
    soundFX.playUIClick();
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage?.setItem('legacyx_post_oauth_path', '/delete-account');
      } catch {
        // Ignore sessionStorage restrictions
      }
    }
    userProfile.loginWithGoogle();
  }

  function handleSwitchAccount() {
    soundFX.playUIClick();
    confirmText = '';
    deleteError = null;
    userProfile.logout();
  }

  async function handleConfirmDeletion(e: SubmitEvent) {
    e.preventDefault();
    if (!canConfirmDelete) return;
    soundFX.playUIClick();
    isDeleting = true;
    deleteError = null;
    try {
      const res = await userProfile.deleteAccount();
      if (!res.ok) {
        deleteError = res.error || 'No se pudo eliminar la cuenta.';
        return;
      }
      confirmText = '';
      deletedSuccess = true;
      gameUI.navigateTo('GATEKEEPER');
    } catch (err: unknown) {
      deleteError = err instanceof Error ? err.message : 'Error al eliminar la cuenta.';
    } finally {
      isDeleting = false;
    }
  }
</script>

<div class="delete-page-root" data-testid="standalone-delete-account-page">
  <header class="delete-topbar">
    <div class="brand-area">
      <a href="/" class="brand-home-link">
        <img
          src="/icons/logo-72.webp"
          alt="Logo de LegacyX-GO"
          width="32"
          height="32"
          decoding="async"
        />
        <span>LegacyX-GO</span>
      </a>
      <div class="brand-meta">
        <strong class="brand-title">ELIMINACIÓN DE CUENTA · {LEGAL_OPERATOR.domain}</strong>
        <span class="brand-sub">/delete-account · Proceso definitivo e inmediato</span>
      </div>
    </div>

    <div class="topbar-actions">
      <a href={getLegalHref('privacy')} class="topbar-secondary-link">Privacidad</a>
      <a href="/play" class="topbar-play-link">Ir al juego</a>
    </div>
  </header>

  <main class="delete-main-shell">
    <section class="delete-card info-card">
      <header class="card-head">
        <span class="badge-chip">AUTOGESTIÓN · GDPR / PLAY STORE / APP STORE</span>
        <h1>Eliminar mi cuenta de {LEGAL_OPERATOR.appName}</h1>
        <p class="card-lead">
          Desde esta página puedes eliminar permanentemente tu cuenta oficial y todos los datos
          asociados en nuestros servidores de forma inmediata.
        </p>
      </header>

      <div class="info-grid">
        <div class="info-block">
          <h2>Qué se elimina permanentemente</h2>
          <ul>
            <li>Perfil público, apodo único, rol y preferencias de cuenta.</li>
            <li>Foto de perfil personalizada (PFP) y cosméticos equipados.</li>
            <li>Calificación ELO, estadísticas globales, historial de nivel, XP y prestigio.</li>
            <li>Inventario de artículos, Créditos Legacy, misiones y logros.</li>
            <li>
              Replays guardados en la nube, relaciones sociales, mensajes y credencial de acceso en
              Auth.
            </li>
          </ul>
        </div>

        <div class="info-block">
          <h2>Notas importantes antes de confirmar</h2>
          <ul>
            <li>
              <strong>Acción irreversible:</strong> una vez eliminada la cuenta, no es posible recuperarla
              ni restaurar el ELO o cosméticos.
            </li>
            <li>
              <strong>Clubes:</strong> si eres presidente de un club con más integrantes, la presidencia
              se transferirá al capitán o miembro más antiguo; si eras el único miembro, el club se eliminará.
            </li>
            <li>
              <strong>Cuentas invitado (<code>inv_*</code>):</strong> no crean cuenta en servidor ni almacenan
              datos personales; basta con cerrar la sesión en tu navegador.
            </li>
          </ul>
        </div>
      </div>

      <p class="support-fallback">
        ¿Perdiste acceso a tu correo o necesitas asistencia manual? Escríbenos desde tu dirección
        registrada a
        <a
          href={`mailto:${LEGAL_OPERATOR.supportEmail}?subject=${encodeURIComponent('Solicitud de Eliminación de Cuenta - LegacyX-GO')}`}
        >
          {LEGAL_OPERATOR.supportEmail}
        </a>.
      </p>
    </section>

    <section class="delete-card action-card" aria-live="polite">
      {#if deletedSuccess}
        <div class="success-box" data-testid="delete-account-success">
          <div class="status-pill is-ok">CUENTA ELIMINADA</div>
          <h2>Tu cuenta ha sido eliminada permanentemente.</h2>
          <p>
            Hemos revocado tu sesión activa y borrado tu perfil, estadísticas, replays en la nube y
            credenciales de acceso.
          </p>
          <div class="success-links">
            <a href="/" class="btn-secondary">Volver al inicio</a>
            <a href="/play" class="btn-primary">Ir a LegacyX-GO</a>
          </div>
        </div>
      {:else if isOfficialAccount}
        <div class="account-active-box">
          <div class="status-pill is-warn">CONFIRMACIÓN REQUERIDA</div>
          <h2>Confirmar eliminación definitiva</h2>

          <div class="active-user-summary" data-testid="delete-account-active-user">
            <div class="user-row">
              <span class="user-label">Cuenta activa</span>
              <strong>{userProfile.username || userProfile.displayName || 'Jugador'}</strong>
            </div>
            {#if userProfile.email}
              <div class="user-row">
                <span class="user-label">Correo</span>
                <span class="mono">{userProfile.email}</span>
              </div>
            {/if}
            <div class="user-row">
              <span class="user-label">Nivel</span>
              <span>Nivel {userProfile.level}</span>
            </div>
            <button
              type="button"
              class="switch-account-btn"
              onclick={handleSwitchAccount}
              disabled={isDeleting}
            >
              Cambiar de cuenta
            </button>
          </div>

          <form class="confirm-form" onsubmit={handleConfirmDeletion}>
            <label for="delete-confirm-input" class="field-label">
              Para evitar borrados accidentales, escribe <strong>ELIMINAR</strong> exactamente:
            </label>
            <input
              id="delete-confirm-input"
              data-testid="delete-account-confirm-input"
              type="text"
              class="text-input is-danger"
              placeholder="Escribe &quot;ELIMINAR&quot; para confirmar"
              autocomplete="off"
              bind:value={confirmText}
              disabled={isDeleting}
            />

            {#if deleteError}
              <p class="error-banner" role="alert">{deleteError}</p>
            {/if}

            <button
              type="submit"
              data-testid="delete-account-submit-btn"
              class="btn-danger"
              disabled={!canConfirmDelete}
            >
              {isDeleting
                ? 'Eliminando cuenta permanentemente...'
                : 'Eliminar mi cuenta permanentemente'}
            </button>
          </form>
        </div>
      {:else}
        <div class="login-required-box">
          <div class="status-pill">VERIFICACIÓN DE IDENTIDAD</div>
          <h2>Inicia sesión con la cuenta que deseas eliminar</h2>
          <p class="login-desc">
            Por seguridad, debes verificar que eres el titular de la cuenta antes de ejecutar el
            borrado permanente.
          </p>

          <form class="login-form" onsubmit={handleInlineLogin}>
            <label class="field-group">
              <span class="field-label">Usuario o correo electrónico</span>
              <input
                id="delete-login-identifier"
                type="text"
                class="text-input"
                placeholder="Tu usuario o email"
                autocomplete="username"
                required
                bind:value={loginIdentifier}
                disabled={isSigningIn}
              />
            </label>

            <label class="field-group">
              <span class="field-label">Contraseña</span>
              <input
                id="delete-login-password"
                type="password"
                class="text-input"
                placeholder="••••••••"
                autocomplete="current-password"
                required
                bind:value={loginPassword}
                disabled={isSigningIn}
              />
            </label>

            {#if localLoginError || userProfile.authError}
              <p class="error-banner" role="alert">{localLoginError || userProfile.authError}</p>
            {/if}

            <button type="submit" class="btn-primary" disabled={isSigningIn}>
              {isSigningIn ? 'Verificando...' : 'Iniciar sesión para continuar'}
            </button>
          </form>

          <div class="divider-row"><span>o si creaste tu cuenta con Google</span></div>

          <button
            type="button"
            data-testid="delete-google-login-btn"
            class="btn-google"
            onclick={handleGoogleSignIn}
            disabled={isSigningIn}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5.04c1.9 0 3.59.65 4.92 1.93l3.67-3.67C18.37 1.19 15.42 0 12 0 7.31 0 3.25 2.69 1.28 6.61l4.27 3.31C6.56 6.89 9.06 5.04 12 5.04z"
              />
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.73 2.9c2.18-2.01 3.69-4.97 3.69-8.72z"
              />
              <path
                fill="#FBBC05"
                d="M5.55 14.08A7.18 7.18 0 0 1 5.17 12c0-.72.13-1.43.38-2.08L1.28 6.61A11.96 11.96 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.27-3.31z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.73-2.9c-1.08.72-2.45 1.16-4.21 1.16-2.94 0-5.44-1.85-6.45-4.58l-4.27 3.31C3.25 21.31 7.31 24 12 24z"
              />
            </svg>
            <span>Continuar con Google</span>
          </button>
        </div>
      {/if}
    </section>
  </main>
</div>

<style>
  .delete-page-root {
    position: fixed;
    inset: 0;
    height: 100dvh;
    width: 100%;
    background:
      radial-gradient(circle at 20% 0%, rgba(239, 68, 68, 0.08), transparent 45%),
      radial-gradient(circle at 80% 0%, rgba(0, 229, 255, 0.08), transparent 45%), #060b14;
    color: #e2e8f0;
    font-family: 'Plus Jakarta Sans', 'Chivo', system-ui, sans-serif;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    user-select: text;
    box-sizing: border-box;
  }

  .delete-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding: 0.85rem 1.4rem;
    background: #0b1220;
    border-bottom: 1px solid rgba(0, 229, 255, 0.25);
  }

  .brand-area {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    flex-wrap: wrap;
  }

  .brand-home-link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0 0.75rem 0 0.45rem;
    border-radius: 8px;
    border: 1px solid rgba(0, 229, 255, 0.25);
    background: rgba(15, 23, 42, 0.9);
    color: #ffffff;
    text-decoration: none;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    font-size: 0.92rem;
  }

  .brand-home-link:hover {
    border-color: #00e5ff;
  }

  .brand-home-link img {
    border-radius: 6px;
    object-fit: cover;
  }

  .brand-meta {
    display: flex;
    flex-direction: column;
  }

  .brand-title {
    font-size: 0.92rem;
    letter-spacing: 0.04em;
    color: #ffffff;
  }

  .brand-sub {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    color: #38bdf8;
  }

  .topbar-actions {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .topbar-secondary-link {
    display: inline-flex;
    align-items: center;
    min-height: 36px;
    padding: 0 0.85rem;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: rgba(15, 23, 42, 0.9);
    color: #cbd5e1;
    text-decoration: none;
    font-size: 0.82rem;
    font-weight: 600;
  }

  .topbar-secondary-link:hover {
    border-color: #00e5ff;
    color: #ffffff;
  }

  .topbar-play-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 36px;
    padding: 0 0.95rem;
    border-radius: 8px;
    background: #00e5ff;
    color: #04101b;
    text-decoration: none;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    font-size: 0.84rem;
  }

  .delete-main-shell {
    flex: 1;
    width: 100%;
    max-width: 980px;
    margin: 0 auto;
    padding: 1.5rem 1.25rem 2.5rem 1.25rem;
    box-sizing: border-box;
    display: grid;
    grid-template-columns: 1.15fr 0.85fr;
    gap: 1.25rem;
    align-items: start;
  }

  .delete-card {
    background: rgba(12, 20, 36, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 14px;
    padding: 1.45rem;
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);
  }

  .action-card {
    border-color: rgba(239, 68, 68, 0.35);
  }

  .badge-chip,
  .status-pill {
    display: inline-block;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    padding: 0.24rem 0.6rem;
    border-radius: 999px;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.35);
    color: #67e8f9;
    margin-bottom: 0.65rem;
  }

  .status-pill.is-warn {
    background: rgba(239, 68, 68, 0.14);
    border-color: rgba(239, 68, 68, 0.45);
    color: #fca5a5;
  }

  .status-pill.is-ok {
    background: rgba(16, 185, 129, 0.16);
    border-color: rgba(16, 185, 129, 0.45);
    color: #6ee7b7;
  }

  .card-head h1 {
    margin: 0 0 0.5rem 0;
    font-size: 1.4rem;
    color: #ffffff;
    line-height: 1.25;
  }

  .card-lead {
    margin: 0 0 1.15rem 0;
    font-size: 0.9rem;
    line-height: 1.55;
    color: #94a3b8;
  }

  .info-grid {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .info-block {
    background: rgba(8, 13, 24, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.16);
    border-radius: 10px;
    padding: 0.95rem 1.05rem;
  }

  .info-block h2 {
    margin: 0 0 0.55rem 0;
    font-size: 0.94rem;
    color: #38bdf8;
  }

  .info-block ul {
    margin: 0;
    padding-left: 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    font-size: 0.84rem;
    line-height: 1.5;
    color: #dbeafe;
  }

  .support-fallback {
    margin: 1rem 0 0 0;
    padding-top: 0.9rem;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    font-size: 0.82rem;
    color: #94a3b8;
    line-height: 1.5;
  }

  .support-fallback a {
    color: #38bdf8;
    text-decoration: underline;
  }

  .action-card h2 {
    margin: 0 0 0.55rem 0;
    font-size: 1.12rem;
    color: #ffffff;
  }

  .login-desc {
    margin: 0 0 1rem 0;
    font-size: 0.85rem;
    line-height: 1.5;
    color: #94a3b8;
  }

  .active-user-summary {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.85rem;
    margin-bottom: 1rem;
    border-radius: 10px;
    background: rgba(8, 13, 24, 0.94);
    border: 1px solid rgba(0, 229, 255, 0.22);
    font-size: 0.84rem;
  }

  .user-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
  }

  .user-label {
    color: #94a3b8;
    font-size: 0.78rem;
  }

  .mono {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.78rem;
    color: #cbd5e1;
    word-break: break-all;
  }

  .switch-account-btn {
    align-self: flex-start;
    margin-top: 0.25rem;
    padding: 0.35rem 0.7rem;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.9);
    color: #cbd5e1;
    font-size: 0.75rem;
    cursor: pointer;
  }

  .switch-account-btn:hover:not(:disabled) {
    border-color: #00e5ff;
    color: #ffffff;
  }

  .confirm-form,
  .login-form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .field-group {
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
  }

  .field-label {
    font-size: 0.8rem;
    color: #cbd5e1;
    line-height: 1.4;
  }

  .text-input {
    width: 100%;
    box-sizing: border-box;
    min-height: 44px;
    padding: 0.6rem 0.85rem;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(7, 11, 20, 0.95);
    color: #ffffff;
    font-size: 0.9rem;
    outline: none;
  }

  .text-input:focus {
    border-color: #00e5ff;
  }

  .text-input.is-danger:focus {
    border-color: #ef4444;
  }

  .error-banner {
    margin: 0;
    padding: 0.6rem 0.8rem;
    border-radius: 8px;
    background: rgba(239, 68, 68, 0.14);
    border: 1px solid rgba(239, 68, 68, 0.45);
    color: #fecaca;
    font-size: 0.82rem;
    line-height: 1.4;
  }

  .btn-primary,
  .btn-danger,
  .btn-google,
  .btn-secondary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.55rem;
    min-height: 44px;
    padding: 0.65rem 1rem;
    border-radius: 8px;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    font-size: 0.88rem;
    cursor: pointer;
    text-decoration: none;
    box-sizing: border-box;
    transition:
      opacity 0.15s ease,
      transform 0.1s ease;
  }

  .btn-primary {
    border: none;
    background: #00e5ff;
    color: #04101b;
  }

  .btn-secondary {
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(15, 23, 42, 0.9);
    color: #e2e8f0;
  }

  .btn-danger {
    border: 1px solid rgba(248, 113, 113, 0.6);
    background: #dc2626;
    color: #ffffff;
  }

  .btn-danger:disabled,
  .btn-primary:disabled,
  .btn-google:disabled {
    opacity: 0.48;
    cursor: not-allowed;
  }

  .btn-google {
    width: 100%;
    border: 1px solid rgba(226, 232, 240, 0.3);
    background: #ffffff;
    color: #0f172a;
  }

  .divider-row {
    margin: 0.95rem 0;
    text-align: center;
    font-size: 0.76rem;
    color: #64748b;
  }

  .success-box {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .success-box p {
    margin: 0;
    font-size: 0.88rem;
    line-height: 1.5;
    color: #cbd5e1;
  }

  .success-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.65rem;
    margin-top: 0.4rem;
  }

  @media (max-width: 820px) {
    .delete-main-shell {
      grid-template-columns: 1fr;
      padding: 1rem 0.9rem 2rem 0.9rem;
    }

    .delete-topbar {
      padding: 0.75rem 0.95rem;
    }
  }
</style>
