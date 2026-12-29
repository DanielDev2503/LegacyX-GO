import type {
  ClubInviteCodeEntry,
  ClubJoinRequestEntry,
  ClubRecruitmentMode,
  PublicClubProfileDto,
  PublicInvitePreviewDto,
  PublicPlayerProfileDto
} from './DomainDtos.js';
import type { HttpApiEndpointSpec } from './HttpApi.js';

export interface PublicHttpApiContract {
  '/api/public/players/:username': HttpApiEndpointSpec<
    'GET',
    { success: boolean; player?: PublicPlayerProfileDto; error?: string }
  >;

  '/api/public/clubs/:acronym': HttpApiEndpointSpec<
    'GET',
    { success: boolean; club?: PublicClubProfileDto; error?: string }
  >;

  '/api/public/invites/:code': HttpApiEndpointSpec<
    'GET',
    { success: boolean; invite?: PublicInvitePreviewDto; error?: string }
  >;

  '/api/clubs/recruitment-mode': HttpApiEndpointSpec<
    'POST',
    { success: boolean; recruitmentMode?: ClubRecruitmentMode; error?: string },
    { recruitmentMode: ClubRecruitmentMode }
  >;

  '/api/clubs/join': HttpApiEndpointSpec<
    'POST',
    { success: boolean; clubId?: string; error?: string },
    { clubId: string }
  >;

  '/api/clubs/requests': HttpApiEndpointSpec<
    'GET' | 'POST',
    {
      success: boolean;
      requests?: ClubJoinRequestEntry[];
      myPendingClubIds?: string[];
      error?: string;
    },
    { clubId: string; message?: string } | undefined
  >;

  '/api/clubs/requests/review': HttpApiEndpointSpec<
    'POST',
    { success: boolean; error?: string },
    { requestId: string; approve: boolean }
  >;

  '/api/clubs/invite-codes': HttpApiEndpointSpec<
    'GET' | 'POST',
    {
      success: boolean;
      inviteCodes?: ClubInviteCodeEntry[];
      inviteCode?: ClubInviteCodeEntry;
      error?: string;
    },
    { maxUses?: number | null; expiresInHours?: number | null } | undefined
  >;

  '/api/clubs/invite-codes/revoke': HttpApiEndpointSpec<
    'POST',
    { success: boolean; error?: string },
    { codeId: string }
  >;

  '/api/clubs/invite-codes/redeem': HttpApiEndpointSpec<
    'POST',
    { success: boolean; clubId?: string; acronym?: string; clubName?: string; error?: string },
    { code: string }
  >;

  '/api/referrals/claim': HttpApiEndpointSpec<
    'POST',
    { success: boolean; error?: string },
    {
      referrerUsername?: string | null;
      clubAcronym?: string | null;
      inviteCode?: string | null;
      sourceType?: 'profile' | 'club' | 'invite' | 'direct';
    }
  >;
}
