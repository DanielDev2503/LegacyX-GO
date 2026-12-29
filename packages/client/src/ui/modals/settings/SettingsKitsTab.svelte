<script lang="ts">
  import { gameUI, type TeamKitConfig } from '../../state/gameUI.svelte.js';
  import { userProfile } from '../../state/userProfile.svelte.js';
  import { tooltip } from '../../actions/tooltip.js';
  import KitEditor from '../../components/KitEditor.svelte';
  import GuestLockCard from './GuestLockCard.svelte';

  function handlePersonalKitsChange(nextLocal: TeamKitConfig, nextVisitor: TeamKitConfig) {
    gameUI.settings.localKit = nextLocal;
    gameUI.settings.visitorKit = nextVisitor;
    gameUI.saveSettings();
    userProfile.scheduleUserKitsCloudSave(nextLocal, nextVisitor);
  }
</script>

<div class="tab-pane">
  <div class="section-header-row">
    <h3 class="section-heading label-with-tooltip">
      Equipaciones de Equipo
      <span
        class="info-tooltip-wrapper"
        tabindex="0"
        role="button"
        aria-label="Info capitán"
        use:tooltip={'Las modificaciones de nombre, siglas y equipación solo se aplicarán en partido si eres el Capitán del equipo (primer jugador listado en tu bando).'}
      >
        <svg
          class="info-help-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="16" x2="12" y2="12"></line>
          <line x1="12" y1="8" x2="12.01" y2="8"></line>
        </svg>
      </span>
    </h3>
  </div>

  {#if !userProfile.isAuthenticated}
    <div class="settings-scroll-area">
      <GuestLockCard
        sectionLabel="Equipaciones de Equipo"
        description="Inicia sesión o crea una cuenta para personalizar el nombre, siglas, colores y patrón de tus equipaciones Local y Visitante."
      />
    </div>
  {:else}
    <div class="kits-editor-host">
      <KitEditor
        localKit={gameUI.settings.localKit}
        visitorKit={gameUI.settings.visitorKit}
        showIdentityInputs={true}
        syncStatus={userProfile.kitsCloudSyncStatus}
        syncError={userProfile.kitsCloudSyncError}
        onChange={handlePersonalKitsChange}
      />
    </div>
  {/if}
</div>
