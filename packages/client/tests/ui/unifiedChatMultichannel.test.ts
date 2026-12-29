import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'svelte/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sharedSignaling } from '../../src/net/SignalingClient.js';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';
import { clubStore } from '../../src/ui/state/ClubStore.svelte.js';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { playerCardStore } from '../../src/ui/state/playerCardStore.svelte.js';
import { presenceStore } from '../../src/ui/state/PresenceStore.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';

function readClientFile(rel: string): string {
  return readFileSync(resolve(process.cwd(), 'src', rel), 'utf8');
}

describe('Phase 2 Unified Multichannel Chat (Sala, Club, Privado, Global)', () => {
  beforeEach(() => {
    chatStore.resetForTests();
    playerCardStore.mutedKeys = new Set();
    presenceStore.friends = [];
    presenceStore.blockedUsers = [];
    clubStore.myClub = null;
    clubStore.members = [];
    gameUI.currentScreen = 'IN_GAME';
    gameUI.matchPhase = 0;
    gameUI.rosterPlayers = [];

    userProfile.id = 'user-me';
    userProfile.username = 'CapitanMe';
    userProfile.isGuest = false;
    userProfile.isAuthenticated = true;
    userProfile.isVerified = true;
    userProfile.level = 6;
    userProfile.prestige = 0;
    userProfile.jwt = 'jwt-token-test';

    vi.spyOn(sharedSignaling, 'ensureConnected').mockResolvedValue(true as any);
    vi.spyOn(sharedSignaling, 'send').mockImplementation(() => true as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('cycles In-Game channels in order room -> club -> dm -> global -> room', () => {
    chatStore.enterRoom();
    expect(chatStore.activeInGameChannel).toBe('room');
    expect(chatStore.cycleInGameChannel()).toBe('club');
    expect(chatStore.cycleInGameChannel()).toBe('dm');
    expect(chatStore.cycleInGameChannel()).toBe('global');
    expect(chatStore.cycleInGameChannel()).toBe('room');
  });

  it('routes /s, /c, /g, /w <nick> <msg>, and /r <msg> accurately while keeping emotes room-only', async () => {
    clubStore.myClub = {
      id: 'club-1',
      name: 'Legacy Cyber FC',
      acronym: 'LCFC',
      crest_id: 'crest_cyber',
      primary_color: '#00e5ff',
      secondary_color: '#0f172a',
      accent_color: '#ffd700',
      outline_color: '#000000',
      kit_home: {} as any,
      kit_away: {} as any,
      description: '',
      president_id: 'user-me',
      club_elo: 1200,
      matches_played: 5,
      wins: 4
    };
    presenceStore.friends = [
      {
        friendshipId: 'f-1',
        userId: 'user-friend',
        username: 'AmigoPro',
        avatarUrl: null,
        avatarPresetId: 'preset_cyber_01',
        equippedFrameId: 'frame_default',
        equippedTagId: null,
        level: 7,
        prestige: 0
      }
    ];

    const roomSent: string[] = [];
    const sendRoomFn = (msg: string) => roomSent.push(msg);

    // /s -> room callback (even if currently on global)
    chatStore.selectInGameChannel('global');
    const rS = chatStore.dispatchMultichannelInput(
      '/s !gg buena',
      chatStore.activeInGameChannel,
      sendRoomFn
    );
    expect(rS).toEqual({ ok: true, routedChannel: 'room' });
    expect(roomSent).toEqual(['!gg buena']);

    // /c -> club channel
    const rC = chatStore.dispatchMultichannelInput('/c vamos equipo', 'room', sendRoomFn);
    expect(rC).toEqual({ ok: true, routedChannel: 'club' });

    // /g -> global channel
    const rG = chatStore.dispatchMultichannelInput('/g buscando amistoso', 'room', sendRoomFn);
    expect(rG).toEqual({ ok: true, routedChannel: 'global' });

    // /w <nick> <msg> -> DM resolved by friend nickname
    const rW = chatStore.dispatchMultichannelInput(
      '/w AmigoPro entras a sala?',
      'room',
      sendRoomFn
    );
    expect(rW).toEqual({ ok: true, routedChannel: 'dm' });
    expect(chatStore.activeDmPeerId).toBe('user-friend');

    // Receive DM from another user -> /r replies to lastReceivedDmPeerId
    chatStore.receiveDirectMessage({
      id: 'dm-in-1',
      senderId: 'user-rival',
      senderUsername: 'RivalTop',
      receiverId: 'user-me',
      content: 'revancha?',
      createdAt: 2000
    });
    const rR = chatStore.dispatchMultichannelInput('/r dale!', 'room', sendRoomFn);
    expect(rR).toEqual({ ok: true, routedChannel: 'dm' });
    expect(chatStore.activeDmPeerId).toBe('user-rival');

    await new Promise((resolveTick) => setTimeout(resolveTick, 0));
    expect(sharedSignaling.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'CLUB_CHAT_SEND', text: 'vamos equipo' })
    );
    expect(sharedSignaling.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'GLOBAL_CHAT_SEND', text: 'buscando amistoso' })
    );
    expect(sharedSignaling.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'DM_SEND',
        receiverId: 'user-friend',
        text: 'entras a sala?'
      })
    );
    expect(sharedSignaling.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'DM_SEND', receiverId: 'user-rival', text: 'dale!' })
    );
  });

  it('universally filters blocked users across Room, Global, Club, and DM channels and persists across LOBBY <-> IN_GAME', () => {
    chatStore.setGlobalRegion('canal_1');
    chatStore.receiveGlobalMessage({
      id: 'g-blk',
      region: 'canal_1',
      senderId: 'u-blk',
      senderUsername: 'ToxicUser',
      senderLevel: 4,
      senderPrestige: 0,
      senderRole: 'jugador',
      senderAvatarUrl: null,
      senderAvatarPresetId: 'preset_cyber_01',
      senderFrameId: 'frame_default',
      senderTagId: null,
      content: 'spam',
      createdAt: 100
    });
    chatStore.receiveClubMessage({
      id: 'c-blk',
      clubId: 'club-1',
      senderId: 'u-blk',
      senderUsername: 'ToxicUser',
      content: 'spam club',
      createdAt: 101
    });
    chatStore.receiveDirectMessage({
      id: 'd-blk',
      senderId: 'u-blk',
      senderUsername: 'ToxicUser',
      receiverId: 'user-me',
      content: 'spam dm',
      createdAt: 102
    });
    chatStore.selectDmRecipient('u-blk', 'ToxicUser');

    expect(chatStore.currentGlobalMessages).toHaveLength(1);
    expect(chatStore.currentClubMessages).toHaveLength(1);
    expect(chatStore.activeDmMessages).toHaveLength(1);

    // Block ToxicUser -> disappears everywhere (Room check, Global, Club, DM, Contacts)
    presenceStore.blockedUsers = [{ userId: 'u-blk', username: 'ToxicUser' }];
    expect(chatStore.isSenderMuted('u-blk', 'ToxicUser')).toBe(true);
    expect(chatStore.currentGlobalMessages).toHaveLength(0);
    expect(chatStore.currentClubMessages).toHaveLength(0);
    expect(chatStore.activeDmMessages).toHaveLength(0);
    expect(chatStore.dmContacts).toHaveLength(0);

    // Unblock -> history preserved across enterRoom / leaveRoom
    presenceStore.blockedUsers = [];
    chatStore.enterRoom();
    chatStore.leaveRoom();
    expect(chatStore.currentGlobalMessages).toHaveLength(1);
    expect(chatStore.currentClubMessages).toHaveLength(1);
    expect(chatStore.activeDmMessages).toHaveLength(1);
  });

  it('compiles InGameHUD, ChatBox, and UnifiedChat with Tab cycling, blur-on-Enter, and zero backdrop-filter blur', () => {
    for (const rel of [
      'ui/hud/InGameHUD.svelte',
      'ui/hud/ChatBox.svelte',
      'ui/components/UnifiedChat.svelte'
    ]) {
      const src = readClientFile(rel);
      expect(src).not.toContain('backdrop-filter: blur');
      const compiled = compile(src, { filename: rel, generate: 'client' });
      expect(compiled.warnings.filter((w) => w.code === 'css_unused_selector')).toEqual([]);
    }

    const hudSrc = readClientFile('ui/hud/InGameHUD.svelte');
    expect(hudSrc).toContain('chatStore.cycleInGameChannel()');
    expect(hudSrc).toContain('chatInputEl?.blur()');
    expect(hudSrc).toContain('dispatchMultichannelInput');

    const chatBoxSrc = readClientFile('ui/hud/ChatBox.svelte');
    expect(chatBoxSrc).toContain('chatStore.cycleInGameChannel()');
    expect(chatBoxSrc).toContain('inputRef?.blur()');
    expect(chatBoxSrc).toContain('dispatchMultichannelInput');

    const socialDrawerSrc = readClientFile('ui/components/SocialDrawer.svelte');
    expect(socialDrawerSrc).not.toContain('backdrop-filter: blur');
    expect(socialDrawerSrc).toContain('presenceStore.searchPlayers');
    expect(socialDrawerSrc).toContain('chatStore.openDmWith');
    const sdCompiled = compile(socialDrawerSrc, {
      filename: 'ui/components/SocialDrawer.svelte',
      generate: 'client'
    });
    expect(sdCompiled.warnings.filter((w) => w.code === 'css_unused_selector')).toEqual([]);
  }, 15_000);

  it('allows superadmin and representante accounts at level 1 to write in Global Chat and calls GLOBAL_CHAT_JOIN via joinGlobalChat', async () => {
    userProfile.role = 'superadmin';
    userProfile.level = 1;
    userProfile.prestige = 0;
    expect(chatStore.canWriteGlobal).toBe(true);

    const sendRes = chatStore.sendGlobalMessage('Aviso staff global');
    expect(sendRes.ok).toBe(true);

    userProfile.role = 'representante';
    expect(chatStore.canWriteGlobal).toBe(true);

    chatStore.setGlobalRegion('canal_2');
    chatStore.joinGlobalChat();
    await Promise.resolve();
    expect(sharedSignaling.send).toHaveBeenCalledWith({
      type: 'GLOBAL_CHAT_JOIN',
      region: 'canal_2'
    });
  });

  it('isolates DM threads strictly per account on logout/account switch (C cannot read A<->B DMs)', () => {
    chatStore.syncSessionOwner('user-a');
    userProfile.id = 'user-a';
    chatStore.receiveDirectMessage({
      id: 'dm-ab-1',
      senderId: 'user-a',
      receiverId: 'user-b',
      content: 'Secreto A->B',
      createdAt: 100
    });
    chatStore.selectDmRecipient('user-b', 'JugadorB');
    expect(chatStore.activeDmMessages).toHaveLength(1);

    // Switch to account C: owner sync clears old state and blocks foreign messages
    userProfile.id = 'user-c';
    chatStore.syncSessionOwner('user-c');
    expect(chatStore.activeDmMessages).toHaveLength(0);
    expect(chatStore.dmContacts).toHaveLength(0);

    // Attempt injecting A<->B DM while logged in as C
    chatStore.receiveDirectMessage({
      id: 'dm-ab-2',
      senderId: 'user-a',
      receiverId: 'user-b',
      content: 'Fuga entre A y B',
      createdAt: 200
    });
    chatStore.selectDmRecipient('user-b', 'JugadorB');
    expect(chatStore.activeDmMessages).toHaveLength(0);
  });
});
