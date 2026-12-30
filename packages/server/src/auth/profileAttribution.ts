import type http from 'node:http';
import {
  hasAttributionData,
  sanitizeProfileAttribution,
  type SetProfileAttributionOnceArgs
} from '@legacyx/core';

export interface RegisterAccountParams {
  username: string;
  email: string;
  password: string;
  locale?: string;
  attribution?: unknown;
}

export interface SaveProfileAttributionParams {
  accessToken: string;
  attribution?: unknown;
}

export function buildGoTrueSignupBody(params: {
  email: string;
  password: string;
  username: string;
  verificationCode: string;
  attribution?: unknown;
}): string {
  return JSON.stringify({
    email: params.email,
    password: params.password,
    data: {
      username: params.username,
      display_name: params.username,
      verification_code: params.verificationCode,
      ...sanitizeProfileAttribution(params.attribution)
    }
  });
}

export function formatGoTrueSignupError(signupBody: unknown, status: number): string {
  const rec =
    signupBody && typeof signupBody === 'object'
      ? (signupBody as { msg?: string; error_description?: string; message?: string })
      : null;
  const rawErr = rec?.msg || rec?.error_description || rec?.message || '';
  const isSmtpErr =
    rawErr.toLowerCase().includes('mail') || rawErr.toLowerCase().includes('smtp') || status >= 500;
  if (isSmtpErr) {
    console.error(
      `[AuthService] Error al enviar correo de verificación (HTTP ${status}): ${rawErr || 'upstream error'}`
    );
    return 'No pudimos enviar el correo de verificación en este momento. Inténtalo nuevamente en unos minutos.';
  }
  return rawErr || `Error al registrar la cuenta (${status}).`;
}

export function extractRawAttribution(body: Record<string, unknown>): unknown {
  return body.attribution &&
    typeof body.attribution === 'object' &&
    !Array.isArray(body.attribution)
    ? body.attribution
    : body;
}

export function buildProfileAttributionRpcArgs(
  rawAttribution: unknown
): SetProfileAttributionOnceArgs | null {
  const sanitized = sanitizeProfileAttribution(rawAttribution);
  if (!hasAttributionData(sanitized)) {
    return null;
  }
  return {
    p_utm_source: sanitized.utm_source ?? null,
    p_utm_medium: sanitized.utm_medium ?? null,
    p_utm_campaign: sanitized.utm_campaign ?? null,
    p_referrer_host: sanitized.referrer_host ?? null,
    p_landing_path: sanitized.landing_path ?? null,
    p_invite_source: sanitized.invite_source ?? null
  };
}

export async function executeSaveProfileAttribution(params: {
  accessToken: string;
  attribution?: unknown;
  callRpc: (args: SetProfileAttributionOnceArgs, token: string) => Promise<boolean>;
  isTimeoutError: (err: unknown) => boolean;
  getErrorMessage: (err: unknown) => string | undefined;
}): Promise<{ success: boolean; updated?: boolean; error?: string }> {
  const cleanToken = String(params.accessToken ?? '').trim();
  if (!cleanToken) return { success: false, error: 'Token de sesión requerido.' };
  const rpcArgs = buildProfileAttributionRpcArgs(params.attribution);
  if (!rpcArgs) return { success: true, updated: false };
  try {
    const updated = await params.callRpc(rpcArgs, cleanToken);
    return { success: true, updated: Boolean(updated) };
  } catch (err: unknown) {
    return {
      success: false,
      error: params.isTimeoutError(err)
        ? 'Tiempo de espera agotado al guardar la atribución del perfil.'
        : params.getErrorMessage(err) || 'No se pudo guardar la atribución del perfil.'
    };
  }
}

export async function tryHandleAuthAttributionRoutes(params: {
  pathname: string;
  method?: string;
  req: http.IncomingMessage;
  readBody: () => Promise<Record<string, unknown>>;
  readStringField: (body: Record<string, unknown>, key: string) => string;
  authService: {
    register: (input: {
      username: string;
      email: string;
      password: string;
      locale?: string;
      attribution?: unknown;
    }) => Promise<{ success: boolean; [key: string]: unknown }>;
    verifySession: (token: string) => Promise<unknown>;
    saveProfileAttribution: (input: {
      accessToken: string;
      attribution?: unknown;
    }) => Promise<{ success: boolean; updated?: boolean; error?: string }>;
  };
}): Promise<{ status: number; payload: Record<string, unknown> } | null> {
  if (params.method !== 'POST') return null;

  if (params.pathname === '/api/auth/register') {
    const body = await params.readBody();
    const acceptLang =
      typeof params.req.headers['accept-language'] === 'string'
        ? params.req.headers['accept-language']
        : undefined;
    const rawLocale = typeof body.locale === 'string' ? body.locale.trim() : '';
    const result = await params.authService.register({
      username: params.readStringField(body, 'username'),
      email: params.readStringField(body, 'email'),
      password: params.readStringField(body, 'password'),
      locale: rawLocale || acceptLang,
      attribution: extractRawAttribution(body)
    });
    return { status: result.success ? 200 : 400, payload: result };
  }

  if (params.pathname === '/api/auth/attribution') {
    const authHeader =
      typeof params.req.headers.authorization === 'string' ? params.req.headers.authorization : '';
    const token = /^Bearer\s+/i.test(authHeader)
      ? authHeader.replace(/^Bearer\s+/i, '').trim()
      : '';
    if (!token) {
      return { status: 401, payload: { success: false, error: 'Token de sesión requerido.' } };
    }
    const profile = await params.authService.verifySession(token);
    if (!profile) {
      return { status: 401, payload: { success: false, error: 'Sesión expirada o no válida.' } };
    }
    const body = await params.readBody();
    const result = await params.authService.saveProfileAttribution({
      accessToken: token,
      attribution: extractRawAttribution(body)
    });
    return { status: result.success ? 200 : 400, payload: result };
  }

  return null;
}
