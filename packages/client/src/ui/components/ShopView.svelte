<script lang="ts">
  import { onDestroy } from 'svelte';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { AVATAR_PRESETS } from '../config/avatarPresets.js';
  import {
    ALL_COSMETIC_CATALOG,
    FRAME_CATALOG,
    TAG_CATALOG,
    TURBO_CATALOG,
    MAGNUS_CATALOG,
    EXPLOSION_CATALOG,
    BALL_SHOP_CATALOG,
    getRarityMeta,
    type CosmeticCategory,
    type CosmeticItemDef
  } from '../config/cosmeticsCatalog.js';
  import { VFXRegistry, renderPreviewCanvasStep } from '../../renderer/VFXRegistry.js';
  import { drawBallDesign, type BallSkin } from '../../renderer/ballDesigns.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';
  import PlayerTagBadge from './PlayerTagBadge.svelte';

  let activeCategory = $state<CosmeticCategory>('turbo');
  let selectedItemId = $state<string>('turbo_lightning');
  let confirmingPurchaseId = $state<string | null>(null);
  let isPurchasing = $state(false);
  let feedback = $state<{ ok: boolean; msg: string } | null>(null);
  let previewCanvas = $state<HTMLCanvasElement | null>(null);

  const previewVfx = new VFXRegistry();
  let rafId = 0;

  const CATEGORIES: ReadonlyArray<{ id: CosmeticCategory; label: string }> = [
    { id: 'frame', label: 'Marcos' },
    { id: 'tag', label: 'Etiquetas' },
    { id: 'avatar_preset', label: 'Avatares' },
    { id: 'ball', label: 'Balones' },
    { id: 'turbo', label: 'Turbo' },
    { id: 'magnus', label: 'Magnus' },
    { id: 'goal_explosion', label: 'Explosiones de Gol' }
  ];

  const AVATAR_SHOP_ITEMS: CosmeticItemDef[] = AVATAR_PRESETS.map((p) => ({
    id: p.id,
    category: 'avatar_preset',
    name: p.name,
    description: 'Avatar vectorial oficial Cyber-Pitch.',
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    accentColor: p.accent
  }));

  const categoryItems = $derived.by(() => {
    if (activeCategory === 'frame') return [...FRAME_CATALOG];
    if (activeCategory === 'tag') return [...TAG_CATALOG];
    if (activeCategory === 'avatar_preset') return AVATAR_SHOP_ITEMS;
    if (activeCategory === 'ball') return [...BALL_SHOP_CATALOG];
    if (activeCategory === 'turbo') return [...TURBO_CATALOG];
    if (activeCategory === 'magnus') return [...MAGNUS_CATALOG];
    return [...EXPLOSION_CATALOG];
  });

  const selectedItem = $derived(
    categoryItems.find((i) => i.id === selectedItemId) ??
      ALL_COSMETIC_CATALOG.find((i) => i.id === selectedItemId) ??
      categoryItems[0]!
  );

  const isOwned = $derived(
    Boolean(selectedItem && (selectedItem.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(selectedItem.id)))
  );

  const isEquipped = $derived.by(() => {
    if (!selectedItem) return false;
    if (selectedItem.category === 'frame') return userProfile.equippedFrameId === selectedItem.id;
    if (selectedItem.category === 'tag') return userProfile.equippedTagId === selectedItem.id;
    if (selectedItem.category === 'avatar_preset') return userProfile.avatarPresetId === selectedItem.id && !userProfile.avatarUrl;
    if (selectedItem.category === 'turbo') return userProfile.equippedTurboId === selectedItem.id;
    if (selectedItem.category === 'magnus') return userProfile.equippedMagnusId === selectedItem.id;
    if (selectedItem.category === 'goal_explosion') return userProfile.equippedExplosionId === selectedItem.id;
    if (selectedItem.category === 'ball') return userProfile.equippedBallId === selectedItem.id.replace(/^ball_/, '');
    return false;
  });

  function selectCategory(cat: CosmeticCategory) {
    soundFX.playUIClick();
    activeCategory = cat;
    confirmingPurchaseId = null;
    feedback = null;
    const first =
      cat === 'frame'
        ? FRAME_CATALOG[0]
        : cat === 'tag'
          ? TAG_CATALOG[0]
          : cat === 'avatar_preset'
            ? AVATAR_SHOP_ITEMS[0]
            : cat === 'ball'
              ? BALL_SHOP_CATALOG.find((b) => b.unlockSource === 'shop') ?? BALL_SHOP_CATALOG[0]
              : cat === 'turbo'
                ? TURBO_CATALOG[1] ?? TURBO_CATALOG[0]
                : cat === 'magnus'
                  ? MAGNUS_CATALOG[1] ?? MAGNUS_CATALOG[0]
                  : EXPLOSION_CATALOG[1] ?? EXPLOSION_CATALOG[0];
    if (first) {
      selectedItemId = first.id;
      previewVfx.reset();
    }
  }

  function triggerPreviewEffect() {
    if (!selectedItem) return;
    soundFX.playUIClick();
    if (selectedItem.category === 'goal_explosion') {
      previewVfx.emitGoalExplosion(140, 90, selectedItem.id, 1, 1);
      soundFX.playGoalExplosion(selectedItem.id);
    } else if (selectedItem.category === 'magnus') {
      soundFX.playMagnusSwirl();
    }
  }

  async function confirmPurchase() {
    if (!selectedItem || isPurchasing) return;
    isPurchasing = true;
    feedback = null;
    try {
      const res = await userProfile.purchaseCosmetic(selectedItem.id);
      if (res.ok) {
        soundFX.playUIClick();
        confirmingPurchaseId = null;
        feedback = { ok: true, msg: `¡${selectedItem.name} desbloqueado!` };
      } else {
        feedback = { ok: false, msg: res.error || 'No se pudo completar la compra.' };
      }
    } finally {
      isPurchasing = false;
    }
  }

  async function equipSelected() {
    if (!selectedItem) return;
    soundFX.playUIClick();
    const res = await userProfile.equipCosmetic(selectedItem.id);
    if (res.ok) {
      feedback = { ok: true, msg: `Equipado: ${selectedItem.name}` };
    } else {
      feedback = { ok: false, msg: res.error || 'No se pudo equipar.' };
    }
  }

  $effect(() => {
    const item = selectedItem;
    const canvas = previewCanvas;
    if (
      !canvas ||
      !item ||
      (item.category !== 'ball' &&
        item.category !== 'turbo' &&
        item.category !== 'magnus' &&
        item.category !== 'goal_explosion')
    ) {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastT = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (item.category === 'goal_explosion') {
      previewVfx.reset();
      previewVfx.emitGoalExplosion(canvas.width / 2, canvas.height / 2, item.id, 1, 1);
    }

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastT) / 1000));
      lastT = now;
      if (item.category === 'ball') {
        ctx.fillStyle = '#070b14';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        drawBallDesign(ctx, {
          x: canvas.width / 2,
          y: canvas.height / 2,
          radius: 34,
          skin: (item.ballSkin || 'classic') as BallSkin,
          rotX: now * 0.0018,
          rotY: now * 0.0011
        });
      } else {
        renderPreviewCanvasStep(
          previewVfx,
          ctx,
          canvas.width,
          canvas.height,
          item.category as 'turbo' | 'magnus' | 'goal_explosion',
          item.id,
          now * 0.001,
          dt
        );
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    };
  });

  onDestroy(() => {
    if (rafId) cancelAnimationFrame(rafId);
  });
</script>

<section class="shop-view" aria-label="Tienda de cosméticos">
  <header class="shop-header">
    <div>
      <span class="shop-kicker">CATÁLOGO ZERO PAY-TO-WIN</span>
      <h2 class="shop-title">TIENDA LEGACY</h2>
    </div>
    <div class="shop-balance-pill">
      <span>Créditos Legacy:</span>
      <strong>◈ {userProfile.coins}</strong>
    </div>
  </header>

  <div class="shop-cats" role="tablist" aria-label="Categorías de tienda">
    {#each CATEGORIES as cat (cat.id)}
      <button
        type="button"
        role="tab"
        aria-selected={activeCategory === cat.id}
        class="shop-cat-btn"
        class:is-active={activeCategory === cat.id}
        onclick={() => selectCategory(cat.id)}
      >
        {cat.label}
      </button>
    {/each}
  </div>

  <div class="shop-split">
    <div class="shop-grid custom-scrollbar">
      {#each categoryItems as item (item.id)}
        {@const owned = item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id)}
        {@const rm = getRarityMeta(item.rarity)}
        <button
          type="button"
          class="shop-item-card"
          class:is-selected={selectedItem?.id === item.id}
          onclick={() => {
            soundFX.playUIClick();
            selectedItemId = item.id;
            confirmingPurchaseId = null;
            feedback = null;
          }}
        >
          <div class="item-top">
            <span class="rarity-dot" style:color={rm.color}>{rm.label}</span>
            {#if owned}
              <span class="owned-chip">En propiedad</span>
            {:else if item.unlockSource === 'shop'}
              <span class="price-chip">◈ {item.priceCoins}</span>
            {:else}
              <span class="unlock-chip">{item.requirementLabel || 'Por logro'}</span>
            {/if}
          </div>
          <strong class="item-name">{item.name}</strong>
          <span class="item-desc">{item.description}</span>
        </button>
      {/each}
    </div>

    {#if selectedItem}
      {@const rm = getRarityMeta(selectedItem.rarity)}
      <aside class="shop-preview-panel" aria-label="Vista previa en tiempo real">
        <div class="preview-head">
          <span class="preview-rarity" style:color={rm.color}>{rm.label.toUpperCase()}</span>
          <h3>{selectedItem.name}</h3>
          <p>{selectedItem.description}</p>
        </div>

        <div class="preview-stage">
          {#if selectedItem.category === 'frame' || selectedItem.category === 'tag' || selectedItem.category === 'avatar_preset'}
            <div class="identity-preview-card">
              <AvatarWithFrame
                avatarUrl={selectedItem.category === 'avatar_preset' ? null : userProfile.avatarUrl}
                avatarPresetId={selectedItem.category === 'avatar_preset' ? selectedItem.id : userProfile.avatarPresetId}
                fallbackText={userProfile.username || 'LX'}
                frameId={selectedItem.category === 'frame' ? selectedItem.id : userProfile.equippedFrameId}
                level={userProfile.level}
                prestige={userProfile.prestige}
                size="xl"
                showLevelBadge={true}
              />
              <strong>{userProfile.username || 'Jugador'}</strong>
              <PlayerTagBadge
                tagId={selectedItem.category === 'tag' ? selectedItem.id : userProfile.equippedTagId}
              />
            </div>
          {:else}
            <div class="canvas-preview-wrap">
              <canvas bind:this={previewCanvas} width="280" height="180" class="preview-canvas"></canvas>
              <button type="button" class="test-fx-btn" onclick={triggerPreviewEffect}>
                Probar efecto
              </button>
            </div>
          {/if}
        </div>

        {#if feedback}
          <div class="shop-feedback" class:is-ok={feedback.ok} role="status">{feedback.msg}</div>
        {/if}

        <div class="preview-actions">
          {#if isEquipped}
            <span class="equipped-badge">Equipado actualmente ✓</span>
          {:else if isOwned}
            <button type="button" class="shop-btn equip" onclick={equipSelected}>
              Equipar ahora
            </button>
          {:else if selectedItem.unlockSource === 'shop'}
            {#if confirmingPurchaseId === selectedItem.id}
              <div class="confirm-box">
                <span>¿Comprar por <strong>◈ {selectedItem.priceCoins}</strong>?</span>
                <div class="confirm-btns">
                  <button type="button" class="shop-btn cancel" onclick={() => (confirmingPurchaseId = null)}>
                    Cancelar
                  </button>
                  <button type="button" class="shop-btn buy" disabled={isPurchasing} onclick={confirmPurchase}>
                    {isPurchasing ? 'Comprando...' : 'Confirmar'}
                  </button>
                </div>
              </div>
            {:else}
              <button
                type="button"
                class="shop-btn buy"
                disabled={userProfile.isGuest || userProfile.coins < selectedItem.priceCoins}
                onclick={() => {
                  soundFX.playUIClick();
                  confirmingPurchaseId = selectedItem.id;
                }}
              >
                {userProfile.isGuest
                  ? 'Requiere cuenta verificada'
                  : userProfile.coins < selectedItem.priceCoins
                    ? `Faltan ◈ ${selectedItem.priceCoins - userProfile.coins}`
                    : `Comprar · ◈ ${selectedItem.priceCoins}`}
              </button>
            {/if}
          {:else}
            <span class="unlock-info">Desbloqueo especial: {selectedItem.requirementLabel}</span>
          {/if}
        </div>
      </aside>
    {/if}
  </div>
</section>

<style>
  .shop-view {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100%;
    min-height: 0;
  }

  .shop-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.24);
    border-radius: 12px;
    padding: 10px 14px;
  }

  .shop-kicker {
    display: block;
    font-size: 0.65rem;
    font-weight: 800;
    color: #00e5ff;
    letter-spacing: 0.08em;
  }

  .shop-title {
    margin: 2px 0 0;
    font-size: 1.05rem;
    color: #f8fafc;
  }

  .shop-balance-pill {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    padding: 6px 12px;
    border-radius: 9px;
    background: rgba(250, 204, 21, 0.14);
    border: 1px solid rgba(250, 204, 21, 0.4);
    font-size: 0.8rem;
    color: #cbd5e1;
  }

  .shop-balance-pill strong {
    color: #ffd700;
  }

  .shop-cats {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .shop-cat-btn {
    padding: 6px 11px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(10, 16, 26, 0.96);
    color: #94a3b8;
    font-size: 0.75rem;
    font-weight: 800;
    cursor: pointer;
  }

  .shop-cat-btn.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.15);
    color: #00e5ff;
  }

  .shop-split {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) 310px;
    gap: 12px;
  }

  .shop-grid {
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
    gap: 8px;
    align-content: start;
    padding-right: 4px;
  }

  .shop-item-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-radius: 10px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 5px;
    text-align: left;
    color: #f8fafc;
    cursor: pointer;
  }

  .shop-item-card.is-selected {
    border-color: #00e5ff;
    background: rgba(15, 28, 46, 0.96);
  }

  .item-top {
    display: flex;
    justify-content: space-between;
    font-size: 0.68rem;
    font-weight: 800;
  }

  .owned-chip {
    color: #4ade80;
  }

  .price-chip {
    color: #ffd700;
  }

  .unlock-chip {
    color: #94a3b8;
  }

  .item-name {
    font-size: 0.84rem;
  }

  .item-desc {
    font-size: 0.72rem;
    color: #94a3b8;
    line-height: 1.35;
  }

  .shop-preview-panel {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.3);
    border-radius: 12px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .preview-rarity {
    font-size: 0.66rem;
    font-weight: 900;
  }

  .preview-head h3 {
    margin: 2px 0 4px;
    font-size: 0.98rem;
    color: #f8fafc;
  }

  .preview-head p {
    margin: 0;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .preview-stage {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #070b14;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    padding: 10px;
  }

  .identity-preview-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    color: #f8fafc;
  }

  .canvas-preview-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
  }

  .preview-canvas {
    border-radius: 8px;
    width: 100%;
    height: auto;
  }

  .test-fx-btn {
    padding: 5px 10px;
    border-radius: 6px;
    border: 1px solid rgba(56, 189, 248, 0.45);
    background: rgba(56, 189, 248, 0.14);
    color: #7dd3fc;
    font-size: 0.72rem;
    font-weight: 800;
    cursor: pointer;
  }

  .shop-feedback {
    padding: 7px 9px;
    border-radius: 7px;
    font-size: 0.75rem;
    background: rgba(239, 68, 68, 0.16);
    color: #fca5a5;
  }

  .shop-feedback.is-ok {
    background: rgba(34, 197, 94, 0.16);
    color: #86efac;
  }

  .preview-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .shop-btn {
    padding: 9px 12px;
    border-radius: 8px;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
  }

  .shop-btn.buy {
    border: 1px solid #ffd700;
    background: rgba(250, 204, 21, 0.18);
    color: #fef08a;
  }

  .shop-btn.buy:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .shop-btn.equip {
    border: 1px solid #00e5ff;
    background: rgba(0, 229, 255, 0.18);
    color: #e0f2fe;
  }

  .shop-btn.cancel {
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: transparent;
    color: #cbd5e1;
  }

  .confirm-box {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 0.78rem;
    color: #fde047;
  }

  .confirm-btns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .equipped-badge,
  .unlock-info {
    text-align: center;
    font-size: 0.78rem;
    font-weight: 800;
    color: #4ade80;
    padding: 6px;
  }

  .unlock-info {
    color: #94a3b8;
  }

  @media (max-width: 900px) {
    .shop-split {
      grid-template-columns: 1fr;
    }
  }
</style>
