// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/svelte';
import { beforeEach, describe, expect, it } from 'vitest';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { playerCardStore } from '../../src/ui/state/playerCardStore.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import ChatBox from '../../src/ui/hud/ChatBox.svelte';

describe('Phase 1 Unified ChatStore v1 & Multichannel Bar', () => {
  beforeEach(() => {
    chatStore.resetForTests();
    playerCardStore.mutedKeys = new Set();
    gameUI.currentScreen = 'LOBBY';
    gameUI.matchPhase = 0;
    gameUI.roomType = 'casual';
    gameUI.settings.muteGlobalChatInMatch = true;
    userProfile.isGuest = true;
    userProfile.isAuthenticated = false;
    userProfile.isVerified = false;
    userProfile.level = 1;
    userProfile.prestige = 0;
  });

  it('defaults to room channel when entering a room and preserves global history across LOBBY <-> IN_GAME', () => {
    chatStore.setGlobalRegion('canal_1');
    chatStore.receiveGlobalMessage({
      id: 'g-1',
      region: 'canal_1',
      senderId: 'user-a',
      senderUsername: 'CapitanA',
      senderLevel: 8,
      senderPrestige: 0,
      senderRole: 'jugador',
      senderAvatarUrl: null,
      senderAvatarPresetId: 'preset_cyber_01',
      senderFrameId: 'frame_default',
      senderTagId: null,
      content: 'Hola LATAM',
      createdAt: 1000
    });

    expect(chatStore.currentGlobalMessages).toHaveLength(1);
    chatStore.enterRoom();
    expect(chatStore.activeInGameChannel).toBe('room');
    expect(chatStore.currentGlobalMessages).toHaveLength(1);

    chatStore.selectInGameChannel('global');
    expect(chatStore.activeInGameChannel).toBe('global');

    chatStore.leaveRoom();
    expect(chatStore.currentGlobalMessages).toHaveLength(1);
  });

  it('gates Global Chat writes to verified accounts with level >= 3', () => {
    expect(chatStore.canWriteGlobal).toBe(false);
    const guestSend = chatStore.sendGlobalMessage('hola');
    expect(guestSend.ok).toBe(false);

    userProfile.isGuest = false;
    userProfile.isAuthenticated = true;
    userProfile.isVerified = true;
    userProfile.level = 2;
    expect(chatStore.canWriteGlobal).toBe(false);
    const lowLvSend = chatStore.sendGlobalMessage('hola');
    expect(lowLvSend.ok).toBe(false);

    userProfile.level = 3;
    expect(chatStore.canWriteGlobal).toBe(true);
  });

  it('filters muted senders and suppresses global unread notifications during active matches', () => {
    gameUI.currentScreen = 'IN_GAME';
    gameUI.matchPhase = 2; // active match
    chatStore.enterRoom();
    expect(chatStore.shouldSuppressGlobalNotifications()).toBe(true);

    chatStore.receiveGlobalMessage({
      id: 'g-match-1',
      region: 'canal_1',
      senderId: 'user-b',
      senderUsername: 'RivalB',
      senderLevel: 5,
      senderPrestige: 0,
      senderRole: 'jugador',
      senderAvatarUrl: null,
      senderAvatarPresetId: 'preset_cyber_01',
      senderFrameId: 'frame_default',
      senderTagId: null,
      content: 'mensaje durante partido',
      createdAt: 2000
    });
    expect(chatStore.unreadByChannel.global).toBe(0);
    expect(chatStore.currentGlobalMessages).toHaveLength(1);

    playerCardStore.toggleMute('user-b', 'RivalB');
    expect(chatStore.currentGlobalMessages).toHaveLength(0);
  });

  it('renders multichannel tabs bar in InGameHUD and ChatBox and switches active channel on click', async () => {
    gameUI.currentScreen = 'IN_GAME';
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
    chatStore.enterRoom();

    const hudView = render(InGameHUD);
    const hudTabs = hudView.container.querySelector('.chat-channel-tabs');
    expect(hudTabs).not.toBeNull();
    expect(hudView.container.querySelector('.chat-resize-handle')).not.toBeNull();
    expect(hudView.container.querySelector('.chat-messages-scroll')).not.toBeNull();

    const globalBtn = Array.from(hudTabs!.querySelectorAll('button')).find((b) =>
      /global/i.test(b.textContent || '')
    );
    expect(globalBtn).toBeDefined();
    await fireEvent.click(globalBtn!);
    expect(chatStore.activeInGameChannel).toBe('global');
    hudView.unmount();

    const chatBoxView = render(ChatBox);
    expect(chatBoxView.container.querySelector('.chat-channel-tabs')).not.toBeNull();
    chatBoxView.unmount();
  });
});
