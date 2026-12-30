import type http from 'node:http';
import type { ClubRecruitmentMode } from '@legacyx/core';
import {
  buildPublicClubSeoMeta,
  buildPublicInviteSeoMeta,
  buildPublicProfileSeoMeta,
  matchPublicEntityRoute
} from '../seo/publicRouteMetadata.js';
import { injectRouteMetadata } from '../seo/routeMetadata.js';
import type { PublicAndRecruitmentService } from '../social/PublicAndRecruitmentService.js';

export interface RouteHelperDeps {
  readJsonBody: (req: http.IncomingMessage) => Promise<unknown>;
  sendJson: (
    res: http.ServerResponse,
    status: number,
    body: unknown,
    extraHeaders?: Record<string, string>
  ) => void;
  sendCompressed: (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    status: number,
    headers: Record<string, string>,
    rawBuffer: Buffer,
    ext: string
  ) => Promise<void>;
}

function asObj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function strField(obj: Record<string, unknown>, key: string): string {
  const v = obj[key];
  return typeof v === 'string' ? v : '';
}

function numField(obj: Record<string, unknown>, key: string, fallback: number): number {
  const n = Number(obj[key]);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

export async function handlePublicAndRecruitmentApi(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  parsedUrl: URL,
  bearer: string,
  service: PublicAndRecruitmentService,
  helpers: RouteHelperDeps
): Promise<boolean> {
  const { pathname } = parsedUrl;

  // --- Public read-only endpoints ---
  const pubPlayerMatch = pathname.match(/^\/api\/public\/players\/([^/]+)$/);
  if (pubPlayerMatch && req.method === 'GET') {
    let username = '';
    try {
      username = decodeURIComponent(pubPlayerMatch[1] || '');
    } catch {
      helpers.sendJson(res, 400, { success: false, error: 'Nombre de usuario inválido.' });
      return true;
    }
    const player = await service.getPublicPlayerProfile(username);
    if (!player) {
      helpers.sendJson(res, 404, { success: false, error: 'Jugador no encontrado.' });
      return true;
    }
    helpers.sendJson(
      res,
      200,
      { success: true, player },
      { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=60' }
    );
    return true;
  }

  const pubClubMatch = pathname.match(/^\/api\/public\/clubs\/([^/]+)$/);
  if (pubClubMatch && req.method === 'GET') {
    let acronym = '';
    try {
      acronym = decodeURIComponent(pubClubMatch[1] || '');
    } catch {
      helpers.sendJson(res, 400, { success: false, error: 'Acrónimo inválido.' });
      return true;
    }
    const club = await service.getPublicClubProfile(acronym);
    if (!club) {
      helpers.sendJson(res, 404, { success: false, error: 'Club no encontrado.' });
      return true;
    }
    helpers.sendJson(
      res,
      200,
      { success: true, club },
      { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=60' }
    );
    return true;
  }

  const pubInviteMatch = pathname.match(/^\/api\/public\/invites\/([^/]+)$/);
  if (pubInviteMatch && req.method === 'GET') {
    let code = '';
    try {
      code = decodeURIComponent(pubInviteMatch[1] || '');
    } catch {
      helpers.sendJson(res, 400, { success: false, error: 'Código inválido.' });
      return true;
    }
    const invite = await service.getPublicInvitePreview(code);
    if (!invite) {
      helpers.sendJson(res, 404, { success: false, error: 'Invitación no encontrada.' });
      return true;
    }
    helpers.sendJson(res, 200, { success: true, invite }, { 'Cache-Control': 'no-store' });
    return true;
  }

  // --- Club recruitment & invite code management endpoints ---
  if (pathname === '/api/clubs/recruitment-mode' && req.method === 'POST') {
    const body = asObj(await helpers.readJsonBody(req));
    const rawMode = strField(body, 'recruitmentMode') || strField(body, 'mode');
    const mode: ClubRecruitmentMode =
      rawMode === 'open' || rawMode === 'approval' ? rawMode : 'invite_only';
    const result = await service.updateClubRecruitmentMode(bearer, mode);
    helpers.sendJson(res, result.success ? 200 : 400, result);
    return true;
  }

  if (pathname === '/api/clubs/join' && req.method === 'POST') {
    const body = asObj(await helpers.readJsonBody(req));
    const clubId = strField(body, 'clubId');
    const result = await service.joinOpenClub(bearer, clubId);
    helpers.sendJson(res, result.success ? 200 : 400, result);
    return true;
  }

  if (pathname === '/api/clubs/requests' && req.method === 'GET') {
    const result = await service.listClubJoinRequests(bearer);
    helpers.sendJson(res, result.success ? 200 : 401, result);
    return true;
  }

  if (pathname === '/api/clubs/requests' && req.method === 'POST') {
    const body = asObj(await helpers.readJsonBody(req));
    const clubId = strField(body, 'clubId');
    const message = strField(body, 'message');
    const result = await service.submitClubJoinRequest(bearer, clubId, message);
    helpers.sendJson(res, result.success ? 200 : 400, result);
    return true;
  }

  if (pathname === '/api/clubs/requests/review' && req.method === 'POST') {
    const body = asObj(await helpers.readJsonBody(req));
    const requestId = strField(body, 'requestId');
    const approve = Boolean(body.approve);
    const result = await service.reviewClubJoinRequest(bearer, requestId, approve);
    helpers.sendJson(res, result.success ? 200 : 400, result);
    return true;
  }

  if (pathname === '/api/clubs/invite-codes' && req.method === 'GET') {
    const result = await service.listClubInviteCodes(bearer);
    helpers.sendJson(res, result.success ? 200 : 401, result);
    return true;
  }

  if (pathname === '/api/clubs/invite-codes' && req.method === 'POST') {
    const body = asObj(await helpers.readJsonBody(req));
    const maxUses = numField(body, 'maxUses', 25);
    const expiresInHours = numField(body, 'expiresInHours', 168);
    const result = await service.createClubInviteCode(bearer, maxUses, expiresInHours);
    helpers.sendJson(res, result.success ? 200 : 400, result);
    return true;
  }

  if (pathname === '/api/clubs/invite-codes/revoke' && req.method === 'POST') {
    const body = asObj(await helpers.readJsonBody(req));
    const codeId = strField(body, 'codeId');
    const result = await service.revokeClubInviteCode(bearer, codeId);
    helpers.sendJson(res, result.success ? 200 : 400, result);
    return true;
  }

  if (pathname === '/api/clubs/invite-codes/redeem' && req.method === 'POST') {
    const body = asObj(await helpers.readJsonBody(req));
    const code = strField(body, 'code');
    const result = await service.redeemClubInviteCode(bearer, code);
    helpers.sendJson(res, result.success ? 200 : 400, result);
    return true;
  }

  if (pathname === '/api/referrals/claim' && req.method === 'POST') {
    const body = asObj(await helpers.readJsonBody(req));
    const rawSource = strField(body, 'sourceType');
    const sourceType: 'profile' | 'club' | 'invite' =
      rawSource === 'club' || rawSource === 'invite' ? rawSource : 'profile';
    const result = await service.recordPlayerReferral(bearer, {
      referrerUsername: strField(body, 'referrerUsername') || null,
      clubAcronym: strField(body, 'clubAcronym') || null,
      inviteCode: strField(body, 'inviteCode') || null,
      sourceType
    });
    helpers.sendJson(res, result.success ? 200 : 400, result);
    return true;
  }

  return false;
}

export async function tryServeDynamicPublicEntityHtml(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  cleanPathname: string,
  indexHtmlContent: string,
  headers: Record<string, string>,
  service: PublicAndRecruitmentService,
  sendCompressed: RouteHelperDeps['sendCompressed']
): Promise<boolean> {
  const match = matchPublicEntityRoute(cleanPathname);
  if (!match) return false;

  let routeMeta;
  if (match.kind === 'profile') {
    const profile = await service.getPublicPlayerProfile(match.param);
    routeMeta = buildPublicProfileSeoMeta(match.param, profile);
  } else if (match.kind === 'club') {
    const club = await service.getPublicClubProfile(match.param);
    routeMeta = buildPublicClubSeoMeta(match.param, club);
  } else {
    const invite = await service.getPublicInvitePreview(match.param);
    routeMeta = buildPublicInviteSeoMeta(match.param, invite);
  }

  const injectedHtml = injectRouteMetadata(indexHtmlContent, routeMeta);
  await sendCompressed(req, res, 200, headers, Buffer.from(injectedHtml, 'utf8'), '.html');
  return true;
}
