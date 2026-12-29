<script lang="ts">
  import { onDestroy } from 'svelte';
  import { userProfile } from '../state/userProfile.svelte.js';
  import {
    ALL_COSMETIC_CATALOG,
    AVATAR_PRESET_CATALOG,
    FRAME_CATALOG,
    TAG_CATALOG,
    TURBO_CATALOG,
    MAGNUS_CATALOG,
    EXPLOSION_CATALOG,
    BALL_SHOP_CATALOG,
    PITCH_CATALOG,
    getRarityMeta,
    type CosmeticCategory,
    type CosmeticItemDef
  } from '../config/cosmeticsCatalog.js';
  import { gameUI } from '../state/gameUI.svelte.js';
  import {
    VFXRegistry,
    renderPreviewCanvasStep,
    renderStaticCosmeticThumbnail
  } from '../../renderer/VFXRegistry.js';
  import { drawBallDesign, type BallSkin } from '../../renderer/ballDesigns.js';
  import { renderPitchPreviewCanvas, type PitchDesignId } from '../../renderer/pitchDesigns.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';
  import PlayerTagBadge from './PlayerTagBadge.svelte';
  import LobbyIcons, { type LobbyIconName } from './LobbyIcons.svelte';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { bootstrapGameplayI18n } from '../../i18n/gameplayBootstrap.js';
  bootstrapGameplayI18n();
  interface Props {
    onGoCreateAccount?: () => void;
  }
  const { onGoCreateAccount }: Props = $props();
  let activeCategory = $state<CosmeticCategory>('turbo');
  let selectedItemId = $state<string>('turbo_lightning');
  let hoveredItemId = $state<string | null>(null);
  let confirmingItem = $state<CosmeticItemDef | null>(null);
  let isPurchasing = $state(false);
  let feedback = $state<{ ok: boolean; msg: string } | null>(null);
  let previewPitchSize = $state<'3v3' | '1v1' | '7v7' | '11v11'>('3v3');
  $effect(() => {
    const pending = gameUI.pendingShopCategory as CosmeticCategory | null;
    if (pending && CATEGORIES.some((c) => c.id === pending)) {
      gameUI.pendingShopCategory = null;
      selectCategory(pending);
    }
  });
  const previewVfx = new VFXRegistry();
  const cardCanvases = new Map<string, HTMLCanvasElement>();
  let rafId = 0;
  let lastAnimatedCanvasId: string | null = null;
  const CATEGORIES = $derived<
    ReadonlyArray<{ id: CosmeticCategory; label: string; icon: LobbyIconName }>
  >([
    { id: 'frame', label: i18nState.cosmetics.categories.frame || 'Marcos', icon: 'cat_frame' },
    { id: 'tag', label: i18nState.cosmetics.categories.tag || 'Etiquetas', icon: 'cat_tag' },
    {
      id: 'avatar_preset',
      label: i18nState.cosmetics.categories.avatar_preset || 'Avatares',
      icon: 'cat_avatar'
    },
    { id: 'ball', label: i18nState.cosmetics.categories.ball || 'Balones', icon: 'cat_ball' },
    { id: 'turbo', label: i18nState.cosmetics.categories.turbo || 'Turbo', icon: 'cat_turbo' },
    { id: 'magnus', label: i18nState.cosmetics.categories.magnus || 'Magnus', icon: 'cat_magnus' },
    {
      id: 'goal_explosion',
      label: i18nState.cosmetics.categories.explosion || 'Explosiones',
      icon: 'cat_explosion'
    },
    { id: 'pitch', label: i18nState.cosmetics.categories.pitch || 'Canchas', icon: 'cat_pitch' }
  ]);
  const PITCH_SIZES: readonly ('1v1' | '3v3' | '7v7' | '11v11')[] = ['1v1', '3v3', '7v7', '11v11'];
  const categoryItems = $derived.by(() => {
    if (activeCategory === 'frame') return [...FRAME_CATALOG];
    if (activeCategory === 'tag') return [...TAG_CATALOG];
    if (activeCategory === 'avatar_preset') return [...AVATAR_PRESET_CATALOG];
    if (activeCategory === 'ball') return [...BALL_SHOP_CATALOG];
    if (activeCategory === 'turbo') return [...TURBO_CATALOG];
    if (activeCategory === 'magnus') return [...MAGNUS_CATALOG];
    if (activeCategory === 'pitch') return [...PITCH_CATALOG];
    return [...EXPLOSION_CATALOG];
  });
  const activeAnimatedItemId = $derived(hoveredItemId || selectedItemId);
  function isCanvasCategory(cat: CosmeticCategory): boolean {
    return (
      cat === 'ball' ||
      cat === 'turbo' ||
      cat === 'magnus' ||
      cat === 'goal_explosion' ||
      cat === 'pitch'
    );
  }
  function isItemOwned(item: CosmeticItemDef): boolean {
    return item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id);
  }
  function isItemEquipped(item: CosmeticItemDef): boolean {
    if (item.category === 'frame') return userProfile.equippedFrameId === item.id;
    if (item.category === 'tag') return userProfile.equippedTagId === item.id;
    if (item.category === 'avatar_preset') {
      return userProfile.avatarPresetId === item.id && !userProfile.avatarUrl;
    }
    if (item.category === 'turbo') return userProfile.equippedTurboId === item.id;
    if (item.category === 'magnus') return userProfile.equippedMagnusId === item.id;
    if (item.category === 'goal_explosion') return userProfile.equippedExplosionId === item.id;
    if (item.category === 'ball')
      return userProfile.equippedBallId === item.id.replace(/^ball_/, '');
    if (item.category === 'pitch') {
      return userProfile.equippedPitchId === item.id || gameUI.settings.pitchDesign === item.id;
    }
    return false;
  }
  function drawStaticCardThumbnail(canvas: HTMLCanvasElement, item: CosmeticItemDef): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (item.category === 'ball') {
      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawBallDesign(ctx, {
        x: canvas.width / 2,
        y: canvas.height / 2,
        radius: 26,
        skin: (item.ballSkin || 'classic') as BallSkin,
        rotX: 0.42,
        rotY: 0.25
      });
    } else if (item.category === 'pitch') {
      renderPitchPreviewCanvas(
        ctx,
        canvas.width,
        canvas.height,
        item.id as PitchDesignId,
        0,
        gameUI.theme,
        previewPitchSize
      );
    } else if (
      item.category === 'turbo' ||
      item.category === 'magnus' ||
      item.category === 'goal_explosion'
    ) {
      renderStaticCosmeticThumbnail(ctx, canvas.width, canvas.height, item.category, item.id);
    }
  }
  function registerCardCanvas(
    node: HTMLCanvasElement,
    params: {
      item: CosmeticItemDef;
      pitchSize: '1v1' | '3v3' | '7v7' | '11v11';
      theme: 'dark' | 'light';
    }
  ) {
    let current = params.item;
    cardCanvases.set(current.id, node);
    drawStaticCardThumbnail(node, current);
    return {
      update(next: {
        item: CosmeticItemDef;
        pitchSize: '1v1' | '3v3' | '7v7' | '11v11';
        theme: 'dark' | 'light';
      }) {
        if (next.item.id !== current.id) {
          cardCanvases.delete(current.id);
          current = next.item;
          cardCanvases.set(current.id, node);
        }
        drawStaticCardThumbnail(node, current);
      },
      destroy() {
        cardCanvases.delete(current.id);
      }
    };
  }
  function selectCategory(cat: CosmeticCategory) {
    soundFX.playUIClick();
    activeCategory = cat;
    hoveredItemId = null;
    confirmingItem = null;
    feedback = null;
    const first =
      cat === 'frame'
        ? FRAME_CATALOG[0]
        : cat === 'tag'
          ? TAG_CATALOG[0]
          : cat === 'avatar_preset'
            ? AVATAR_PRESET_CATALOG[0]
            : cat === 'ball'
              ? (BALL_SHOP_CATALOG.find((b) => b.unlockSource === 'shop') ?? BALL_SHOP_CATALOG[0])
              : cat === 'turbo'
                ? (TURBO_CATALOG[1] ?? TURBO_CATALOG[0])
                : cat === 'magnus'
                  ? (MAGNUS_CATALOG[1] ?? MAGNUS_CATALOG[0])
                  : cat === 'pitch'
                    ? (PITCH_CATALOG[1] ?? PITCH_CATALOG[0])
                    : (EXPLOSION_CATALOG[1] ?? EXPLOSION_CATALOG[0]);
    selectedItemId = first?.id ?? '';
  }
  async function confirmPurchase() {
    const item = confirmingItem;
    if (!item || isPurchasing) return;
    isPurchasing = true;
    feedback = null;
    try {
      const res = await userProfile.purchaseCosmetic(item.id);
      if (res.ok) {
        soundFX.playUIClick();
        selectedItemId = item.id;
        confirmingItem = null;
        feedback = { ok: true, msg: `¡${item.name} desbloqueado!` };
      } else {
        feedback = { ok: false, msg: res.error || 'No se pudo completar la compra.' };
      }
    } finally {
      isPurchasing = false;
    }
  }
  async function equipItem(item: CosmeticItemDef) {
    soundFX.playUIClick();
    selectedItemId = item.id;
    const res = await userProfile.equipCosmetic(item.id);
    if (res.ok) {
      feedback = { ok: true, msg: `Equipado: ${item.name}` };
    } else {
      feedback = { ok: false, msg: res.error || 'No se pudo equipar.' };
    }
  }
  // Única animación activa: SOLO la tarjeta en hover o seleccionada
  $effect(() => {
    const targetId = activeAnimatedItemId;
    const pitchSz = previewPitchSize;
    const theme = gameUI.theme;
    const item =
      categoryItems.find((i) => i.id === targetId) ??
      ALL_COSMETIC_CATALOG.find((i) => i.id === targetId) ??
      null;

    if (lastAnimatedCanvasId && lastAnimatedCanvasId !== targetId) {
      const prevCanvas = cardCanvases.get(lastAnimatedCanvasId);
      const prevItem =
        categoryItems.find((i) => i.id === lastAnimatedCanvasId) ??
        ALL_COSMETIC_CATALOG.find((i) => i.id === lastAnimatedCanvasId);
      if (prevCanvas && prevItem) {
        drawStaticCardThumbnail(prevCanvas, prevItem);
      }
    }
    lastAnimatedCanvasId = targetId || null;

    if (!item || !isCanvasCategory(item.category)) {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      return;
    }

    const canvas = cardCanvases.get(item.id);
    if (!canvas) {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastT = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let lastExplosionAt = lastT;
    previewVfx.reset();
    if (item.category === 'goal_explosion') {
      previewVfx.emitGoalExplosion(canvas.width / 2, canvas.height / 2, item.id, 1, 1);
    }

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastT) / 1000));
      lastT = now;
      if (item.category === 'goal_explosion' && now - lastExplosionAt > 2100) {
        lastExplosionAt = now;
        previewVfx.emitGoalExplosion(canvas.width / 2, canvas.height / 2, item.id, 1, 1);
      }
      if (item.category === 'ball') {
        ctx.fillStyle = '#070b14';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        drawBallDesign(ctx, {
          x: canvas.width / 2,
          y: canvas.height / 2,
          radius: 26,
          skin: (item.ballSkin || 'classic') as BallSkin,
          rotX: now * 0.0019,
          rotY: now * 0.0012
        });
      } else if (item.category === 'pitch') {
        renderPitchPreviewCanvas(
          ctx,
          canvas.width,
          canvas.height,
          item.id as PitchDesignId,
          now * 0.001,
          theme,
          pitchSz
        );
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
    <div class="shop-head-left">
      <span class="shop-kicker">CATÁLOGO ZERO PAY-TO-WIN</span>
      <h2 class="shop-title">TIENDA LEGACY</h2>
    </div>
    {#if activeCategory === 'pitch'}
      <div class="shop-right-meta">
        <div class="pitch-size-pills" role="group" aria-label="Tamaño de vista previa de cancha">
          {#each PITCH_SIZES as sz (sz)}
            <button
              type="button"
              class="pitch-sz-btn"
              class:is-active={previewPitchSize === sz}
              onclick={() => {
                soundFX.playUIClick();
                previewPitchSize = sz;
              }}>{sz.toUpperCase()}</button
            >
          {/each}
        </div>
      </div>
    {/if}
  </header>

  {#if feedback}
    <div class="shop-feedback" class:is-ok={feedback.ok} role="status">{feedback.msg}</div>
  {/if}

  <div class="shop-body">
    <div
      class="shop-sidebar custom-scrollbar"
      role="tablist"
      aria-label="Categorías de tienda"
      aria-orientation="vertical"
    >
      {#each CATEGORIES as cat (cat.id)}
        <button
          type="button"
          role="tab"
          aria-selected={activeCategory === cat.id}
          class="shop-cat-btn"
          class:is-active={activeCategory === cat.id}
          onclick={() => selectCategory(cat.id)}
        >
          <LobbyIcons name={cat.icon} size={16} active={activeCategory === cat.id} />
          <span>{cat.label}</span>
        </button>
      {/each}
    </div>

    <div class="shop-card-grid custom-scrollbar">
      {#each categoryItems as item (item.id)}
        {@const owned = isItemOwned(item)}
        {@const equipped = isItemEquipped(item)}
        {@const rm = getRarityMeta(item.rarity)}
        {@const isSelected = selectedItemId === item.id}
        {@const isActivePreview = isSelected || hoveredItemId === item.id}
        <div
          class="shop-inline-card"
          class:is-selected={isSelected}
          class:is-equipped={equipped}
          style:--item-accent={item.accentColor}
          role="button"
          tabindex="0"
          onmouseenter={() => {
            hoveredItemId = item.id;
          }}
          onmouseleave={() => {
            if (hoveredItemId === item.id) hoveredItemId = null;
          }}
          onclick={() => {
            soundFX.playUIClick();
            selectedItemId = item.id;
          }}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              soundFX.playUIClick();
              selectedItemId = item.id;
            }
          }}
        >
          <div class="card-head">
            <span class="rarity-dot" style:color={rm.color}>{rm.label.toUpperCase()}</span>
            {#if equipped}
              <span class="state-chip is-eq">{i18nState.lobby.shopEquippedBadge} ✓</span>
            {:else if owned}
              <span class="state-chip is-owned">{i18nState.lobby.shopOwnedBadge}</span>
            {:else if item.unlockSource === 'shop'}
              <span class="state-chip is-price">◈ {i18nState.formatNumber(item.priceCoins)}</span>
            {:else}
              <span class="state-chip is-lock"
                >{item.requirementLabel || i18nState.lobby.shopLockedBadge}</span
              >
            {/if}
          </div>

          <div class="card-preview-stage">
            {#if item.category === 'frame' || item.category === 'tag' || item.category === 'avatar_preset'}
              <div class="card-identity-stage">
                <AvatarWithFrame
                  avatarUrl={item.category === 'avatar_preset' ? null : userProfile.avatarUrl}
                  avatarPresetId={item.category === 'avatar_preset'
                    ? item.id
                    : userProfile.avatarPresetId}
                  fallbackText={userProfile.username || 'LX'}
                  frameId={item.category === 'frame' ? item.id : userProfile.equippedFrameId}
                  level={userProfile.level}
                  prestige={userProfile.prestige}
                  animate={isActivePreview}
                  size="sm"
                  showLevelBadge={false}
                />
                {#if item.category === 'tag'}
                  <PlayerTagBadge tagId={item.id} animate={isActivePreview} />
                {/if}
              </div>
            {:else}
              <canvas
                use:registerCardCanvas={{ item, pitchSize: previewPitchSize, theme: gameUI.theme }}
                width="200"
                height="96"
                class="card-canvas"
              ></canvas>
            {/if}
          </div>

          <div class="card-copy">
            <strong class="item-name">{item.name}</strong>
            {#if item.author}
              <span class="item-author">Autor: {item.author}</span>
            {/if}
          </div>

          <div class="card-footer">
            {#if equipped}
              <span class="card-status-done">{i18nState.lobby.shopEquippedBadge} ✓</span>
            {:else if owned}
              <button
                type="button"
                class="shop-btn equip"
                onclick={(e) => {
                  e.stopPropagation();
                  void equipItem(item);
                }}
              >
                {i18nState.lobby.shopEquipBtn}
              </button>
            {:else if item.unlockSource === 'shop'}
              {#if userProfile.isGuest}
                <button
                  type="button"
                  class="shop-btn buy"
                  onclick={(e) => {
                    e.stopPropagation();
                    soundFX.playUIClick();
                    if (onGoCreateAccount) {
                      onGoCreateAccount();
                    } else {
                      gameUI.navigateTo('GATEKEEPER');
                    }
                  }}
                >
                  {i18nState.lobby.topBarSignIn}
                </button>
              {:else}
                <button
                  type="button"
                  class="shop-btn buy"
                  disabled={userProfile.coins < item.priceCoins}
                  onclick={(e) => {
                    e.stopPropagation();
                    soundFX.playUIClick();
                    selectedItemId = item.id;
                    confirmingItem = item;
                  }}
                >
                  {#if userProfile.coins < item.priceCoins}
                    -◈ {i18nState.formatNumber(item.priceCoins - userProfile.coins)}
                  {:else}
                    {i18nState.lobby.shopBuyBtn} ◈ {i18nState.formatNumber(item.priceCoins)}
                  {/if}
                </button>
              {/if}
            {:else}
              <span class="card-unlock-req"
                >{item.requirementLabel || i18nState.lobby.shopLockedBadge}</span
              >
            {/if}
          </div>
        </div>
      {/each}
    </div>
  </div>

  {#if confirmingItem}
    <div
      class="shop-confirm-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) confirmingItem = null;
      }}
    >
      <div class="shop-confirm-modal" role="dialog" aria-modal="true" aria-label="Confirmar compra">
        <span class="confirm-kicker">CONFIRMAR COMPRA</span>
        <h3>{confirmingItem.name}</h3>
        <div class="confirm-balance-box">
          <div>
            <span>Precio</span>
            <strong>◈ {confirmingItem.priceCoins}</strong>
          </div>
          <div>
            <span>Saldo restante</span>
            <strong>◈ {Math.max(0, userProfile.coins - confirmingItem.priceCoins)}</strong>
          </div>
        </div>
        <div class="confirm-actions">
          <button
            type="button"
            class="shop-btn cancel"
            disabled={isPurchasing}
            onclick={() => (confirmingItem = null)}
          >
            Cancelar
          </button>
          <button
            type="button"
            class="shop-btn buy"
            disabled={isPurchasing}
            onclick={confirmPurchase}
          >
            {isPurchasing ? 'Comprando...' : 'Confirmar compra'}
          </button>
        </div>
      </div>
    </div>
  {/if}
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
    gap: 10px;
    flex-wrap: wrap;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.24);
    border-radius: 12px;
    padding: 10px 14px;
    flex-shrink: 0;
  }

  .shop-kicker {
    display: block;
    font-size: 0.64rem;
    font-weight: 800;
    color: #00e5ff;
    letter-spacing: 0.08em;
  }

  .shop-title {
    margin: 2px 0 0;
    font-size: 1.05rem;
    color: #f8fafc;
  }

  .shop-right-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .pitch-size-pills {
    display: inline-flex;
    gap: 4px;
    padding: 3px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.95);
    border: 1px solid rgba(56, 189, 248, 0.25);
  }

  .pitch-sz-btn {
    padding: 4px 8px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: #94a3b8;
    font-size: 0.68rem;
    font-weight: 800;
    cursor: pointer;
  }

  .pitch-sz-btn.is-active {
    background: rgba(0, 229, 255, 0.2);
    color: #00e5ff;
  }

  .shop-body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 158px minmax(0, 1fr);
    gap: 10px;
    overflow: hidden;
  }

  .shop-sidebar {
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 12px;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.2);
  }

  .shop-cat-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    text-align: left;
    padding: 8px 10px;
    border-radius: 9px;
    border: 1px solid rgba(148, 163, 184, 0.2);
    background: rgba(15, 23, 42, 0.85);
    color: #94a3b8;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
    transition:
      border-color 0.14s ease,
      color 0.14s ease,
      background 0.14s ease;
  }

  .shop-cat-btn:hover {
    border-color: rgba(56, 189, 248, 0.45);
    color: #e2e8f0;
  }

  .shop-cat-btn.is-active {
    border-color: #00e5ff;
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.14);
  }

  .shop-feedback {
    padding: 7px 12px;
    border-radius: 8px;
    font-size: 0.78rem;
    font-weight: 700;
    background: rgba(239, 68, 68, 0.16);
    border: 1px solid rgba(239, 68, 68, 0.35);
    color: #fca5a5;
    flex-shrink: 0;
  }

  .shop-feedback.is-ok {
    background: rgba(16, 185, 129, 0.16);
    border-color: rgba(16, 185, 129, 0.35);
    color: #6ee7b7;
  }

  .shop-card-grid {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    align-content: start;
    padding-right: 4px;
  }

  .shop-inline-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-top: 3px solid var(--item-accent, #00e5ff);
    border-radius: 11px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    cursor: pointer;
    min-width: 0;
    transition:
      border-color 0.14s ease,
      transform 0.14s ease;
  }

  .shop-inline-card:hover {
    border-color: rgba(0, 229, 255, 0.58);
    transform: translateY(-1px);
  }

  .shop-inline-card.is-selected {
    border-color: #00e5ff;
    background: rgba(14, 24, 40, 0.98);
  }

  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    font-size: 0.65rem;
    font-weight: 800;
  }

  .state-chip {
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 0.63rem;
    font-weight: 800;
  }

  .state-chip.is-eq,
  .state-chip.is-owned {
    background: rgba(16, 185, 129, 0.15);
    color: #34d399;
  }

  .state-chip.is-price {
    background: rgba(250, 204, 21, 0.14);
    color: #fde047;
  }

  .state-chip.is-lock {
    background: rgba(148, 163, 184, 0.14);
    color: #cbd5e1;
  }

  .card-preview-stage {
    height: 94px;
    border-radius: 8px;
    background: #060a12;
    border: 1px solid rgba(148, 163, 184, 0.18);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }

  .card-identity-stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 4px;
  }

  .card-canvas {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
  }

  .card-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1;
    min-height: 0;
  }

  .item-name {
    color: #f8fafc;
    font-size: 0.78rem;
    font-weight: 800;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .item-author {
    font-size: 0.66rem;
    font-weight: 700;
    color: #86efac;
  }

  .card-footer {
    display: flex;
    align-items: center;
  }

  .shop-btn {
    width: 100%;
    padding: 8px 10px;
    border-radius: 8px;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
    border: 1px solid transparent;
  }

  .shop-btn.equip {
    background: rgba(16, 185, 129, 0.2);
    border-color: rgba(16, 185, 129, 0.5);
    color: #6ee7b7;
  }

  .shop-btn.buy {
    background: rgba(250, 204, 21, 0.2);
    border-color: rgba(250, 204, 21, 0.55);
    color: #fde047;
  }

  .shop-btn.cancel {
    background: rgba(30, 41, 59, 0.9);
    border-color: rgba(148, 163, 184, 0.35);
    color: #cbd5e1;
  }

  .shop-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .card-status-done,
  .card-unlock-req {
    width: 100%;
    text-align: center;
    padding: 7px 10px;
    border-radius: 8px;
    font-size: 0.75rem;
    font-weight: 800;
  }

  .card-status-done {
    background: rgba(0, 229, 255, 0.14);
    border: 1px solid rgba(0, 229, 255, 0.35);
    color: #00e5ff;
  }

  .card-unlock-req {
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.25);
    color: #94a3b8;
  }

  .shop-confirm-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1200;
    background: rgba(3, 7, 15, 0.84);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .shop-confirm-modal {
    width: min(360px, 100%);
    background: #0a101a;
    border: 1px solid rgba(250, 204, 21, 0.45);
    border-radius: 14px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    color: #f8fafc;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.75);
  }

  .confirm-kicker {
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #fde047;
  }

  .shop-confirm-modal h3 {
    margin: 0;
    font-size: 1.08rem;
  }

  .confirm-balance-box {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    padding: 10px;
    border-radius: 9px;
    background: #060b14;
    border: 1px solid rgba(148, 163, 184, 0.2);
  }

  .confirm-balance-box div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .confirm-balance-box strong {
    font-size: 0.9rem;
    color: #fde047;
  }

  .confirm-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .shop-view {
      gap: 6px;
    }
    .shop-header {
      padding: 6px 10px;
      border-radius: 10px;
    }
    .shop-kicker {
      display: none;
    }
    .shop-title {
      margin: 0;
      font-size: 0.88rem;
    }
    .shop-body {
      grid-template-columns: 126px minmax(0, 1fr);
      gap: 6px;
    }
    .shop-sidebar {
      padding: 5px;
      gap: 4px;
    }
    .shop-cat-btn {
      padding: 6px 7px;
      font-size: 0.67rem;
      gap: 5px;
    }
    .shop-card-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }
    .shop-inline-card {
      padding: 6px;
      gap: 4px;
    }
    .card-head {
      font-size: 0.56rem;
    }
    .state-chip {
      padding: 1px 5px;
      font-size: 0.56rem;
    }
    .card-preview-stage {
      height: 66px;
    }
    .item-name {
      font-size: 0.7rem;
    }
    .shop-btn,
    .card-status-done,
    .card-unlock-req {
      padding: 5px 6px;
      font-size: 0.66rem;
    }
  }
</style>
