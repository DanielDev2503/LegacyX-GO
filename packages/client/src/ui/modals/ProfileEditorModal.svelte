<script lang="ts">
  import { gameUI } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { AVATAR_PRESETS } from '../config/avatarPresets.js';
  import { FRAME_CATALOG, TAG_CATALOG, getRarityMeta } from '../config/cosmeticsCatalog.js';
  import { AVATAR_MAX_BYTES, canUploadCustomAvatar } from '../utils/progression.js';
  import { EMOJI_CATALOG } from '../utils/constants.js';
  import AvatarWithFrame from '../components/AvatarWithFrame.svelte';
  import PlayerTagBadge from '../components/PlayerTagBadge.svelte';
  import { accessibleDialog } from '../actions/accessibleDialog.js';

  type EditorTab = 'avatar' | 'frames' | 'tags' | 'pitch';
  let activeTab = $state<EditorTab>('avatar');
  let statusMsg = $state<string | null>(null);
  let errorMsg = $state<string | null>(null);
  let isBusy = $state(false);

  // Cropper state (256x256 WebP <= 150 KB)
  let loadedImage = $state<HTMLImageElement | null>(null);
  let cropZoom = $state(1.0);
  let cropOffsetX = $state(0);
  let cropOffsetY = $state(0);
  let cropCanvas = $state<HTMLCanvasElement | null>(null);
  let estimatedBytes = $state<number | null>(null);

  // On-pitch disc avatar state
  let discMode = $state<'letters' | 'emoji'>(gameUI.avatarMode || 'letters');
  let discValue = $state(gameUI.avatarValue || gameUI.nickname.slice(0, 2).toUpperCase());

  let nowTick = $state<number>(Date.now());

  const uploadGate = $derived(
    canUploadCustomAvatar({
      isGuest: userProfile.isGuest,
      isVerified: userProfile.isVerified,
      level: userProfile.level,
      prestige: userProfile.prestige,
      avatarUpdatedAt: userProfile.avatarUpdatedAt,
      nowMs: nowTick
    })
  );

  $effect(() => {
    if (uploadGate.allowed || !uploadGate.nextAllowedAtMs) return;
    const timer = setInterval(() => {
      nowTick = Date.now();
    }, 1000);
    return () => clearInterval(timer);
  });

  function drawCropPreview() {
    if (!cropCanvas || !loadedImage) return;
    const ctx = cropCanvas.getContext('2d');
    if (!ctx) return;
    const size = 256;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    const baseScale = Math.max(size / loadedImage.width, size / loadedImage.height);
    const scale = baseScale * cropZoom;
    const drawW = loadedImage.width * scale;
    const drawH = loadedImage.height * scale;
    const x = (size - drawW) / 2 + cropOffsetX * 80;
    const y = (size - drawH) / 2 + cropOffsetY * 80;
    ctx.drawImage(loadedImage, x, y, drawW, drawH);
    ctx.restore();
  }

  $effect(() => {
    void loadedImage;
    void cropZoom;
    void cropOffsetX;
    void cropOffsetY;
    void cropCanvas;
    drawCropPreview();
  });

  function handleFileSelected(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    errorMsg = null;
    statusMsg = null;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        loadedImage = img;
        cropZoom = 1.0;
        cropOffsetX = 0;
        cropOffsetY = 0;
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  async function encodeCroppedWebP(): Promise<Blob | null> {
    if (!cropCanvas) return null;
    drawCropPreview();
    for (const quality of [0.88, 0.78, 0.68, 0.56, 0.44]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        cropCanvas!.toBlob((b) => resolve(b), 'image/webp', quality)
      );
      if (blob && blob.size <= AVATAR_MAX_BYTES) {
        estimatedBytes = blob.size;
        return blob;
      }
    }
    return null;
  }

  async function handleUploadPfp() {
    if (!uploadGate.allowed || !loadedImage) return;
    soundFX.playUIClick();
    isBusy = true;
    errorMsg = null;
    statusMsg = null;
    try {
      const blob = await encodeCroppedWebP();
      if (!blob) {
        errorMsg = 'No se pudo comprimir la imagen por debajo de 150 KB en formato WebP.';
        return;
      }
      const res = await userProfile.uploadCustomAvatar(blob);
      if (!res.ok) {
        errorMsg = res.error || 'Error subiendo avatar.';
      } else {
        loadedImage = null;
        statusMsg = 'Foto de perfil actualizada correctamente.';
      }
    } finally {
      isBusy = false;
    }
  }

  async function handleEquip(id: string) {
    soundFX.playUIClick();
    errorMsg = null;
    statusMsg = null;
    isBusy = true;
    try {
      const res = await userProfile.equipCosmetic(id);
      if (!res.ok) {
        errorMsg = res.error || 'No se pudo equipar.';
      } else {
        statusMsg = 'Equipamiento actualizado.';
      }
    } finally {
      isBusy = false;
    }
  }

  function savePitchDisc() {
    soundFX.playUIClick();
    const cleaned = discValue.trim() || gameUI.nickname.slice(0, 2).toUpperCase();
    gameUI.saveProfile(gameUI.nickname, cleaned, discMode);
    statusMsg = 'Avatar en cancha guardado.';
  }

  function close() {
    soundFX.playUIClick();
    gameUI.closeProfileEditor();
  }
</script>

<div
  class="profile-editor-backdrop"
  role="presentation"
  onclick={(e) => {
    if (e.target === e.currentTarget) close();
  }}
>
  <div
    class="profile-editor-modal"
    role="dialog"
    aria-modal="true"
    aria-label="Personalizar perfil"
    use:accessibleDialog={{ modal: true, onClose: close }}
  >
    <header class="pe-header">
      <div class="pe-identity">
        <AvatarWithFrame
          avatarUrl={userProfile.isGuest ? null : userProfile.avatarUrl}
          avatarPresetId={userProfile.avatarPresetId}
          fallbackText={gameUI.nickname.slice(0, 2)}
          frameId={userProfile.isGuest ? 'frame_default' : userProfile.equippedFrameId}
          level={userProfile.isGuest ? 1 : userProfile.level}
          prestige={userProfile.isGuest ? 0 : userProfile.prestige}
          size="md"
          showLevelBadge={true}
        />
        <div class="pe-id-meta">
          <div class="pe-name-line">
            <h3>{gameUI.nickname || userProfile.username || 'Jugador'}</h3>
            {#if !userProfile.isGuest}
              <PlayerTagBadge tagId={userProfile.equippedTagId} />
            {/if}
          </div>
          <p class="pe-sub">
            {#if userProfile.isGuest}
              Cuenta Invitada · Solo avatares predeterminados y disco en cancha
            {:else}
              Nivel {userProfile.level} ({userProfile.levelProgress.xpInLevel}/{userProfile
                .levelProgress.xpForNextLevel} XP) · {userProfile.coins} Créditos Legacy
            {/if}
          </p>
        </div>
      </div>
      <button type="button" class="close-btn" aria-label="Cerrar editor de perfil" onclick={close}
        >✕</button
      >
    </header>

    <div class="pe-tabs" role="tablist" aria-label="Secciones de perfil">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'avatar'}
        class="pe-tab"
        class:is-active={activeTab === 'avatar'}
        onclick={() => (activeTab = 'avatar')}>Foto y Avatar</button
      >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'frames'}
        class="pe-tab"
        class:is-active={activeTab === 'frames'}
        onclick={() => (activeTab = 'frames')}>Marcos</button
      >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'tags'}
        class="pe-tab"
        class:is-active={activeTab === 'tags'}
        onclick={() => (activeTab = 'tags')}>Etiquetas</button
      >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'pitch'}
        class="pe-tab"
        class:is-active={activeTab === 'pitch'}
        onclick={() => (activeTab = 'pitch')}>Disco en Cancha</button
      >
    </div>

    {#if errorMsg}
      <div class="pe-alert is-error" role="alert">{errorMsg}</div>
    {:else if statusMsg}
      <div class="pe-alert is-ok" role="status">{statusMsg}</div>
    {/if}

    <div class="pe-body custom-scrollbar">
      {#if activeTab === 'avatar'}
        <section class="pe-section">
          <div class="section-head">
            <h4>Foto Personalizada (PNG, JPG o WebP · se ajusta automático)</h4>
            {#if !uploadGate.allowed}
              <span class="gate-pill" title={uploadGate.reason}>{uploadGate.reason}</span>
            {/if}
          </div>
          <div class="cropper-row">
            <label class="upload-btn" class:is-disabled={!uploadGate.allowed}>
              <input
                type="file"
                class="sr-only"
                accept="image/png,image/jpeg,image/webp"
                disabled={!uploadGate.allowed || isBusy}
                onchange={handleFileSelected}
              />
              <span>Elegir imagen</span>
            </label>
            {#if userProfile.isGuest}
              <button
                type="button"
                class="primary-btn"
                onclick={() => {
                  soundFX.playUIClick();
                  gameUI.closeModal();
                  gameUI.navigateTo('GATEKEEPER');
                }}
              >
                Iniciar sesión / Crear cuenta
              </button>
            {/if}
            {#if loadedImage}
              <canvas bind:this={cropCanvas} width="256" height="256" class="crop-preview"></canvas>
              <div class="crop-controls">
                <label
                  >Zoom <input
                    type="range"
                    min="1"
                    max="2.5"
                    step="0.05"
                    bind:value={cropZoom}
                  /></label
                >
                <label
                  >Horizontal <input
                    type="range"
                    min="-1"
                    max="1"
                    step="0.05"
                    bind:value={cropOffsetX}
                  /></label
                >
                <label
                  >Vertical <input
                    type="range"
                    min="-1"
                    max="1"
                    step="0.05"
                    bind:value={cropOffsetY}
                  /></label
                >
                <button
                  type="button"
                  class="primary-btn"
                  disabled={isBusy}
                  onclick={handleUploadPfp}
                >
                  {isBusy ? 'Subiendo...' : 'Recortar y Guardar WebP'}
                </button>
                {#if estimatedBytes !== null}
                  <span class="size-hint">Último peso: {Math.round(estimatedBytes / 1024)} KB</span>
                {/if}
              </div>
            {/if}
          </div>
        </section>

        <section class="pe-section">
          <h4>Galería Predeterminada Cyber-Pitch (Gratis)</h4>
          <div class="presets-grid">
            {#each AVATAR_PRESETS as preset (preset.id)}
              {@const isEquipped =
                !userProfile.avatarUrl && userProfile.avatarPresetId === preset.id}
              <button
                type="button"
                class="preset-card"
                class:is-equipped={isEquipped}
                disabled={isBusy}
                onclick={() => handleEquip(preset.id)}
              >
                <AvatarWithFrame avatarPresetId={preset.id} frameId="frame_default" size="md" />
                <span class="preset-name">{preset.name}</span>
              </button>
            {/each}
          </div>
        </section>
      {:else if activeTab === 'frames'}
        <div class="cosmetics-grid">
          {#each FRAME_CATALOG as frame (frame.id)}
            {@const unlocked = userProfile.isGuest
              ? frame.unlockSource === 'free'
              : userProfile.unlockedCosmeticSet.has(frame.id)}
            {@const equipped =
              (userProfile.isGuest ? 'frame_default' : userProfile.equippedFrameId) === frame.id}
            {@const rarity = getRarityMeta(frame.rarity)}
            <div class="cosmetic-card" class:is-locked={!unlocked} class:is-equipped={equipped}>
              <AvatarWithFrame
                avatarPresetId={userProfile.avatarPresetId}
                frameId={frame.id}
                size="md"
              />
              <div class="cosmetic-info">
                <div class="cosmetic-title-row">
                  <strong>{frame.name}</strong>
                  <span class="rarity-chip" style:color={rarity.color}>{rarity.label}</span>
                </div>
                <p>{frame.description}</p>
                <div class="cosmetic-actions">
                  {#if equipped}
                    <span class="equipped-pill">Equipado</span>
                  {:else if unlocked}
                    <button
                      type="button"
                      class="equip-btn"
                      disabled={isBusy}
                      onclick={() => handleEquip(frame.id)}>Equipar</button
                    >
                  {:else}
                    <span class="req-pill">🔒 {frame.requirementLabel || 'Bloqueado'}</span>
                  {/if}
                </div>
              </div>
            </div>
          {/each}
        </div>
      {:else if activeTab === 'tags'}
        <div class="tags-header-actions">
          <button
            type="button"
            class="equip-btn"
            disabled={isBusy || userProfile.isGuest || userProfile.equippedTagId === null}
            onclick={() => handleEquip('tag_none')}
          >
            Quitar etiqueta
          </button>
        </div>
        <div class="cosmetics-grid">
          {#each TAG_CATALOG as tag (tag.id)}
            {@const unlocked = userProfile.isGuest
              ? false
              : userProfile.unlockedCosmeticSet.has(tag.id)}
            {@const equipped = !userProfile.isGuest && userProfile.equippedTagId === tag.id}
            <div class="cosmetic-card" class:is-locked={!unlocked} class:is-equipped={equipped}>
              <div class="cosmetic-info">
                <div class="cosmetic-title-row">
                  <PlayerTagBadge tagId={tag.id} />
                </div>
                <p>{tag.description}</p>
                <div class="cosmetic-actions">
                  {#if equipped}
                    <span class="equipped-pill">Equipada</span>
                  {:else if unlocked}
                    <button
                      type="button"
                      class="equip-btn"
                      disabled={isBusy}
                      onclick={() => handleEquip(tag.id)}>Equipar</button
                    >
                  {:else}
                    <span class="req-pill"
                      >🔒 {userProfile.isGuest
                        ? 'Cuenta verificada'
                        : tag.requirementLabel || 'Bloqueada'}</span
                    >
                  {/if}
                </div>
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <section class="pe-section">
          <p class="pitch-note">
            La foto de perfil se muestra en el Lobby, Rankings, Chat y Tarjeta de Jugador. En la
            cancha a 60–240 FPS tu disco mantiene una insignia ligera de 2 caracteres o emoji.
          </p>
          <div class="disc-mode-row">
            <button
              type="button"
              class="pe-tab"
              class:is-active={discMode === 'letters'}
              onclick={() => (discMode = 'letters')}>2 Letras / Número</button
            >
            <button
              type="button"
              class="pe-tab"
              class:is-active={discMode === 'emoji'}
              onclick={() => (discMode = 'emoji')}>Emoji</button
            >
          </div>
          {#if discMode === 'letters'}
            <div class="disc-input-row">
              <input
                type="text"
                maxlength="2"
                bind:value={discValue}
                placeholder="LX"
                class="disc-text-input"
              />
              <button type="button" class="primary-btn" onclick={savePitchDisc}
                >Guardar en cancha</button
              >
            </div>
          {:else}
            <div class="emoji-grid">
              {#each EMOJI_CATALOG as emoji}
                <button
                  type="button"
                  class="emoji-btn"
                  class:is-active={discValue === emoji}
                  onclick={() => {
                    discValue = emoji;
                    savePitchDisc();
                  }}
                >
                  {emoji}
                </button>
              {/each}
            </div>
          {/if}
        </section>
      {/if}
    </div>
  </div>
</div>

<style>
  .profile-editor-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1400;
    background: rgba(5, 8, 14, 0.86);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    pointer-events: auto;
  }
  .profile-editor-modal {
    width: min(760px, 100%);
    max-height: min(90dvh, 720px);
    background: rgba(10, 16, 26, 0.98);
    border: 1px solid rgba(0, 229, 255, 0.45);
    border-radius: 12px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.75);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: #dde2f1;
    font-family: 'Chivo', system-ui, sans-serif;
  }
  .pe-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 9px 14px;
    background: #080e18;
    border-bottom: 1px solid rgba(0, 229, 255, 0.2);
    flex-shrink: 0;
  }
  .pe-identity {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .pe-name-line {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .pe-name-line h3 {
    margin: 0;
    font-family: 'Space Grotesk', sans-serif;
    font-size: 0.96rem;
    color: #ffffff;
  }
  .pe-sub {
    margin: 2px 0 0;
    font-size: 0.72rem;
    color: #94a3b8;
  }
  .close-btn {
    width: 30px;
    height: 30px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: #161c26;
    color: #e2e8f0;
    cursor: pointer;
  }
  .pe-tabs {
    display: flex;
    gap: 6px;
    padding: 7px 14px;
    background: #0e141e;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    flex-wrap: wrap;
    flex-shrink: 0;
  }
  .pe-tab {
    padding: 5px 10px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: #161c26;
    color: #bac9cc;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
  }
  .pe-tab.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
  }
  .pe-alert {
    margin: 6px 14px 0;
    padding: 6px 10px;
    border-radius: 6px;
    font-size: 0.74rem;
    flex-shrink: 0;
  }
  .pe-alert.is-error {
    background: rgba(255, 71, 87, 0.14);
    border: 1px solid rgba(255, 71, 87, 0.5);
    color: #ffb4ab;
  }
  .pe-alert.is-ok {
    background: rgba(46, 204, 113, 0.14);
    border: 1px solid rgba(46, 204, 113, 0.5);
    color: #86efac;
  }
  .pe-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 10px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .pe-section h4 {
    margin: 0 0 7px;
    font-size: 0.78rem;
    color: #c3f5ff;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }
  .gate-pill {
    font-size: 0.72rem;
    padding: 3px 8px;
    border-radius: 4px;
    background: rgba(255, 215, 0, 0.12);
    border: 1px solid rgba(255, 215, 0, 0.35);
    color: #fde68a;
  }
  .cropper-row {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    flex-wrap: wrap;
  }

  .upload-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    padding: 8px 14px;
    border-radius: 6px;
    border: 1px solid #00e5ff;
    background: rgba(0, 229, 255, 0.12);
    color: #00e5ff;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
  }

  .upload-btn:focus-within {
    outline: 2px solid #00e5ff;
    outline-offset: 2px;
  }

  .upload-btn.is-disabled {
    opacity: 0.45;
    cursor: not-allowed;
    border-color: #475569;
    color: #94a3b8;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .crop-preview {
    width: 112px;
    height: 112px;
    border-radius: 999px;
    border: 2px solid #00e5ff;
    background: #080e18;
  }

  .crop-controls {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 210px;
    font-size: 0.75rem;
  }

  .crop-controls label {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }

  .presets-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
    gap: 10px;
  }

  .preset-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 10px 8px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: #161c26;
    color: #e2e8f0;
    cursor: pointer;
  }

  .preset-card.is-equipped {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.12);
  }

  .preset-name {
    font-size: 0.72rem;
    text-align: center;
  }

  .cosmetics-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 10px;
  }

  .cosmetic-card {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: #161c26;
  }

  .cosmetic-card.is-locked {
    opacity: 0.72;
  }

  .cosmetic-card.is-equipped {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.08);
  }

  .cosmetic-info {
    flex: 1;
    min-width: 0;
  }

  .cosmetic-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 0.82rem;
  }

  .cosmetic-info p {
    margin: 4px 0 8px;
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .rarity-chip {
    font-size: 0.68rem;
    font-weight: 700;
    text-transform: uppercase;
  }

  .primary-btn,
  .equip-btn {
    padding: 5px 10px;
    border-radius: 5px;
    border: 1px solid #00e5ff;
    background: rgba(0, 229, 255, 0.15);
    color: #00e5ff;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
  }

  .equipped-pill {
    font-size: 0.72rem;
    font-weight: 700;
    color: #2ecc71;
  }

  .req-pill {
    font-size: 0.7rem;
    color: #94a3b8;
  }

  .tags-header-actions {
    display: flex;
    justify-content: flex-end;
  }

  .pitch-note {
    margin: 0 0 12px;
    font-size: 0.8rem;
    color: #bac9cc;
  }

  .disc-mode-row {
    display: flex;
    gap: 8px;
    margin-bottom: 12px;
  }

  .disc-input-row {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .disc-text-input {
    width: 84px;
    padding: 8px;
    border-radius: 6px;
    border: 1px solid rgba(0, 229, 255, 0.4);
    background: #080e18;
    color: #ffffff;
    text-align: center;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    text-transform: uppercase;
  }

  .emoji-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .emoji-btn {
    width: 38px;
    height: 38px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: #161c26;
    font-size: 1.1rem;
    cursor: pointer;
  }

  .emoji-btn.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.16);
  }

  .size-hint {
    font-size: 0.7rem;
    color: #94a3b8;
  }

  @media (max-width: 960px) and (max-height: 540px), (max-width: 760px) {
    .profile-editor-backdrop {
      padding: 6px;
    }
    .profile-editor-modal {
      max-height: 96dvh;
    }
    .pe-header {
      padding: 6px 10px;
    }
    .pe-tabs {
      padding: 5px 10px;
      gap: 4px;
    }
    .pe-tab {
      padding: 4px 8px;
      font-size: 0.7rem;
    }
    .pe-body {
      padding: 8px 10px;
      gap: 8px;
    }
    .pe-sub {
      font-size: 0.66rem;
    }
  }
</style>
