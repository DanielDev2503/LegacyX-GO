/**
 * Shared HTTP API contract map for all /api/* endpoints in @legacyx/server and @legacyx/client.
 * Pure TypeScript types (zero runtime dependencies, isomorphic).
 */

import type {
  AllowDmFrom,
  BlockedUserEntry,
  ClubAnnouncementEntry,
  ClubInviteEntry,
  ClubKitSpec,
  ClubLeaderboardEntry,
  ClubMemberEntry,
  ClubRecord,
  ClubRole,
  DirectMessageRecord,
  FriendEntry,
  IncomingFriendRequest,
  LeaderboardCategory,
  LeaderboardEntry,
  LeaderboardScope,
  MediaEntry,
  OutgoingFriendRequest,
  PersonalRankEntry,
  PlayerCardRecord,
  PlayerSearchEntry,
  ReportReason,
  UserProfileRecord,
  UserRole
} from './DomainDtos.js';
import type { ProfileAttribution } from '../analytics/attribution.js';
import type { PublicHttpApiContract } from './PublicHttpApi.js';

export interface ApiErrorResponse {
  success: false;
  error?: string;
  code?: string;
  status?: string;
}

export interface HealthCheckSupabaseStatus {
  ok: boolean;
  skipped?: boolean;
  latencyMs?: number;
  status?: number;
  error?: string;
  cached?: boolean;
}

export interface HttpApiEndpointSpec<
  TMethod extends 'GET' | 'POST',
  TResponse,
  TBody = undefined,
  TQuery = undefined
> {
  method: TMethod;
  body: TBody;
  query: TQuery;
  response: TResponse;
}

export interface HttpApiContract extends PublicHttpApiContract {
  '/api/health': HttpApiEndpointSpec<
    'GET',
    {
      status: 'ok' | 'not_ready';
      state: 'starting' | 'ready' | 'draining' | 'stopped';
      checks: {
        listening: boolean;
        clientAssets: boolean;
        supabase: HealthCheckSupabaseStatus;
      };
      time: number;
    }
  >;

  '/api/auth/register': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      message?: string;
      requiresVerification?: boolean;
      devCodeHint?: string;
      email?: string;
    },
    {
      username: string;
      email: string;
      password: string;
      attribution?: ProfileAttribution;
    }
  >;

  '/api/auth/attribution': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      updated?: boolean;
      error?: string;
    },
    ProfileAttribution
  >;

  '/api/auth/verify': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      jwt?: string;
      refreshToken?: string;
      profile?: UserProfileRecord;
    },
    {
      email: string;
      code: string;
      password?: string;
    }
  >;

  '/api/auth/resend': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      message?: string;
      devCodeHint?: string;
    },
    {
      email: string;
    }
  >;

  '/api/auth/resend-code': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      message?: string;
      devCodeHint?: string;
    },
    {
      email: string;
    }
  >;

  '/api/auth/login': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      requiresVerification?: boolean;
      pendingEmail?: string;
      jwt?: string;
      refreshToken?: string;
      profile?: UserProfileRecord;
    },
    {
      identifier?: string;
      username?: string;
      email?: string;
      password: string;
    }
  >;

  '/api/auth/session': HttpApiEndpointSpec<
    'GET',
    {
      success: boolean;
      profile?: UserProfileRecord;
      error?: string;
    }
  >;

  '/api/auth/role': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      message?: string;
      username?: string;
      role?: UserRole;
    },
    {
      username: string;
      role: UserRole;
    }
  >;

  '/api/auth/delete-account': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      message?: string;
    }
  >;

  '/api/config/public': HttpApiEndpointSpec<
    'GET',
    {
      success: true;
      recaptchaSiteKey: string;
    }
  >;

  '/api/leaderboard': HttpApiEndpointSpec<
    'GET',
    {
      success: true;
      entries: LeaderboardEntry[];
      personalRank: PersonalRankEntry | null;
      scope: LeaderboardScope;
      seasonId: string;
      seasonName: string;
    },
    undefined,
    {
      category?: LeaderboardCategory;
      scope?: LeaderboardScope;
      seasonId?: string;
      limit?: number;
      playerId?: string;
    }
  >;

  '/api/players/search': HttpApiEndpointSpec<
    'GET',
    {
      success: true;
      players: PlayerSearchEntry[];
    },
    undefined,
    {
      q: string;
    }
  >;

  '/api/players/:accountId/card': HttpApiEndpointSpec<
    'GET',
    {
      success: boolean;
      card?: PlayerCardRecord;
      error?: string;
    }
  >;

  '/api/reports': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      reportedId?: string | null;
      reportedNickname?: string | null;
      roomId?: string | null;
      reason: ReportReason | string;
      details?: string | null;
    }
  >;

  '/api/shop/purchase': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      coins?: number;
      inventoryIds?: string[];
      cosmeticId?: string;
    },
    {
      cosmeticId: string;
    }
  >;

  '/api/social/state': HttpApiEndpointSpec<
    'GET',
    {
      success: boolean;
      error?: string;
      friends: FriendEntry[];
      incomingRequests: IncomingFriendRequest[];
      outgoingRequests: OutgoingFriendRequest[];
      blockedUsers: BlockedUserEntry[];
    }
  >;

  '/api/social/dm-privacy': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      allowDmFrom?: AllowDmFrom;
    },
    {
      allowDmFrom: AllowDmFrom;
    }
  >;

  '/api/social/dm/conversations': HttpApiEndpointSpec<
    'GET',
    {
      success: boolean;
      error?: string;
      threadsByPeerId: Record<string, DirectMessageRecord[]>;
      usernamesById: Record<string, string>;
    }
  >;

  '/api/social/friends/request': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      status?: string;
      friendship_id?: string;
    },
    {
      targetUserId: string;
    }
  >;

  '/api/social/friends/respond': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      friendshipId: string;
      action: 'accept' | 'reject';
      targetUserId?: string;
    }
  >;

  '/api/social/friends/remove': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      targetUserId: string;
    }
  >;

  '/api/social/block': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      targetUserId: string;
    }
  >;

  '/api/social/unblock': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      targetUserId: string;
    }
  >;

  '/api/clubs': HttpApiEndpointSpec<
    'GET',
    {
      success: true;
      clubs: ClubRecord[];
    },
    undefined,
    {
      q?: string;
    }
  >;

  '/api/clubs/me': HttpApiEndpointSpec<
    'GET',
    {
      success: boolean;
      club: ClubRecord | null;
      myRole: ClubRole | null;
      members: ClubMemberEntry[];
      announcements: ClubAnnouncementEntry[];
      invites: ClubInviteEntry[];
      error?: string;
    }
  >;

  '/api/clubs/leaderboard': HttpApiEndpointSpec<
    'GET',
    {
      success: true;
      clubs: ClubLeaderboardEntry[];
    },
    undefined,
    {
      limit?: number;
    }
  >;

  '/api/clubs/create': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      clubId?: string;
      coins?: number;
    },
    {
      name: string;
      acronym: string;
      crestId?: string;
      primaryColor?: string;
      secondaryColor?: string;
      accentColor?: string;
      description?: string;
    }
  >;

  '/api/clubs/invite': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      targetUserId: string;
    }
  >;

  '/api/clubs/invite/respond': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      inviteId: string;
      accept: boolean;
    }
  >;

  '/api/profile/kits': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
      localKit?: Record<string, unknown> | null;
      visitorKit?: Record<string, unknown> | null;
    },
    {
      localKit?: Record<string, unknown> | null;
      visitorKit?: Record<string, unknown> | null;
      local_kit?: Record<string, unknown> | null;
      visitor_kit?: Record<string, unknown> | null;
    }
  >;

  '/api/clubs/identity': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      description?: string;
      crestId?: string;
      primaryColor?: string;
      secondaryColor?: string;
      accentColor?: string;
      outlineColor?: string;
      kitHome?: ClubKitSpec | Record<string, unknown>;
      kitAway?: ClubKitSpec | Record<string, unknown>;
    }
  >;

  '/api/clubs/promote': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      targetUserId: string;
      role: 'captain' | 'member';
    }
  >;

  '/api/clubs/member/remove': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      targetUserId?: string | null;
    }
  >;

  '/api/clubs/announcements': HttpApiEndpointSpec<
    'POST',
    {
      success: boolean;
      error?: string;
    },
    {
      title: string;
      content: string;
    }
  >;

  '/api/media/list': HttpApiEndpointSpec<
    'GET',
    {
      success: true;
      intros: MediaEntry[];
      music: MediaEntry[];
      lobbyMusic: MediaEntry[];
      matchMusic: MediaEntry[];
    }
  >;
}

export type HttpApiPath = keyof HttpApiContract;
export type HttpApiMethod<P extends HttpApiPath> = HttpApiContract[P]['method'];
export type HttpApiRequestBody<P extends HttpApiPath> = HttpApiContract[P]['body'];
export type HttpApiQuery<P extends HttpApiPath> = HttpApiContract[P]['query'];
export type HttpApiResponse<P extends HttpApiPath> = HttpApiContract[P]['response'];
