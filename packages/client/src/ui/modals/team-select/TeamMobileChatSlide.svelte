<script lang="ts">
  import { gameUI } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { chatStore } from '../../state/ChatStore.svelte.js';
  import UnifiedChat from '../../components/UnifiedChat.svelte';

  const {
    currentSlide,
    chatSlideIndex,
    mobileChatTab,
    mobilePingClass,
    onGoToSlide,
    onSelectMobileChatTab,
    onChatSeen
  }: {
    currentSlide: 0 | 1 | 2 | 3;
    chatSlideIndex: 3;
    mobileChatTab: 'room' | 'global' | 'club' | 'dm';
    mobilePingClass: string;
    onGoToSlide: (slide: 0 | 1 | 2 | 3) => void;
    onSelectMobileChatTab: (tab: 'room' | 'global' | 'club' | 'dm') => void;
    onChatSeen: (count: number) => void;
  } = $props();

  const goToSlide = (slide: 0 | 1 | 2 | 3) => onGoToSlide(slide);

  let menuChatInput = $state('');
  let menuChatInputEl = $state<HTMLInputElement | null>(null);
  let menuChatScrollEl = $state<HTMLDivElement | null>(null);

  $effect(() => {
    const count = gameUI.chatMessages.length;
    if (gameUI.isMobileLayout && currentSlide === chatSlideIndex) {
      onChatSeen(count);
      if (menuChatScrollEl) {
        menuChatScrollEl.scrollTop = menuChatScrollEl.scrollHeight;
      }
    }
  });

  function selectMobileChatTab(tab: 'room' | 'global' | 'club' | 'dm') {
    onSelectMobileChatTab(tab);
  }

  function handleSendMenuChat(e: SubmitEvent) {
    e.preventDefault();
    const trimmed = menuChatInput.trim();
    if (!trimmed) return;
    gameUI.sendChatMessage(trimmed);
    menuChatInput = '';
    onChatSeen(gameUI.chatMessages.length);
    menuChatInputEl?.blur();
    if (typeof document !== 'undefined') {
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
  }
</script>

{#if gameUI.isMobileLayout}
  <div
    class="corridor-slide slide-chat"
    class:is-active={currentSlide === chatSlideIndex}
    class:slide-out-right={currentSlide !== chatSlideIndex}
    id="slide-chat"
  >
    <div class="team-modal-card chat-modal-card">
      <header class="modal-header chat-slide-header">
        <div class="room-identity">
          <h2 class="room-title">CHAT DE LA SALA</h2>
          <span class="header-divider">|</span>
          <span class="mobile-menu-telemetry {mobilePingClass}">
            <span class="m-tel-dot" aria-hidden="true"></span>
            <span>{gameUI.pingMs} ms</span>
            <span class="m-tel-sep">·</span>
            <span>{gameUI.fps} FPS</span>
          </span>
        </div>
        <button
          type="button"
          class="btn-close-x"
          onclick={() => goToSlide(1)}
          aria-label="Volver a Lista de Jugadores"
        >
          &lt; Jugadores
        </button>
      </header>

      <div class="mobile-menu-chat-tabs" data-testid="mobile-menu-chat-tabs">
        <button
          type="button"
          class="mchat-tab-btn"
          class:is-active={mobileChatTab === 'room'}
          onclick={() => selectMobileChatTab('room')}
        >
          Sala
        </button>
        <button
          type="button"
          class="mchat-tab-btn"
          class:is-active={mobileChatTab === 'global'}
          onclick={() => selectMobileChatTab('global')}
        >
          Global
          {#if chatStore.unreadByChannel.global > 0}
            <span class="mchat-tab-badge">{chatStore.unreadByChannel.global}</span>
          {/if}
        </button>
        <button
          type="button"
          class="mchat-tab-btn"
          class:is-active={mobileChatTab === 'club'}
          onclick={() => selectMobileChatTab('club')}
        >
          Club
          {#if chatStore.unreadByChannel.club > 0}
            <span class="mchat-tab-badge">{chatStore.unreadByChannel.club}</span>
          {/if}
        </button>
        <button
          type="button"
          class="mchat-tab-btn"
          class:is-active={mobileChatTab === 'dm'}
          onclick={() => selectMobileChatTab('dm')}
        >
          Privado
          {#if chatStore.unreadByChannel.dm > 0}
            <span class="mchat-tab-badge">{chatStore.unreadByChannel.dm}</span>
          {/if}
        </button>
      </div>

      {#if mobileChatTab === 'room'}
        <div class="mobile-menu-chat-messages custom-scrollbar" bind:this={menuChatScrollEl}>
          {#if gameUI.chatMessages.length === 0}
            <div class="mobile-chat-empty">
              Aún no hay mensajes en esta sala. ¡Saluda a los demás jugadores!
            </div>
          {:else}
            {#each gameUI.chatMessages as msg (msg.id)}
              <div class="mobile-chat-row" class:is-system={msg.team === 'SYSTEM'}>
                <span
                  class="mchat-sender"
                  class:is-red={msg.team === 'RED'}
                  class:is-blue={msg.team === 'BLUE'}
                  class:is-spec={msg.team === 'SPEC'}
                  class:is-sys={msg.team === 'SYSTEM'}
                >
                  {msg.sender}:
                </span>
                <span class="mchat-text">{msg.text}</span>
              </div>
            {/each}
          {/if}
        </div>

        <form class="mobile-menu-chat-form" onsubmit={handleSendMenuChat}>
          <input
            bind:this={menuChatInputEl}
            type="text"
            class="mobile-chat-input"
            maxlength="140"
            placeholder="Escribe en el chat de la sala..."
            bind:value={menuChatInput}
          />
          <button
            type="submit"
            class="mobile-chat-send-btn"
            disabled={gameUI.chatCooldownActive || !menuChatInput.trim()}
          >
            {gameUI.chatCooldownActive ? 'Espera...' : 'Enviar'}
          </button>
        </form>
      {:else}
        <div class="mobile-unified-chat-host">
          <UnifiedChat hideChannelTabs={true} channelOverride={mobileChatTab} />
        </div>
      {/if}
    </div>
  </div>
{/if}
