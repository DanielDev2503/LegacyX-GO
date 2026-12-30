<script lang="ts">
  import { tick } from 'svelte';
  import { mobileTouchController } from '../../controllers/MobileTouchController.js';

  interface EmoteItem {
    trigger: string;
    emoji: string;
  }

  interface Props {
    emoteItems: readonly EmoteItem[];
    isOpen: boolean;
    isEditorActive: boolean;
    hoveredIndex: number | null;
    authWarning: string | null;
    offset: { x: number; y: number };
    hudScale: number;
    onButtonRef?: (el: HTMLElement | null) => void;
    onTriggerPointerDown: (e: PointerEvent) => void;
    onTriggerPointerMove: (e: PointerEvent) => void;
    onTriggerPointerUp: (e: PointerEvent) => void;
  }

  const {
    emoteItems,
    isOpen,
    isEditorActive,
    hoveredIndex,
    authWarning,
    offset,
    hudScale,
    onButtonRef,
    onTriggerPointerDown,
    onTriggerPointerMove,
    onTriggerPointerUp
  }: Props = $props();

  let emotesBtnEl = $state<HTMLElement | null>(null);
  let emoteMenuEl = $state<HTMLElement | null>(null);
  let focusedEmoteIndex = $state(0);
  let lastTriggerPointerAt = 0;
  let lastItemPointerAt = 0;

  $effect(() => {
    onButtonRef?.(emotesBtnEl);
  });

  function getEmoteFanOffset(index: number, total: number): { x: number; y: number } {
    const count = Math.max(1, total);
    const startAngle = Math.PI * 0.72;
    const endAngle = Math.PI * 1.48;
    const angle =
      count === 1 ? Math.PI * 1.1 : startAngle + (index / (count - 1)) * (endAngle - startAngle);
    const radius = 50;
    return {
      x: Math.round(Math.cos(angle) * radius),
      y: Math.round(Math.sin(angle) * radius)
    };
  }

  async function focusEmoteMenuItem(index: number): Promise<void> {
    const total = emoteItems.length;
    if (total === 0) return;
    const targetIdx = ((index % total) + total) % total;
    focusedEmoteIndex = targetIdx;
    await tick();
    const items = emoteMenuEl?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    items?.[targetIdx]?.focus();
  }

  function handleTriggerPointerDown(e: PointerEvent): void {
    if (!isEditorActive) {
      lastTriggerPointerAt = Date.now();
    }
    onTriggerPointerDown(e);
  }

  function handleTriggerClick(e: MouseEvent): void {
    if (isEditorActive) return;
    e.stopPropagation();
    if (Date.now() - lastTriggerPointerAt < 400) return;
    const opened = mobileTouchController.toggleEmoteMenu();
    if (opened) {
      void focusEmoteMenuItem(0);
    }
  }

  function handleTriggerKeyDown(e: KeyboardEvent): void {
    if (isEditorActive) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      const opened = mobileTouchController.toggleEmoteMenu();
      if (opened) {
        void focusEmoteMenuItem(0);
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const targetIdx = e.key === 'ArrowUp' ? Math.max(0, emoteItems.length - 1) : 0;
      if (!isOpen) {
        const opened = mobileTouchController.toggleEmoteMenu();
        if (opened) {
          void focusEmoteMenuItem(targetIdx);
        }
      } else {
        void focusEmoteMenuItem(targetIdx);
      }
      return;
    }
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      mobileTouchController.closeEmoteMenu();
    }
  }

  function handleItemPointerDown(idx: number, e: PointerEvent): void {
    e.preventDefault();
    e.stopPropagation();
    lastItemPointerAt = Date.now();
    mobileTouchController.selectEmoteByIndex(idx);
  }

  function handleItemClick(idx: number, e: MouseEvent): void {
    e.stopPropagation();
    if (Date.now() - lastItemPointerAt < 400) return;
    mobileTouchController.selectEmoteByIndex(idx);
    emotesBtnEl?.focus();
  }

  function handleItemKeyDown(idx: number, e: KeyboardEvent): void {
    const total = emoteItems.length;
    if (total === 0) return;

    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        e.preventDefault();
        e.stopPropagation();
        void focusEmoteMenuItem(idx + 1);
        return;
      case 'ArrowLeft':
      case 'ArrowUp':
        e.preventDefault();
        e.stopPropagation();
        void focusEmoteMenuItem(idx - 1);
        return;
      case 'Home':
        e.preventDefault();
        e.stopPropagation();
        void focusEmoteMenuItem(0);
        return;
      case 'End':
        e.preventDefault();
        e.stopPropagation();
        void focusEmoteMenuItem(total - 1);
        return;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        mobileTouchController.closeEmoteMenu();
        emotesBtnEl?.focus();
        return;
      case 'Enter':
      case ' ':
        e.preventDefault();
        e.stopPropagation();
        mobileTouchController.selectEmoteByIndex(idx);
        emotesBtnEl?.focus();
        return;
      case 'Tab':
        mobileTouchController.closeEmoteMenu();
        return;
      default:
        return;
    }
  }
</script>

<div
  class="action-node node-emotes"
  class:is-editable={isEditorActive}
  style="transform: translate3d({offset.x}px, {offset.y}px, 0) scale({hudScale});"
>
  {#if isOpen && !isEditorActive}
    <div
      bind:this={emoteMenuEl}
      class="emote-radial-fan"
      role="menu"
      aria-label="Menú radial de emotes"
    >
      {#each emoteItems as item, idx (item.trigger)}
        {@const pos = getEmoteFanOffset(idx, emoteItems.length)}
        <button
          type="button"
          role="menuitem"
          tabindex={focusedEmoteIndex === idx ? 0 : -1}
          class="emote-fan-item"
          class:is-hovered={hoveredIndex === idx}
          data-emote-index={idx}
          style="transform: translate3d({pos.x}px, {pos.y}px, 0);"
          onfocus={() => {
            focusedEmoteIndex = idx;
          }}
          onpointerdown={(e) => handleItemPointerDown(idx, e)}
          onclick={(e) => handleItemClick(idx, e)}
          onkeydown={(e) => handleItemKeyDown(idx, e)}
          aria-label={`Emote ${item.trigger} ${item.emoji}`}
        >
          <span class="fan-emoji">{item.emoji}</span>
        </button>
      {/each}
    </div>
  {/if}

  <button
    type="button"
    bind:this={emotesBtnEl}
    class="touch-btn btn-emotes"
    class:is-open={isOpen}
    aria-label="Emotes"
    aria-haspopup="menu"
    aria-expanded={isOpen}
    onpointerdown={handleTriggerPointerDown}
    onpointermove={onTriggerPointerMove}
    onpointerup={onTriggerPointerUp}
    onpointercancel={onTriggerPointerUp}
    onclick={handleTriggerClick}
    onkeydown={handleTriggerKeyDown}
  >
    <span class="btn-icon-emoji" aria-hidden="true">😊</span>
    <span class="btn-sub-label">Emotes</span>
  </button>

  {#if authWarning}
    <div class="emote-auth-toast" role="alert">
      <span>🔒 {authWarning}</span>
    </div>
  {/if}
</div>

<style>
  .action-node {
    position: absolute;
    pointer-events: auto;
    touch-action: none;
    transform-origin: center center;
  }

  .node-emotes {
    bottom: 146px;
    right: 132px;
  }

  .is-editable {
    outline: 2px dashed #facc15;
    outline-offset: 4px;
    border-radius: 16px;
    cursor: grab;
  }

  .is-editable:active {
    cursor: grabbing;
    outline-color: #00e5ff;
  }

  .touch-btn {
    position: relative;
    border-radius: 9999px;
    background: #0b1424;
    border: 2px solid rgba(0, 229, 255, 0.45);
    color: #f1f5f9;
    font-family: 'Space Grotesk', sans-serif;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    box-shadow: 0 3px 8px rgba(0, 0, 0, 0.55);
    cursor: pointer;
    padding: 0;
    touch-action: none;
    user-select: none;
  }

  .touch-btn:focus-visible {
    outline: 2px solid #ffffff;
    outline-offset: 2px;
  }

  .touch-btn:active {
    transform: scale(0.95);
    border-color: #00e5ff;
    background: #10243d;
    box-shadow: 0 0 16px rgba(0, 229, 255, 0.55);
  }

  .btn-emotes {
    width: 34px;
    height: 34px;
    border-width: 1.5px;
  }

  .btn-icon-emoji {
    font-size: 0.95rem;
    line-height: 1;
  }

  .btn-sub-label {
    display: none;
  }

  .emote-radial-fan {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 0;
    height: 0;
    z-index: 110;
    pointer-events: auto;
  }

  .emote-fan-item {
    position: absolute;
    left: -17px;
    top: -17px;
    width: 34px;
    height: 34px;
    border-radius: 9999px;
    background: #0d1729;
    border: 1.5px solid rgba(0, 229, 255, 0.6);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.8);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    touch-action: manipulation;
  }

  .emote-fan-item.is-hovered,
  .emote-fan-item:active,
  .emote-fan-item:focus-visible {
    background: #163052;
    border-color: #ffd700;
    box-shadow: 0 0 14px rgba(255, 215, 0, 0.7);
    outline: 2px solid #ffffff;
    outline-offset: 2px;
  }

  .fan-emoji {
    font-size: 1.2rem;
    line-height: 1;
  }

  .emote-auth-toast {
    position: absolute;
    bottom: calc(100% + 10px);
    right: -20px;
    background: #181216;
    border: 1px solid #ef4444;
    color: #fca5a5;
    padding: 6px 10px;
    border-radius: 6px;
    font-family: 'Space Grotesk', sans-serif;
    font-size: 0.7rem;
    font-weight: 700;
    white-space: nowrap;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.8);
    z-index: 120;
  }
</style>
