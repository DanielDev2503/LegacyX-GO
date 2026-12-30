/**
 * Contrato JSON de señalización (WebSocket) compartido entre @legacyx/server y @legacyx/client.
 * Sólo metadatos de emparejamiento, chat, presencia y progresión: el tráfico de juego viaja por DataChannel binario.
 * Tipos planos sin DOM ni Node para que @legacyx/core siga siendo isomórfico y sin dependencias.
 */
import type {
  ClubChatMessageRecord,
  DirectMessageRecord,
  GlobalChatMessage,
  GlobalChatRegion,
  MatchProgressionParticipant,
  MatchProgressionPlayerResult,
  UserPresenceRecord,
  UserPresenceStatus
} from './DomainDtos.js';
export type RoomCategory = 'casual' | 'ranked';
export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}
export interface SessionDescription {
  type: string;
  sdp?: string;
}
export interface IceCandidate {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}
export interface SignalData {
  sdp?: SessionDescription;
  candidate?: IceCandidate;
}
export interface RoomConfigPayload {
  name?: string;
  maxPlayers?: number;
  password?: string | null;
  isPrivate?: boolean;
  isPublic?: boolean;
  isDedicated?: boolean;
  timeLimit?: number;
  scoreLimit?: number;
  teamsLocked?: boolean;
  stadiumId?: string;
  stadium?: string;
  roomType?: RoomCategory;
  timeZone?: string;
  countryCode?: string;
  captchaToken?: string;
  playerCount?: number;
  currentPlayers?: number;
}
export interface RoomSummary {
  id: string;
  name: string;
  stadiumId: string;
  hostPeerId?: string;
  maxPlayers: number;
  currentPlayers: number;
  hasPassword: boolean;
  isLocked: boolean;
  createdAt: number;
  isDedicated?: boolean;
  roomType?: RoomCategory;
  countryCode?: string;
  hostPingMs?: number;
  hostReconnecting?: boolean;
}
export interface RankedParticipantStat {
  userId: string;
  team: 'red' | 'blue';
  goals: number;
  assists: number;
  saves: number;
  isMvp: boolean;
  elo?: number;
}
export type SignalType = 'SIGNAL_OFFER' | 'SIGNAL_ANSWER' | 'SIGNAL_ICE_CANDIDATE';
export type LegacySignalType =
  'OFFER' | 'offer' | 'ANSWER' | 'answer' | 'SIGNAL_ICE' | 'ICE_CANDIDATE' | 'ice_candidate';

export interface ClientSignalEnvelopeBase {
  peerId?: string;
  clientSessionId?: string;
  userId?: string | null;
  accessToken?: string;
}

/**
 * Discriminated union of all inbound client -> server WebSocket signaling messages.
 * Includes canonical uppercase event types and explicitly typed deprecated lowercase aliases
 * for backward compatibility with older deployed web/Capacitor clients.
 */
export type ClientSignalMessage =
  | (ClientSignalEnvelopeBase & { type: 'GET_ICE_CONFIG' | 'REQUEST_ICE_CONFIG' })
  | (ClientSignalEnvelopeBase & {
      type: 'HEARTBEAT' | 'PING' | 'ping';
      timestamp?: number;
      clientSentAt?: number;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'PONG' | 'pong';
      timestamp?: number;
      clientSentAt?: number;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'ROOM_PING_PROBE';
      roomId: string;
      probeId?: string;
      clientSentAt?: number;
      t0?: number;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'PONG_PROBE';
      roomId?: string;
      requesterId?: string;
      probeId?: string;
      clientSentAt?: number;
      t0?: number;
    })
  | (ClientSignalEnvelopeBase & { type: 'REPORT_PING'; pingMs: number })
  | (ClientSignalEnvelopeBase & {
      type: 'ROOM_CREATE' | 'CREATE_ROOM' | 'create_room' | 'REGISTER_HOST' | 'register_host';
      name?: string;
      stadiumId?: string;
      stadium?: string;
      maxPlayers?: number;
      password?: string;
      isPublic?: boolean;
      isPrivate?: boolean;
      isDedicated?: boolean;
      dedicatedSecret?: string;
      captchaToken?: string;
      roomType?: RoomCategory;
      timeZone?: string;
      countryCode?: string;
      config?: RoomConfigPayload;
      roomConfig?: RoomConfigPayload;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'RECLAIM_ROOM';
      roomId: string;
      reclaimToken?: string;
      previousPeerId?: string;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'UPDATE_ROOM' | 'update_room' | 'UPDATE_ROOM_COUNT' | 'update_room_count';
      roomId?: string;
      name?: string;
      stadiumId?: string;
      stadium?: string;
      maxPlayers?: number;
      playerCount?: number;
      currentPlayers?: number;
      password?: string | null;
      isPrivate?: boolean;
      hostPingMs?: number;
      config?: RoomConfigPayload;
      roomConfig?: RoomConfigPayload;
    })
  | (ClientSignalEnvelopeBase & { type: 'AUTH_LOGOUT' })
  | (ClientSignalEnvelopeBase & {
      type: 'AUTH_SESSION' | 'SET_USER_ID';
      singleSession?: boolean;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'GLOBAL_CHAT_JOIN';
      region?: GlobalChatRegion | string;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'GLOBAL_CHAT_SEND';
      region?: GlobalChatRegion | string;
      text: string;
      presetKey?: string;
      nickname?: string;
      level?: number;
      prestige?: number;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'GLOBAL_CHAT_MUTE';
      targetUserId?: string;
      targetUsername?: string;
      minutes?: number;
      reason?: string;
    })
  | (ClientSignalEnvelopeBase & {
      type:
        | 'IDENTIFY'
        | 'ROOM_LIST'
        | 'room_list'
        | 'LIST_ROOMS'
        | 'list_rooms'
        | 'GET_ROOMS'
        | 'JOIN_LOBBY';
      singleSession?: boolean;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'ROOM_JOIN' | 'JOIN_ROOM' | 'join_room';
      roomId: string;
      password?: string;
      nickname?: string;
      isGuest?: boolean;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'RANKED_MATCH_START';
      roomId: string;
      stadiumId?: string;
      participantUserIds?: string[];
    })
  | (ClientSignalEnvelopeBase & {
      type: 'START_MATCH_TOKEN';
      roomId?: string;
      stadiumId?: string;
      participantUserIds?: string[];
    })
  | (ClientSignalEnvelopeBase & {
      type: 'REPORT_MATCH_PROGRESSION';
      roomId?: string;
      matchToken: string;
      isPracticeMode?: boolean;
      durationSeconds: number;
      participants: MatchProgressionParticipant[];
    })
  | (ClientSignalEnvelopeBase & {
      type: 'RANKED_MATCH_REPORT';
      roomId: string;
      matchToken: string;
      stadiumId?: string;
      durationSeconds: number;
      redScore: number;
      blueScore: number;
      winner: 'red' | 'blue' | 'draw';
      status?: 'COMPLETED' | 'ABORTED';
      participants: RankedParticipantStat[];
    })
  | (ClientSignalEnvelopeBase & {
      type: 'ROOM_LEAVE' | 'LEAVE_ROOM' | 'leave_room' | 'CLOSE_ROOM' | 'close_room';
      roomId?: string;
    })
  | (ClientSignalEnvelopeBase & {
      type: SignalType | LegacySignalType;
      roomId?: string;
      senderPeerId?: string;
      targetId?: string;
      targetPeerId?: string;
      data?: SignalData;
      sdp?: SessionDescription;
      candidate?: IceCandidate;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'SIGNAL';
      targetId?: string;
      targetPeerId?: string;
      data: unknown;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'RTC_PING_SIGNAL';
      roomId: string;
      probeId: string;
      targetPeerId?: string;
      data: unknown;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'ROOM_MODERATION_ACTION';
      roomId?: string;
      action: 'kick' | 'ban';
      targetPeerId: string;
      targetUserId?: string;
      reason?: string;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'VERIFY_SUPERADMIN_ROOM_ADMIN';
      roomId?: string;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'PRESENCE_UPDATE';
      username?: string;
      status: UserPresenceStatus;
      roomId?: string;
      roomName?: string;
      isLocked?: boolean;
      isFull?: boolean;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'PRESENCE_SUBSCRIBE' | 'PRESENCE_REQ';
      userIds?: string[];
    })
  | (ClientSignalEnvelopeBase & { type: 'CLUB_CHAT_JOIN' })
  | (ClientSignalEnvelopeBase & {
      type: 'CLUB_CHAT_SEND';
      text: string;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'DM_SEND';
      receiverId: string;
      text: string;
    })
  | (ClientSignalEnvelopeBase & {
      type: 'DM_HISTORY_REQ';
      peerUserId: string;
    })
  | (ClientSignalEnvelopeBase & { type: 'DM_CONVERSATIONS_REQ' });

/**
 * Normalized inbound client message whose `type` has been uppercased by the server router.
 * Preserves `rawType` when forwarding WebRTC legacy signal aliases verbatim.
 */
export type NormalizedClientSignalMessage = {
  [M in ClientSignalMessage as Uppercase<M['type']>]: Omit<M, 'type'> & {
    type: Uppercase<M['type']>;
    rawType?: string;
  };
}[Uppercase<ClientSignalMessage['type']>];

export type NormalizedClientSignalType = NormalizedClientSignalMessage['type'];

const KNOWN_NORMALIZED_CLIENT_TYPES: ReadonlySet<string> = new Set<NormalizedClientSignalType>([
  'GET_ICE_CONFIG',
  'REQUEST_ICE_CONFIG',
  'HEARTBEAT',
  'PING',
  'PONG',
  'ROOM_PING_PROBE',
  'PONG_PROBE',
  'REPORT_PING',
  'CREATE_ROOM',
  'ROOM_CREATE',
  'REGISTER_HOST',
  'RECLAIM_ROOM',
  'UPDATE_ROOM',
  'UPDATE_ROOM_COUNT',
  'AUTH_LOGOUT',
  'AUTH_SESSION',
  'SET_USER_ID',
  'GLOBAL_CHAT_JOIN',
  'GLOBAL_CHAT_SEND',
  'GLOBAL_CHAT_MUTE',
  'IDENTIFY',
  'ROOM_LIST',
  'LIST_ROOMS',
  'GET_ROOMS',
  'JOIN_LOBBY',
  'ROOM_JOIN',
  'JOIN_ROOM',
  'RANKED_MATCH_START',
  'START_MATCH_TOKEN',
  'REPORT_MATCH_PROGRESSION',
  'RANKED_MATCH_REPORT',
  'ROOM_LEAVE',
  'LEAVE_ROOM',
  'CLOSE_ROOM',
  'SIGNAL_OFFER',
  'OFFER',
  'SIGNAL_ANSWER',
  'ANSWER',
  'SIGNAL_ICE_CANDIDATE',
  'SIGNAL_ICE',
  'ICE_CANDIDATE',
  'SIGNAL',
  'RTC_PING_SIGNAL',
  'ROOM_MODERATION_ACTION',
  'VERIFY_SUPERADMIN_ROOM_ADMIN',
  'PRESENCE_UPDATE',
  'PRESENCE_SUBSCRIBE',
  'PRESENCE_REQ',
  'CLUB_CHAT_JOIN',
  'CLUB_CHAT_SEND',
  'DM_SEND',
  'DM_HISTORY_REQ',
  'DM_CONVERSATIONS_REQ'
]);

/**
 * Lightweight zero-dependency runtime guard that validates a parsed JSON object
 * and normalizes its `type` field to uppercase for exhaustive switching on the server.
 */
export function parseClientSignalMessage(raw: unknown): NormalizedClientSignalMessage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.type !== 'string') {
    return null;
  }
  const rawType = obj.type.trim();
  if (!rawType) {
    return null;
  }
  const upper = rawType.toUpperCase();
  if (!KNOWN_NORMALIZED_CLIENT_TYPES.has(upper)) {
    return null;
  }
  return {
    ...obj,
    type: upper,
    rawType
  } as NormalizedClientSignalMessage;
}

/**
 * Discriminated union of all outbound server -> client WebSocket signaling messages.
 */
export type ServerSignalMessage =
  | {
      type: 'ice_config';
      iceServers: IceServerConfig[];
      onlineCount?: number;
    }
  | {
      type: 'WELCOME';
      peerId: string;
      iceServers: IceServerConfig[];
      detectedCountry?: string;
      recaptchaSiteKey?: string;
      onlineCount?: number;
    }
  | {
      type: 'PONG' | 'pong';
      timestamp?: number;
      clientSentAt?: number;
      serverTime?: number;
      onlineCount?: number;
    }
  | {
      type: 'PING_PROBE';
      roomId: string;
      requesterId: string;
      clientSentAt?: number;
      probeId?: string;
      t0?: number;
    }
  | {
      type: 'ROOM_PING_RESULT';
      roomId: string;
      probeId?: string;
      clientSentAt?: number;
      hostRelayMs?: number;
      pingMs?: number;
      ping?: number;
      isDedicated?: boolean;
      timedOut?: boolean;
      unreachable?: boolean;
    }
  | {
      type: 'ROOM_CREATED' | 'room_created';
      roomId: string;
      reclaimToken?: string;
      roomName?: string;
      roomType?: RoomCategory;
      countryCode?: string;
      roomConfig?: unknown;
      config?: unknown;
    }
  | {
      type: 'ROOM_RECLAIMED';
      roomId: string;
      hostPeerId: string;
      reclaimToken?: string;
      guests?: string[];
    }
  | {
      type: 'HOST_RECONNECTING';
      roomId: string;
      graceMs: number;
    }
  | {
      type: 'HOST_RECONNECTED';
      roomId: string;
      hostPeerId: string;
    }
  | {
      type: 'ROOM_LIST' | 'room_list';
      rooms: RoomSummary[];
      onlineCount?: number;
    }
  | {
      type: 'ROOM_JOINED' | 'room_joined' | 'JOIN_SUCCESS';
      roomId: string;
      hostId?: string;
      hostPeerId: string;
      roomName?: string;
      stadiumId: string;
      maxPlayers?: number;
      roomType?: RoomCategory;
      countryCode?: string;
    }
  | {
      type: 'PEER_JOINED' | 'peer_joined';
      peerId: string;
      nickname: string;
      userId?: string;
      isGuest?: boolean;
    }
  | {
      type: 'PEER_DISCONNECT' | 'PEER_LEFT';
      peerId: string;
    }
  | {
      type: 'room_closed' | 'ROOM_CLOSED';
      roomId: string;
      reason?: string;
    }
  | {
      type: 'HOST_DISCONNECT' | 'host_disconnected';
      roomId: string;
    }
  | {
      type: 'ROOM_CLOSED_NOTICE';
      roomId: string;
      roomName?: string;
      message: string;
    }
  | {
      type: 'ROOM_MODERATION_NOTICE';
      kind: 'kicked' | 'banned';
      roomId: string;
      roomName?: string;
      reason: string;
    }
  | {
      type: 'RANKED_MATCH_TOKEN';
      roomId: string;
      matchToken: string;
    }
  | {
      type: 'MATCH_TOKEN';
      roomId: string;
      mode: RoomCategory;
      matchToken: string;
    }
  | {
      type: 'MATCH_PROGRESSION_RESULT';
      roomId?: string;
      success: boolean;
      error?: string;
      players?: MatchProgressionPlayerResult[];
    }
  | {
      type: 'RANKED_MATCH_RESULT';
      roomId: string;
      success: boolean;
      status?: string;
      error?: string;
    }
  | {
      type: SignalType | LegacySignalType;
      fromId?: string;
      senderPeerId?: string;
      targetId?: string;
      targetPeerId?: string;
      data?: SignalData;
      sdp?: SessionDescription;
      candidate?: IceCandidate;
    }
  | {
      type: 'SIGNAL';
      fromPeerId: string;
      senderPeerId: string;
      targetPeerId: string;
      data: unknown;
    }
  | {
      type: 'RTC_PING_SIGNAL';
      roomId: string;
      probeId: string;
      fromPeerId: string;
      targetPeerId: string;
      data: unknown;
    }
  | {
      type: 'ERROR' | 'error';
      code: string;
      message: string;
      error_code?: string;
      error_params?: Record<string, string | number>;
      retryAfterMs?: number;
    }
  | {
      type: 'SESSION_REPLACED';
      code: 'SESSION_REPLACED';
      message: string;
    }
  | {
      type: 'SERVER_SHUTDOWN';
      code: 'SERVER_SHUTDOWN';
      reason: string;
      message: string;
    }
  | {
      type: 'SUPERADMIN_ADMIN_RESULT';
      success: boolean;
      roomId?: string;
      message: string;
    }
  | {
      type: 'SUPERADMIN_ELEVATE_PEER';
      roomId: string;
      peerId: string;
      userId: string;
      username: string;
    }
  | {
      type: 'GLOBAL_CHAT_HISTORY';
      region: GlobalChatRegion;
      messages: GlobalChatMessage[];
    }
  | {
      type: 'GLOBAL_CHAT_MSG';
      region: GlobalChatRegion;
      message: GlobalChatMessage;
    }
  | {
      type: 'GLOBAL_CHAT_SYSTEM';
      region: GlobalChatRegion;
      message: string;
    }
  | {
      type: 'GLOBAL_CHAT_ERROR';
      code: string;
      error: string;
      error_code?: string;
      error_params?: Record<string, string | number>;
      retryAfterMs?: number;
    }
  | {
      type: 'GLOBAL_CHAT_MUTE_NOTICE';
      minutes: number;
      reason?: string;
      message: string;
    }
  | {
      type: 'GLOBAL_CHAT_MUTE_RESULT';
      success: boolean;
      targetUserId: string;
      minutes: number;
    }
  | {
      type: 'PRESENCE_SNAPSHOT';
      presences: UserPresenceRecord[];
    }
  | {
      type: 'PRESENCE_DELTA';
      presence: UserPresenceRecord;
    }
  | {
      type: 'PRESENCE_OFFLINE';
      userId: string;
    }
  | {
      type: 'SOCIAL_UPDATED';
      reason: 'friend_request' | 'friend_response' | 'friend_removed' | 'blocked';
    }
  | {
      type: 'CLUB_CHAT_HISTORY';
      clubId: string;
      messages: ClubChatMessageRecord[];
    }
  | {
      type: 'CLUB_CHAT_MSG';
      message: ClubChatMessageRecord;
    }
  | {
      type: 'CLUB_CHAT_ERROR';
      error: string;
      error_code?: string;
      error_params?: Record<string, string | number>;
    }
  | {
      type: 'DM_MSG';
      ownerUserId: string;
      message: DirectMessageRecord;
    }
  | {
      type: 'DM_HISTORY';
      ownerUserId: string;
      peerUserId: string;
      messages: DirectMessageRecord[];
    }
  | {
      type: 'DM_CONVERSATIONS';
      ownerUserId: string;
      threadsByPeerId: Record<string, DirectMessageRecord[]>;
      usernamesById: Record<string, string>;
    }
  | {
      type: 'DM_ERROR';
      error: string;
      error_code?: string;
      error_params?: Record<string, string | number>;
    };

export type ServerSignalEventType = ServerSignalMessage['type'];
export type ServerSignalPayload<T extends ServerSignalEventType> = Extract<
  ServerSignalMessage,
  { type: T }
>;
