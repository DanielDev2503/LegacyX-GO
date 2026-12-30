import type { ChatChannel } from '../state/ChatStore.svelte.js';

function isChatChannelCycleShortcut(e: KeyboardEvent): boolean {
  return e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyC';
}

export function dispatchInGameChatKeyDown(
  e: KeyboardEvent,
  handlers: {
    isMentionMenuOpen: boolean;
    onMentionNext: () => void;
    onMentionPrev: () => void;
    onMentionSelect: () => void;
    onMentionDismiss: () => void;
    onCycleChannel: () => void;
    onSend: () => void;
    onEscape: () => void;
  }
): void {
  if (handlers.isMentionMenuOpen) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      handlers.onMentionNext();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      handlers.onMentionPrev();
      return;
    }
    if ((e.key === 'Tab' && !e.shiftKey) || e.key === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      e.stopPropagation();
      handlers.onMentionSelect();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      handlers.onMentionDismiss();
      return;
    }
  }

  if (isChatChannelCycleShortcut(e)) {
    e.preventDefault();
    e.stopPropagation();
    handlers.onCycleChannel();
    return;
  }

  if (e.key === 'Enter' || e.code === 'NumpadEnter') {
    e.preventDefault();
    e.stopPropagation();
    handlers.onSend();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    handlers.onEscape();
  }
}

export function getInGameChatPlaceholder(params: {
  activeChannel: ChatChannel;
  canWriteGlobal: boolean;
  globalRegion: string;
  activeDmPeerName: string | null;
  isMobileLayout: boolean;
}): string {
  if (params.activeChannel === 'global') {
    return params.canWriteGlobal
      ? `Chat Global (${params.globalRegion}) · Alt+C cambia canal...`
      : 'Solo lectura en Global (Nivel 3 + cuenta verificada)';
  }
  if (params.activeChannel === 'club') {
    return 'Chat de Club (/c) · Alt+C cambia canal...';
  }
  if (params.activeChannel === 'dm') {
    return params.activeDmPeerName
      ? `Privado para ${params.activeDmPeerName} (/r responde)...`
      : 'Usa /w <nick> <msg> o elige contacto...';
  }
  return params.isMobileLayout
    ? 'Escribe un mensaje (@usuario, @all)...'
    : 'Enter para escribir (@usuario, /s /c /g /w /r, Alt+C)...';
}

export function restoreInGameChatEscapeFocus(params: {
  isMobileLayout: boolean;
  chatContainerEl: HTMLElement | null;
  mobileChatToggleEl: HTMLButtonElement | null;
  chatInputEl: HTMLInputElement | null;
  waitForDomFlush: () => Promise<void>;
}): void {
  if (params.isMobileLayout) {
    void params.waitForDomFlush().then(() => {
      const triggerBtn =
        params.mobileChatToggleEl ??
        (typeof document !== 'undefined'
          ? (document.getElementById('btn-mobile-chat-toggle') as HTMLButtonElement | null)
          : null);
      if (triggerBtn) {
        triggerBtn.focus();
      } else {
        params.chatInputEl?.blur();
      }
    });
    return;
  }
  const activeChannelTab = params.chatContainerEl?.querySelector<HTMLButtonElement>(
    '.chat-channel-tabs [role="tab"][aria-selected="true"]'
  );
  if (activeChannelTab) {
    activeChannelTab.focus();
  } else {
    params.chatInputEl?.blur();
  }
}
