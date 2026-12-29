<script lang="ts">
  import {
    gameUI,
    type BallSkinType,
    type ScoreboardDesignType
  } from '../../state/gameUI.svelte.js';
  import { userProfile } from '../../state/userProfile.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { drawBallDesign, type BallSkin } from '../../../renderer/ballDesigns.js';
  import { renderPitchPreviewCanvas, type PitchDesignId } from '../../../renderer/pitchDesigns.js';
  import { VFXRegistry, renderPreviewCanvasStep } from '../../../renderer/VFXRegistry.js';
  import {
    PITCH_CATALOG,
    TURBO_CATALOG,
    MAGNUS_CATALOG,
    EXPLOSION_CATALOG,
    getRarityMeta
  } from '../../config/cosmeticsCatalog.js';
  import { KIT_COLOR_PALETTE } from '../../utils/kitPatterns.js';
  import MatchScoreboard from '../../components/MatchScoreboard.svelte';
  import GuestLockCard from './GuestLockCard.svelte';

  const { onClose }: { onClose: () => void } = $props();

  const BALL_TEXTURE_OPTIONS: readonly {
    id: Exclude<BallSkinType, 'solid'>;
    label: string;
    era?: string;
  }[] = [
    { id: 'classic', label: 'Clásico' },
    { id: 'retro', label: 'Retro' },
    { id: 'neon', label: 'Neón' },
    { id: 'cyber', label: 'Cyber' },
    { id: 'gold', label: 'Oro' },
    { id: 'champions', label: 'Champions Starball', era: 'UCL' },
    { id: 'wc2006', label: 'Teamgeist', era: '2006' },
    { id: 'wc2010', label: 'Jabulani', era: '2010' },
    { id: 'wc2014', label: 'Brazuca', era: '2014' },
    { id: 'wc2018', label: 'Telstar 18', era: '2018' },
    { id: 'wc2022', label: 'Al Rihla', era: '2022' },
    { id: 'wc2026', label: 'Trionda', era: '2026' }
  ];

  const SCOREBOARD_DESIGN_OPTIONS: readonly {
    id: ScoreboardDesignType;
    label: string;
    era: string;
  }[] = [
    { id: 'original', label: 'Original LegacyX', era: 'Clásico' },
    { id: 'champions', label: 'Champions League', era: 'UCL' },
    { id: 'wc2006', label: 'Alemania 2006', era: 'WC 2006' },
    { id: 'wc2010', label: 'Sudáfrica 2010', era: 'WC 2010' },
    { id: 'wc2014', label: 'Brasil 2014', era: 'WC 2014' },
    { id: 'wc2018', label: 'Rusia 2018', era: 'WC 2018' },
    { id: 'wc2022', label: 'Catar 2022', era: 'WC 2022' },
    { id: 'wc2026', label: 'Norteamérica 2026', era: 'WC 2026' }
  ];

  function selectBallPaletteColor(hex: string) {
    soundFX.playUIClick();
    gameUI.settings.ballCustomColor = hex;
    gameUI.saveSettings();
  }

  function getPaletteColorName(hex?: string): string {
    const norm = (hex || '').toLowerCase();
    return (
      KIT_COLOR_PALETTE.find((c) => c.hex.toLowerCase() === norm)?.name || hex || 'Personalizado'
    );
  }

  function ballPreview(canvas: HTMLCanvasElement, opts: { skin: BallSkin; customColor?: string }) {
    const render = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawBallDesign(ctx, {
        x: canvas.width / 2,
        y: canvas.height / 2,
        radius: canvas.width * 0.42,
        skin: opts.skin,
        customColor: opts.customColor || gameUI.settings.ballCustomColor,
        rotX: 0.42,
        rotY: 0.3
      });
    };
    render();
    return {
      update(nextOpts: { skin: BallSkin; customColor?: string }) {
        opts = nextOpts;
        render();
      }
    };
  }

  let pitchNotice = $state<string | null>(null);

  function pitchPreview(
    canvas: HTMLCanvasElement,
    opts: { design: PitchDesignId; theme: 'dark' | 'light' }
  ) {
    const render = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderPitchPreviewCanvas(
        ctx,
        canvas.width,
        canvas.height,
        opts.design,
        0.4,
        opts.theme,
        '3v3'
      );
    };
    render();
    return {
      update(nextOpts: { design: PitchDesignId; theme: 'dark' | 'light' }) {
        opts = nextOpts;
        render();
      }
    };
  }

  async function handleSelectPitch(pitchId: string) {
    soundFX.playUIClick();
    pitchNotice = null;
    const item = PITCH_CATALOG.find((p) => p.id === pitchId);
    if (!item) return;
    const owned = item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id);
    if (!owned) {
      if (gameUI.currentScreen === 'IN_GAME') {
        pitchNotice = `Adquiere "${item.name}" en la Tienda Legacy del Lobby (◈ ${item.priceCoins}).`;
        return;
      }
      gameUI.pendingShopCategory = 'pitch';
      gameUI.activeLobbyTab = 'shop';
      onClose();
      return;
    }
    gameUI.saveSettings({ pitchDesign: item.id as PitchDesignId });
    const res = await userProfile.equipCosmetic(item.id);
    if (!res.ok) {
      pitchNotice = res.error || 'No se pudo equipar la cancha en tu perfil.';
    }
  }

  const settingsPreviewVfx = new VFXRegistry();
  let vfxNotice = $state<string | null>(null);

  function vfxPreview(
    canvas: HTMLCanvasElement,
    opts: { category: 'turbo' | 'magnus' | 'goal_explosion'; id: string }
  ) {
    const drawSnapshot = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      settingsPreviewVfx.reset();
      if (opts.category === 'goal_explosion') {
        settingsPreviewVfx.emitGoalExplosion(canvas.width / 2, canvas.height / 2, opts.id, 1, 1);
      } else if (opts.category === 'magnus') {
        settingsPreviewVfx.emitMagnus(
          canvas.width * 0.5,
          canvas.height * 0.42,
          220,
          -85,
          1,
          opts.id,
          1,
          1
        );
      } else {
        settingsPreviewVfx.emitTurbo(
          canvas.width * 0.68,
          canvas.height * 0.5,
          250,
          0,
          opts.id,
          1,
          1,
          16
        );
      }
      for (let i = 0; i < 6; i++) {
        renderPreviewCanvasStep(
          settingsPreviewVfx,
          ctx,
          canvas.width,
          canvas.height,
          opts.category,
          opts.id,
          0.35 + i * 0.04,
          0.025
        );
      }
    };
    drawSnapshot();
    return {
      update(nextOpts: { category: 'turbo' | 'magnus' | 'goal_explosion'; id: string }) {
        opts = nextOpts;
        drawSnapshot();
      }
    };
  }

  async function handleSelectVfx(category: 'turbo' | 'magnus' | 'goal_explosion', itemId: string) {
    soundFX.playUIClick();
    vfxNotice = null;
    const pool =
      category === 'turbo'
        ? TURBO_CATALOG
        : category === 'magnus'
          ? MAGNUS_CATALOG
          : EXPLOSION_CATALOG;
    const item = pool.find((x) => x.id === itemId);
    if (!item) return;
    const owned = item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id);
    if (!owned) {
      if (gameUI.currentScreen === 'IN_GAME') {
        vfxNotice = `Adquiere "${item.name}" en la Tienda Legacy del Lobby (◈ ${item.priceCoins}).`;
        return;
      }
      gameUI.pendingShopCategory = category;
      gameUI.activeLobbyTab = 'shop';
      onClose();
      return;
    }
    const res = await userProfile.equipCosmetic(item.id);
    if (!res.ok) {
      vfxNotice = res.error || 'No se pudo equipar este efecto en tu perfil.';
    }
  }
</script>

<div class="tab-pane">
  <div class="section-header-row">
    <h3 class="section-heading">Personalización visual</h3>
  </div>

  <div class="settings-scroll-area">
    {#if !userProfile.isAuthenticated}
      <GuestLockCard
        sectionLabel="Personalización visual"
        description="Inicia sesión o crea una cuenta para desbloquear balones Mundialistas (2006–2026), diseños de cancha exclusivos y estilos de marcador oficiales."
      />
    {:else}
      <div class="visual-customization-stack">
        <!-- Personalización del Balón -->
        <div class="graphics-card">
          <div class="card-header-flex">
            <h4 class="card-title">Personalización del Balón</h4>
            <div class="exclusive-mode-selector">
              <button
                type="button"
                class="mode-choice-btn"
                class:active={gameUI.settings.ballMode === 'texture'}
                onclick={() => {
                  soundFX.playUIClick();
                  gameUI.settings.ballMode = 'texture';
                  gameUI.saveSettings();
                }}
              >
                Diseño
              </button>
              <button
                type="button"
                class="mode-choice-btn"
                class:active={gameUI.settings.ballMode === 'color'}
                onclick={() => {
                  soundFX.playUIClick();
                  gameUI.settings.ballMode = 'color';
                  gameUI.saveSettings();
                }}
              >
                Color sólido
              </button>
            </div>
          </div>

          {#if gameUI.settings.ballMode === 'texture'}
            <div class="ball-cards-grid">
              {#each BALL_TEXTURE_OPTIONS as ball (ball.id)}
                <button
                  type="button"
                  class="ball-card"
                  class:selected={gameUI.settings.ballSkin === ball.id}
                  onclick={() => {
                    soundFX.playUIClick();
                    gameUI.settings.ballSkin = ball.id;
                    gameUI.saveSettings();
                  }}
                >
                  <div class="ball-circle">
                    <canvas width="84" height="84" use:ballPreview={{ skin: ball.id as BallSkin }}
                    ></canvas>
                  </div>
                  <strong class="ball-name">{ball.label}</strong>
                  {#if ball.era}
                    <span class="ball-era-badge">{ball.era}</span>
                  {/if}
                </button>
              {/each}
            </div>
          {:else}
            <div class="solid-color-picker-box">
              <div
                class="color-preview-disc"
                style="background-color: {gameUI.settings.ballCustomColor};"
              >
                <div class="ball-shine-overlay"></div>
              </div>
              <div class="ball-palette-wrap">
                <div class="palette-header-line">
                  <span>Color plano del balón</span>
                  <strong>{getPaletteColorName(gameUI.settings.ballCustomColor)}</strong>
                </div>
                <div
                  class="palette-swatch-grid compact"
                  role="listbox"
                  aria-label="Paleta de color del balón"
                >
                  {#each KIT_COLOR_PALETTE as swatch (swatch.hex)}
                    <button
                      type="button"
                      class="palette-swatch"
                      class:active={gameUI.settings.ballCustomColor?.toLowerCase() ===
                        swatch.hex.toLowerCase()}
                      style="background-color: {swatch.hex};"
                      title={swatch.name}
                      aria-label={swatch.name}
                      onclick={() => selectBallPaletteColor(swatch.hex)}
                    ></button>
                  {/each}
                </div>
              </div>
            </div>
          {/if}
        </div>

        <!-- Personalización del Marcador -->
        <div class="graphics-card">
          <div class="card-header-flex">
            <h4 class="card-title">Personalización del Marcador</h4>
            <span class="val-badge"
              >{SCOREBOARD_DESIGN_OPTIONS.find((s) => s.id === gameUI.settings.scoreboardDesign)
                ?.label || 'Original LegacyX'}</span
            >
          </div>
          <div class="scoreboard-cards-grid">
            {#each SCOREBOARD_DESIGN_OPTIONS as sb (sb.id)}
              <button
                type="button"
                class="scoreboard-design-card"
                class:selected={gameUI.settings.scoreboardDesign === sb.id}
                onclick={() => {
                  soundFX.playUIClick();
                  gameUI.saveSettings({ scoreboardDesign: sb.id });
                }}
              >
                <div class="scoreboard-live-preview">
                  <MatchScoreboard
                    design={sb.id}
                    redScore={2}
                    blueScore={1}
                    clockText="02:30"
                    redKit={gameUI.settings.localKit}
                    blueKit={gameUI.settings.visitorKit}
                    compact={true}
                  />
                </div>
                <div class="scoreboard-card-meta">
                  <strong class="ball-name">{sb.label}</strong>
                  <span class="ball-era-badge">{sb.era}</span>
                </div>
              </button>
            {/each}
          </div>
        </div>

        <!-- Personalización del Diseño de Cancha -->
        <div class="graphics-card">
          <div class="card-header-flex">
            <h4 class="card-title">Diseño de la Cancha</h4>
            <span class="val-badge">
              {PITCH_CATALOG.find((p) => p.id === gameUI.settings.pitchDesign)?.name ||
                'Cyber-Pitch Clásico'}
            </span>
          </div>
          {#if pitchNotice}
            <div class="pitch-shop-hint" role="status">{pitchNotice}</div>
          {/if}
          <div class="pitch-cards-grid">
            {#each PITCH_CATALOG as pitch (pitch.id)}
              {@const owned =
                pitch.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(pitch.id)}
              {@const rm = getRarityMeta(pitch.rarity)}
              {@const selected = gameUI.settings.pitchDesign === pitch.id}
              <button
                type="button"
                class="pitch-card"
                class:selected
                class:is-locked={!owned}
                onclick={() => handleSelectPitch(pitch.id)}
              >
                <div class="pitch-thumb">
                  <canvas
                    width="168"
                    height="100"
                    use:pitchPreview={{
                      design: pitch.id as PitchDesignId,
                      theme: gameUI.theme
                    }}
                  ></canvas>
                </div>
                <div class="pitch-meta-row">
                  <strong class="ball-name">{pitch.name}</strong>
                  {#if selected}
                    <span class="pitch-status-pill is-equipped">Equipada ✓</span>
                  {:else if owned}
                    <span class="pitch-status-pill" style:color={rm.color}>{rm.label}</span>
                  {:else}
                    <span class="pitch-status-pill is-locked">🔒 ◈ {pitch.priceCoins}</span>
                  {/if}
                </div>
              </button>
            {/each}
          </div>
        </div>

        {#if vfxNotice}
          <div class="pitch-shop-hint" role="status">{vfxNotice}</div>
        {/if}

        <!-- Estela de Turbo -->
        <div class="graphics-card">
          <div class="card-header-flex">
            <h4 class="card-title">Estela de Turbo</h4>
            <span class="val-badge">
              {TURBO_CATALOG.find((t) => t.id === userProfile.equippedTurboId)?.name ||
                'Turbo Clásico'}
            </span>
          </div>
          <div class="pitch-cards-grid">
            {#each TURBO_CATALOG as item (item.id)}
              {@const owned =
                item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id)}
              {@const rm = getRarityMeta(item.rarity)}
              {@const selected = userProfile.equippedTurboId === item.id}
              <button
                type="button"
                class="pitch-card"
                class:selected
                class:is-locked={!owned}
                onclick={() => handleSelectVfx('turbo', item.id)}
              >
                <div class="pitch-thumb">
                  <canvas
                    width="168"
                    height="100"
                    use:vfxPreview={{ category: 'turbo', id: item.id }}
                  ></canvas>
                </div>
                <div class="pitch-meta-row">
                  <strong class="ball-name">{item.name}</strong>
                  {#if selected}
                    <span class="pitch-status-pill is-equipped">Equipado ✓</span>
                  {:else if owned}
                    <span class="pitch-status-pill" style:color={rm.color}>{rm.label}</span>
                  {:else}
                    <span class="pitch-status-pill is-locked">🔒 ◈ {item.priceCoins}</span>
                  {/if}
                </div>
              </button>
            {/each}
          </div>
        </div>

        <!-- Estela de Curva / Magnus -->
        <div class="graphics-card">
          <div class="card-header-flex">
            <h4 class="card-title">Estela Curva / Magnus</h4>
            <span class="val-badge">
              {MAGNUS_CATALOG.find((m) => m.id === userProfile.equippedMagnusId)?.name ||
                'Cian Eléctrico'}
            </span>
          </div>
          <div class="pitch-cards-grid">
            {#each MAGNUS_CATALOG as item (item.id)}
              {@const owned =
                item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id)}
              {@const rm = getRarityMeta(item.rarity)}
              {@const selected = userProfile.equippedMagnusId === item.id}
              <button
                type="button"
                class="pitch-card"
                class:selected
                class:is-locked={!owned}
                onclick={() => handleSelectVfx('magnus', item.id)}
              >
                <div class="pitch-thumb">
                  <canvas
                    width="168"
                    height="100"
                    use:vfxPreview={{ category: 'magnus', id: item.id }}
                  ></canvas>
                </div>
                <div class="pitch-meta-row">
                  <strong class="ball-name">{item.name}</strong>
                  {#if selected}
                    <span class="pitch-status-pill is-equipped">Equipado ✓</span>
                  {:else if owned}
                    <span class="pitch-status-pill" style:color={rm.color}>{rm.label}</span>
                  {:else}
                    <span class="pitch-status-pill is-locked">🔒 ◈ {item.priceCoins}</span>
                  {/if}
                </div>
              </button>
            {/each}
          </div>
        </div>

        <!-- Explosión de Gol -->
        <div class="graphics-card">
          <div class="card-header-flex">
            <h4 class="card-title">Explosión de Gol</h4>
            <span class="val-badge">
              {EXPLOSION_CATALOG.find((e) => e.id === userProfile.equippedExplosionId)?.name ||
                'Onda Cyber'}
            </span>
          </div>
          <div class="pitch-cards-grid">
            {#each EXPLOSION_CATALOG as item (item.id)}
              {@const owned =
                item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id)}
              {@const rm = getRarityMeta(item.rarity)}
              {@const selected = userProfile.equippedExplosionId === item.id}
              <button
                type="button"
                class="pitch-card"
                class:selected
                class:is-locked={!owned}
                onclick={() => handleSelectVfx('goal_explosion', item.id)}
              >
                <div class="pitch-thumb">
                  <canvas
                    width="168"
                    height="100"
                    use:vfxPreview={{ category: 'goal_explosion', id: item.id }}
                  ></canvas>
                </div>
                <div class="pitch-meta-row">
                  <strong class="ball-name">{item.name}</strong>
                  {#if selected}
                    <span class="pitch-status-pill is-equipped">Equipado ✓</span>
                  {:else if owned}
                    <span class="pitch-status-pill" style:color={rm.color}>{rm.label}</span>
                  {:else}
                    <span class="pitch-status-pill is-locked">🔒 ◈ {item.priceCoins}</span>
                  {/if}
                </div>
              </button>
            {/each}
          </div>
        </div>
      </div>
    {/if}
  </div>
</div>
