<script lang="ts">
  import { gameUI } from '../state/gameUI.svelte';
  import { chatStore } from '../state/ChatStore.svelte.js';
  import { playerCardStore } from '../state/playerCardStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import {
    applyMentionCandidate,
    findActiveMentionToken,
    getMentionCandidates,
    segmentChatMentions
  } from '../utils/chatMentions.js';

  let {
    onSendChat = (_text: string) => {}
  }: {
    onSendChat?: (text: string) => void;
  } = $props();

  let chatInput = $state('');
  let chatCursor = $state(0);
  let mentionIndex = $state(0);
  let inputRef = $state<HTMLInputElement | null>(null);
  let messagesRef = $state<HTMLDivElement | null>(null);

  let knownRosterNames = $derived(gameUI.rosterPlayers.map((p) => p.name));

  let activeMentionToken = $derived(
    gameUI.isChatFocused ? findActiveMentionToken(chatInput, chatCursor) : null
  );

  let mentionCandidates = $derived(
    activeMentionToken
      ? getMentionCandidates(activeMentionToken.query, gameUI.rosterPlayers, gameUI.nickname)
      : []
  );

  let isMentionMenuOpen = $derived(
    Boolean(gameUI.isChatFocused && activeMentionToken && mentionCandidates.length > 0)
  );

  $effect(() => {
    const total = mentionCandidates.length;
    if (total === 0 || mentionIndex >= total) {
      mentionIndex = 0;
    }
  });

  $effect(() => {
    const count = gameUI.chatMessages.length;
    if (count >= 0 && messagesRef) {
      messagesRef.scrollTop = messagesRef.scrollHeight;
    }
  });

  function syncCursor() {
    chatCursor = inputRef?.selectionStart ?? chatInput.length;
  }

  function selectMention(index: number) {
    const candidate = mentionCandidates[index];
    if (!candidate || !activeMentionToken) return;
    soundFX.playUIClick();
    const { nextText, nextCursor } = applyMentionCandidate(
      chatInput,
      activeMentionToken,
      candidate.handle
    );
    chatInput = nextText;
    chatCursor = nextCursor;
    mentionIndex = 0;
    queueMicrotask(() => {
      if (inputRef) {
        inputRef.focus();
        inputRef.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  $effect(() => {
    const handleGlobalCaptureKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        const activeEl = document.activeElement;
        if (activeEl === inputRef) {
          return;
        }
        const isOtherInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
        if (isOtherInput) {
          return;
        }
        if (
          activeEl &&
          (activeEl.tagName === 'BUTTON' ||
            activeEl.tagName === 'SELECT' ||
            activeEl.getAttribute('role') === 'button')
        ) {
          (activeEl as HTMLElement).blur();
        }

        const modal = gameUI.activeModal;
        const isAllowedModal =
          modal === 'NONE' ||
          modal === 'TEAM_MANAGEMENT' ||
          modal === 'TEAM_SELECT' ||
          modal === 'teamSelect' ||
          modal === 'STATS' ||
          modal === 'stats';
        const isAllowedSlide = gameUI.activeSlide === 'STATS' || gameUI.activeSlide === 'MENU';

        if (isAllowedModal || isAllowedSlide) {
          e.preventDefault();
          e.stopPropagation();
          inputRef?.focus();
          gameUI.isChatFocused = true;
          syncCursor();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalCaptureKeydown, true);
    return () => {
      window.removeEventListener('keydown', handleGlobalCaptureKeydown, true);
    };
  });

  let isDmPickerOpen = $state(false);
  let dmSearch = $state('');
  let lastHandledFocusNonce = 0;

  let filteredDmContacts = $derived.by(() => {
    const q = dmSearch.trim().toLowerCase();
    if (!q) return chatStore.dmContacts;
    return chatStore.dmContacts.filter((c) => c.username.toLowerCase().includes(q));
  });

  $effect(() => {
    const nonce = chatStore.focusInputNonce;
    if (nonce > lastHandledFocusNonce) {
      lastHandledFocusNonce = nonce;
      gameUI.isChatFocused = true;
      queueMicrotask(() => {
        inputRef?.focus();
        syncCursor();
      });
    }
  });

  function dispatchRoomChat(roomText: string): void {
    if (!roomText) return;
    if (gameUI.handleChatCommand(roomText)) {
      return;
    }
    if (gameUI.onChatSent) {
      gameUI.onChatSent(roomText);
    } else {
      onSendChat(roomText);
    }
  }

  function sendChat() {
    const text = chatInput.trim();
    if (text.length > 0) {
      const hasSlashSwitch = /^\/(s|c|g|w|r)\s+/i.test(text);
      if (hasSlashSwitch || chatStore.activeInGameChannel !== 'room') {
        const res = chatStore.dispatchMultichannelInput(text, chatStore.activeInGameChannel, (rText) => {
          dispatchRoomChat(rText);
        });
        if (res.ok) {
          chatInput = '';
          chatCursor = 0;
        }
      } else {
        dispatchRoomChat(text);
        chatInput = '';
        chatCursor = 0;
      }
    } else {
      chatInput = '';
      chatCursor = 0;
    }
    isDmPickerOpen = false;
    gameUI.isChatFocused = false;
    inputRef?.blur();
  }

  function handleInputKeyDown(e: KeyboardEvent) {
    if (isMentionMenuOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        mentionIndex = (mentionIndex + 1) % mentionCandidates.length;
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        mentionIndex = (mentionIndex - 1 + mentionCandidates.length) % mentionCandidates.length;
        return;
      }
      if (e.key === 'Tab' || e.key === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        e.stopPropagation();
        selectMention(mentionIndex);
        return;
      }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      isDmPickerOpen = false;
      chatStore.cycleInGameChannel();
      return;
    }

    if (e.key === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      e.stopPropagation();
      sendChat();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      chatInput = '';
      chatCursor = 0;
      isDmPickerOpen = false;
      gameUI.isChatFocused = false;
      inputRef?.blur();
    }
  }

  export function focusInput() {
    inputRef?.focus();
    gameUI.isChatFocused = true;
    syncCursor();
  }
</script>

<aside
  id="chat-container"
  class="chat-dock"
  style={`height: ${gameUI.chatHeight}px; opacity: ${Math.max(0.1, (gameUI.settings.chatOpacity ?? 100) / 100)};`}
>
  <div class="chat-resize-handle" aria-hidden="true"></div>
  <div class="chat-channel-tabs" role="tablist" aria-label="Canales del chat">
    <button
      type="button"
      role="tab"
      aria-selected={chatStore.activeInGameChannel === 'room'}
      class="chat-ch-tab"
      class:is-active={chatStore.activeInGameChannel === 'room'}
      onclick={() => {
        isDmPickerOpen = false;
        chatStore.selectInGameChannel('room');
      }}
    >
      Sala
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={chatStore.activeInGameChannel === 'club'}
      class="chat-ch-tab"
      class:is-active={chatStore.activeInGameChannel === 'club'}
      onclick={() => {
        isDmPickerOpen = false;
        chatStore.selectInGameChannel('club');
      }}
    >
      Club
      {#if chatStore.unreadByChannel.club > 0}
        <span class="chat-ch-badge">{chatStore.unreadByChannel.club}</span>
      {/if}
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={chatStore.activeInGameChannel === 'dm'}
      class="chat-ch-tab"
      class:is-active={chatStore.activeInGameChannel === 'dm'}
      onclick={() => {
        if (chatStore.activeInGameChannel === 'dm') {
          isDmPickerOpen = !isDmPickerOpen;
        } else {
          chatStore.selectInGameChannel('dm');
          if (!chatStore.activeDmPeerId) isDmPickerOpen = true;
        }
      }}
    >
      Privado ▾
      {#if chatStore.unreadByChannel.dm > 0}
        <span class="chat-ch-badge">{chatStore.unreadByChannel.dm}</span>
      {/if}
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={chatStore.activeInGameChannel === 'global'}
      class="chat-ch-tab"
      class:is-active={chatStore.activeInGameChannel === 'global'}
      onclick={() => {
        isDmPickerOpen = false;
        chatStore.selectInGameChannel('global');
      }}
    >
      Global
      {#if !chatStore.shouldSuppressGlobalNotifications() && chatStore.unreadByChannel.global > 0}
        <span class="chat-ch-badge">{chatStore.unreadByChannel.global}</span>
      {/if}
    </button>
  </div>

  {#if chatStore.activeInGameChannel === 'dm'}
    <div class="chat-dm-bar">
      <button type="button" class="chat-dm-pill" onclick={() => (isDmPickerOpen = !isDmPickerOpen)}>
        <span>Para:</span>
        <strong>{chatStore.activeDmPeerName || 'Elegir jugador...'}</strong>
        <span>▾</span>
      </button>
      {#if isDmPickerOpen}
        <div class="chat-dm-dropdown">
          <input
            type="text"
            class="chat-dm-search"
            bind:value={dmSearch}
            placeholder="Buscar contacto..."
          />
          <div class="chat-dm-list">
            {#if filteredDmContacts.length === 0}
              <div class="chat-dm-empty">Sin contactos recientes.</div>
            {:else}
              {#each filteredDmContacts as c (c.userId)}
                <button
                  type="button"
                  class="chat-dm-item"
                  onclick={() => {
                    chatStore.selectDmRecipient(c.userId, c.username);
                    isDmPickerOpen = false;
                    dmSearch = '';
                  }}
                >
                  <span class="dm-dot" class:online={c.online}></span>
                  <span>{c.username}</span>
                </button>
              {/each}
            {/if}
          </div>
        </div>
      {/if}
    </div>
  {/if}

  <div id="chat-messages" class="chat-history" bind:this={messagesRef}>
    {#if chatStore.activeInGameChannel === 'club'}
      {#if chatStore.lastClubError}
        <div class="chat-line chat-msg chat-msg--system">{chatStore.lastClubError}</div>
      {/if}
      {#if !clubStore.myClub}
        <div class="chat-line chat-msg chat-msg--system">No perteneces a ningún Club.</div>
      {:else}
        {#each chatStore.currentClubMessages as cmsg (cmsg.id)}
          <div class="chat-line chat-msg">
            <span class="sender font-bold club-sender">{cmsg.senderUsername}:</span>
            <span class="msg-body">{cmsg.content}</span>
          </div>
        {/each}
      {/if}
    {:else if chatStore.activeInGameChannel === 'dm'}
      {#if chatStore.lastDmError}
        <div class="chat-line chat-msg chat-msg--system">{chatStore.lastDmError}</div>
      {/if}
      {#if !chatStore.activeDmPeerId}
        <div class="chat-line chat-msg chat-msg--system">Elige un jugador o usa /w &lt;nick&gt; &lt;msg&gt;.</div>
      {:else}
        {#each chatStore.activeDmMessages as dmsg (dmsg.id)}
          <div class="chat-line chat-msg">
            <span class="sender font-bold dm-sender">
              {dmsg.senderUsername || chatStore.dmUsernamesById[dmsg.senderId] || 'Jugador'}:
            </span>
            <span class="msg-body">{dmsg.content}</span>
          </div>
        {/each}
      {/if}
    {:else if chatStore.activeInGameChannel === 'global'}
      {#each chatStore.currentGlobalMessages as gmsg (gmsg.id)}
        <div class="chat-line chat-msg">
          <button
            type="button"
            class="sender font-bold global-sender"
            onclick={(e) =>
              void playerCardStore.open(
                {
                  accountId: gmsg.senderId,
                  nickname: gmsg.senderUsername,
                  avatarUrl: gmsg.senderAvatarUrl,
                  avatarPresetId: gmsg.senderAvatarPresetId,
                  frameId: gmsg.senderFrameId,
                  tagId: gmsg.senderTagId,
                  level: gmsg.senderLevel,
                  prestige: gmsg.senderPrestige
                },
                { x: e.clientX, y: e.clientY }
              )}
          >
            {gmsg.senderUsername}:
          </button>
          <span class="msg-body">{gmsg.content}</span>
        </div>
      {/each}
    {:else}
      {#each gameUI.chatMessages.filter((m) => !chatStore.isSenderMuted(null, m.sender)) as msg (msg.id)}
        {#if msg.isSystem || msg.senderTeam === 'system'}
          <div class="chat-line chat-msg chat-msg--system">{msg.text}</div>
        {:else}
          <div class="chat-line chat-msg">
            <span class="sender font-bold {msg.senderTeam ?? 'spectator'}">{msg.sender}:</span>
            <span class="msg-body">
              {#each segmentChatMentions(msg.text, gameUI.nickname, knownRosterNames) as seg}
                {#if seg.kind === 'mention'}
                  <span class="mention-pill" class:is-self={seg.isSelf}>{seg.value}</span>
                {:else}
                  {seg.value}
                {/if}
              {/each}
            </span>
          </div>
        {/if}
      {/each}
    {/if}
  </div>

  {#if isMentionMenuOpen}
    <div class="mention-popup" role="listbox" aria-label="Autocompletar mención">
      {#each mentionCandidates as candidate, idx (candidate.handle)}
        <button
          type="button"
          role="option"
          aria-selected={idx === mentionIndex}
          class="mention-option"
          class:is-active={idx === mentionIndex}
          onmousedown={(e) => {
            e.preventDefault();
            selectMention(idx);
          }}
        >
          <span class="mention-handle">@{candidate.handle}</span>
          <span class="mention-team">{candidate.handle === 'all' ? 'Todos' : candidate.team.toUpperCase()}</span>
        </button>
      {/each}
    </div>
  {/if}

  <form
    id="chat-form"
    class="chat-input-row"
    onsubmit={(e) => {
      e.preventDefault();
      sendChat();
    }}
  >
    <input
      id="chat-input"
      bind:this={inputRef}
      type="text"
      bind:value={chatInput}
      maxlength="140"
      placeholder={chatStore.activeInGameChannel === 'global'
        ? 'Chat Global (/g) · Tab cambia canal...'
        : chatStore.activeInGameChannel === 'club'
          ? 'Chat de Club (/c) · Tab cambia canal...'
          : chatStore.activeInGameChannel === 'dm'
            ? (chatStore.activeDmPeerName
              ? `Privado para ${chatStore.activeDmPeerName} (/r responde)...`
              : 'Usa /w <nick> <msg>...')
            : 'Presiona Enter para chatear (@usuario, /s /c /g /w /r, Tab)...'}
      oninput={syncCursor}
      onclick={syncCursor}
      onkeyup={syncCursor}
      onfocus={() => {
        gameUI.isChatFocused = true;
        syncCursor();
      }}
      onblur={() => (gameUI.isChatFocused = false)}
      onkeydown={handleInputKeyDown}
    />
    <button type="submit">Enviar</button>
  </form>
</aside>

<style>
  .chat-dock {
    position: relative;
    width: min(440px, 55vw);
    min-height: 64px;
    background: #0a101a;
    border: 1px solid rgba(0, 229, 255, 0.28);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4), 0 0 10px rgba(0, 229, 255, 0.12);
    border-radius: 8px;
    padding: 0.55rem 0.65rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    pointer-events: auto;
    box-sizing: border-box;
    font-family: 'Chivo', system-ui, sans-serif;
  }

  .chat-history {
    flex: 1;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
    font-size: 0.78rem;
    padding-right: 0.25rem;
    user-select: text;
  }

  .chat-line {
    color: #e2e8f0;
    line-height: 1.32;
    word-break: break-word;
    user-select: text;
    animation: chatLineIn 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes chatLineIn {
    0% {
      opacity: 0;
      transform: translateY(6px);
    }
    100% {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .chat-msg--system {
    color: #facc15;
    font-weight: 600;
  }

  .sender {
    font-weight: 800;
    margin-right: 0.35rem;
  }

  .sender.red {
    color: #ff4757;
  }

  .sender.blue {
    color: #00e5ff;
  }

  .sender.spectator {
    color: #94a3b8;
  }

  .mention-pill {
    display: inline-block;
    padding: 0.02rem 0.3rem;
    border-radius: 4px;
    background: rgba(0, 229, 255, 0.14);
    border: 1px solid rgba(0, 229, 255, 0.4);
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
  }

  .mention-pill.is-self {
    background: rgba(255, 215, 0, 0.2);
    border-color: #ffd700;
    color: #ffd700;
  }

  .mention-popup {
    position: absolute;
    left: 0.65rem;
    right: 0.65rem;
    bottom: 2.8rem;
    z-index: 40;
    max-height: 160px;
    overflow-y: auto;
    background: #0b1322;
    border: 1px solid rgba(0, 229, 255, 0.45);
    border-radius: 6px;
    padding: 0.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .mention-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.32rem 0.5rem;
    border-radius: 4px;
    border: none;
    background: transparent;
    color: #cbd5e1;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.73rem;
    cursor: pointer;
  }

  .mention-option:hover,
  .mention-option.is-active {
    background: rgba(0, 229, 255, 0.18);
    color: #ffffff;
  }

  .mention-handle {
    font-weight: 800;
    color: #00e5ff;
  }

  .mention-team {
    font-size: 0.65rem;
    color: #94a3b8;
  }

  .chat-input-row {
    display: flex;
    gap: 0.4rem;
  }

  input {
    flex: 1;
    background: #060b16;
    border: 1px solid rgba(148, 163, 184, 0.25);
    border-radius: 7px;
    padding: 0.38rem 0.6rem;
    color: #f8fafc;
    font-size: 0.78rem;
  }

  input:focus {
    outline: none;
    border-color: #00e5ff;
  }

  button[type='submit'] {
    padding: 0.38rem 0.75rem;
    border-radius: 7px;
    border: none;
    background: #0284c7;
    color: #fff;
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;
  }

  .chat-resize-handle {
    height: 4px;
    border-radius: 2px;
    background: rgba(56, 189, 248, 0.25);
  }

  .chat-channel-tabs {
    height: 26px;
    min-height: 26px;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0 4px;
    border-bottom: 1px solid rgba(56, 189, 248, 0.2);
  }

  .chat-ch-tab {
    height: 20px;
    padding: 0 7px;
    border-radius: 5px;
    border: 1px solid transparent;
    background: transparent;
    color: #94a3b8;
    font-size: 0.68rem;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
  }

  .chat-ch-tab.is-active {
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.14);
    border-color: rgba(0, 229, 255, 0.42);
  }

  .chat-dm-bar {
    position: relative;
    padding: 2px 4px;
  }

  .chat-dm-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1px solid rgba(56, 189, 248, 0.3);
    background: #060b16;
    color: #e2e8f0;
    font-size: 0.68rem;
    cursor: pointer;
  }

  .chat-dm-dropdown {
    position: absolute;
    left: 4px;
    right: 4px;
    top: calc(100% + 2px);
    background: rgba(10, 16, 26, 0.98);
    border: 1px solid rgba(56, 189, 248, 0.35);
    border-radius: 7px;
    padding: 5px;
    z-index: 30;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .chat-dm-search {
    padding: 3px 6px;
    font-size: 0.7rem;
  }

  .chat-dm-list {
    max-height: 110px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .chat-dm-item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 6px;
    border-radius: 4px;
    border: none;
    background: transparent;
    color: #e2e8f0;
    font-size: 0.7rem;
    cursor: pointer;
    text-align: left;
  }

  .chat-dm-item:hover {
    background: rgba(0, 229, 255, 0.14);
  }

  .chat-dm-empty {
    font-size: 0.68rem;
    color: #64748b;
    padding: 3px 6px;
  }

  .dm-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #64748b;
  }

  .dm-dot.online {
    background: #22c55e;
  }

  .sender.club-sender {
    color: #2ecc71;
  }

  .sender.dm-sender {
    color: #f472b6;
  }

  .chat-ch-badge {
    min-width: 14px;
    height: 14px;
    padding: 0 4px;
    border-radius: 999px;
    background: #ef4444;
    color: #ffffff;
    font-size: 0.62rem;
    font-weight: 900;
  }

  button.sender {
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    color: #38bdf8;
    font-size: inherit;
  }
</style>
