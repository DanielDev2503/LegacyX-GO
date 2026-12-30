export type SupportedLocaleCode = 'es' | 'en' | 'pt';

export type ErrorParams = Record<string, string | number>;

export const API_ERROR_CODES = [
  // HTTP & General
  'INVALID_JSON',
  'PAYLOAD_TOO_LARGE',
  'UNAUTHORIZED',
  'SESSION_EXPIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'ROUTE_NOT_FOUND',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
  'BAD_REQUEST',

  // Auth & Account
  'AUTH_INVALID_CREDENTIALS',
  'AUTH_EMAIL_REQUIRED',
  'AUTH_EMAIL_INVALID',
  'AUTH_PASSWORD_TOO_SHORT',
  'AUTH_USERNAME_INVALID',
  'AUTH_USERNAME_TAKEN',
  'AUTH_EMAIL_TAKEN',
  'AUTH_ACCOUNT_NOT_VERIFIED',
  'AUTH_ALREADY_VERIFIED',
  'AUTH_OTP_INVALID',
  'AUTH_OTP_EXPIRED',
  'AUTH_OTP_SEND_FAILED',
  'AUTH_OTP_COOLDOWN',
  'AUTH_NAME_ALREADY_CHANGED',
  'AUTH_DELETE_FAILED',
  'AUTH_GUEST_NOT_ALLOWED',
  'AUTH_OAUTH_FAILED',
  'AUTH_SESSION_REPLACED',

  // reCAPTCHA
  'CAPTCHA_REQUIRED',
  'CAPTCHA_INVALID',
  'CAPTCHA_UNAVAILABLE',

  // Rooms & Signaling
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'ROOM_WRONG_PASSWORD',
  'ROOM_BANNED',
  'ROOM_HOST_RECONNECTING',
  'ROOM_RECLAIM_EXPIRED',
  'ROOM_RECLAIM_UNAUTHORIZED',
  'ROOM_RANKED_AUTH_REQUIRED',
  'ROOM_RANKED_VERIFIED_REQUIRED',
  'ROOM_RANKED_FORBIDDEN',
  'ROOM_BOTS_LIMIT_REACHED',
  'ROOM_CREATE_FAILED',
  'ROOM_JOIN_FAILED',
  'ROOM_ADMIN_FORBIDDEN',
  'ROOM_NOT_IN_ROOM',
  'ROOM_CLOSED_BY_HOST',
  'ROOM_KICKED',
  'WS_INVALID_JSON',
  'WS_INVALID_PAYLOAD',
  'WS_AUTH_REQUIRED',

  // Global Chat & Direct Messages & Social
  'CHAT_GUEST_READ_ONLY',
  'CHAT_LEVEL_REQUIRED',
  'CHAT_MUTED',
  'CHAT_SLOW_MODE',
  'CHAT_INVALID_MESSAGE',
  'CHAT_SPAM_DUPLICATE',
  'CHAT_MUTE_FORBIDDEN',
  'CHAT_INVALID_TARGET',
  'DM_INVALID_RECIPIENT',
  'DM_BLOCKED',
  'DM_DISABLED',
  'DM_FRIENDS_ONLY',
  'DM_INVALID_MESSAGE',
  'SOCIAL_SELF_ACTION',
  'SOCIAL_ALREADY_FRIENDS',
  'SOCIAL_REQUEST_PENDING',
  'SOCIAL_NOT_FOUND',
  'SOCIAL_BLOCKED',
  'SOCIAL_INVALID_PRIVACY',

  // Clubs
  'CLUB_ALREADY_IN_CLUB',
  'CLUB_NOT_IN_CLUB',
  'CLUB_NOT_FOUND',
  'CLUB_NAME_TAKEN',
  'CLUB_TAG_TAKEN',
  'CLUB_INVALID_NAME',
  'CLUB_INVALID_TAG',
  'CLUB_FORBIDDEN',
  'CLUB_FULL',
  'CLUB_MEMBER_NOT_FOUND',
  'CLUB_CHAT_INVALID_MESSAGE',
  'CLUB_KIT_FORBIDDEN',

  // Cosmetics, Avatar & Cloud Kits
  'COSMETIC_NOT_FOUND',
  'COSMETIC_NOT_OWNED',
  'COSMETIC_ALREADY_OWNED',
  'COSMETIC_INSUFFICIENT_COINS',
  'COSMETIC_LOCKED_REQUIREMENT',
  'COSMETIC_EQUIP_FAILED',
  'AVATAR_INVALID_URL',
  'AVATAR_UPLOAD_FAILED',
  'KIT_INVALID_SLOT',
  'KIT_INVALID_PAYLOAD',
  'KIT_SAVE_FAILED',

  // Rewarded Ads
  'AD_AUTH_REQUIRED',
  'AD_COOLDOWN_ACTIVE',
  'AD_DAILY_LIMIT_REACHED',
  'AD_INVALID_CLAIM',
  'AD_CLAIM_FAILED',

  // Ranked & Reports
  'REPORT_SELF_FORBIDDEN',
  'REPORT_COOLDOWN',
  'REPORT_INVALID_REASON',
  'RANKED_REPORT_INVALID'
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorPayload {
  error: string;
  error_code: ApiErrorCode | string;
  error_params?: ErrorParams;
}

export function normalizeLocaleCode(raw?: string | null): SupportedLocaleCode {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (clean.startsWith('en')) return 'en';
  if (clean.startsWith('pt')) return 'pt';
  return 'es';
}

export function parseAcceptLanguageHeader(header?: string | null): SupportedLocaleCode {
  if (!header) return 'es';
  const candidates = String(header)
    .split(',')
    .map((part) => {
      const [langPart, ...params] = part.trim().split(';');
      let q = 1;
      for (const p of params) {
        const m = p.trim().match(/^q=([0-9.]+)$/i);
        if (m && m[1]) {
          const parsed = Number.parseFloat(m[1]);
          if (Number.isFinite(parsed)) q = parsed;
        }
      }
      return { lang: (langPart || '').trim().toLowerCase(), q };
    })
    .filter((entry) => entry.lang.length > 0)
    .sort((a, b) => b.q - a.q);

  for (const entry of candidates) {
    if (entry.lang.startsWith('es')) return 'es';
    if (entry.lang.startsWith('en')) return 'en';
    if (entry.lang.startsWith('pt')) return 'pt';
  }
  return 'es';
}
