import { fetchWithTimeout, getRecaptchaHttpTimeoutMs, safeParseJson } from '../upstreamHttp.js';

export interface RecaptchaVerifyResult {
  ok: boolean;
  code?: 'CAPTCHA_REQUIRED' | 'CAPTCHA_INVALID' | 'CAPTCHA_UNAVAILABLE';
  error_code?: 'CAPTCHA_REQUIRED' | 'CAPTCHA_INVALID' | 'CAPTCHA_UNAVAILABLE';
  error?: string;
  skipped?: boolean;
}

export type RecaptchaVerifierFn = (
  token: string | null | undefined,
  remoteIp?: string
) => Promise<RecaptchaVerifyResult>;

let customVerifierForTests: RecaptchaVerifierFn | null = null;

export function setRecaptchaVerifierForTests(fn: RecaptchaVerifierFn | null): void {
  customVerifierForTests = fn;
}

export function getPublicRecaptchaSiteKey(): string {
  return String(process.env.RECAPTCHA_SITE_KEY || process.env.VITE_RECAPTCHA_SITE_KEY || '').trim();
}

export async function verifyRecaptchaToken(
  token: string | null | undefined,
  remoteIp?: string
): Promise<RecaptchaVerifyResult> {
  if (customVerifierForTests) {
    return customVerifierForTests(token, remoteIp);
  }

  const secret = String(process.env.RECAPTCHA_SECRET_KEY || '').trim();
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      return {
        ok: false,
        code: 'CAPTCHA_UNAVAILABLE',
        error_code: 'CAPTCHA_UNAVAILABLE',
        error: 'Verificación de seguridad reCAPTCHA no configurada en producción.'
      };
    }
    // Entorno local / pruebas sin secret configurada: permite crear sala sin bloquear desarrollo
    return { ok: true, skipped: true };
  }

  const cleanToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanToken) {
    return {
      ok: false,
      code: 'CAPTCHA_REQUIRED',
      error_code: 'CAPTCHA_REQUIRED',
      error: 'Completa la verificación Google reCAPTCHA ("No soy un robot") para crear la sala.'
    };
  }

  try {
    const params = new URLSearchParams();
    params.set('secret', secret);
    params.set('response', cleanToken);
    if (remoteIp && remoteIp.trim()) {
      params.set('remoteip', remoteIp.trim());
    }

    const res = await fetchWithTimeout(
      'https://www.google.com/recaptcha/api/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString()
      },
      getRecaptchaHttpTimeoutMs()
    );
    if (!res.ok) {
      return {
        ok: false,
        code: 'CAPTCHA_UNAVAILABLE',
        error_code: 'CAPTCHA_UNAVAILABLE',
        error: 'No se pudo verificar el reCAPTCHA con Google. Inténtalo de nuevo.'
      };
    }

    const parsed = await safeParseJson<{ success?: boolean; 'error-codes'?: string[] }>(res);
    if (!parsed.ok || !parsed.data || typeof parsed.data !== 'object') {
      return {
        ok: false,
        code: 'CAPTCHA_UNAVAILABLE',
        error_code: 'CAPTCHA_UNAVAILABLE',
        error: 'No se pudo verificar el reCAPTCHA con Google. Inténtalo de nuevo.'
      };
    }
    const payload = parsed.data;
    if (!payload?.success) {
      const errorCodes = Array.isArray(payload?.['error-codes']) ? payload['error-codes'] : [];
      if (errorCodes.length > 0) {
        console.warn('[RecaptchaService] siteverify rejected:', errorCodes.join(', '));
      }
      if (
        errorCodes.includes('invalid-input-secret') ||
        errorCodes.includes('missing-input-secret')
      ) {
        return {
          ok: false,
          code: 'CAPTCHA_UNAVAILABLE',
          error_code: 'CAPTCHA_UNAVAILABLE',
          error: 'La clave secreta de Google reCAPTCHA en el servidor no es válida.'
        };
      }
      return {
        ok: false,
        code: 'CAPTCHA_INVALID',
        error_code: 'CAPTCHA_INVALID',
        error: 'La verificación Google reCAPTCHA falló o expiró. Inténtalo nuevamente.'
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      code: 'CAPTCHA_UNAVAILABLE',
      error_code: 'CAPTCHA_UNAVAILABLE',
      error: 'Error de red validando Google reCAPTCHA.'
    };
  }
}
