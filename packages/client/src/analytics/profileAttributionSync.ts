import { callTypedRpc, hasAttributionData, type PostgrestRequestConfig } from '@legacyx/core';
import { getFirstTouchProfileAttribution } from './attribution.js';
import { resolveAnalyticsPlatform, trackEvent } from './analytics.js';

export function emitGatekeeperAuth(
  event: 'login' | 'sign_up' | 'guest_enter',
  authMode: 'email' | 'google' | 'guest'
): void {
  const platform = resolveAnalyticsPlatform();
  trackEvent('gatekeeper_pass', { auth_mode: authMode, platform });
  if (event === 'guest_enter') {
    trackEvent('guest_enter', { auth_mode: 'guest', platform });
  } else {
    trackEvent(event, { method: authMode, auth_mode: authMode, platform });
    if (event === 'sign_up') trackEvent('signup_completed', { auth_mode: authMode, platform });
  }
}

export function stringifyRegisterPayload(
  username: string,
  email: string,
  password: string,
  locale?: string
): string {
  const attribution = getFirstTouchProfileAttribution();
  return JSON.stringify({
    username,
    displayName: username,
    email,
    password,
    ...(locale ? { locale } : {}),
    ...(hasAttributionData(attribution) ? { attribution } : {})
  });
}

export function stringifySupabaseSignupPayload(
  username: string,
  email: string,
  password: string,
  verificationCode: string
): string {
  return JSON.stringify({
    email,
    password,
    data: {
      username,
      display_name: username,
      verification_code: verificationCode,
      ...getFirstTouchProfileAttribution()
    }
  });
}

export function isNewOAuthUserRecord(userData: unknown): boolean {
  if (!userData || typeof userData !== 'object') return false;
  const rec = userData as { created_at?: unknown; last_sign_in_at?: unknown };
  const createdAtMs = typeof rec.created_at === 'string' ? Date.parse(rec.created_at) : Number.NaN;
  const lastSignInMs =
    typeof rec.last_sign_in_at === 'string' ? Date.parse(rec.last_sign_in_at) : Number.NaN;
  return (
    Number.isFinite(createdAtMs) &&
    (Date.now() - createdAtMs < 120_000 ||
      (Number.isFinite(lastSignInMs) && Math.abs(lastSignInMs - createdAtMs) < 10_000))
  );
}

export async function syncUserFirstTouchAttribution(params: {
  accessToken: string | null | undefined;
  tryServerApi: (
    path: string,
    init?: RequestInit
  ) => Promise<{ handled: boolean; ok: boolean; status: number; data: unknown }>;
  getSupabaseConfig: (token: string) => PostgrestRequestConfig;
}): Promise<boolean> {
  const token = (params.accessToken ?? '').trim();
  if (!token) return false;
  const attribution = getFirstTouchProfileAttribution();
  if (!hasAttributionData(attribution)) return false;

  try {
    const apiRes = await params.tryServerApi('/api/auth/attribution', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(attribution)
    });
    if (apiRes.handled) return apiRes.ok;

    const rpcRes = await callTypedRpc(
      params.getSupabaseConfig(token),
      'set_profile_attribution_once',
      {
        p_utm_source: attribution.utm_source ?? null,
        p_utm_medium: attribution.utm_medium ?? null,
        p_utm_campaign: attribution.utm_campaign ?? null,
        p_referrer_host: attribution.referrer_host ?? null,
        p_landing_path: attribution.landing_path ?? null,
        p_invite_source: attribution.invite_source ?? null
      }
    );
    return rpcRes.ok;
  } catch {
    return false;
  }
}
