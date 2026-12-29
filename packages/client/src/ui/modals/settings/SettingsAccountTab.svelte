<script lang="ts">
  import { gameUI } from '../../state/gameUI.svelte.js';
  import { userProfile, validateAccountUsername } from '../../state/userProfile.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { i18nState, interpolate } from '../../../i18n/locale.svelte.js';
  import { settingsEs } from '../../../i18n/namespaces/settings/es.js';
  import { legalEs } from '../../../i18n/namespaces/legal/es.js';
  import GuestLockCard from './GuestLockCard.svelte';

  const { onClose }: { onClose: () => void } = $props();
  const st = $derived(i18nState.settings ?? settingsEs);
  const confirmWord = $derived((i18nState.legal ?? legalEs).deleteConfirmWord);

  let newUsernameInput = $state(userProfile.username || gameUI.nickname || '');
  let isSavingName = $state(false);
  let nameChangeError = $state<string | null>(null);
  let nameChangeSuccess = $state<string | null>(null);
  let deleteConfirmText = $state('');
  let isDeletingAccount = $state(false);
  let deleteAccountError = $state<string | null>(null);

  function handleLogoutFromSettings() {
    soundFX.playUIClick();
    onClose();
    userProfile.logout();
  }

  async function handleNameChange() {
    nameChangeError = null;
    nameChangeSuccess = null;
    const clean = newUsernameInput.trim();
    if (!clean) return;
    const validation = validateAccountUsername(clean);
    if (!validation.valid) {
      nameChangeError = validation.error ?? 'Nombre inválido (3 a 15 caracteres).';
      return;
    }
    if (
      !confirm(
        `¿Estás seguro de que deseas fijar tu nombre oficial como "${clean}"? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }
    isSavingName = true;
    try {
      await userProfile.changeUsernameOnce(clean);
      soundFX.playUIClick();
      nameChangeSuccess = '¡Nombre de usuario actualizado con éxito!';
    } catch (err: unknown) {
      nameChangeError = err instanceof Error ? err.message : 'Error al cambiar nombre.';
    } finally {
      isSavingName = false;
    }
  }

  async function handleDeleteOwnAccount() {
    if (deleteConfirmText.trim().toUpperCase() !== confirmWord || isDeletingAccount) return;
    isDeletingAccount = true;
    deleteAccountError = null;
    try {
      const res = await userProfile.deleteAccount();
      if (!res.ok) {
        deleteAccountError = res.error || 'No se pudo eliminar la cuenta.';
        return;
      }
      soundFX.playUIClick();
      deleteConfirmText = '';
      gameUI.closeModal();
      gameUI.navigateTo('GATEKEEPER');
    } catch (err: unknown) {
      deleteAccountError = err instanceof Error ? err.message : 'Error al eliminar la cuenta.';
    } finally {
      isDeletingAccount = false;
    }
  }
</script>

<div class="tab-pane">
  <div class="section-header-row">
    <h3 class="section-heading">{st.accountHeading}</h3>
  </div>

  <div class="settings-scroll-area">
    {#if userProfile.isAuthenticated}
      <!-- Resumen de Cuenta Registrada -->
      <div class="account-summary-card">
        <div class="account-summary-top">
          <div class="account-identity-block">
            <h4 class="account-display-name">{userProfile.username || gameUI.nickname}</h4>
            <span class="account-email-line">{userProfile.email || 'Correo no registrado'}</span>
          </div>
          <div class="account-badges-row">
            <span class="account-badge role-badge">{userProfile.role}</span>
            <span class="account-badge verify-badge" class:verified={userProfile.isVerified}>
              {userProfile.isVerified ? 'Verificada' : 'No verificada'}
            </span>
            <span class="account-badge elo-badge">{userProfile.elo} ELO</span>
          </div>
        </div>
      </div>

      <!-- Estadísticas Personales -->
      <div class="account-stats-card">
        <div class="card-header-flex">
          <h4 class="card-title">Estadísticas competitivas personales</h4>
        </div>
        <div class="account-stats-grid">
          <div class="account-stat-box">
            <span class="stat-box-label">Partidos</span>
            <strong class="stat-box-val">{userProfile.stats.matchesPlayed}</strong>
          </div>
          <div class="account-stat-box">
            <span class="stat-box-label">Victorias</span>
            <strong class="stat-box-val stat-green">{userProfile.stats.wins}</strong>
          </div>
          <div class="account-stat-box">
            <span class="stat-box-label">Derrotas</span>
            <strong class="stat-box-val stat-red">{userProfile.stats.losses}</strong>
          </div>
          <div class="account-stat-box">
            <span class="stat-box-label">Empates</span>
            <strong class="stat-box-val">{userProfile.stats.draws}</strong>
          </div>
          <div class="account-stat-box">
            <span class="stat-box-label">Goles</span>
            <strong class="stat-box-val stat-cyan">{userProfile.stats.goals}</strong>
          </div>
          <div class="account-stat-box">
            <span class="stat-box-label">Asistencias</span>
            <strong class="stat-box-val stat-cyan">{userProfile.stats.assists}</strong>
          </div>
          <div class="account-stat-box">
            <span class="stat-box-label">Atajadas</span>
            <strong class="stat-box-val stat-green">{userProfile.stats.saves}</strong>
          </div>
          <div class="account-stat-box">
            <span class="stat-box-label">MVPs</span>
            <strong class="stat-box-val stat-gold">{userProfile.stats.mvpCount}</strong>
          </div>
        </div>
      </div>

      <!-- Cambio único de nombre de usuario (3 a 15 caracteres) -->
      <div class="username-change-card">
        <div class="card-header-flex">
          <div class="header-info-title">
            <h4 class="card-title">Cambio único de nombre de usuario</h4>
            <small class="bind-hint"
              >Permite renombrar tu perfil oficial una única vez (3 a 15 caracteres).</small
            >
          </div>
          {#if userProfile.nameChanged}
            <span class="lock-status-badge locked">
              <svg
                viewBox="0 0 24 24"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
              >
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
              </svg>
              Cambio ya utilizado
            </span>
          {:else}
            <span class="lock-status-badge available">Disponible (1 uso)</span>
          {/if}
        </div>

        {#if userProfile.nameChanged}
          <div class="name-locked-notice">
            <p>
              Tu nombre oficial está fijado como <strong>{userProfile.username}</strong> y no admite modificaciones
              adicionales.
            </p>
          </div>
        {:else}
          <div class="name-edit-form">
            <div class="name-input-group">
              <label for="new-username-input">Nuevo nombre (3 a 15 caracteres):</label>
              <div class="input-with-btn">
                <input
                  id="new-username-input"
                  type="text"
                  class="initials-input-field name-field"
                  maxlength="15"
                  bind:value={newUsernameInput}
                  placeholder="Tu nuevo apodo"
                />
                <button
                  type="button"
                  class="cyber-btn cyber-btn-rename"
                  disabled={isSavingName ||
                    !newUsernameInput.trim() ||
                    newUsernameInput.trim() === userProfile.username}
                  onclick={handleNameChange}
                >
                  <svg
                    class="cyber-btn-icon"
                    viewBox="0 0 24 24"
                    width="15"
                    height="15"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.3"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 20h9"></path>
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                  </svg>
                  <span>{isSavingName ? 'Guardando...' : 'Cambiar nombre'}</span>
                </button>
              </div>
            </div>
            {#if nameChangeError}
              <p class="error-msg">{nameChangeError}</p>
            {/if}
            {#if nameChangeSuccess}
              <p class="success-msg">{nameChangeSuccess}</p>
            {/if}
            <p class="warning-alert-text">
              ⚠️ <strong>Atención:</strong> Esta acción es irreversible. Una vez modificado, tu nombre
              no podrá volver a cambiarse.
            </p>
          </div>
        {/if}
      </div>

      <!-- Control de Sesión -->
      <div class="account-logout-card">
        <div class="logout-copy">
          <h4 class="card-title">Sesión activa</h4>
          <small class="bind-hint"
            >Cierra tu sesión actual de forma segura para cambiar de cuenta o entrar como invitado.</small
          >
        </div>
        <button
          type="button"
          class="settings-logout-btn"
          data-testid="btn-settings-logout"
          onclick={handleLogoutFromSettings}
        >
          {st.accountLogoutBtn}
        </button>
      </div>

      <!-- Zona de Riesgo: Eliminación Permanente de Cuenta (GDPR/App Store/Play Compliance) -->
      <div class="danger-delete-card">
        <div class="card-header-flex">
          <div class="header-info-title">
            <h4 class="card-title danger-title">{st.accountDeleteTitle}</h4>
            <small class="bind-hint">{st.accountDeleteHint}</small>
          </div>
        </div>

        <div class="delete-confirm-row">
          <input
            type="text"
            class="initials-input-field delete-confirm-input"
            placeholder={interpolate(st.accountDeletePlaceholder, { word: confirmWord })}
            bind:value={deleteConfirmText}
            disabled={isDeletingAccount}
          />
          <button
            type="button"
            class="danger-delete-btn"
            disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== confirmWord}
            onclick={handleDeleteOwnAccount}
          >
            {isDeletingAccount ? st.accountDeleteDeleting : st.accountDeleteBtn}
          </button>
        </div>

        {#if deleteAccountError}
          <p class="error-msg">{deleteAccountError}</p>
        {/if}
      </div>
    {:else}
      <GuestLockCard
        sectionLabel="Cuenta y Perfil Oficial"
        description="Inicia sesión o crea una cuenta para guardar tu ELO, estadísticas competitivas, repeticiones en la nube y nombre oficial único."
      />
    {/if}
  </div>
</div>
