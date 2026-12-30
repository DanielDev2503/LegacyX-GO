import { getPublicWebOrigin } from '../net/apiBase.js';
import {
  resolvePublicClubAcronym,
  resolvePublicInviteCode,
  resolvePublicProfileUsername
} from './appRoutes.js';

export const REFERRAL_STORAGE_KEY = 'legacyx_pending_referral_v1';

export interface PendingReferralContext {
  referrerUsername: string | null;
  clubAcronym: string | null;
  inviteCode: string | null;
  sourceType: 'profile' | 'club' | 'invite';
  capturedAt: number;
}

function cleanParam(val: string | null | undefined, maxLen: number): string | null {
  if (!val) return null;
  const trimmed = val
    .trim()
    .replace(/[^A-Za-z0-9_.-]/g, '')
    .slice(0, maxLen);
  return trimmed.length >= 2 ? trimmed : null;
}

export function readPendingReferral(): PendingReferralContext | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(REFERRAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingReferralContext>;
    if (!parsed || typeof parsed !== 'object') return null;
    const sourceType =
      parsed.sourceType === 'club' || parsed.sourceType === 'invite'
        ? parsed.sourceType
        : 'profile';
    const referrerUsername = cleanParam(parsed.referrerUsername, 32);
    const clubAcronym = cleanParam(parsed.clubAcronym, 12)?.toUpperCase() ?? null;
    const inviteCode = cleanParam(parsed.inviteCode, 32)?.toUpperCase() ?? null;
    if (!referrerUsername && !clubAcronym && !inviteCode) return null;
    return {
      referrerUsername,
      clubAcronym,
      inviteCode,
      sourceType,
      capturedAt: typeof parsed.capturedAt === 'number' ? parsed.capturedAt : Date.now()
    };
  } catch {
    return null;
  }
}

export function savePendingReferral(ctx: Omit<PendingReferralContext, 'capturedAt'>): void {
  if (typeof localStorage === 'undefined') return;
  const referrerUsername = cleanParam(ctx.referrerUsername, 32);
  const clubAcronym = cleanParam(ctx.clubAcronym, 12)?.toUpperCase() ?? null;
  const inviteCode = cleanParam(ctx.inviteCode, 32)?.toUpperCase() ?? null;
  if (!referrerUsername && !clubAcronym && !inviteCode) return;
  try {
    const payload: PendingReferralContext = {
      referrerUsername,
      clubAcronym,
      inviteCode,
      sourceType: ctx.sourceType,
      capturedAt: Date.now()
    };
    localStorage.setItem(REFERRAL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPendingReferral(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function captureReferralFromLocation(pathname: string, search: string): void {
  let refParam: string | null = null;
  let inviteParam: string | null = null;
  let clubParam: string | null = null;
  try {
    const params = new URLSearchParams(search || '');
    refParam = cleanParam(params.get('ref'), 32);
    inviteParam = cleanParam(params.get('invite'), 32)?.toUpperCase() ?? null;
    clubParam = cleanParam(params.get('club'), 12)?.toUpperCase() ?? null;
  } catch {
    // Ignore malformed search strings
  }

  const profileUsername = resolvePublicProfileUsername(pathname);
  const clubAcronym = resolvePublicClubAcronym(pathname);
  const inviteCode = resolvePublicInviteCode(pathname);

  if (inviteCode || inviteParam) {
    savePendingReferral({
      referrerUsername: refParam,
      clubAcronym: clubAcronym ?? clubParam,
      inviteCode: inviteCode ?? inviteParam,
      sourceType: 'invite'
    });
    return;
  }

  if (clubAcronym || clubParam) {
    savePendingReferral({
      referrerUsername: refParam,
      clubAcronym: clubAcronym ?? clubParam,
      inviteCode: null,
      sourceType: 'club'
    });
    return;
  }

  if (profileUsername || refParam) {
    savePendingReferral({
      referrerUsername: profileUsername ?? refParam,
      clubAcronym: null,
      inviteCode: null,
      sourceType: 'profile'
    });
  }
}

export function buildPublicProfileUrl(username: string): string {
  const origin = getPublicWebOrigin().replace(/\/+$/, '');
  const encoded = encodeURIComponent(String(username ?? '').trim());
  return `${origin}/u/${encoded}?ref=${encoded}`;
}

export function buildPublicClubUrl(acronym: string, referrerUsername?: string | null): string {
  const origin = getPublicWebOrigin().replace(/\/+$/, '');
  const base = `${origin}/club/${encodeURIComponent(
    String(acronym ?? '')
      .trim()
      .toUpperCase()
  )}`;
  const ref = cleanParam(referrerUsername, 32);
  return ref ? `${base}?ref=${encodeURIComponent(ref)}` : base;
}

export function buildPublicInviteUrl(code: string, referrerUsername?: string | null): string {
  const origin = getPublicWebOrigin().replace(/\/+$/, '');
  const base = `${origin}/invite/${encodeURIComponent(
    String(code ?? '')
      .trim()
      .toUpperCase()
  )}`;
  const ref = cleanParam(referrerUsername, 32);
  return ref ? `${base}?ref=${encodeURIComponent(ref)}` : base;
}
