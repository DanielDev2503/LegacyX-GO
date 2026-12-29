<script lang="ts">
  import { gameUI } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import SettingsVideoCameraSection from './SettingsVideoCameraSection.svelte';
  import SettingsVideoPlayersSection from './SettingsVideoPlayersSection.svelte';
  import SettingsVideoHudSection from './SettingsVideoHudSection.svelte';

  function handleResetGraphics() {
    soundFX.playUIClick();
    gameUI.resetGraphicsSettings();
  }
</script>

<div class="tab-pane">
  <div class="section-header-row">
    <h3 class="section-heading">Video y Gráficos</h3>
  </div>

  <div class="settings-scroll-area video-cards-stack">
    <SettingsVideoCameraSection />
    <SettingsVideoPlayersSection />
    <SettingsVideoHudSection />
  </div>

  <div class="pane-footer">
    <button type="button" class="btn-reset" onclick={handleResetGraphics}>
      ↺ Restablecer valores gráficos por defecto
    </button>
  </div>
</div>
