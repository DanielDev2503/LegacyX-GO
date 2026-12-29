<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { COMPACT_LOBBY_MEDIA_QUERY, gameUI } from '../state/gameUI.svelte.js';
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
    PITCH_CATALOG,
    getRarityMeta,
    type CosmeticCategory,
    type CosmeticItemDef
  } from '../config/cosmeticsCatalog.js';
  import { VFXRegistry, renderPreviewCanvasStep } from '../../renderer/VFXRegistry.js';
  import { drawBallDesign, type BallSkin } from '../../renderer/ballDesigns.js';
  import { renderPitchPreviewCanvas, type PitchDesignId } from '../../renderer/pitchDesigns.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from '../components/AvatarWithFrame.svelte';
  import PlayerTagBadge from '../components/PlayerTagBadge.svelte';

  const CATEGORIES: ReadonlyArray<{ id: CosmeticCategory; label: string }> = [
    { id: 'frame', label: 'Marcos' },
    { id: 'tag', label: 'Etiquetas' },
    { id: 'avatar_preset', label: 'Avatares' },
    { id: 'ball', label: 'Balones' },
    { id: 'turbo', label: 'Turbo' },
    { id: 'magnus', label: 'Curva / Magnus' },
    { id: 'goal_explosion', label: 'Explosiones' },
    { id: 'pitch', label: 'Canchas' }
  ];

  const AVATAR_INV_ITEMS: CosmeticItemDef[] = AVATAR_PRESETS.map((p) => ({
    id: p.id,
    category: 'avatar_preset',
    name: p.name,
    description: p.description,
    rarity: 'common',
    priceCoins: 0,
    unlockSource: 'free',
    accentColor: p.accent
  }));

  let activeCategory = $state<CosmeticCategory>('frame');
  let selectedItemId = $state<string>('');
  let feedback = $state<{ ok: boolean; msg: string } | null>(null);
  let isEquipping = $state(false);
  let previewCanvas = $state<HTMLCanvasElement | null>(null);
  let isCompact = $state(false);

  const previewVfx = new VFXRegistry();
  let rafId = 0;

  $effect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(COMPACT_LOBBY_MEDIA_QUERY);
    const sync = () => {
      isCompact = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  });

  onMount(() => {
    if (userProfile.isAuthenticated && !userProfile.isGuest) {
      void userProfile.loadProgressionAndInventory();
    }
  });

  function isOwnedItem(item: CosmeticItemDef): boolean {
    if (item.unlockSource === 'free') return true;
    return userProfile.unlockedCosmeticSet.has(item.id);
  }

  function getCatalogForCategory(cat: CosmeticCategory): CosmeticItemDef[] {
    if (cat === 'frame') return [...FRAME_CATALOG];
    if (cat === 'tag') return [...TAG_CATALOG];
    if (cat === 'avatar_preset') return AVATAR_INV_ITEMS;
    if (cat === 'ball') return [...BALL_SHOP_CATALOG];
    if (cat === 'turbo') return [...TURBO_CATALOG];
    if (cat === 'magnus') return [...MAGNUS_CATALOG];
    if (cat === 'pitch') return [...PITCH_CATALOG];
    return [...EXPLOSION_CATALOG];
  }

  const ownedByCategory = $derived.by(() => {
    const counts: Record<CosmeticCategory, number> = {
      frame: 0,
      tag: 0,
      avatar_preset: 0,
      ball: 0,
      turbo: 0,
      magnus: 0,
      goal_explosion: 0,
      pitch: 0
    };
    for (const cat of CATEGORIES) {
      counts[cat.id] = getCatalogForCategory(cat.id).filter(isOwnedItem).length;
    }
    return counts;
  });

  const ownedItems = $derived(getCatalogForCategory(activeCategory).filter(isOwnedItem));

  const selectedItem = $derived(
    ownedItems.find((i) => i.id === selectedItemId) ?? ownedItems[0] ?? null
  );

  function isItemEquipped(item: CosmeticItemDef): boolean {
    if (item.category === 'frame') return userProfile.equippedFrameId === item.id;
    if (item.category === 'tag') return userProfile.equippedTagId === item.id;
    if (item.category === 'avatar_preset')
      return userProfile.avatarPresetId === item.id && !userProfile.avatarUrl;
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

  const isSelectedEquipped = $derived(Boolean(selectedItem && isItemEquipped(selectedItem)));

  function selectCategory(cat: CosmeticCategory) {
    soundFX.playUIClick();
    activeCategory = cat;
    feedback = null;
    const list = getCatalogForCategory(cat).filter(isOwnedItem);
    const equipped = list.find(isItemEquipped) ?? list[0];
    selectedItemId = equipped ? equipped.id : '';
    previewVfx.reset();
  }

  async function handleEquip() {
    if (!selectedItem || isEquipping) return;
    soundFX.playUIClick();
    isEquipping = true;
    feedback = null;
    try {
      const res = await userProfile.equipCosmetic(selectedItem.id);
      if (res.ok) {
        feedback = { ok: true, msg: `Equipado: ${selectedItem.name}` };
      } else {
        feedback = { ok: false, msg: res.error || 'No se pudo equipar el artículo.' };
      }
    } finally {
      isEquipping = false;
    }
  }

  function goToShopCategory() {
    soundFX.playUIClick();
    gameUI.pendingShopCategory = activeCategory;
    gameUI.activeLobbyTab = 'shop';
    gameUI.closeInventoryModal();
  }

  function close() {
    soundFX.playUIClick();
    gameUI.closeInventoryModal();
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && gameUI.isInventoryModalOpen) {
      close();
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
        item.category !== 'goal_explosion' &&
        item.category !== 'pitch')
    ) {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastT = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let lastExplosionAt = lastT;
    if (item.category === 'goal_explosion') {
      previewVfx.reset();
      previewVfx.emitGoalExplosion(canvas.width / 2, canvas.height / 2, item.id, 1, 1);
    }

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastT) / 1000));
      lastT = now;
      if (item.category === 'goal_explosion' && now - lastExplosionAt > 2200) {
        lastExplosionAt = now;
        previewVfx.emitGoalExplosion(canvas.width / 2, canvas.height / 2, item.id, 1, 1);
      }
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
      } else if (item.category === 'pitch') {
        renderPitchPreviewCanvas(
          ctx,
          canvas.width,
          canvas.height,
          item.id as PitchDesignId,
          now * 0.001,
          gameUI.theme,
          '3v3'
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

  // Referencia explícita para garantizar acceso en tests y catálogo completo
  void ALL_COSMETIC_CATALOG;
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if gameUI.isInventoryModalOpen}
  <div
    class="inv-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) close();
    }}
  >
    <div
      class="inv-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Inventario personal de cosméticos"
      data-testid="inventory-modal"
    >
      <header class="inv-head">
        <div>
          <span class="inv-kicker">CASILLERO PERSONAL</span>
          <h2>MI INVENTARIO</h2>
        </div>
        <div class="inv-head-actions">
          <button type="button" class="inv-shop-link" onclick={goToShopCategory}>
            Conseguir más en Tienda →
          </button>
          <button type="button" class="inv-close" aria-label="Cerrar inventario" onclick={close}>
            ✕
          </button>
        </div>
      </header>

      <div class="inv-cats" role="tablist" aria-label="Categorías del inventario">
        {#each CATEGORIES as cat (cat.id)}
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === cat.id}
            class="inv-cat-btn"
            class:is-active={activeCategory === cat.id}
            onclick={() => selectCategory(cat.id)}
          >
            <span>{cat.label}</span>
            <span class="inv-count">{ownedByCategory[cat.id]}</span>
          </button>
        {/each}
      </div>

      <div class="inv-split">
        <div class="inv-grid custom-scrollbar">
          {#if ownedItems.length === 0}
            <div class="inv-empty">
              <p>Aún no posees cosméticos en esta categoría.</p>
              <button type="button" class="inv-shop-link" onclick={goToShopCategory}>
                Explorar en Tienda →
              </button>
            </div>
          {:else}
            {#each ownedItems as item (item.id)}
              {@const eq = isItemEquipped(item)}
              {@const rm = getRarityMeta(item.rarity)}
              <button
                type="button"
                class="inv-item-card"
                class:is-selected={selectedItem?.id === item.id}
                style:border-left-color={item.accentColor}
                onclick={() => {
                  soundFX.playUIClick();
                  selectedItemId = item.id;
                  feedback = null;
                }}
              >
                <div class="inv-item-top">
                  <span class="inv-rarity" style:color={rm.color}>{rm.label}</span>
                  {#if eq}
                    <span class="inv-eq-chip">Equipado ✓</span>
                  {:else}
                    <span class="inv-owned-chip">Disponible</span>
                  {/if}
                </div>
                <strong class="inv-item-name">{item.name}</strong>
                <span class="inv-item-desc">{item.description}</span>
              </button>
            {/each}
          {/if}
        </div>

        {#if selectedItem}
          {@const rm = getRarityMeta(selectedItem.rarity)}
          <aside class="inv-preview" aria-label="Vista previa del inventario">
            <div class="preview-meta">
              <span class="inv-rarity" style:color={rm.color}>{rm.label.toUpperCase()}</span>
              <h3>{selectedItem.name}</h3>
              <p>{selectedItem.description}</p>
            </div>

            <div class="preview-stage">
              {#if selectedItem.category === 'frame' || selectedItem.category === 'tag' || selectedItem.category === 'avatar_preset'}
                <div class="identity-preview-card">
                  <AvatarWithFrame
                    avatarUrl={selectedItem.category === 'avatar_preset'
                      ? null
                      : userProfile.avatarUrl}
                    avatarPresetId={selectedItem.category === 'avatar_preset'
                      ? selectedItem.id
                      : userProfile.avatarPresetId}
                    fallbackText={userProfile.username || 'LX'}
                    frameId={selectedItem.category === 'frame'
                      ? selectedItem.id
                      : userProfile.equippedFrameId}
                    level={userProfile.level}
                    prestige={userProfile.prestige}
                    size={isCompact ? 'md' : 'xl'}
                    showLevelBadge={true}
                  />
                  <strong>{userProfile.username || 'Jugador'}</strong>
                  <PlayerTagBadge
                    tagId={selectedItem.category === 'tag'
                      ? selectedItem.id
                      : userProfile.equippedTagId}
                  />
                </div>
              {:else}
                <canvas bind:this={previewCanvas} width="320" height="200" class="inv-canvas"
                ></canvas>
              {/if}
            </div>

            {#if feedback}
              <div class="inv-feedback" class:is-err={!feedback.ok}>{feedback.msg}</div>
            {/if}

            <div class="inv-actions">
              {#if isSelectedEquipped}
                <div class="equipped-status">Equipado actualmente ✓</div>
              {:else}
                <button
                  type="button"
                  class="equip-btn"
                  disabled={isEquipping}
                  onclick={handleEquip}
                >
                  {isEquipping ? 'Equipando...' : 'Equipar ahora'}
                </button>
              {/if}
            </div>
          </aside>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .inv-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1380;
    background: rgba(3, 7, 15, 0.88);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
    pointer-events: auto;
  }

  .inv-modal {
    width: min(940px, 100%);
    height: min(600px, 92dvh);
    background: #0a101a;
    border: 1px solid rgba(0, 229, 255, 0.35);
    border-radius: 14px;
    padding: 14px 16px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 10px;
    color: #f8fafc;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
    pointer-events: auto;
  }

  .inv-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-shrink: 0;
  }

  .inv-kicker {
    display: block;
    font-size: 0.64rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #00e5ff;
  }

  .inv-head h2 {
    margin: 2px 0 0;
    font-family: 'Teko', 'Orbitron', sans-serif;
    font-size: 1.55rem;
    line-height: 0.95;
  }

  .inv-head-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .inv-shop-link {
    padding: 6px 12px;
    border-radius: 8px;
    background: rgba(250, 204, 21, 0.12);
    border: 1px solid rgba(250, 204, 21, 0.35);
    color: #fde047;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
  }

  .inv-close {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.32);
    background: rgba(15, 23, 42, 0.9);
    color: #cbd5e1;
    cursor: pointer;
    font-weight: 900;
  }

  .inv-cats {
    display: flex;
    gap: 5px;
    flex-wrap: wrap;
    flex-shrink: 0;
  }

  .inv-cat-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.25);
    color: #94a3b8;
    font-size: 0.74rem;
    font-weight: 800;
    white-space: nowrap;
    cursor: pointer;
    flex-shrink: 0;
  }

  .inv-cat-btn.is-active {
    background: rgba(0, 229, 255, 0.15);
    border-color: #00e5ff;
    color: #f8fafc;
  }

  .inv-count {
    font-size: 0.66rem;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(148, 163, 184, 0.16);
    color: #cbd5e1;
  }

  .inv-split {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) 310px;
    gap: 12px;
    flex: 1;
    min-height: 0;
  }

  .inv-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 8px;
    align-content: start;
    overflow-y: auto;
    touch-action: pan-y;
    padding-right: 4px;
  }

  .inv-empty {
    grid-column: 1 / -1;
    padding: 20px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.75);
    border: 1px dashed rgba(148, 163, 184, 0.28);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    color: #94a3b8;
    font-size: 0.82rem;
  }

  .inv-item-card {
    background: rgba(15, 23, 42, 0.88);
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-left-width: 4px;
    border-radius: 10px;
    padding: 10px 11px;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 5px;
    cursor: pointer;
  }

  .inv-item-card.is-selected {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.1);
  }

  .inv-item-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
  }

  .inv-rarity {
    font-size: 0.66rem;
    font-weight: 800;
    letter-spacing: 0.04em;
  }

  .inv-eq-chip {
    font-size: 0.68rem;
    font-weight: 800;
    color: #4ade80;
  }

  .inv-owned-chip {
    font-size: 0.68rem;
    font-weight: 700;
    color: #7dd3fc;
  }

  .inv-item-name {
    font-size: 0.88rem;
    color: #f8fafc;
  }

  .inv-item-desc {
    font-size: 0.72rem;
    color: #94a3b8;
    line-height: 1.3;
  }

  .inv-preview {
    background: rgba(6, 11, 20, 0.92);
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-radius: 11px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
  }

  .preview-meta h3 {
    margin: 4px 0 3px;
    font-size: 1rem;
    color: #f8fafc;
  }

  .preview-meta p {
    margin: 0;
    font-size: 0.74rem;
    color: #94a3b8;
    line-height: 1.35;
  }

  .preview-stage {
    flex: 1;
    min-height: 140px;
    border-radius: 10px;
    background: #050811;
    border: 1px solid rgba(56, 189, 248, 0.18);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 8px;
  }

  .identity-preview-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }

  .inv-canvas {
    width: 100%;
    height: auto;
    max-width: 290px;
    aspect-ratio: 320 / 200;
    border-radius: 8px;
    display: block;
  }

  .inv-feedback {
    padding: 6px 8px;
    border-radius: 7px;
    font-size: 0.74rem;
    font-weight: 700;
    background: rgba(16, 185, 129, 0.14);
    color: #6ee7b7;
    text-align: center;
  }

  .inv-feedback.is-err {
    background: rgba(239, 68, 68, 0.14);
    color: #fca5a5;
  }

  .inv-actions {
    margin-top: auto;
  }

  .equip-btn {
    width: 100%;
    min-height: 38px;
    border: none;
    border-radius: 8px;
    background: linear-gradient(135deg, #10b981, #00e5ff);
    color: #03150e;
    font-size: 0.84rem;
    font-weight: 900;
    cursor: pointer;
  }

  .equipped-status {
    text-align: center;
    padding: 9px;
    border-radius: 8px;
    background: rgba(16, 185, 129, 0.12);
    border: 1px solid rgba(16, 185, 129, 0.34);
    color: #4ade80;
    font-size: 0.8rem;
    font-weight: 800;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .inv-backdrop {
      padding: 6px;
    }

    .inv-modal {
      height: calc(100dvh - 12px);
      padding: 8px 10px;
      gap: 6px;
    }

    .inv-head h2 {
      font-size: 1.2rem;
    }

    .inv-shop-link {
      padding: 4px 8px;
      font-size: 0.68rem;
    }

    .inv-close {
      width: 30px;
      height: 30px;
    }

    .inv-cats {
      flex-wrap: wrap;
      gap: 4px;
      overflow-x: visible;
    }

    .inv-cat-btn {
      padding: 3px 7px;
      gap: 4px;
      font-size: 0.64rem;
    }

    .inv-count {
      font-size: 0.58rem;
      padding: 0 4px;
    }

    .inv-split {
      grid-template-columns: minmax(0, 1.35fr) minmax(195px, 235px);
      gap: 8px;
    }

    .inv-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }

    .inv-item-card {
      padding: 6px 8px;
      gap: 3px;
    }

    .inv-item-name {
      font-size: 0.76rem;
    }

    .inv-item-desc {
      display: none;
    }

    .inv-preview {
      padding: 8px 9px;
      gap: 6px;
    }

    .preview-meta p {
      display: none;
    }

    .preview-stage {
      min-height: 80px;
      padding: 5px;
    }

    .inv-canvas {
      max-height: 92px;
      width: auto;
    }

    .equip-btn,
    .equipped-status {
      min-height: 32px;
      padding: 6px;
      font-size: 0.74rem;
    }
  }
</style>
