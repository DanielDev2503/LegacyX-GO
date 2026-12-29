import type { ApiErrorCode, ErrorParams } from '@legacyx/core';

interface InferredError {
  error_code: ApiErrorCode;
  error_params?: ErrorParams;
}

const PATTERN_RULES: ReadonlyArray<{
  pattern: RegExp;
  code: ApiErrorCode;
  extractParams?: (match: RegExpMatchArray) => ErrorParams | undefined;
}> = [
  { pattern: /json.*inv[aá]lid/i, code: 'INVALID_JSON' },
  { pattern: /demasiado grande|payload too large|excede el l[ií]mite/i, code: 'PAYLOAD_TOO_LARGE' },
  { pattern: /sesi[oó]n.*expir|token.*expir|session expired/i, code: 'SESSION_EXPIRED' },
  { pattern: /no autenticado|inicia sesi[oó]n|unauthorized|auth required/i, code: 'UNAUTHORIZED' },
  { pattern: /no tienes permisos|solo superadmin|prohibido|forbidden/i, code: 'FORBIDDEN' },
  {
    pattern: /ruta.*no encontrada|endpoint.*no encontrado|route not found/i,
    code: 'ROUTE_NOT_FOUND'
  },
  {
    pattern: /recaptcha.*no configur|recaptcha.*google|recaptcha.*red/i,
    code: 'CAPTCHA_UNAVAILABLE'
  },
  { pattern: /completa.*recaptcha|captcha.*requerid/i, code: 'CAPTCHA_REQUIRED' },
  { pattern: /recaptcha.*fall|recaptcha.*expir|captcha.*inv[aá]lid/i, code: 'CAPTCHA_INVALID' },
  {
    pattern: /credenciales|contrase[nñ]a incorrecta|invalid login/i,
    code: 'AUTH_INVALID_CREDENTIALS'
  },
  { pattern: /correo.*inv[aá]lid|email.*inv[aá]lid/i, code: 'AUTH_EMAIL_INVALID' },
  { pattern: /contrase[nñ]a.*6 caracteres|password.*6/i, code: 'AUTH_PASSWORD_TOO_SHORT' },
  {
    pattern: /nombre.*ya est[aá] en uso|username.*taken|apodo.*en uso/i,
    code: 'AUTH_USERNAME_TAKEN'
  },
  {
    pattern: /correo.*ya est[aá] registrado|email.*already|email.*registrado/i,
    code: 'AUTH_EMAIL_TAKEN'
  },
  { pattern: /verifica tu correo|sin verificar|not verified/i, code: 'AUTH_ACCOUNT_NOT_VERIFIED' },
  { pattern: /ya est[aá] verificada|already verified/i, code: 'AUTH_ALREADY_VERIFIED' },
  { pattern: /c[oó]digo.*expir/i, code: 'AUTH_OTP_EXPIRED' },
  {
    pattern: /c[oó]digo.*incorrect|c[oó]digo.*inv[aá]lid|otp.*inv[aá]lid/i,
    code: 'AUTH_OTP_INVALID'
  },
  {
    pattern: /ya utilizaste.*cambio|name_changed|cambio [uú]nico/i,
    code: 'AUTH_NAME_ALREADY_CHANGED'
  },
  { pattern: /nombre de usuario.*inv[aá]lid|3 a 15 caracteres/i, code: 'AUTH_USERNAME_INVALID' },
  { pattern: /sala.*llena|room.*full/i, code: 'ROOM_FULL' },
  { pattern: /contrase[nñ]a.*sala|wrong password/i, code: 'ROOM_WRONG_PASSWORD' },
  { pattern: /expulsado permanentemente|baneado|banned/i, code: 'ROOM_BANNED' },
  { pattern: /anfitri[oó]n.*reconect/i, code: 'ROOM_HOST_RECONNECTING' },
  { pattern: /tiempo.*reclam|grace.*expir/i, code: 'ROOM_RECLAIM_EXPIRED' },
  { pattern: /autorizaci[oó]n.*reclam|reclaim.*unauthorized/i, code: 'ROOM_RECLAIM_UNAUTHORIZED' },
  { pattern: /ranked.*registrada|ranked.*invitad/i, code: 'ROOM_RANKED_AUTH_REQUIRED' },
  { pattern: /ranked.*verific/i, code: 'ROOM_RANKED_VERIFIED_REQUIRED' },
  { pattern: /ranked.*permiso/i, code: 'ROOM_RANKED_FORBIDDEN' },
  { pattern: /l[ií]mite.*salas con bots/i, code: 'ROOM_BOTS_LIMIT_REACHED' },
  { pattern: /sala.*no existe|sala.*no encontrada|room.*not found/i, code: 'ROOM_NOT_FOUND' },
  { pattern: /chat global.*solo lectura/i, code: 'CHAT_GUEST_READ_ONLY' },
  {
    pattern: /nivel\s+(\d+).*chat global/i,
    code: 'CHAT_LEVEL_REQUIRED',
    extractParams: (m) => ({ minLevel: Number(m[1]) || 3 })
  },
  {
    pattern: /silenciado.*\((\d+)\s*min/i,
    code: 'CHAT_MUTED',
    extractParams: (m) => ({ minutes: Number(m[1]) || 1 })
  },
  {
    pattern: /modo lento.*espera\s+(\d+)s/i,
    code: 'CHAT_SLOW_MODE',
    extractParams: (m) => ({ seconds: Number(m[1]) || 1 })
  },
  { pattern: /repetir.*mismo mensaje/i, code: 'CHAT_SPAM_DUPLICATE' },
  { pattern: /no acepta mensajes privados/i, code: 'DM_DISABLED' },
  { pattern: /solo recibe mensajes privados de amigos/i, code: 'DM_FRIENDS_ONLY' },
  { pattern: /no puedes enviar mensajes privados/i, code: 'DM_BLOCKED' },
  { pattern: /destinatario inv[aá]lido/i, code: 'DM_INVALID_RECIPIENT' },
  { pattern: /ya perteneces a un club/i, code: 'CLUB_ALREADY_IN_CLUB' },
  { pattern: /no perteneces a ning[uú]n club/i, code: 'CLUB_NOT_IN_CLUB' },
  { pattern: /club.*no existe|club.*no encontrado/i, code: 'CLUB_NOT_FOUND' },
  { pattern: /club.*mismo nombre|nombre.*club.*en uso/i, code: 'CLUB_NAME_TAKEN' },
  { pattern: /etiqueta.*club.*en uso|tag.*club.*en uso/i, code: 'CLUB_TAG_TAKEN' },
  { pattern: /uniforme.*club|kit.*club/i, code: 'CLUB_KIT_FORBIDDEN' },
  { pattern: /cosm[eé]tico.*no existe/i, code: 'COSMETIC_NOT_FOUND' },
  { pattern: /no posees este cosm[eé]tico/i, code: 'COSMETIC_NOT_OWNED' },
  { pattern: /ya posees este cosm[eé]tico/i, code: 'COSMETIC_ALREADY_OWNED' },
  {
    pattern: /cr[eé]ditos.*insuficientes|fondos insuficientes/i,
    code: 'COSMETIC_INSUFFICIENT_COINS'
  },
  { pattern: /uniforme|kit/i, code: 'KIT_SAVE_FAILED' },
  {
    pattern: /espera\s+(\d+)s.*anuncio|cooldown.*(\d+)s/i,
    code: 'AD_COOLDOWN_ACTIVE',
    extractParams: (m) => ({ seconds: Number(m[1] || m[2]) || 30 })
  },
  { pattern: /l[ií]mite diario.*anuncio|daily.*ad/i, code: 'AD_DAILY_LIMIT_REACHED' },
  { pattern: /reportarte a ti mismo/i, code: 'REPORT_SELF_FORBIDDEN' },
  { pattern: /shutting down|apagando/i, code: 'SERVICE_UNAVAILABLE' }
];

export function inferErrorCode(message?: string | null, status?: number): InferredError {
  const text = String(message ?? '').trim();
  for (const rule of PATTERN_RULES) {
    const match = text.match(rule.pattern);
    if (match) {
      const error_params = rule.extractParams?.(match);
      return error_params ? { error_code: rule.code, error_params } : { error_code: rule.code };
    }
  }
  if (status === 401) return { error_code: 'UNAUTHORIZED' };
  if (status === 403) return { error_code: 'FORBIDDEN' };
  if (status === 404) return { error_code: 'NOT_FOUND' };
  if (status === 413) return { error_code: 'PAYLOAD_TOO_LARGE' };
  if (status === 429) return { error_code: 'RATE_LIMITED' };
  if (status === 503) return { error_code: 'SERVICE_UNAVAILABLE' };
  if (status && status >= 500) return { error_code: 'INTERNAL_ERROR' };
  return { error_code: 'BAD_REQUEST' };
}

export function attachErrorCode<T extends Record<string, unknown>>(
  payload: T,
  status?: number,
  explicitCode?: ApiErrorCode | string,
  explicitParams?: ErrorParams
): T {
  const isError =
    payload.success === false ||
    payload.ok === false ||
    (typeof payload.error === 'string' &&
      payload.error.length > 0 &&
      status !== undefined &&
      status >= 400);

  if (!isError && !explicitCode) {
    return payload;
  }

  const existingCode =
    typeof payload.error_code === 'string' && payload.error_code.trim().length > 0
      ? payload.error_code.trim()
      : undefined;

  if (existingCode) {
    return explicitParams && !payload.error_params
      ? { ...payload, error_params: explicitParams }
      : payload;
  }

  if (explicitCode) {
    return {
      ...payload,
      error_code: explicitCode,
      ...(explicitParams ? { error_params: explicitParams } : {})
    };
  }

  const inferred = inferErrorCode(
    typeof payload.error === 'string' ? payload.error : undefined,
    status
  );
  return {
    ...payload,
    error_code: inferred.error_code,
    ...(inferred.error_params ? { error_params: inferred.error_params } : {})
  };
}

const WS_CODE_MAP: Readonly<Record<string, ApiErrorCode>> = {
  INVALID_JSON: 'WS_INVALID_JSON',
  INVALID_PAYLOAD: 'WS_INVALID_PAYLOAD',
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  ROOM_FULL: 'ROOM_FULL',
  ROOM_LOCKED: 'ROOM_WRONG_PASSWORD',
  INVALID_PASSWORD: 'ROOM_WRONG_PASSWORD',
  ROOM_BANNED: 'ROOM_BANNED',
  HOST_RECONNECTING: 'ROOM_HOST_RECONNECTING',
  GRACE_EXPIRED: 'ROOM_RECLAIM_EXPIRED',
  UNAUTHORIZED_RECLAIM: 'ROOM_RECLAIM_UNAUTHORIZED',
  RANKED_ACCOUNT_REQUIRED: 'ROOM_RANKED_AUTH_REQUIRED',
  RANKED_ROLE_REQUIRED: 'ROOM_RANKED_FORBIDDEN',
  CAPTCHA_REQUIRED: 'CAPTCHA_REQUIRED',
  CAPTCHA_INVALID: 'CAPTCHA_INVALID',
  CAPTCHA_UNAVAILABLE: 'CAPTCHA_UNAVAILABLE',
  RATE_LIMITED: 'RATE_LIMITED',
  GUEST_READ_ONLY: 'CHAT_GUEST_READ_ONLY',
  LEVEL_REQUIRED: 'CHAT_LEVEL_REQUIRED',
  MUTED: 'CHAT_MUTED',
  SLOW_MODE: 'CHAT_SLOW_MODE',
  INVALID_MESSAGE: 'CHAT_INVALID_MESSAGE',
  SPAM_DUPLICATE: 'CHAT_SPAM_DUPLICATE',
  BOT_ROOM_LIMIT: 'ROOM_BOTS_LIMIT_REACHED'
};

export function enrichSignalError<T extends { type: string }>(data: T): T {
  const t = data.type;
  if (
    t !== 'ERROR' &&
    t !== 'error' &&
    t !== 'GLOBAL_CHAT_ERROR' &&
    t !== 'DM_ERROR' &&
    t !== 'CLUB_CHAT_ERROR'
  ) {
    return data;
  }
  const rec = data as Record<string, unknown>;
  if (typeof rec.error_code === 'string' && rec.error_code.trim().length > 0) {
    return data;
  }
  const rawCode = typeof rec.code === 'string' ? rec.code : '';
  const mappedCode = WS_CODE_MAP[rawCode];
  const rawMsg =
    typeof rec.message === 'string' ? rec.message : typeof rec.error === 'string' ? rec.error : '';
  const inferred = inferErrorCode(rawMsg);
  const error_code = mappedCode ?? inferred.error_code;
  const error_params = rec.error_params ?? inferred.error_params;
  return {
    ...data,
    error_code,
    ...(error_params ? { error_params } : {})
  };
}
