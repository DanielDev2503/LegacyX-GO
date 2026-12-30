<script lang="ts">
  import { gameUI, type TeamKitConfig } from '../../state/gameUI.svelte.js';
  import { userProfile } from '../../state/userProfile.svelte.js';
  import InfoTooltipButton from '../../components/InfoTooltipButton.svelte';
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
      <InfoTooltipButton
        ariaLabel="Info capitán"
        text="Las modificaciones de nombre, siglas y equipación solo se aplicarán en partido si eres el Capitán del equipo (primer jugador listado en tu bando)."
      />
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
