/**
 * Shared zero-dependency domain DTOs for @legacyx/server and @legacyx/client.
 * Pure TypeScript types (no DOM or Node imports) to keep @legacyx/core isomorphic.
 */

export type UserRole = 'superadmin' | 'representante' | 'jugador';
export type AllowDmFrom = 'all' | 'friends' | 'none';
export type LeaderboardCategory = 'elo' | 'goals' | 'assists' | 'saves';
export type LeaderboardScope = 'season' | 'all_time';
export type GlobalChatRegion = 'canal_1' | 'canal_2' | 'canal_3';
export type UserPresenceStatus = 'lobby' | 'in_room' | 'training';
export type ClubRole = 'president' | 'captain' | 'member';
export type ReportReason =
  'toxic_chat' | 'offensive_avatar' | 'cheating' | 'griefing_afk' | 'other';

export interface LeaderboardEntry {
  position: number;
  playerId: string;
  username: string;
  metricValue: number;
  elo: number;
  avatarUrl?: string | null;
  avatarPresetId?: string;
  equippedFrameId?: string;
  equippedTagId?: string | null;
  level?: number;
  prestige?: number;
}

export interface PersonalRankEntry {
  position: number;
  playerId?: string;
  username?: string;
  metricValue?: number;
  elo: number;
  goals: number;
  assists: number;
  saves: number;
  matchesPlayed?: number;
  seasonId?: string;
  seasonName?: string;
}

export interface GlobalChatMessage {
  id: string;
  region: GlobalChatRegion;
  senderId: string;
  senderUsername: string;
  senderLevel: number;
  senderPrestige: number;
  senderRole: UserRole;
  senderAvatarUrl: string | null;
  senderAvatarPresetId: string;
  senderFrameId: string;
  senderTagId: string | null;
  content: string;
  createdAt: number;
  isSystem?: boolean;
}

export interface ClubChatMessageRecord {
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

export interface DirectMessageRecord {
  id: string;
  senderId: string;
  senderUsername?: string;
  receiverId: string;
  receiverUsername?: string;
  content: string;
  createdAt: number;
}

export interface UserPresenceRecord {
  userId: string;
  username: string;
  status: UserPresenceStatus;
  roomId?: string;
  roomName?: string;
  isLocked?: boolean;
  isFull?: boolean;
  updatedAt: number;
}

export interface PlayerCardClubSummary {
  id: string;
  name: string;
  acronym: string;
  crestId?: string;
  primaryColor?: string;
  accentColor?: string;
  role?: string;
}

export interface PlayerCardRecord {
  found?: boolean;
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  isVerified: boolean;
  avatarUrl: string | null;
  avatarPresetId: string;
  xp: number;
  level: number;
  prestige: number;
  equippedFrameId: string;
  equippedTagId: string | null;
  allowDmFrom: AllowDmFrom;
  club: PlayerCardClubSummary | null;
  elo: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  goals: number;
  assists: number;
  saves: number;
  mvpCount: number;
  achievements: string[];
  createdAt?: string | null;
}

export interface ClubKitSpec {
  pattern: string;
  primaryColor: string;
  secondaryColor: string;
  tertiaryColor: string;
  hasOutline?: boolean;
  outline?: boolean;
  outlineColor?: string;
}

export type ClubRecruitmentMode = 'open' | 'approval' | 'invite_only';

export interface ClubRecord {
  id: string;
  name: string;
  acronym: string;
  crest_id: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  outline_color?: string;
  kit_home?: ClubKitSpec | Record<string, unknown> | null;
  kit_away?: ClubKitSpec | Record<string, unknown> | null;
  description: string;
  president_id?: string;
  club_elo: number;
  matches_played: number;
  wins: number;
  recruitment_mode?: ClubRecruitmentMode;
  member_count?: number;
}

export interface ClubJoinRequestEntry {
  id: string;
  clubId: string;
  applicantId: string;
  username: string;
  avatarUrl: string | null;
  avatarPresetId: string;
  equippedFrameId: string;
  level: number;
  prestige: number;
  elo: number;
  message: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  createdAt: string;
}

export interface ClubInviteCodeEntry {
  id: string;
  clubId: string;
  code: string;
  maxUses: number;
  usesCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface PublicPlayerClubSummary {
  id: string;
  name: string;
  acronym: string;
  crestId: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  clubElo: number;
  role: ClubRole | string;
}

export interface PublicPlayerProfileDto {
  found: true;
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarPresetId: string;
  equippedFrameId: string;
  equippedTagId: string | null;
  level: number;
  prestige: number;
  elo: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  goals: number;
  assists: number;
  saves: number;
  mvpCount: number;
  club: PublicPlayerClubSummary | null;
  createdAt?: string | null;
}

export interface PublicClubRosterEntry {
  userId: string;
  username: string;
  role: ClubRole | string;
  avatarUrl: string | null;
  avatarPresetId: string;
  equippedFrameId: string;
  level: number;
  prestige: number;
  elo: number;
  joinedAt: string;
}

export interface PublicClubProfileDto {
  found: true;
  id: string;
  name: string;
  acronym: string;
  crestId: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  description: string;
  clubElo: number;
  matchesPlayed: number;
  wins: number;
  recruitmentMode: ClubRecruitmentMode;
  memberCount: number;
  roster: PublicClubRosterEntry[];
  createdAt?: string | null;
}

export interface PublicInvitePreviewDto {
  found: true;
  code: string;
  valid: boolean;
  invalidReason: 'revoked' | 'expired' | 'exhausted' | null;
  usesRemaining: number;
  maxUses: number;
  expiresAt: string | null;
  inviterUsername: string | null;
  club: Omit<PublicClubProfileDto, 'found' | 'roster' | 'createdAt'>;
}

export interface ClubMemberEntry {
  userId: string;
  role: ClubRole | string;
  joinedAt: string;
  username: string;
  avatarUrl: string | null;
  avatarPresetId: string;
  equippedFrameId: string;
  equippedTagId: string | null;
  level: number;
  prestige: number;
}

export interface ClubAnnouncementEntry {
  id: string;
  club_id?: string;
  author_id?: string;
  title: string;
  content: string;
  pinned: boolean;
  created_at: string;
}

export interface ClubInviteSummaryClub {
  id: string;
  name: string;
  acronym: string;
  crest_id: string;
  primary_color: string;
  accent_color: string;
}

export interface ClubInviteEntry {
  id: string;
  club_id: string;
  created_at: string;
  club: ClubInviteSummaryClub | null;
}

export interface ClubLeaderboardEntry {
  club_id: string;
  name: string;
  acronym: string;
  crest_id: string;
  primary_color: string;
  accent_color: string;
  club_elo: number;
  matches_played: number;
  wins: number;
  member_count: number;
}

export interface UserProfileRecord {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: UserRole;
  isVerified: boolean;
  nameChanged: boolean;
  elo: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  goals: number;
  assists: number;
  saves: number;
  mvpCount: number;
  avatarUrl?: string | null;
  avatarPresetId?: string;
  avatarUpdatedAt?: string | null;
  xp?: number;
  level?: number;
  prestige?: number;
  coins?: number;
  equippedFrameId?: string;
  equippedTagId?: string | null;
  equippedTurboId?: string;
  equippedMagnusId?: string;
  equippedExplosionId?: string;
  equippedBallId?: string;
  equippedPitchId?: string;
  allowDmFrom?: AllowDmFrom;
  localKit?: Record<string, unknown> | null;
  visitorKit?: Record<string, unknown> | null;
}

export interface FriendEntry {
  friendshipId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  avatarPresetId: string;
  equippedFrameId: string;
  equippedTagId: string | null;
  level: number;
  prestige: number;
}

export interface IncomingFriendRequest {
  friendshipId: string;
  userId: string;
  username: string;
  avatarPresetId: string;
  level: number;
}

export interface OutgoingFriendRequest {
  friendshipId: string;
  userId: string;
  username: string;
}

export interface BlockedUserEntry {
  userId: string;
  username: string;
}

export interface PlayerSearchEntry {
  id: string;
  username: string;
  avatar_url: string | null;
  avatar_preset_id: string;
  equipped_frame_id: string;
  equipped_tag_id: string | null;
  level: number;
  prestige: number;
  elo: number;
}

export interface MatchProgressionParticipant {
  playerId: string;
  won: boolean;
  draw: boolean;
  goals: number;
  assists: number;
  saves: number;
  isMvp: boolean;
}

export interface MatchProgressionPlayerResult {
  playerId?: string;
  userId?: string;
  xpGained?: number;
  coinsGained?: number;
  xp?: number;
  level?: number;
  prestige?: number;
  coins?: number;
  leveledUp?: boolean;
  unlockedIds?: string[];
  [key: string]: unknown;
}

export interface MediaEntry {
  name: string;
  title: string;
  url: string;
}
