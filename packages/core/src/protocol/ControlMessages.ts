import { MatchState } from '../game/GameFSM.js';
import { GameplayConfig } from '../game/GameConfig.js';
import { PlayerMatchStats } from '../game/GameState.js';

export type ControlMessageType =
  | 'kick_player'
  | 'ban_player'
  | 'set_admin'
  | 'lock_teams'
  | 'update_room_config'
  | 'change_team'
  | 'sync_players'
  | 'set_game_state'
  | 'MATCH_STATE_SYNC'
  | 'toggle_pause'
  | 'peer_handshake'
  | 'team_sync'
  | 'kicked'
  | 'banned'
  | 'client_hello'
  | 'CLIENT_HELLO'
  | 'client_ready'
  | 'CLIENT_READY'
  | 'join_request'
  | 'JOIN_REQUEST'
  | 'join_accepted'
  | 'JOIN_ACCEPTED'
  | 'join_rejected'
  | 'JOIN_REJECTED'
  | 'initial_state'
  | 'INITIAL_STATE'
  | 'match_control'
  | 'MATCH_CONTROL_REQUEST'
  | 'ADMIN_START_MATCH'
  | 'ADMIN_STOP_MATCH'
  | 'MATCH_STOPPED_EVENT'
  | 'ROOM_SETTINGS_REQUEST'
  | 'ROOM_SETTINGS_SYNC'
  | 'GAME_CONFIG_SYNC'
  | 'MAP_CHANGE_REQUEST'
  | 'MAP_CHANGE_SYNC'
  | 'PEER_DISCONNECT'
  | 'SCORE_EVENT'
  | 'MATCH_END_STATS'
  | 'GAME_FX_EVENT'
  | 'MATCH_BANNER_EVENT'
  | 'PLAYER_LOADOUT_UPDATE'
  | 'GOAL_EXPLOSION';

export type GoalExplosionPhysicsType = 'radial_push' | 'black_hole' | 'seismic_pulse';

export interface PlayerCosmeticLoadout {
  accountId?: string | null | undefined;
  avatarUrl?: string | null | undefined;
  avatarPresetId?: string | undefined;
  frameId?: string | undefined;
  tagId?: string | null | undefined;
  level?: number | undefined;
  prestige?: number | undefined;
  countryCode?: string | undefined;
  turboSkinId?: string | undefined;
  magnusSkinId?: string | undefined;
  goalExplosionId?: string | undefined;
  goalExplosionPhysics?: GoalExplosionPhysicsType | undefined;
  ballSkinId?: string | undefined;
}

export interface RoomConfig {
  name: string;
  maxPlayers: number; // 2 a 30
  isPrivate: boolean;
  password?: string | undefined;
  timeLimit: number; // En minutos; 0 = Indefinido
  scoreLimit: number; // Goles; 0 = Indefinido
  teamsLocked: boolean;
  roomType?: 'casual' | 'ranked' | undefined;
}

export interface KickPlayerMessage {
  type: 'kick_player';
  targetId: string;
  reason?: string;
}

export interface BanPlayerMessage {
  type: 'ban_player';
  targetId: string;
  reason?: string;
}

export interface SetAdminMessage {
  type: 'set_admin';
  targetId: string;
  isAdmin: boolean;
}

export interface LockTeamsMessage {
  type: 'lock_teams';
  locked: boolean;
}

export interface UpdateRoomConfigMessage {
  type: 'update_room_config';
  config: Partial<RoomConfig>;
}

export interface ChangeTeamMessage {
  type: 'change_team';
  playerId: string;
  team: 'red' | 'blue' | 'spec';
}

export interface SetGameStateMessage {
  type: 'set_game_state';
  state: MatchState;
}

export interface PeerHandshakeMessage {
  type: 'peer_handshake';
  playerId: string;
  name: string;
  avatar?: string;
}

export interface TeamSyncMessage {
  type: 'team_sync';
  players: any[];
}

export interface MatchStatePayload {
  state: MatchState;
  timeRemaining: number;
  redScore: number;
  blueScore: number;
  countdown: number; // 3, 2, 1 o 0
  banner?:
    | {
        text: string;
        subtext?: string | undefined;
        color: string;
        duration: number;
      }
    | undefined;
}

export interface MatchStateSyncMessage {
  type: 'MATCH_STATE_SYNC';
  payload: MatchStatePayload;
}

export interface TogglePauseMessage {
  type: 'toggle_pause';
}

export interface ClientHelloMessage {
  type: 'client_hello' | 'CLIENT_HELLO';
  nickname: string;
  avatar?: string | undefined;
  userId?: string | undefined;
  isGuest?: boolean | undefined;
  cosmetics?: PlayerCosmeticLoadout | undefined;
}

export interface ClientReadyMessage {
  type: 'client_ready' | 'CLIENT_READY';
  playerId: string;
}

export interface JoinRequestMessage {
  type: 'join_request' | 'JOIN_REQUEST';
  peerId: string;
  nickname?: string | undefined;
  roomId?: string | undefined;
}

export interface JoinAcceptedMessage {
  type: 'join_accepted' | 'JOIN_ACCEPTED';
  roomId: string;
  roomName?: string | undefined;
  hostId: string;
  config?: RoomConfig | undefined;
}

export interface JoinRejectedMessage {
  type: 'join_rejected' | 'JOIN_REJECTED';
  reason?: string | undefined;
  code?: string | undefined;
}

export interface InitialStateMessage {
  type: 'initial_state' | 'INITIAL_STATE';
  yourPlayerId: string;
  players: Array<{
    id: string;
    name: string;
    avatar: string;
    team: 'red' | 'blue' | 'spec';
    isHost: boolean;
    isAdmin: boolean;
    discId?: number | null;
    cosmetics?: PlayerCosmeticLoadout | undefined;
  }>;
  config: RoomConfig;
  gameplayConfig?: GameplayConfig;
  matchState: MatchStatePayload;
  stadiumId?: string | undefined;
}

export interface PlayerLoadoutUpdateMessage {
  type: 'PLAYER_LOADOUT_UPDATE';
  playerId: string;
  cosmetics: PlayerCosmeticLoadout;
}

export interface GameConfigSyncMessage {
  type: 'GAME_CONFIG_SYNC';
  config: GameplayConfig;
}

export interface MatchControlMessage {
  type: 'match_control';
  action: 'START' | 'STOP';
}

export interface MatchControlRequestMessage {
  type: 'MATCH_CONTROL_REQUEST';
  action: 'START' | 'STOP';
}

export interface MatchStoppedEventMessage {
  type: 'MATCH_STOPPED_EVENT';
  payload?: MatchStatePayload;
}

export interface RoomSettingsRequestMessage {
  type: 'ROOM_SETTINGS_REQUEST';
  timeLimit?: number;
  goalLimit?: number;
  scoreLimit?: number;
  teamsLocked?: boolean;
}

export interface RoomSettingsSyncMessage {
  type: 'ROOM_SETTINGS_SYNC';
  timeLimit: number;
  goalLimit: number;
  scoreLimit?: number;
  teamsLocked: boolean;
}

export interface MapChangeRequestMessage {
  type: 'MAP_CHANGE_REQUEST';
  stadiumId: string;
}

export interface MapChangeSyncMessage {
  type: 'MAP_CHANGE_SYNC';
  stadiumId: string;
}

export interface AdminStartMatchMessage {
  type: 'ADMIN_START_MATCH';
}

export interface AdminStopMatchMessage {
  type: 'ADMIN_STOP_MATCH';
}

export interface PeerDisconnectMessage {
  type: 'PEER_DISCONNECT';
  reason?: string | undefined;
}

export type ScoreEventCategory =
  'goal' | 'assist' | 'save' | 'shot' | 'pass' | 'hattrick' | 'ownGoal';

export interface ScoreEventPacket {
  type: 'SCORE_EVENT';
  playerId: string;
  playerName?: string | undefined;
  team?: 'red' | 'blue' | 'spec' | undefined;
  text: string;
  points: number;
  x: number;
  y: number;
  color?: string | undefined;
  category?: ScoreEventCategory | undefined;
}

export type ScoreEventPayload = ScoreEventPacket;

export interface MatchEndStatsPacket {
  type: 'MATCH_END_STATS';
  stats: PlayerMatchStats[];
  mvpPlayerId: string | null;
  winner: 'red' | 'blue' | null;
  outcomeText?: string | undefined;
}

export type GameFxType =
  'kick' | 'post' | 'wall' | 'goal' | 'whistle' | 'countdown_tick' | 'power_shot';

export interface GameFxEventMessage {
  type: 'GAME_FX_EVENT';
  fx: GameFxType;
  intensity?: number;
  countdownValue?: number;
}

export type MatchBannerPayload =
  | { kind: 'NONE' }
  | { kind: 'VS'; durationMs: number }
  | { kind: 'COUNTDOWN'; count: number; label: string; isResume?: boolean }
  | { kind: 'PAUSED' }
  | {
      kind: 'GOAL';
      scoringTeam: 'red' | 'blue';
      scorerName: string | null;
      assisterName: string | null;
      isOwnGoal: boolean;
      redScore: number;
      blueScore: number;
      speedKmh?: number | undefined;
      isPower?: boolean | undefined;
      isCurve?: boolean | undefined;
    }
  | {
      kind: 'VICTORY';
      winner: 'red' | 'blue';
      redScore: number;
      blueScore: number;
      scorerName?: string;
      assisterName?: string | null;
      isOwnGoal?: boolean;
    };

export interface MatchBannerEventMessage {
  type: 'MATCH_BANNER_EVENT';
  banner: MatchBannerPayload;
}

export interface GoalExplosionMessage {
  type: 'GOAL_EXPLOSION';
  goalX: number;
  goalY: number;
  explosionId: string;
  physicsType: GoalExplosionPhysicsType;
  scorerPlayerId: number | null;
  isOwnGoal: boolean;
}
