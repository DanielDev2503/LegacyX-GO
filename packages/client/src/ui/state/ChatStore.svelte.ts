import { sharedSignaling } from '../../net/SignalingClient.js';
import { gameUI } from './gameUI.svelte.js';
import { userProfile } from './userProfile.svelte.js';
import { playerCardStore } from './playerCardStore.svelte.js';
import { presenceStore } from './PresenceStore.svelte.js';
import { clubStore } from './ClubStore.svelte.js';

export type ChatChannel = 'room' | 'global' | 'club' | 'dm';
export type LobbyChatChannel = 'global' | 'club' | 'dm';
export type GlobalChatRegion = 'canal_1' | 'canal_2' | 'canal_3';
export const GLOBAL_CHAT_CHANNELS = ['canal_1', 'canal_2', 'canal_3'] as const;

export interface GlobalChatItem {
  id: string;
  region: GlobalChatRegion | string;
  senderId: string;
  senderUsername: string;
  senderLevel: number;
  senderPrestige: number;
  senderRole: string;
  senderAvatarUrl: string | null;
  senderAvatarPresetId: string;
  senderFrameId: string;
  senderTagId: string | null;
  content: string;
  createdAt: number;
  isSystem?: boolean;
}

export interface ClubChatItem {
  id: string;
  clubId: string;
  senderId: string;
  senderUsername: string;
  senderRole?: string;
  senderAvatarUrl?: string | null;
  senderAvatarPresetId?: string;
  senderFrameId?: string;
  senderTagId?: string | null;
  content: string;
  createdAt: number;
}

export interface DirectMessageItem {
  id: string;
  senderId: string;
  senderUsername?: string;
  receiverId: string;
  content: string;
  createdAt: number;
}

export interface DmContactSummary {
  userId: string;
  username: string;
  online: boolean;
  unread: number;
  lastActivityAt: number;
}

const MAX_GLOBAL_HISTORY = 60;
const MAX_CLUB_HISTORY = 150;
const GLOBAL_SLOW_MODE_MS = 4000;
const IN_GAME_CHANNEL_ORDER: readonly ChatChannel[] = ['room', 'club', 'dm', 'global'];

class ChatStore {
  public activeLobbyChannel = $state<LobbyChatChannel>('global');
  public activeInGameChannel = $state<ChatChannel>('room');
  public globalRegion = $state<GlobalChatRegion>('canal_1');
  public isLobbyDockOpen = $state<boolean>(false);
  public isMobileLobbyDrawerOpen = $state<boolean>(false);

  public globalMessagesByRegion = $state<Record<GlobalChatRegion, GlobalChatItem[]>>({
    canal_1: [],
    canal_2: [],
    canal_3: []
  });

  private ownerUserId: string | null = null;

  public clubMessages = $state<ClubChatItem[]>([]);
  public dmThreadsByUserId = $state<Record<string, DirectMessageItem[]>>({});
  public dmUsernamesById = $state<Record<string, string>>({});
  public unreadDmByUserId = $state<Record<string, number>>({});
  public activeDmPeerId = $state<string | null>(null);
  public activeDmPeerName = $state<string>('');
  public lastReceivedDmPeerId = $state<string | null>(null);
  public lastReceivedDmPeerName = $state<string>('');
  public focusInputNonce = $state<number>(0);

  public unreadByChannel = $state<Record<ChatChannel, number>>({
    room: 0,
    global: 0,
    club: 0,
    dm: 0
  });

  public slowModeUntilMs = $state<number>(0);
  public lastGlobalError = $state<string | null>(null);
  public lastClubError = $state<string | null>(null);
  public lastDmError = $state<string | null>(null);
  public mutedUntilNotice = $state<string | null>(null);

  public readonly currentGlobalMessages = $derived.by(() => {
    const raw = this.globalMessagesByRegion[this.globalRegion] ?? [];
    return raw.filter((m) => !this.isSenderMuted(m.senderId, m.senderUsername));
  });

  public readonly currentClubMessages = $derived.by(() => {
    return this.clubMessages.filter((m) => !this.isSenderMuted(m.senderId, m.senderUsername));
  });

  public readonly activeDmMessages = $derived.by(() => {
    const myId = userProfile.id;
    const peerId = this.activeDmPeerId;
    if (!myId || !peerId || peerId === myId) return [];
    const raw = this.dmThreadsByUserId[peerId] ?? [];
    return raw.filter(
      (m) =>
        ((m.senderId === myId && m.receiverId === peerId) ||
          (m.senderId === peerId && m.receiverId === myId)) &&
        !this.isSenderMuted(m.senderId, m.senderUsername)
    );
  });

  public readonly dmContacts = $derived.by((): DmContactSummary[] => {
    const map = new Map<string, DmContactSummary>();
    for (const f of presenceStore.friends) {
      if (this.isSenderMuted(f.userId, f.username)) continue;
      const thread = this.dmThreadsByUserId[f.userId];
      const lastMsg = thread && thread.length > 0 ? thread[thread.length - 1]! : null;
      map.set(f.userId, {
        userId: f.userId,
        username: f.username,
        online: presenceStore.isOnline(f.userId),
        unread: this.unreadDmByUserId[f.userId] ?? 0,
        lastActivityAt: lastMsg ? lastMsg.createdAt : 0
      });
    }
    for (const [peerId, thread] of Object.entries(this.dmThreadsByUserId)) {
      if (this.isSenderMuted(peerId, this.dmUsernamesById[peerId])) continue;
      const lastMsg = thread.length > 0 ? thread[thread.length - 1]! : null;
      const existing = map.get(peerId);
      const nick = existing?.username || this.dmUsernamesById[peerId] || 'Jugador';
      map.set(peerId, {
        userId: peerId,
        username: nick,
        online: presenceStore.isOnline(peerId),
        unread: this.unreadDmByUserId[peerId] ?? 0,
        lastActivityAt: lastMsg ? lastMsg.createdAt : (existing?.lastActivityAt ?? 0)
      });
    }
    return Array.from(map.values()).sort((a, b) => {
      if (b.lastActivityAt !== a.lastActivityAt) return b.lastActivityAt - a.lastActivityAt;
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.username.localeCompare(b.username);
    });
  });

  public readonly canWriteGlobal = $derived(
    !userProfile.isGuest &&
      userProfile.isAuthenticated &&
      userProfile.isVerified &&
      (userProfile.role === 'superadmin' ||
        userProfile.role === 'representante' ||
        userProfile.prestige > 0 ||
        userProfile.level >= 3)
  );

  private listenersWired = false;

  constructor() {
    this.wireSignalingListeners();
  }

  public wireSignalingListeners(): void {
    if (this.listenersWired) return;
    this.listenersWired = true;

    sharedSignaling.on('WELCOME', () => {
      sharedSignaling.send({ type: 'GLOBAL_CHAT_JOIN', region: this.globalRegion });
    });

    sharedSignaling.on('GLOBAL_CHAT_HISTORY', (msg: any) => {
      const region = this.normalizeRegion(msg?.region);
      const list = Array.isArray(msg?.messages) ? msg.messages : [];
      this.globalMessagesByRegion = {
        ...this.globalMessagesByRegion,
        [region]: list.slice(-MAX_GLOBAL_HISTORY)
      };
    });

    sharedSignaling.on('GLOBAL_CHAT_MSG', (msg: any) => {
      const item = msg?.message as GlobalChatItem | undefined;
      if (!item || !item.id) return;
      this.receiveGlobalMessage(item);
    });

    sharedSignaling.on('GLOBAL_CHAT_SYSTEM', (msg: any) => {
      const region = this.normalizeRegion(msg?.region);
      const sysItem: GlobalChatItem = {
        id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        region,
        senderId: 'system',
        senderUsername: 'Sistema',
        senderLevel: 99,
        senderPrestige: 0,
        senderRole: 'superadmin',
        senderAvatarUrl: null,
        senderAvatarPresetId: 'preset_cyber_01',
        senderFrameId: 'frame_default',
        senderTagId: null,
        content: String(msg?.message || ''),
        createdAt: Date.now(),
        isSystem: true
      };
      this.receiveGlobalMessage(sysItem);
    });

    sharedSignaling.on('GLOBAL_CHAT_ERROR', (msg: any) => {
      this.lastGlobalError = String(msg?.error || 'No se pudo enviar el mensaje global.');
      if (msg?.code === 'SLOW_MODE' && typeof msg?.retryAfterMs === 'number') {
        this.slowModeUntilMs = Date.now() + msg.retryAfterMs;
      }
    });

    sharedSignaling.on('GLOBAL_CHAT_MUTE_NOTICE', (msg: any) => {
      this.mutedUntilNotice = String(msg?.message || 'Has sido silenciado en el Chat Global.');
      this.lastGlobalError = this.mutedUntilNotice;
    });

    sharedSignaling.on('CLUB_CHAT_HISTORY', (msg: any) => {
      const list = Array.isArray(msg?.messages) ? (msg.messages as ClubChatItem[]) : [];
      this.clubMessages = list.slice(-MAX_CLUB_HISTORY);
    });

    sharedSignaling.on('CLUB_CHAT_MSG', (msg: any) => {
      const item = msg?.message as ClubChatItem | undefined;
      if (!item?.id) return;
      this.receiveClubMessage(item);
    });

    sharedSignaling.on('CLUB_CHAT_ERROR', (msg: any) => {
      this.lastClubError = String(msg?.error || 'No se pudo enviar al chat del club.');
    });

    sharedSignaling.on('DM_HISTORY', (msg: any) => {
      const myId = userProfile.id;
      const peerId = String(msg?.peerUserId || '').trim();
      if (!myId || !peerId || peerId === myId) return;
      if (typeof msg?.ownerUserId === 'string' && msg.ownerUserId && msg.ownerUserId !== myId)
        return;
      const rawList = Array.isArray(msg?.messages) ? (msg.messages as DirectMessageItem[]) : [];
      const list = rawList.filter(
        (m) =>
          (m.senderId === myId && m.receiverId === peerId) ||
          (m.senderId === peerId && m.receiverId === myId)
      );
      this.dmThreadsByUserId = {
        ...this.dmThreadsByUserId,
        [peerId]: list.slice(-80)
      };
      this.syncDmPresencePeers();
    });

    sharedSignaling.on('DM_MSG', (msg: any) => {
      const item = msg?.message as DirectMessageItem | undefined;
      if (!item?.id) return;
      this.receiveDirectMessage(item);
    });

    sharedSignaling.on('DM_ERROR', (msg: any) => {
      this.lastDmError = String(msg?.error || 'No se pudo enviar el mensaje privado.');
    });

    sharedSignaling.on('DM_CONVERSATIONS', (msg: any) => {
      const myId = userProfile.id;
      if (!myId) {
        this.resetSession();
        return;
      }
      if (typeof msg?.ownerUserId === 'string' && msg.ownerUserId && msg.ownerUserId !== myId)
        return;
      this.ownerUserId = myId;
      const threads = (msg?.threadsByPeerId ?? {}) as Record<string, DirectMessageItem[]>;
      const names = (msg?.usernamesById ?? {}) as Record<string, string>;
      const nextNames: Record<string, string> = {};
      for (const [uid, uname] of Object.entries(names)) {
        if (uid && uid !== myId && typeof uname === 'string' && uname) {
          nextNames[uid] = uname;
        }
      }
      this.dmUsernamesById = nextNames;
      const nextThreads: Record<string, DirectMessageItem[]> = {};
      for (const [peerId, items] of Object.entries(threads)) {
        if (!peerId || peerId === myId || !Array.isArray(items) || items.length === 0) continue;
        const validItems = items.filter(
          (m) =>
            (m.senderId === myId && m.receiverId === peerId) ||
            (m.senderId === peerId && m.receiverId === myId)
        );
        if (validItems.length === 0) continue;
        const byId = new Map<string, DirectMessageItem>();
        for (const m of validItems) byId.set(m.id, m);
        nextThreads[peerId] = Array.from(byId.values())
          .sort((a, b) => a.createdAt - b.createdAt)
          .slice(-80);
      }
      this.dmThreadsByUserId = nextThreads;
      this.syncDmPresencePeers();
    });
  }

  private syncDmPresencePeers(): void {
    const peers = new Set<string>();
    const myId = userProfile.id;
    for (const peerId of Object.keys(this.dmThreadsByUserId)) {
      if (peerId && peerId !== myId) peers.add(peerId);
    }
    if (this.activeDmPeerId && this.activeDmPeerId !== myId) {
      peers.add(this.activeDmPeerId);
    }
    presenceStore.setDmPeerIds(peers);
  }

  private async getFreshToken(): Promise<string | undefined> {
    const resolved = await userProfile.resolveFreshToken().catch(() => null);
    return resolved || userProfile.jwt || undefined;
  }

  public joinGlobalChat(): void {
    void sharedSignaling
      .ensureConnected()
      .then(() => {
        sharedSignaling.send({ type: 'GLOBAL_CHAT_JOIN', region: this.globalRegion });
      })
      .catch(() => {});
  }

  public loadRecentDmConversations(): void {
    if (userProfile.isGuest || !userProfile.isAuthenticated || !userProfile.jwt) return;
    void Promise.all([this.getFreshToken(), sharedSignaling.ensureConnected()])
      .then(([token]) => {
        if (!token) return;
        sharedSignaling.send({
          type: 'DM_CONVERSATIONS_REQ',
          accessToken: token
        });
      })
      .catch(() => {});
  }

  public normalizeRegion(raw?: string | null): GlobalChatRegion {
    const clean = String(raw || '')
      .trim()
      .toLowerCase();
    if (clean === 'canal_1' || clean === 'canal 1' || clean === '1' || clean === 'latam')
      return 'canal_1';
    if (clean === 'canal_2' || clean === 'canal 2' || clean === '2' || clean === 'na')
      return 'canal_2';
    if (clean === 'canal_3' || clean === 'canal 3' || clean === '3' || clean === 'eu')
      return 'canal_3';
    return 'canal_1';
  }

  public shouldSuppressGlobalNotifications(): boolean {
    const inMatch = gameUI.currentScreen === 'IN_GAME' && gameUI.matchPhase !== 0;
    if (!inMatch) return false;
    if (gameUI.roomType === 'ranked' && gameUI.settings.muteGlobalChatInMatch !== false) {
      return true;
    }
    return Boolean(gameUI.settings.muteGlobalChatInMatch);
  }

  public receiveGlobalMessage(item: GlobalChatItem): void {
    const region = this.normalizeRegion(item.region);
    const existing = this.globalMessagesByRegion[region] ?? [];
    if (existing.some((m) => m.id === item.id)) return;
    const next = [...existing, item].slice(-MAX_GLOBAL_HISTORY);
    this.globalMessagesByRegion = {
      ...this.globalMessagesByRegion,
      [region]: next
    };

    const isMutedSender = this.isSenderMuted(item.senderId, item.senderUsername);
    const isSelf = Boolean(userProfile.id && item.senderId === userProfile.id);
    const viewingGlobalInLobby =
      gameUI.currentScreen === 'LOBBY' &&
      this.activeLobbyChannel === 'global' &&
      (this.isLobbyDockOpen || this.isMobileLobbyDrawerOpen);
    const viewingGlobalInGame =
      gameUI.currentScreen === 'IN_GAME' && this.activeInGameChannel === 'global';

    if (
      !isSelf &&
      !isMutedSender &&
      !viewingGlobalInLobby &&
      !viewingGlobalInGame &&
      !this.shouldSuppressGlobalNotifications()
    ) {
      this.unreadByChannel = {
        ...this.unreadByChannel,
        global: this.unreadByChannel.global + 1
      };
    }
  }

  public receiveClubMessage(item: ClubChatItem): void {
    if (this.clubMessages.some((m) => m.id === item.id)) return;
    this.clubMessages = [...this.clubMessages, item].slice(-MAX_CLUB_HISTORY);

    const isSelf = Boolean(userProfile.id && item.senderId === userProfile.id);
    if (isSelf || this.isSenderMuted(item.senderId, item.senderUsername)) return;

    const viewingClub =
      (gameUI.currentScreen === 'LOBBY' &&
        this.activeLobbyChannel === 'club' &&
        (this.isLobbyDockOpen || this.isMobileLobbyDrawerOpen)) ||
      (gameUI.currentScreen === 'IN_GAME' && this.activeInGameChannel === 'club');
    if (!viewingClub) {
      this.unreadByChannel = {
        ...this.unreadByChannel,
        club: this.unreadByChannel.club + 1
      };
    }
  }

  public receiveDirectMessage(item: DirectMessageItem): void {
    const myId = userProfile.id;
    if (!myId) return;
    if (item.senderId !== myId && item.receiverId !== myId) return;
    const peerId = item.senderId === myId ? item.receiverId : item.senderId;
    if (!peerId || peerId === myId) return;

    const isSelf = Boolean(myId && item.senderId === myId);
    if (!isSelf && this.isSenderMuted(item.senderId, item.senderUsername)) {
      return;
    }

    if (!isSelf && item.senderUsername) {
      this.dmUsernamesById = { ...this.dmUsernamesById, [peerId]: item.senderUsername };
      this.lastReceivedDmPeerId = peerId;
      this.lastReceivedDmPeerName = item.senderUsername;
    }

    const existing = this.dmThreadsByUserId[peerId] ?? [];
    if (existing.some((m) => m.id === item.id)) return;
    this.dmThreadsByUserId = {
      ...this.dmThreadsByUserId,
      [peerId]: [...existing, item].slice(-80)
    };

    if (!this.activeDmPeerId) {
      this.activeDmPeerId = peerId;
      this.activeDmPeerName = this.dmUsernamesById[peerId] || item.senderUsername || 'Jugador';
    }
    this.syncDmPresencePeers();

    if (!isSelf) {
      const viewingPeerDm =
        ((gameUI.currentScreen === 'LOBBY' &&
          this.activeLobbyChannel === 'dm' &&
          (this.isLobbyDockOpen || this.isMobileLobbyDrawerOpen)) ||
          (gameUI.currentScreen === 'IN_GAME' && this.activeInGameChannel === 'dm')) &&
        this.activeDmPeerId === peerId;

      if (!viewingPeerDm) {
        this.unreadDmByUserId = {
          ...this.unreadDmByUserId,
          [peerId]: (this.unreadDmByUserId[peerId] ?? 0) + 1
        };
        this.unreadByChannel = {
          ...this.unreadByChannel,
          dm: this.unreadByChannel.dm + 1
        };
      }
    }
  }

  public joinClubChat(): void {
    if (
      userProfile.isGuest ||
      !userProfile.isAuthenticated ||
      !userProfile.jwt ||
      !clubStore.myClub
    )
      return;
    void Promise.all([this.getFreshToken(), sharedSignaling.ensureConnected()])
      .then(([token]) => {
        sharedSignaling.send({
          type: 'CLUB_CHAT_JOIN',
          accessToken: token
        });
      })
      .catch(() => {});
  }

  public openDmWith(userId: string, username: string): void {
    if (!userId) return;
    this.activeDmPeerId = userId;
    this.activeDmPeerName = username;
    this.dmUsernamesById = { ...this.dmUsernamesById, [userId]: username };
    this.syncDmPresencePeers();
    this.unreadDmByUserId = { ...this.unreadDmByUserId, [userId]: 0 };
    this.activeLobbyChannel = 'dm';
    this.activeInGameChannel = 'dm';
    this.unreadByChannel = { ...this.unreadByChannel, dm: 0 };
    if (gameUI.currentScreen === 'LOBBY') {
      this.isMobileLobbyDrawerOpen = true;
    }
    this.focusInputNonce++;
    if (userProfile.jwt) {
      void Promise.all([this.getFreshToken(), sharedSignaling.ensureConnected()])
        .then(([token]) => {
          if (!token) return;
          sharedSignaling.send({
            type: 'DM_HISTORY_REQ',
            accessToken: token,
            peerUserId: userId
          });
        })
        .catch(() => {});
    }
  }

  public selectDmRecipient(userId: string, username: string): void {
    this.activeDmPeerId = userId;
    this.activeDmPeerName = username;
    this.dmUsernamesById = { ...this.dmUsernamesById, [userId]: username };
    this.syncDmPresencePeers();
    const clearedCount = this.unreadDmByUserId[userId] ?? 0;
    this.unreadDmByUserId = { ...this.unreadDmByUserId, [userId]: 0 };
    this.unreadByChannel = {
      ...this.unreadByChannel,
      dm: Math.max(0, this.unreadByChannel.dm - clearedCount)
    };
    if (userProfile.jwt) {
      void Promise.all([this.getFreshToken(), sharedSignaling.ensureConnected()])
        .then(([token]) => {
          if (!token) return;
          sharedSignaling.send({
            type: 'DM_HISTORY_REQ',
            accessToken: token,
            peerUserId: userId
          });
        })
        .catch(() => {});
    }
  }

  public setGlobalRegion(region: GlobalChatRegion | string): void {
    const next = this.normalizeRegion(region);
    this.globalRegion = next;
    this.lastGlobalError = null;
    void sharedSignaling
      .ensureConnected()
      .then(() => {
        sharedSignaling.send({ type: 'GLOBAL_CHAT_JOIN', region: next });
      })
      .catch(() => {});
  }

  public enterRoom(): void {
    this.activeInGameChannel = 'room';
    this.unreadByChannel = { ...this.unreadByChannel, room: 0 };
  }

  public leaveRoom(): void {
    // Preserva historial y no leídos de Global/Club/DM entre IN_GAME <-> LOBBY
    this.activeInGameChannel = 'room';
    this.unreadByChannel = { ...this.unreadByChannel, room: 0 };
  }

  public selectInGameChannel(channel: ChatChannel): void {
    this.activeInGameChannel = channel;
    this.unreadByChannel = { ...this.unreadByChannel, [channel]: 0 };
    if (channel === 'global') {
      void sharedSignaling
        .ensureConnected()
        .then(() => {
          sharedSignaling.send({ type: 'GLOBAL_CHAT_JOIN', region: this.globalRegion });
        })
        .catch(() => {});
    } else if (channel === 'club') {
      this.joinClubChat();
    }
  }

  public cycleInGameChannel(): ChatChannel {
    const idx = IN_GAME_CHANNEL_ORDER.indexOf(this.activeInGameChannel);
    const next = IN_GAME_CHANNEL_ORDER[(idx + 1) % IN_GAME_CHANNEL_ORDER.length]!;
    this.selectInGameChannel(next);
    return next;
  }

  public selectLobbyChannel(channel: LobbyChatChannel): void {
    this.activeLobbyChannel = channel;
    this.unreadByChannel = { ...this.unreadByChannel, [channel]: 0 };
    if (channel === 'global') {
      this.joinGlobalChat();
    } else if (channel === 'club') {
      this.joinClubChat();
    } else if (channel === 'dm') {
      this.loadRecentDmConversations();
    }
  }

  public sendGlobalMessage(
    rawText: string,
    nowMs: number = Date.now()
  ): { ok: boolean; error?: string } {
    this.lastGlobalError = null;
    if (userProfile.isGuest || !userProfile.isAuthenticated || !userProfile.isVerified) {
      const err = 'Solo cuentas verificadas pueden escribir en el Chat Global.';
      this.lastGlobalError = err;
      return { ok: false, error: err };
    }
    const isStaff = userProfile.role === 'superadmin' || userProfile.role === 'representante';
    if (!isStaff && userProfile.prestige === 0 && userProfile.level < 3) {
      const err = 'Alcanza Nivel 3 para escribir en el Chat Global.';
      this.lastGlobalError = err;
      return { ok: false, error: err };
    }
    const clean = rawText.trim();
    if (!clean) return { ok: false, error: 'Mensaje vacío.' };
    if (clean.length > 240) {
      const err = 'Máximo 240 caracteres en Chat Global.';
      this.lastGlobalError = err;
      return { ok: false, error: err };
    }
    if (nowMs < this.slowModeUntilMs && !clean.startsWith('/mute')) {
      const secs = Math.ceil((this.slowModeUntilMs - nowMs) / 1000);
      const err = `Modo lento: espera ${secs}s para volver a escribir.`;
      this.lastGlobalError = err;
      return { ok: false, error: err };
    }

    if (!clean.startsWith('/mute')) {
      this.slowModeUntilMs = nowMs + GLOBAL_SLOW_MODE_MS;
    }

    void Promise.all([this.getFreshToken(), sharedSignaling.ensureConnected()])
      .then(([token]) => {
        sharedSignaling.send({
          type: 'GLOBAL_CHAT_SEND',
          region: this.globalRegion,
          text: clean,
          accessToken: token,
          level: userProfile.level,
          prestige: userProfile.prestige
        });
      })
      .catch(() => {});

    return { ok: true };
  }

  public sendClubMessage(rawText: string): { ok: boolean; error?: string } {
    this.lastClubError = null;
    if (userProfile.isGuest || !userProfile.isAuthenticated || !userProfile.isVerified) {
      const err = 'Requiere cuenta verificada para usar el Chat de Club.';
      this.lastClubError = err;
      return { ok: false, error: err };
    }
    if (!clubStore.myClub) {
      const err = 'No perteneces a ningún Club.';
      this.lastClubError = err;
      return { ok: false, error: err };
    }
    const clean = rawText.trim();
    if (!clean || clean.length > 400) {
      const err = 'Mensaje de club inválido (1-400 caracteres).';
      this.lastClubError = err;
      return { ok: false, error: err };
    }

    void Promise.all([this.getFreshToken(), sharedSignaling.ensureConnected()])
      .then(([token]) => {
        sharedSignaling.send({
          type: 'CLUB_CHAT_SEND',
          accessToken: token,
          text: clean
        });
      })
      .catch(() => {});

    return { ok: true };
  }

  public sendDirectMessage(
    targetUserId: string | null | undefined,
    rawText: string
  ): { ok: boolean; error?: string } {
    this.lastDmError = null;
    if (userProfile.isGuest || !userProfile.isAuthenticated || !userProfile.isVerified) {
      const err = 'Requiere cuenta verificada para enviar mensajes privados.';
      this.lastDmError = err;
      return { ok: false, error: err };
    }
    const uid = String(targetUserId || '').trim();
    if (!uid) {
      const err = 'Selecciona un destinatario para el mensaje privado.';
      this.lastDmError = err;
      return { ok: false, error: err };
    }
    const clean = rawText.trim();
    if (!clean || clean.length > 400) {
      const err = 'El mensaje privado debe tener entre 1 y 400 caracteres.';
      this.lastDmError = err;
      return { ok: false, error: err };
    }

    void Promise.all([this.getFreshToken(), sharedSignaling.ensureConnected()])
      .then(([token]) => {
        sharedSignaling.send({
          type: 'DM_SEND',
          accessToken: token,
          receiverId: uid,
          text: clean
        });
      })
      .catch(() => {});

    return { ok: true };
  }

  public resolveTargetByNickname(nick: string): { userId: string; username: string } | null {
    const clean = nick.trim().toLowerCase();
    if (!clean) return null;

    for (const c of this.dmContacts) {
      if (c.username.toLowerCase() === clean) return { userId: c.userId, username: c.username };
    }
    for (const f of presenceStore.friends) {
      if (f.username.toLowerCase() === clean) return { userId: f.userId, username: f.username };
    }
    for (const m of clubStore.members) {
      if (m.username.toLowerCase() === clean) return { userId: m.userId, username: m.username };
    }
    for (const r of gameUI.rosterPlayers) {
      const rName = (r.name || r.nickname || '').toLowerCase();
      if (rName === clean && r.accountId) {
        return { userId: r.accountId, username: r.name || r.nickname };
      }
    }
    return null;
  }

  public dispatchMultichannelInput(
    rawText: string,
    activeChannel: ChatChannel,
    sendRoomFn: (text: string) => void
  ): { ok: boolean; routedChannel: ChatChannel; error?: string } {
    const trimmed = rawText.trim();
    if (!trimmed) return { ok: false, routedChannel: activeChannel, error: 'Mensaje vacío.' };

    if (/^\/s\s+/i.test(trimmed)) {
      const body = trimmed.replace(/^\/s\s+/i, '').trim();
      if (!body) return { ok: false, routedChannel: 'room', error: 'Mensaje vacío.' };
      sendRoomFn(body);
      return { ok: true, routedChannel: 'room' };
    }
    if (/^\/c\s+/i.test(trimmed)) {
      const body = trimmed.replace(/^\/c\s+/i, '').trim();
      const res = this.sendClubMessage(body);
      return { ...res, routedChannel: 'club' };
    }
    if (/^\/g\s+/i.test(trimmed)) {
      const body = trimmed.replace(/^\/g\s+/i, '').trim();
      const res = this.sendGlobalMessage(body);
      return { ...res, routedChannel: 'global' };
    }
    if (/^\/w\s+/i.test(trimmed)) {
      const rest = trimmed.replace(/^\/w\s+/i, '').trim();
      const spIdx = rest.indexOf(' ');
      if (spIdx <= 0) {
        this.lastDmError = 'Uso: /w <nick> <mensaje>';
        return { ok: false, routedChannel: 'dm', error: this.lastDmError };
      }
      const targetNick = rest.slice(0, spIdx).trim();
      const body = rest.slice(spIdx + 1).trim();
      const resolved = this.resolveTargetByNickname(targetNick);
      if (!resolved) {
        this.lastDmError = `No se encontró el usuario "${targetNick}".`;
        return { ok: false, routedChannel: 'dm', error: this.lastDmError };
      }
      this.activeDmPeerId = resolved.userId;
      this.activeDmPeerName = resolved.username;
      this.dmUsernamesById = { ...this.dmUsernamesById, [resolved.userId]: resolved.username };
      this.syncDmPresencePeers();
      if (!this.dmThreadsByUserId[resolved.userId] && userProfile.jwt) {
        void Promise.all([this.getFreshToken(), sharedSignaling.ensureConnected()])
          .then(([token]) => {
            if (!token) return;
            sharedSignaling.send({
              type: 'DM_HISTORY_REQ',
              accessToken: token,
              peerUserId: resolved.userId
            });
          })
          .catch(() => {});
      }
      const res = this.sendDirectMessage(resolved.userId, body);
      return { ...res, routedChannel: 'dm' };
    }
    if (/^\/r\s+/i.test(trimmed)) {
      const body = trimmed.replace(/^\/r\s+/i, '').trim();
      if (!this.lastReceivedDmPeerId) {
        this.lastDmError = 'No hay ningún mensaje privado reciente al cual responder.';
        return { ok: false, routedChannel: 'dm', error: this.lastDmError };
      }
      this.activeDmPeerId = this.lastReceivedDmPeerId;
      this.activeDmPeerName = this.lastReceivedDmPeerName || 'Jugador';
      const res = this.sendDirectMessage(this.lastReceivedDmPeerId, body);
      return { ...res, routedChannel: 'dm' };
    }

    if (activeChannel === 'global') {
      const res = this.sendGlobalMessage(trimmed);
      return { ...res, routedChannel: 'global' };
    }
    if (activeChannel === 'club') {
      const res = this.sendClubMessage(trimmed);
      return { ...res, routedChannel: 'club' };
    }
    if (activeChannel === 'dm') {
      const res = this.sendDirectMessage(this.activeDmPeerId, trimmed);
      return { ...res, routedChannel: 'dm' };
    }
    sendRoomFn(trimmed);
    return { ok: true, routedChannel: 'room' };
  }

  public isSenderMuted(accountId?: string | null, nickname?: string | null): boolean {
    return (
      playerCardStore.isMuted(accountId, nickname) || presenceStore.isBlocked(accountId, nickname)
    );
  }

  public toggleLobbyDock(force?: boolean): void {
    this.isLobbyDockOpen = typeof force === 'boolean' ? force : !this.isLobbyDockOpen;
  }

  public toggleMobileDrawer(force?: boolean): void {
    const next = typeof force === 'boolean' ? force : !this.isMobileLobbyDrawerOpen;
    this.isMobileLobbyDrawerOpen = next;
    if (next) {
      this.unreadByChannel = { ...this.unreadByChannel, [this.activeLobbyChannel]: 0 };
    }
  }

  public syncSessionOwner(accountId: string | null): void {
    const next =
      typeof accountId === 'string' && accountId.trim().length > 0 ? accountId.trim() : null;
    if (this.ownerUserId !== next) {
      this.resetSession();
      this.ownerUserId = next;
    }
  }

  public resetSession(): void {
    this.clubMessages = [];
    this.dmThreadsByUserId = {};
    this.dmUsernamesById = {};
    this.unreadDmByUserId = {};
    this.activeDmPeerId = null;
    this.activeDmPeerName = '';
    this.lastReceivedDmPeerId = null;
    this.lastReceivedDmPeerName = '';
    this.unreadByChannel = { ...this.unreadByChannel, club: 0, dm: 0 };
    this.slowModeUntilMs = 0;
    this.lastGlobalError = null;
    this.lastClubError = null;
    this.lastDmError = null;
    this.mutedUntilNotice = null;
    this.ownerUserId = null;
    presenceStore.setDmPeerIds([]);
  }

  public resetForTests(): void {
    this.activeLobbyChannel = 'global';
    this.activeInGameChannel = 'room';
    this.globalRegion = 'canal_1';
    this.globalMessagesByRegion = { canal_1: [], canal_2: [], canal_3: [] };
    this.resetSession();
    this.unreadByChannel = { room: 0, global: 0, club: 0, dm: 0 };
  }
}

export const chatStore = new ChatStore();
