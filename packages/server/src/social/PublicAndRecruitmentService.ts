import type {
  ClubInviteCodeEntry,
  ClubJoinRequestEntry,
  ClubRecruitmentMode,
  PublicClubProfileDto,
  PublicClubRosterEntry,
  PublicInvitePreviewDto,
  PublicPlayerProfileDto
} from '@legacyx/core';
import type { AuthService } from '../auth/AuthService.js';
import { fetchWithTimeout, getUpstreamHttpTimeoutMs, safeParseJson } from '../upstreamHttp.js';

const DEFAULT_SUPABASE_URL = 'https://jeopwutoxmaagxlebpsl.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_YLPCQO9kz0l9oFkuEPIXow_uRebEaEf';

function normalizeMode(raw: unknown): ClubRecruitmentMode {
  if (raw === 'open' || raw === 'approval') return raw;
  return 'invite_only';
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export class PublicAndRecruitmentService {
  private readonly supabaseUrl: string;
  private readonly anonKey: string;
  private readonly serviceRoleKey: string;

  constructor(private readonly auth: AuthService) {
    this.supabaseUrl = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    this.anonKey = process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
    this.serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  }

  private getHeaders(userToken?: string | null, preferServiceRole = false): Record<string, string> {
    const cleanToken = typeof userToken === 'string' ? userToken.trim() : '';
    const apiKey = preferServiceRole && this.serviceRoleKey ? this.serviceRoleKey : this.anonKey;
    const bearer =
      cleanToken || (preferServiceRole && this.serviceRoleKey ? this.serviceRoleKey : this.anonKey);
    return {
      apikey: apiKey,
      Authorization: `Bearer ${bearer}`,
      'Content-Type': 'application/json'
    };
  }

  private async rpc(
    fnName: string,
    args: Record<string, unknown>,
    userToken?: string | null
  ): Promise<{ ok: boolean; status: number; data: unknown }> {
    const url = `${this.supabaseUrl}/rest/v1/rpc/${encodeURIComponent(fnName)}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: this.getHeaders(userToken, !userToken),
        body: JSON.stringify(args)
      },
      getUpstreamHttpTimeoutMs()
    );
    const parsed = await safeParseJson(res);
    return { ok: res.ok, status: res.status, data: parsed.ok ? parsed.data : null };
  }

  private async selectRest(
    table: string,
    query: string,
    userToken?: string | null
  ): Promise<Array<Record<string, unknown>>> {
    const url = `${this.supabaseUrl}/rest/v1/${encodeURIComponent(table)}?${query}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        headers: this.getHeaders(userToken, Boolean(this.serviceRoleKey))
      },
      getUpstreamHttpTimeoutMs()
    );
    if (!res.ok) return [];
    const parsed = await safeParseJson(res);
    return parsed.ok && Array.isArray(parsed.data)
      ? (parsed.data as Array<Record<string, unknown>>)
      : [];
  }

  public async getPublicPlayerProfile(username: string): Promise<PublicPlayerProfileDto | null> {
    const clean = String(username || '').trim();
    if (clean.length < 2 || clean.length > 32) return null;
    try {
      const { ok, data } = await this.rpc('get_public_player_profile', { p_username: clean });
      const rec = asRecord(data);
      if (!ok || !rec.found || !rec.id || !rec.username) return null;
      const clubRaw = rec.club ? asRecord(rec.club) : null;
      return {
        found: true,
        id: String(rec.id),
        username: String(rec.username),
        displayName: String(rec.displayName || rec.username),
        avatarUrl: typeof rec.avatarUrl === 'string' ? rec.avatarUrl : null,
        avatarPresetId: String(rec.avatarPresetId || 'preset_cyber_01'),
        equippedFrameId: String(rec.equippedFrameId || 'frame_default'),
        equippedTagId: typeof rec.equippedTagId === 'string' ? rec.equippedTagId : null,
        level: Math.max(1, Number(rec.level ?? 1)),
        prestige: Math.max(0, Number(rec.prestige ?? 0)),
        elo: Number(rec.elo ?? 1000),
        matchesPlayed: Number(rec.matchesPlayed ?? 0),
        wins: Number(rec.wins ?? 0),
        losses: Number(rec.losses ?? 0),
        draws: Number(rec.draws ?? 0),
        goals: Number(rec.goals ?? 0),
        assists: Number(rec.assists ?? 0),
        saves: Number(rec.saves ?? 0),
        mvpCount: Number(rec.mvpCount ?? 0),
        club:
          clubRaw && clubRaw.id && clubRaw.acronym
            ? {
                id: String(clubRaw.id),
                name: String(clubRaw.name || clubRaw.acronym),
                acronym: String(clubRaw.acronym),
                crestId: String(clubRaw.crestId || 'crest_cyber'),
                primaryColor: String(clubRaw.primaryColor || '#00e5ff'),
                secondaryColor: String(clubRaw.secondaryColor || '#0f172a'),
                accentColor: String(clubRaw.accentColor || '#ffd700'),
                clubElo: Number(clubRaw.clubElo ?? 1000),
                role: String(clubRaw.role || 'member')
              }
            : null,
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : null
      };
    } catch {
      return null;
    }
  }

  public async getPublicClubProfile(acronym: string): Promise<PublicClubProfileDto | null> {
    const clean = String(acronym || '')
      .trim()
      .toUpperCase();
    if (clean.length < 2 || clean.length > 12) return null;
    try {
      const { ok, data } = await this.rpc('get_public_club_profile', { p_acronym: clean });
      const rec = asRecord(data);
      if (!ok || !rec.found || !rec.id || !rec.acronym) return null;
      const rawRoster = Array.isArray(rec.roster) ? rec.roster : [];
      const roster: PublicClubRosterEntry[] = rawRoster.map((item) => {
        const m = asRecord(item);
        return {
          userId: String(m.userId || ''),
          username: String(m.username || 'Jugador'),
          role: String(m.role || 'member'),
          avatarUrl: typeof m.avatarUrl === 'string' ? m.avatarUrl : null,
          avatarPresetId: String(m.avatarPresetId || 'preset_cyber_01'),
          equippedFrameId: String(m.equippedFrameId || 'frame_default'),
          level: Math.max(1, Number(m.level ?? 1)),
          prestige: Math.max(0, Number(m.prestige ?? 0)),
          elo: Number(m.elo ?? 1000),
          joinedAt: String(m.joinedAt || '')
        };
      });
      return {
        found: true,
        id: String(rec.id),
        name: String(rec.name || rec.acronym),
        acronym: String(rec.acronym),
        crestId: String(rec.crestId || 'crest_cyber'),
        primaryColor: String(rec.primaryColor || '#00e5ff'),
        secondaryColor: String(rec.secondaryColor || '#0f172a'),
        accentColor: String(rec.accentColor || '#ffd700'),
        description: String(rec.description || ''),
        clubElo: Number(rec.clubElo ?? 1000),
        matchesPlayed: Number(rec.matchesPlayed ?? 0),
        wins: Number(rec.wins ?? 0),
        recruitmentMode: normalizeMode(rec.recruitmentMode),
        memberCount: Number(rec.memberCount ?? roster.length),
        roster,
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : null
      };
    } catch {
      return null;
    }
  }

  public async getPublicInvitePreview(code: string): Promise<PublicInvitePreviewDto | null> {
    const clean = String(code || '')
      .trim()
      .toUpperCase();
    if (clean.length < 4 || clean.length > 32) return null;
    try {
      const { ok, data } = await this.rpc('get_public_invite_preview', { p_code: clean });
      const rec = asRecord(data);
      const clubRaw = asRecord(rec.club);
      if (!ok || !rec.found || !rec.code || !clubRaw.id || !clubRaw.acronym) return null;
      const reason =
        rec.invalidReason === 'revoked' ||
        rec.invalidReason === 'expired' ||
        rec.invalidReason === 'exhausted'
          ? rec.invalidReason
          : null;
      return {
        found: true,
        code: String(rec.code),
        valid: Boolean(rec.valid),
        invalidReason: reason,
        usesRemaining: Math.max(0, Number(rec.usesRemaining ?? 0)),
        maxUses: Math.max(1, Number(rec.maxUses ?? 1)),
        expiresAt: typeof rec.expiresAt === 'string' ? rec.expiresAt : null,
        inviterUsername: typeof rec.inviterUsername === 'string' ? rec.inviterUsername : null,
        club: {
          id: String(clubRaw.id),
          name: String(clubRaw.name || clubRaw.acronym),
          acronym: String(clubRaw.acronym),
          crestId: String(clubRaw.crestId || 'crest_cyber'),
          primaryColor: String(clubRaw.primaryColor || '#00e5ff'),
          secondaryColor: String(clubRaw.secondaryColor || '#0f172a'),
          accentColor: String(clubRaw.accentColor || '#ffd700'),
          description: String(clubRaw.description || ''),
          clubElo: Number(clubRaw.clubElo ?? 1000),
          matchesPlayed: Number(clubRaw.matchesPlayed ?? 0),
          wins: Number(clubRaw.wins ?? 0),
          recruitmentMode: normalizeMode(clubRaw.recruitmentMode),
          memberCount: Math.max(0, Number(clubRaw.memberCount ?? 0))
        }
      };
    } catch {
      return null;
    }
  }

  public async updateClubRecruitmentMode(
    accessToken: string,
    mode: ClubRecruitmentMode
  ): Promise<{ success: boolean; recruitmentMode?: ClubRecruitmentMode; error?: string }> {
    if (!accessToken) return { success: false, error: 'No autenticado.' };
    try {
      const { ok, data } = await this.rpc(
        'update_club_recruitment_mode',
        { p_mode: normalizeMode(mode) },
        accessToken
      );
      const rec = asRecord(data);
      if (!ok || !rec.success) {
        return { success: false, error: String(rec.error || 'No se pudo actualizar el modo.') };
      }
      return { success: true, recruitmentMode: normalizeMode(rec.recruitmentMode) };
    } catch {
      return { success: false, error: 'Error de red actualizando reclutamiento.' };
    }
  }

  public async joinOpenClub(
    accessToken: string,
    clubId: string
  ): Promise<{ success: boolean; clubId?: string; acronym?: string; error?: string }> {
    if (!accessToken) return { success: false, error: 'Debes iniciar sesión.' };
    try {
      const { ok, data } = await this.rpc('join_open_club', { p_club_id: clubId }, accessToken);
      const rec = asRecord(data);
      if (!ok || !rec.success) {
        return { success: false, error: String(rec.error || 'No se pudo unir al club.') };
      }
      return {
        success: true,
        clubId: typeof rec.clubId === 'string' ? rec.clubId : clubId,
        acronym: typeof rec.acronym === 'string' ? rec.acronym : undefined
      };
    } catch {
      return { success: false, error: 'Error de red al unirse al club.' };
    }
  }

  public async submitClubJoinRequest(
    accessToken: string,
    clubId: string,
    message: string = ''
  ): Promise<{ success: boolean; requestId?: string; error?: string }> {
    if (!accessToken) return { success: false, error: 'Debes iniciar sesión.' };
    try {
      const { ok, data } = await this.rpc(
        'submit_club_join_request',
        { p_club_id: clubId, p_message: String(message || '').slice(0, 240) },
        accessToken
      );
      const rec = asRecord(data);
      if (!ok || !rec.success) {
        return { success: false, error: String(rec.error || 'No se pudo enviar la solicitud.') };
      }
      return {
        success: true,
        requestId: typeof rec.requestId === 'string' ? rec.requestId : undefined
      };
    } catch {
      return { success: false, error: 'Error de red enviando solicitud.' };
    }
  }

  public async reviewClubJoinRequest(
    accessToken: string,
    requestId: string,
    approve: boolean
  ): Promise<{ success: boolean; status?: string; error?: string }> {
    if (!accessToken) return { success: false, error: 'No autenticado.' };
    try {
      const { ok, data } = await this.rpc(
        'review_club_join_request',
        { p_request_id: requestId, p_approve: Boolean(approve) },
        accessToken
      );
      const rec = asRecord(data);
      if (!ok || !rec.success) {
        return { success: false, error: String(rec.error || 'No se pudo procesar la solicitud.') };
      }
      return { success: true, status: typeof rec.status === 'string' ? rec.status : undefined };
    } catch {
      return { success: false, error: 'Error de red revisando solicitud.' };
    }
  }

  public async listClubJoinRequests(accessToken: string): Promise<{
    success: boolean;
    requests: ClubJoinRequestEntry[];
    myPendingClubIds: string[];
  }> {
    const profile = await this.auth.verifySession(accessToken);
    if (!profile) return { success: false, requests: [], myPendingClubIds: [] };

    const myClub = await this.auth.fetchUserClubMembership(profile.id, accessToken);
    if (!myClub) {
      const myRows = await this.selectRest(
        'club_join_requests',
        `applicant_id=eq.${encodeURIComponent(profile.id)}&status=eq.pending&select=club_id`,
        accessToken
      );
      return {
        success: true,
        requests: [],
        myPendingClubIds: myRows.map((r) => String(r.club_id || '')).filter(Boolean)
      };
    }

    if (myClub.role !== 'president' && myClub.role !== 'captain') {
      return { success: true, requests: [], myPendingClubIds: [] };
    }

    const reqRows = await this.selectRest(
      'club_join_requests',
      `club_id=eq.${encodeURIComponent(myClub.clubId)}&status=eq.pending&order=created_at.desc&limit=50`,
      accessToken
    );
    const applicantIds = Array.from(
      new Set(reqRows.map((r) => String(r.applicant_id || '')).filter(Boolean))
    );
    const profMap = new Map<string, Record<string, unknown>>();
    const eloMap = new Map<string, number>();

    if (applicantIds.length > 0) {
      const inClause = applicantIds.map(encodeURIComponent).join(',');
      const [profs, ranks] = await Promise.all([
        this.selectRest(
          'profiles',
          `id=in.(${inClause})&select=id,username,avatar_url,avatar_preset_id,equipped_frame_id,level,prestige`
        ),
        this.selectRest('player_rankings', `player_id=in.(${inClause})&select=player_id,elo`)
      ]);
      for (const p of profs) profMap.set(String(p.id), p);
      for (const r of ranks) eloMap.set(String(r.player_id), Number(r.elo ?? 1000));
    }

    const requests: ClubJoinRequestEntry[] = reqRows.map((r) => {
      const uid = String(r.applicant_id || '');
      const p = profMap.get(uid);
      return {
        id: String(r.id || ''),
        clubId: String(r.club_id || myClub.clubId),
        applicantId: uid,
        username: String(p?.username || 'Jugador'),
        avatarUrl: typeof p?.avatar_url === 'string' ? p.avatar_url : null,
        avatarPresetId: String(p?.avatar_preset_id || 'preset_cyber_01'),
        equippedFrameId: String(p?.equipped_frame_id || 'frame_default'),
        level: Math.max(1, Number(p?.level ?? 1)),
        prestige: Math.max(0, Number(p?.prestige ?? 0)),
        elo: eloMap.get(uid) ?? 1000,
        message: String(r.message || ''),
        status: 'pending',
        createdAt: String(r.created_at || '')
      };
    });

    return { success: true, requests, myPendingClubIds: [] };
  }

  public async listClubInviteCodes(accessToken: string): Promise<{
    success: boolean;
    inviteCodes: ClubInviteCodeEntry[];
  }> {
    const profile = await this.auth.verifySession(accessToken);
    if (!profile) return { success: false, inviteCodes: [] };
    const myClub = await this.auth.fetchUserClubMembership(profile.id, accessToken);
    if (!myClub || (myClub.role !== 'president' && myClub.role !== 'captain')) {
      return { success: true, inviteCodes: [] };
    }
    const rows = await this.selectRest(
      'club_invite_codes',
      `club_id=eq.${encodeURIComponent(myClub.clubId)}&revoked_at=is.null&order=created_at.desc&limit=20`,
      accessToken
    );
    const inviteCodes: ClubInviteCodeEntry[] = rows.map((r) => ({
      id: String(r.id || ''),
      clubId: String(r.club_id || myClub.clubId),
      code: String(r.code || ''),
      maxUses: Math.max(1, Number(r.max_uses ?? 25)),
      usesCount: Math.max(0, Number(r.uses_count ?? 0)),
      expiresAt: typeof r.expires_at === 'string' ? r.expires_at : null,
      revokedAt: typeof r.revoked_at === 'string' ? r.revoked_at : null,
      createdAt: String(r.created_at || '')
    }));
    return { success: true, inviteCodes };
  }

  public async createClubInviteCode(
    accessToken: string,
    maxUses: number = 25,
    expiresInHours: number = 168
  ): Promise<{ success: boolean; inviteCode?: ClubInviteCodeEntry; error?: string }> {
    if (!accessToken) return { success: false, error: 'No autenticado.' };
    try {
      const { ok, data } = await this.rpc(
        'create_club_invite_code',
        { p_max_uses: maxUses, p_expires_in_hours: expiresInHours },
        accessToken
      );
      const rec = asRecord(data);
      if (!ok || !rec.success) {
        return { success: false, error: String(rec.error || 'No se pudo crear el enlace.') };
      }
      const ic = asRecord(rec.inviteCode);
      return {
        success: true,
        inviteCode: {
          id: String(ic.id || ''),
          clubId: String(ic.clubId || ''),
          code: String(ic.code || ''),
          maxUses: Number(ic.maxUses ?? maxUses),
          usesCount: Number(ic.usesCount ?? 0),
          expiresAt: typeof ic.expiresAt === 'string' ? ic.expiresAt : null,
          revokedAt: typeof ic.revokedAt === 'string' ? ic.revokedAt : null,
          createdAt: String(ic.createdAt || new Date().toISOString())
        }
      };
    } catch {
      return { success: false, error: 'Error de red creando enlace de invitación.' };
    }
  }

  public async revokeClubInviteCode(
    accessToken: string,
    codeId: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!accessToken) return { success: false, error: 'No autenticado.' };
    try {
      const { ok, data } = await this.rpc(
        'revoke_club_invite_code',
        { p_code_id: codeId },
        accessToken
      );
      const rec = asRecord(data);
      if (!ok || !rec.success) {
        return { success: false, error: String(rec.error || 'No se pudo revocar el código.') };
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Error de red revocando código.' };
    }
  }

  public async redeemClubInviteCode(
    accessToken: string,
    code: string
  ): Promise<{
    success: boolean;
    clubId?: string;
    acronym?: string;
    clubName?: string;
    error?: string;
  }> {
    if (!accessToken) return { success: false, error: 'Debes iniciar sesión.' };
    try {
      const { ok, data } = await this.rpc('redeem_club_invite_code', { p_code: code }, accessToken);
      const rec = asRecord(data);
      if (!ok || !rec.success) {
        return { success: false, error: String(rec.error || 'No se pudo canjear la invitación.') };
      }
      return {
        success: true,
        clubId: typeof rec.clubId === 'string' ? rec.clubId : undefined,
        acronym: typeof rec.acronym === 'string' ? rec.acronym : undefined,
        clubName: typeof rec.clubName === 'string' ? rec.clubName : undefined
      };
    } catch {
      return { success: false, error: 'Error de red canjeando invitación.' };
    }
  }

  public async recordPlayerReferral(
    accessToken: string,
    payload: {
      referrerUsername?: string | null;
      clubAcronym?: string | null;
      inviteCode?: string | null;
      sourceType?: 'profile' | 'club' | 'invite';
    }
  ): Promise<{
    success: boolean;
    referrerId?: string | null;
    clubId?: string | null;
    error?: string;
  }> {
    if (!accessToken) return { success: false, error: 'No autenticado.' };
    try {
      const { ok, data } = await this.rpc(
        'record_player_referral',
        {
          p_referrer_username: payload.referrerUsername ?? null,
          p_club_acronym: payload.clubAcronym ?? null,
          p_invite_code: payload.inviteCode ?? null,
          p_source_type: payload.sourceType ?? 'profile'
        },
        accessToken
      );
      const rec = asRecord(data);
      if (!ok || !rec.success) {
        return { success: false, error: String(rec.error || 'No se pudo registrar referido.') };
      }
      return {
        success: true,
        referrerId: typeof rec.referrerId === 'string' ? rec.referrerId : null,
        clubId: typeof rec.clubId === 'string' ? rec.clubId : null
      };
    } catch {
      return { success: false, error: 'Error de red registrando referido.' };
    }
  }
}
