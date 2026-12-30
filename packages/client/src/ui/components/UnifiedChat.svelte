<script lang="ts">
  import { onMount } from 'svelte';
  import { resolveGlobalChatLfgPresetByText, type GlobalChatLfgPresetKey } from '@legacyx/core';
  import {
    chatStore,
    GLOBAL_CHAT_CHANNELS,
    type GlobalChatRegion
  } from '../state/ChatStore.svelte.js';
  import { openChatSenderCard } from '../state/chatLfgHelper.js';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { lobbyEs } from '../../i18n/namespaces/lobby/es.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';
  import PlayerTagBadge from './PlayerTagBadge.svelte';
  import GlobalChatLfgBar from './GlobalChatLfgBar.svelte';
  import UnifiedChatGuestCta from './UnifiedChatGuestCta.svelte';
  import StatusBanner from './StatusBanner.svelte';
  import type { GuestUpgradeContext } from './GuestUpgradeModal.svelte';
  const lb = $derived(i18nState.lobby ?? lobbyEs);
  interface Props {
    hideChannelTabs?: boolean;
    channelOverride?: 'global' | 'club' | 'dm';
    onOpenGuestUpgrade?: (context: GuestUpgradeContext) => void;
  }
  const { hideChannelTabs = false, channelOverride, onOpenGuestUpgrade }: Props = $props();
  const activeChannel = $derived(channelOverride ?? chatStore.activeLobbyChannel);
  let draft = $state('');
  let dmSearch = $state('');
  let scrollEl = $state<HTMLDivElement | null>(null);
  let inputEl = $state<HTMLInputElement | null>(null);
  let nowTick = $state(Date.now());
  const REGIONS: readonly GlobalChatRegion[] = GLOBAL_CHAT_CHANNELS;
  const LOG_ARIA = { role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions' } as const;
  const CHANNEL_LABELS: Record<GlobalChatRegion, string> = {
    canal_1: 'Canal 1',
    canal_2: 'Canal 2',
    canal_3: 'Canal 3'
  };
  const filteredDmContacts = $derived.by(() => {
    const q = dmSearch.trim().toLowerCase();
    if (!q) return chatStore.dmContacts;
    return chatStore.dmContacts.filter((c) => c.username.toLowerCase().includes(q));
  });

  $effect(() => {
    void chatStore.currentGlobalMessages.length;
    void chatStore.currentClubMessages.length;
    void chatStore.activeDmMessages.length;
    if (scrollEl) {
      scrollEl.scrollTop = scrollEl.scrollHeight;
    }
  });

  $effect(() => {
    if (chatStore.focusInputNonce > 0) {
      queueMicrotask(() => inputEl?.focus());
    }
  });

  onMount(() => {
    chatStore.joinGlobalChat();
  });

  const canSubmitDm = $derived(
    Boolean(chatStore.activeDmPeerId) || /^\/(w|r|g|c)\s+/i.test(draft.trim())
  );

  $effect(() => {
    if (chatStore.slowModeUntilMs <= Date.now()) return;
    const t = setInterval(() => {
      nowTick = Date.now();
    }, 250);
    return () => clearInterval(t);
  });

  const slowCooldownSec = $derived(
    Math.max(0, Math.ceil((chatStore.slowModeUntilMs - nowTick) / 1000))
  );

  function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    const res = chatStore.dispatchMultichannelInput(draft, activeChannel, (txt) =>
      chatStore.sendGlobalMessage(txt)
    );
    if (res.ok) {
      draft = '';
      soundFX.playUIClick();
    }
  }

  function handleLfgPresetClick(presetKey: GlobalChatLfgPresetKey) {
    const res = chatStore.sendGlobalLfgPreset(presetKey);
    if (res.ok) {
      soundFX.playUIClick();
    }
  }

  function triggerGuestUpgrade(context: GuestUpgradeContext) {
    soundFX.playUIClick();
    if (onOpenGuestUpgrade) onOpenGuestUpgrade(context);
    else {
      userProfile.gatekeeperTab = 'register';
      gameUI.navigateTo('GATEKEEPER');
    }
  }
</script>

<section class="unified-chat" aria-label={lb.chatTitle}>
  {#if !hideChannelTabs}
    <div class="uc-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={chatStore.activeLobbyChannel === 'global'}
        class="uc-tab"
        class:is-active={chatStore.activeLobbyChannel === 'global'}
        onclick={() => chatStore.selectLobbyChannel('global')}
      >
        {lb.chatGlobalTab}
        {#if chatStore.unreadByChannel.global > 0}
          <span class="uc-badge">{i18nState.formatNumber(chatStore.unreadByChannel.global)}</span>
        {/if}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={chatStore.activeLobbyChannel === 'club'}
        class="uc-tab"
        class:is-active={chatStore.activeLobbyChannel === 'club'}
        onclick={() => chatStore.selectLobbyChannel('club')}
      >
        {lb.chatClubTab}
        {#if chatStore.unreadByChannel.club > 0}
          <span class="uc-badge">{i18nState.formatNumber(chatStore.unreadByChannel.club)}</span>
        {/if}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={chatStore.activeLobbyChannel === 'dm'}
        class="uc-tab"
        class:is-active={chatStore.activeLobbyChannel === 'dm'}
        onclick={() => chatStore.selectLobbyChannel('dm')}
      >
        {lb.chatDmTab} ▾
        {#if chatStore.unreadByChannel.dm > 0}
          <span class="uc-badge">{i18nState.formatNumber(chatStore.unreadByChannel.dm)}</span>
        {/if}
      </button>
    </div>
  {/if}

  {#if activeChannel === 'global'}
    <div class="uc-region-bar">
      <span class="uc-region-label">Canales</span>
      <div class="uc-region-pills">
        {#each REGIONS as reg}
          <button
            type="button"
            class="uc-reg-btn"
            class:is-active={chatStore.globalRegion === reg}
            onclick={() => {
              soundFX.playUIClick();
              chatStore.setGlobalRegion(reg);
            }}>{CHANNEL_LABELS[reg]}</button
          >
        {/each}
      </div>
    </div>

    <div class="uc-messages custom-scrollbar" {...LOG_ARIA} bind:this={scrollEl}>
      {#if chatStore.currentGlobalMessages.length === 0}
        <div class="uc-empty">
          Canal Global {chatStore.globalRegion} listo. Sé respetuoso con la comunidad.
        </div>
      {:else}
        {#each chatStore.currentGlobalMessages as msg (msg.id)}
          {#if msg.isSystem}
            <div class="uc-line is-system">{msg.content}</div>
          {:else}
            <div class="uc-line">
              <AvatarWithFrame
                avatarUrl={msg.senderAvatarUrl}
                avatarPresetId={msg.senderAvatarPresetId}
                frameId={msg.senderFrameId}
                level={msg.senderLevel}
                prestige={msg.senderPrestige}
                size="xs"
                clickable={true}
                onclick={(e) => openChatSenderCard(e, msg)}
              />
              <div class="uc-line-body">
                <div class="uc-line-meta">
                  <button
                    type="button"
                    class="uc-sender-btn"
                    onclick={(e) => openChatSenderCard(e, msg)}
                  >
                    {msg.senderUsername}
                  </button>
                  <span class="uc-lvl">Nv.{msg.senderLevel}</span>
                  <PlayerTagBadge tagId={msg.senderTagId} compact={true} />
                </div>
                <p
                  class="uc-text"
                  class:is-lfg={Boolean(resolveGlobalChatLfgPresetByText(msg.content))}
                >
                  {msg.content}
                </p>
              </div>
            </div>
          {/if}
        {/each}
      {/if}
    </div>

    {#if chatStore.lastGlobalError}
      <StatusBanner message={chatStore.lastGlobalError} tone="alert" class="uc-error" />
    {/if}

    {#if !chatStore.canWriteGlobal}
      {#if userProfile.isGuest || !userProfile.isAuthenticated}
        <UnifiedChatGuestCta
          message="Modo solo lectura · Inicia sesión con cuenta verificada para escribir."
          onUpgrade={() => triggerGuestUpgrade('global_chat')}
        />
      {:else if chatStore.canSendGlobalLfgQuickChat}
        <GlobalChatLfgBar {slowCooldownSec} onSelectPreset={handleLfgPresetClick} />
      {:else}
        <div class="uc-readonly-banner">
          Modo solo lectura · Alcanza Nivel 3 para escribir en el Chat Global (actual: Nv.{userProfile.level}).
        </div>
      {/if}
    {/if}

    <form class="uc-form" onsubmit={handleSubmit}>
      <input
        bind:this={inputEl}
        type="text"
        maxlength="240"
        bind:value={draft}
        disabled={!chatStore.canWriteGlobal}
        placeholder={chatStore.canWriteGlobal
          ? `Mensaje en ${chatStore.globalRegion}...`
          : chatStore.canSendGlobalLfgQuickChat
            ? 'Chat libre desde Nivel 3'
            : 'Solo lectura'}
      />
      <button type="submit" disabled={!chatStore.canWriteGlobal || slowCooldownSec > 0}>
        {slowCooldownSec > 0 ? `${slowCooldownSec}s` : 'Enviar'}
      </button>
    </form>
  {:else if activeChannel === 'club'}
    {#if !clubStore.myClub}
      <div class="uc-empty-box">
        <strong>Chat de Club</strong>
        {#if userProfile.isGuest || !userProfile.isAuthenticated}
          <UnifiedChatGuestCta
            inline={true}
            message="Crea una cuenta verificada para unirte o fundar un Club y chatear con tu equipo."
            onUpgrade={() => triggerGuestUpgrade('club_chat')}
          />
        {:else}
          <p>Únete o crea un Club en la pestaña CLUB para chatear con tus compañeros.</p>
        {/if}
      </div>
    {:else}
      <div class="uc-region-bar">
        <span class="uc-region-label">[{clubStore.myClub.acronym}] {clubStore.myClub.name}</span>
      </div>
      <div class="uc-messages custom-scrollbar" {...LOG_ARIA} bind:this={scrollEl}>
        {#if chatStore.currentClubMessages.length === 0}
          <div class="uc-empty">No hay mensajes recientes en el club.</div>
        {:else}
          {#each chatStore.currentClubMessages as cmsg (cmsg.id)}
            <div class="uc-line">
              <div class="uc-line-body">
                <div class="uc-line-meta">
                  <button
                    type="button"
                    class="uc-sender-btn"
                    onclick={(e) => openChatSenderCard(e, cmsg)}
                  >
                    {cmsg.senderUsername}
                  </button>
                </div>
                <p class="uc-text">{cmsg.content}</p>
              </div>
            </div>
          {/each}
        {/if}
      </div>
      {#if chatStore.lastClubError}
        <StatusBanner message={chatStore.lastClubError} tone="alert" class="uc-error" />
      {/if}
      <form class="uc-form" onsubmit={handleSubmit}>
        <input
          bind:this={inputEl}
          type="text"
          maxlength="400"
          bind:value={draft}
          placeholder="Mensaje al club..."
        />
        <button type="submit">Enviar</button>
      </form>
    {/if}
  {:else}
    <!-- PRIVADO / DM (25% LISTA SOLO NOMBRES / 75% MENSAJES) -->
    <div class="uc-dm-workspace">
      <aside class="uc-dm-sidebar" aria-label="Lista de conversaciones privadas">
        <div class="uc-dm-search-wrap">
          <input type="search" placeholder="Buscar..." bind:value={dmSearch} />
        </div>
        <div class="uc-dm-list custom-scrollbar">
          {#if filteredDmContacts.length === 0}
            <div class="uc-dm-empty-box">
              <span class="uc-empty-sm">Sin chats</span>
              <button
                type="button"
                class="uc-open-friends-btn"
                onclick={() => presenceStore.openDrawer(true)}
              >
                Amigos
              </button>
            </div>
          {:else}
            {#each filteredDmContacts as contact (contact.userId)}
              <button
                type="button"
                class="uc-dm-option"
                class:is-selected={chatStore.activeDmPeerId === contact.userId}
                onclick={() => {
                  soundFX.playUIClick();
                  chatStore.selectDmRecipient(contact.userId, contact.username);
                }}
              >
                <span class="uc-dm-contact-name" title={contact.username}>
                  <span class="uc-status-dot" class:is-online={contact.online}></span>
                  <strong>{contact.username}</strong>
                </span>
                {#if contact.unread > 0}
                  <span class="uc-badge">{contact.unread}</span>
                {/if}
              </button>
            {/each}
          {/if}
        </div>
      </aside>

      <div class="uc-dm-thread-col">
        <div class="uc-dm-thread-head">
          <strong class="uc-dm-active-name"
            >{chatStore.activeDmPeerName || 'Selecciona un jugador'}</strong
          >
        </div>

        <div class="uc-messages custom-scrollbar" {...LOG_ARIA} bind:this={scrollEl}>
          {#if !chatStore.activeDmPeerId}
            <div class="uc-empty">Elige una conversación de la lista o usa /w nick mensaje.</div>
          {:else if chatStore.activeDmMessages.length === 0}
            <div class="uc-empty">
              Inicia una conversación privada con {chatStore.activeDmPeerName}.
            </div>
          {:else}
            {#each chatStore.activeDmMessages as dm (dm.id)}
              {@const isMine = dm.senderId === userProfile.id}
              <div class="uc-dm-bubble" class:is-mine={isMine}>
                <span class="dm-author">{isMine ? 'Tú' : chatStore.activeDmPeerName}:</span>
                <span>{dm.content}</span>
              </div>
            {/each}
          {/if}
        </div>

        {#if chatStore.lastDmError}
          <StatusBanner message={chatStore.lastDmError} tone="alert" class="uc-error" />
        {/if}

        {#if userProfile.isGuest || !userProfile.isAuthenticated}
          <UnifiedChatGuestCta
            message="Crea una cuenta verificada para enviar mensajes privados."
            onUpgrade={() => triggerGuestUpgrade('dm_chat')}
          />
        {/if}

        <form class="uc-form" onsubmit={handleSubmit}>
          <input
            bind:this={inputEl}
            type="text"
            maxlength="400"
            bind:value={draft}
            disabled={userProfile.isGuest || !userProfile.isAuthenticated}
            placeholder={userProfile.isGuest
              ? 'Cuenta verificada requerida'
              : `Mensaje privado... (/r)`}
          />
          <button
            type="submit"
            disabled={userProfile.isGuest || !userProfile.isAuthenticated || !canSubmitDm}
          >
            Enviar
          </button>
        </form>
      </div>
    </div>
  {/if}
</section>

<style>
  .unified-chat {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.24);
    border-radius: 10px;
    overflow: hidden;
    font-family: 'Chivo', system-ui, sans-serif;
  }

  .uc-tabs {
    display: flex;
    flex-shrink: 0;
    background: #080e18;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  .uc-tab {
    flex: 1;
    padding: 8px 6px;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: #94a3b8;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
  }

  .uc-tab.is-active {
    color: #00e5ff;
    border-bottom-color: #00e5ff;
    background: rgba(0, 229, 255, 0.08);
  }

  .uc-badge {
    padding: 1px 5px;
    border-radius: 999px;
    background: #00e5ff;
    color: #080e18;
    font-size: 0.65rem;
    font-weight: 800;
  }

  .uc-region-bar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px;
    background: #0c1424;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  .uc-region-label {
    font-size: 0.7rem;
    font-weight: 700;
    color: #94a3b8;
  }

  .uc-region-pills {
    display: flex;
    gap: 4px;
  }

  .uc-reg-btn {
    min-height: 24px;
    padding: 2px 7px;
    border-radius: 5px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: transparent;
    color: #94a3b8;
    font-size: 0.68rem;
    font-weight: 800;
    cursor: pointer;
  }

  .uc-reg-btn.is-active {
    border-color: #00e5ff;
    color: #00e5ff;
  }

  .uc-messages {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .uc-empty,
  .uc-empty-box,
  .uc-empty-sm {
    font-size: 0.74rem;
    color: var(--ui-text-secondary-dark, #94a3b8);
    padding: 8px;
  }

  .uc-open-friends-btn {
    min-height: 24px;
    margin: 2px 6px 6px;
    padding: 5px 8px;
    border-radius: 5px;
    border: 1px solid rgba(0, 229, 255, 0.4);
    background: rgba(0, 229, 255, 0.12);
    color: #00e5ff;
    font-size: 0.7rem;
    font-weight: 700;
    cursor: pointer;
  }

  .uc-empty-box {
    margin: auto;
    text-align: center;
  }

  .uc-line {
    display: flex;
    gap: 7px;
    align-items: flex-start;
  }

  .uc-line.is-system {
    color: #facc15;
    font-size: 0.74rem;
  }

  .uc-line-body {
    min-width: 0;
    flex: 1;
  }

  .uc-line-meta {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }

  .uc-sender-btn {
    background: none;
    border: none;
    padding: 0;
    color: #38bdf8;
    font-weight: 800;
    font-size: 0.76rem;
    cursor: pointer;
  }

  .uc-lvl {
    font-size: 0.64rem;
    color: #94a3b8;
  }

  .uc-text {
    margin: 2px 0 0;
    font-size: 0.76rem;
    color: #e2e8f0;
    word-break: break-word;
    user-select: text;
  }

  .uc-text.is-lfg {
    color: #00e5ff;
    font-weight: 600;
  }

  .uc-dm-workspace {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: row;
    overflow: hidden;
  }

  .uc-dm-sidebar {
    flex: 0 0 25%;
    min-width: 88px;
    max-width: 148px;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: #09101d;
    border-right: 1px solid rgba(255, 255, 255, 0.08);
  }

  .uc-dm-thread-col {
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
    flex-direction: column;
  }

  .uc-dm-search-wrap {
    padding: 6px 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  .uc-dm-search-wrap input {
    width: 100%;
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: #060b14;
    color: #f8fafc;
    font-size: 0.74rem;
    box-sizing: border-box;
  }

  .uc-dm-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 6px;
  }

  .uc-dm-empty-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: center;
    padding: 12px 6px;
  }

  .uc-dm-option {
    padding: 7px 8px;
    border-radius: 7px;
    border: 1px solid transparent;
    background: rgba(15, 23, 42, 0.55);
    color: #e2e8f0;
    font-size: 0.74rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    text-align: left;
  }

  .uc-dm-option:hover,
  .uc-dm-option.is-selected {
    border-color: rgba(0, 229, 255, 0.4);
    background: rgba(0, 229, 255, 0.14);
  }

  .uc-dm-contact-name {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    flex: 1;
  }

  .uc-dm-contact-name strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.72rem;
  }

  .uc-status-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #64748b;
    flex-shrink: 0;
  }

  .uc-status-dot.is-online {
    background: #22c55e;
  }

  .uc-dm-thread-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 8px;
    background: #0c1424;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    flex-shrink: 0;
  }

  .uc-dm-active-name {
    font-size: 0.76rem;
    color: #f8fafc;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .uc-dm-bubble {
    font-size: 0.75rem;
    color: #e2e8f0;
    padding: 5px 8px;
    border-radius: 7px;
    background: rgba(15, 23, 42, 0.9);
    word-break: break-word;
  }

  .uc-dm-bubble.is-mine {
    border-left: 2px solid #00e5ff;
  }

  .dm-author {
    font-weight: 800;
    color: #38bdf8;
    margin-right: 4px;
  }

  .unified-chat :global(.uc-error),
  .uc-readonly-banner {
    padding: 6px 10px;
    font-size: 0.7rem;
  }

  .unified-chat :global(.uc-error) {
    background: rgba(255, 71, 87, 0.15);
    color: #ffb4ab;
  }

  .uc-readonly-banner {
    background: #161c26;
    color: #94a3b8;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  .uc-form {
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    padding: 8px;
    background: #080e18;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .uc-tab {
      min-height: 34px;
      padding: 6px 4px;
      font-size: 0.72rem;
      touch-action: manipulation;
    }
    .uc-reg-btn {
      min-height: 28px;
      padding: 3px 9px;
      touch-action: manipulation;
    }
    .uc-region-bar {
      padding: 4px 8px;
    }
    .uc-messages {
      padding: 6px 8px;
      gap: 5px;
    }
    .uc-form {
      padding: 5px 8px;
    }
    .uc-form button {
      min-height: 34px;
      touch-action: manipulation;
    }
  }

  @media (max-height: 260px) {
    .uc-region-bar {
      padding: 2px 6px;
    }
  }

  .uc-form input {
    flex: 1;
    min-width: 0;
    padding: 7px 9px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: #161c26;
    color: #f8fafc;
    font-size: 0.78rem;
  }

  .uc-form button {
    padding: 7px 12px;
    border-radius: 6px;
    border: 1px solid #00e5ff;
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
  }

  .uc-form button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
</style>
