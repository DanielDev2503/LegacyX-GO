<script lang="ts">
  import { gameUI } from '../../state/gameUI.svelte.js';
  import { userProfile } from '../../state/userProfile.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';

  const { sectionLabel, description }: { sectionLabel: string; description: string } = $props();

  function goToAuthFromSettings() {
    soundFX.playUIClick();
    userProfile.gatekeeperTab = 'login';
    gameUI.closeOverlay();
    gameUI.navigateTo('GATEKEEPER');
  }
</script>

<div class="account-guest-card guest-lock-card" data-guest-locked-section={sectionLabel}>
  <div class="guest-lock-header">
    <span class="guest-lock-badge">
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
      </svg>
      Exclusivo para cuentas registradas
    </span>
  </div>
  <div class="account-guest-copy">
    <h4 class="card-title">{sectionLabel} bloqueado en Modo Invitado</h4>
    <p>
      Actualmente juegas como <code>{gameUI.nickname || 'inv_'}</code>. {description}
    </p>
  </div>
  <button type="button" class="cyber-btn cyber-btn-auth" onclick={goToAuthFromSettings}>
    <svg
      class="cyber-btn-icon"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z"></path>
      <circle cx="12" cy="10" r="2.2"></circle>
      <path d="M8.8 15.2a4.2 4.2 0 0 1 6.4 0"></path>
    </svg>
    <span>Iniciar sesión / Crear cuenta</span>
  </button>
</div>
