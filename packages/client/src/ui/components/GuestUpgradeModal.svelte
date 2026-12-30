<script module lang="ts">
  export type { GuestUpgradeContext } from './guestUpgradeConfig.js';
</script>

<script lang="ts">
  import { userProfile, validateAccountUsername } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { CONSENT_STORAGE_KEY, getLegalHref } from '../../legal/legalContent.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { resolveAnalyticsPlatform, trackEvent } from '../../analytics/analytics.js';
  import { emitGatekeeperAuth } from '../../analytics/profileAttributionSync.js';
  import { GUEST_UPGRADE_CONTEXT_COPY, type GuestUpgradeContext } from './guestUpgradeConfig.js';
  import GuestUpgradeOtpForm from './GuestUpgradeOtpForm.svelte';

  interface Props {
    context: GuestUpgradeContext;
    onClose: () => void;
    onAuthenticated: () => void;
  }

  const { context, onClose, onAuthenticated }: Props = $props();
  const copy = $derived(GUEST_UPGRADE_CONTEXT_COPY[context]);

  let step = $state<'register' | 'login' | 'verify'>('register');
  let regUsername = $state('');
  let regEmail = $state('');
  let regPassword = $state('');
  let loginIdentifier = $state('');
  let loginPassword = $state('');

  let acceptedLegalTerms = $state(true);
  if (typeof localStorage !== 'undefined') {
    try {
      const stored = localStorage.getItem(CONSENT_STORAGE_KEY);
      if (stored !== null) {
        acceptedLegalTerms = Boolean(stored);
      }
    } catch {
      acceptedLegalTerms = true;
    }
  }

  const regUsernameValidation = $derived(
    regUsername.trim().length === 0 ? null : validateAccountUsername(regUsername)
  );

  function persistLegalConsent() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, new Date().toISOString());
    } catch {
      // Ignore storage quota errors
    }
  }

  function switchStep(next: 'register' | 'login') {
    soundFX.playUIClick();
    userProfile.authError = null;
    userProfile.authNotice = null;
    step = next;
  }

  async function handleRegister(e: SubmitEvent) {
    e.preventDefault();
    if (!acceptedLegalTerms || userProfile.isLoading) return;
    persistLegalConsent();
    soundFX.ensureContext();
    soundFX.playUIClick();
    trackEvent('sign_up_started', {
      method: 'email',
      auth_mode: 'email',
      platform: resolveAnalyticsPlatform()
    });
    const res = await userProfile.register(regUsername, regEmail, regPassword);
    if (res.ok) {
      step = 'verify';
    }
  }

  async function handleLogin(e: SubmitEvent) {
    e.preventDefault();
    if (userProfile.isLoading) return;
    soundFX.ensureContext();
    soundFX.playUIClick();
    const res = await userProfile.login(loginIdentifier, loginPassword);
    if (res.ok) {
      emitGatekeeperAuth('login', 'email');
      onAuthenticated();
      return;
    }
    if (res.needsVerification) {
      step = 'verify';
    }
  }
</script>

<div
  class="gu-backdrop"
  role="presentation"
  onclick={(e) => {
    if (e.target === e.currentTarget) {
      soundFX.playUIClick();
      onClose();
    }
  }}
>
  <div
    class="gu-card"
    role="dialog"
    aria-modal="true"
    aria-labelledby="guest-upgrade-title"
    data-upgrade-context={context}
  >
    <button
      type="button"
      class="gu-close-btn"
      aria-label="Cerrar"
      onclick={() => {
        soundFX.playUIClick();
        onClose();
      }}
    >
      ✕
    </button>

    <header class="gu-header">
      <span class="gu-badge">{copy.badge}</span>
      <h2 id="guest-upgrade-title" class="gu-title">
        {#if step === 'verify'}
          Verifica tu correo
        {:else if step === 'login'}
          {copy.loginTitle}
        {:else}
          {copy.registerTitle}
        {/if}
      </h2>
      <p class="gu-subtitle">
        {#if step === 'verify'}
          Ingresa el código de 6 dígitos enviado a
          <strong>{userProfile.pendingVerificationEmail || regEmail}</strong>.
        {:else}
          {copy.subtitle}
        {/if}
      </p>
    </header>

    {#if step === 'verify'}
      <GuestUpgradeOtpForm
        email={regEmail || loginIdentifier}
        password={regPassword || loginPassword}
        onVerified={() => {
          emitGatekeeperAuth('sign_up', 'email');
          onAuthenticated();
        }}
        onBackToLogin={() => switchStep('login')}
      />
    {:else if step === 'login'}
      <form class="gu-form" onsubmit={handleLogin}>
        <div class="gu-field">
          <label for="gu-login-id">Usuario o correo electrónico</label>
          <input
            id="gu-login-id"
            type="text"
            autocomplete="username"
            placeholder="jugador@legacyx.gg"
            bind:value={loginIdentifier}
            required
          />
        </div>

        <div class="gu-field">
          <label for="gu-login-pass">Contraseña</label>
          <input
            id="gu-login-pass"
            type="password"
            autocomplete="current-password"
            placeholder="••••••••"
            bind:value={loginPassword}
            required
          />
        </div>

        {#if userProfile.authError}
          <div class="gu-msg is-error" role="alert">{userProfile.authError}</div>
        {/if}
        {#if userProfile.authNotice}
          <div class="gu-msg is-notice">{userProfile.authNotice}</div>
        {/if}

        <button type="submit" class="gu-submit-btn" disabled={userProfile.isLoading}>
          {userProfile.isLoading ? 'Ingresando...' : 'Iniciar sesión'}
        </button>
      </form>

      <div class="gu-footer">
        <button type="button" class="gu-link-btn" onclick={() => switchStep('register')}>
          Crear cuenta gratis
        </button>
      </div>
    {:else}
      <form class="gu-form" onsubmit={handleRegister}>
        <div class="gu-field">
          <label for="gu-reg-user">Usuario</label>
          <input
            id="gu-reg-user"
            type="text"
            maxlength="15"
            autocomplete="username"
            placeholder="Ej. Kaelen_LX"
            bind:value={regUsername}
            required
          />
          {#if regUsernameValidation && !regUsernameValidation.valid}
            <span class="gu-field-err">{regUsernameValidation.error}</span>
          {/if}
        </div>

        <div class="gu-field">
          <label for="gu-reg-email">Correo electrónico</label>
          <input
            id="gu-reg-email"
            type="email"
            autocomplete="email"
            placeholder="jugador@legacyx.gg"
            bind:value={regEmail}
            required
          />
        </div>

        <div class="gu-field">
          <label for="gu-reg-pass">Contraseña</label>
          <input
            id="gu-reg-pass"
            type="password"
            minlength="8"
            autocomplete="new-password"
            placeholder="••••••••"
            bind:value={regPassword}
            required
          />
        </div>

        <label class="gu-consent">
          <input type="checkbox" bind:checked={acceptedLegalTerms} />
          <span>
            Acepto los
            <a href={getLegalHref('terms', i18nState.locale)} target="_blank" rel="noopener"
              >Términos</a
            >
            y la
            <a href={getLegalHref('privacy', i18nState.locale)} target="_blank" rel="noopener"
              >Privacidad</a
            >.
          </span>
        </label>

        {#if userProfile.authError}
          <div class="gu-msg is-error" role="alert">{userProfile.authError}</div>
        {/if}
        {#if userProfile.authNotice}
          <div class="gu-msg is-notice">{userProfile.authNotice}</div>
        {/if}

        <button
          type="submit"
          class="gu-submit-btn"
          disabled={userProfile.isLoading || !acceptedLegalTerms}
        >
          {userProfile.isLoading ? 'Creando cuenta...' : 'Crear cuenta gratis'}
        </button>
      </form>

      <div class="gu-footer">
        <button type="button" class="gu-link-btn" onclick={() => switchStep('login')}>
          Ya tengo cuenta
        </button>
      </div>
    {/if}
  </div>
</div>

<style>
  .gu-backdrop {
    position: fixed;
    inset: 0;
    z-index: 95;
    background: rgba(6, 10, 18, 0.8);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .gu-card {
    position: relative;
    width: 100%;
    max-width: 420px;
    background: #141a24;
    border: 1px solid rgba(0, 229, 255, 0.32);
    border-radius: 12px;
    padding: 22px 24px 20px;
    color: #e2e8f0;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
  }

  .gu-close-btn {
    position: absolute;
    top: 14px;
    right: 14px;
    width: 30px;
    height: 30px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.2);
    background: transparent;
    color: #94a3b8;
    font-size: 0.9rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .gu-close-btn:hover {
    color: #f8fafc;
    background: rgba(148, 163, 184, 0.14);
  }

  .gu-header {
    margin-bottom: 16px;
    padding-right: 28px;
  }

  .gu-badge {
    display: inline-block;
    padding: 3px 8px;
    border-radius: 4px;
    background: rgba(0, 229, 255, 0.12);
    color: #00e5ff;
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.05em;
    margin-bottom: 8px;
  }

  .gu-title {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 800;
    color: #f8fafc;
    line-height: 1.25;
  }

  .gu-subtitle {
    margin: 6px 0 0;
    font-size: 0.78rem;
    color: #94a3b8;
    line-height: 1.4;
  }

  .gu-form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .gu-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .gu-field label {
    font-size: 0.75rem;
    font-weight: 600;
    color: #bac9cc;
  }

  .gu-field input {
    width: 100%;
    padding: 9px 11px;
    border-radius: 8px;
    border: 1px solid rgba(0, 229, 255, 0.22);
    background: #0a0e17;
    color: #f8fafc;
    font-size: 0.84rem;
    box-sizing: border-box;
  }

  .gu-field input:focus {
    border-color: var(--focus-ring-color, #00e5ff);
  }

  .gu-field input:focus-visible {
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }

  .gu-field-err {
    font-size: 0.7rem;
    color: #ffb4ab;
  }

  .gu-consent {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.72rem;
    color: #94a3b8;
    cursor: pointer;
  }

  .gu-consent a {
    color: #00e5ff;
    text-decoration: underline;
  }

  .gu-submit-btn {
    margin-top: 4px;
    width: 100%;
    padding: 10px 14px;
    border-radius: 8px;
    border: none;
    background: #fabc45;
    color: #271900;
    font-size: 0.86rem;
    font-weight: 800;
    cursor: pointer;
  }

  .gu-submit-btn:hover:not(:disabled) {
    background: #facc15;
  }

  .gu-submit-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .gu-footer {
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid rgba(148, 163, 184, 0.16);
    text-align: center;
  }

  .gu-link-btn {
    background: none;
    border: none;
    padding: 4px 8px;
    color: #00e5ff;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
  }

  .gu-link-btn:hover:not(:disabled) {
    color: #c3f5ff;
  }

  .gu-msg {
    padding: 8px 10px;
    border-radius: 7px;
    font-size: 0.74rem;
    line-height: 1.35;
  }

  .gu-msg.is-error {
    background: rgba(239, 68, 68, 0.15);
    border: 1px solid rgba(239, 68, 68, 0.35);
    color: #ffb4ab;
  }

  .gu-msg.is-notice {
    background: rgba(0, 229, 255, 0.1);
    border: 1px solid rgba(0, 229, 255, 0.3);
    color: #c3f5ff;
  }
</style>
