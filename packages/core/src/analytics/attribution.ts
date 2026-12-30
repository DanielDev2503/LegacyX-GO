export const ATTRIBUTION_MAX_LENGTH = 100;

export const ATTRIBUTION_QUERY_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'ref'
] as const;

export type AttributionQueryKey = (typeof ATTRIBUTION_QUERY_KEYS)[number];

export interface ProfileAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  referrer_host?: string;
  landing_path?: string;
  invite_source?: string;
}

export interface ClientAttribution extends ProfileAttribution {
  utm_term?: string;
  utm_content?: string;
  ref?: string;
}

export interface ProfileAttributionRowColumns {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  referrer_host: string | null;
  landing_path: string | null;
  invite_source: string | null;
}

export type ProfileAttributionOptionalColumns = Partial<ProfileAttributionRowColumns>;

export interface SetProfileAttributionOnceArgs {
  p_utm_source?: string | null;
  p_utm_medium?: string | null;
  p_utm_campaign?: string | null;
  p_referrer_host?: string | null;
  p_landing_path?: string | null;
  p_invite_source?: string | null;
}

const SENSITIVE_FRAGMENT_RE =
  /(?:access_token|refresh_token|id_token|provider_token|token=|password=|secret=|code=)/i;
const EMAIL_LIKE_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;

export function sanitizeAttributionValue(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (SENSITIVE_FRAGMENT_RE.test(trimmed) || EMAIL_LIKE_RE.test(trimmed)) {
    return undefined;
  }
  const cleaned = trimmed
    .replace(/[^a-zA-Z0-9._:/\- ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ATTRIBUTION_MAX_LENGTH);
  return cleaned || undefined;
}

export function sanitizeReferrerHost(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (SENSITIVE_FRAGMENT_RE.test(trimmed) || EMAIL_LIKE_RE.test(trimmed)) {
    return undefined;
  }

  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    try {
      candidate = new URL(candidate).hostname;
    } catch {
      return undefined;
    }
  } else {
    candidate = candidate.split(/[/?#]/)[0] || '';
  }

  const cleaned = candidate
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, ATTRIBUTION_MAX_LENGTH);
  return cleaned || undefined;
}

export function sanitizeLandingPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (SENSITIVE_FRAGMENT_RE.test(trimmed) || EMAIL_LIKE_RE.test(trimmed)) {
    return undefined;
  }

  // Strip query string and hash fragment so tokens or query params are never persisted
  const pathOnly = trimmed.split(/[?#]/)[0] || '';
  const normalized = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
  const cleaned = normalized
    .replace(/[^a-zA-Z0-9/_.-]/g, '')
    .replace(/\/{2,}/g, '/')
    .slice(0, ATTRIBUTION_MAX_LENGTH);
  return cleaned || undefined;
}

function asRecord(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  return input as Record<string, unknown>;
}

export function sanitizeProfileAttribution(input: unknown): ProfileAttribution {
  const rec = asRecord(input);
  if (!rec) return {};

  const out: ProfileAttribution = {};
  const utmSource = sanitizeAttributionValue(rec.utm_source);
  const utmMedium = sanitizeAttributionValue(rec.utm_medium);
  const utmCampaign = sanitizeAttributionValue(rec.utm_campaign);
  const referrerHost = sanitizeReferrerHost(rec.referrer_host);
  const landingPath = sanitizeLandingPath(rec.landing_path);
  const inviteSource =
    sanitizeAttributionValue(rec.invite_source) ?? sanitizeAttributionValue(rec.ref);

  if (utmSource) out.utm_source = utmSource;
  if (utmMedium) out.utm_medium = utmMedium;
  if (utmCampaign) out.utm_campaign = utmCampaign;
  if (referrerHost) out.referrer_host = referrerHost;
  if (landingPath) out.landing_path = landingPath;
  if (inviteSource) out.invite_source = inviteSource;

  return out;
}

export function sanitizeClientAttribution(input: unknown): ClientAttribution {
  const rec = asRecord(input);
  if (!rec) return {};

  const out: ClientAttribution = sanitizeProfileAttribution(rec);
  const utmTerm = sanitizeAttributionValue(rec.utm_term);
  const utmContent = sanitizeAttributionValue(rec.utm_content);
  const ref = sanitizeAttributionValue(rec.ref);

  if (utmTerm) out.utm_term = utmTerm;
  if (utmContent) out.utm_content = utmContent;
  if (ref) out.ref = ref;

  return out;
}

export function hasAttributionData(attr: ClientAttribution | ProfileAttribution): boolean {
  return Object.keys(attr).length > 0;
}
