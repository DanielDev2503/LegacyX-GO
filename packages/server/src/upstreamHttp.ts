export const DEFAULT_UPSTREAM_TIMEOUT_MS = 8_000;
export const DEFAULT_EMAIL_TIMEOUT_MS = 8_000;
export const DEFAULT_RECAPTCHA_TIMEOUT_MS = 5_000;
export const DEFAULT_ICE_TIMEOUT_MS = 6_000;

function readPositiveIntEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}

export function getUpstreamHttpTimeoutMs(): number {
  return readPositiveIntEnv('UPSTREAM_HTTP_TIMEOUT_MS', DEFAULT_UPSTREAM_TIMEOUT_MS);
}

export function getEmailHttpTimeoutMs(): number {
  return readPositiveIntEnv('EMAIL_HTTP_TIMEOUT_MS', DEFAULT_EMAIL_TIMEOUT_MS);
}

export function getRecaptchaHttpTimeoutMs(): number {
  return readPositiveIntEnv('RECAPTCHA_HTTP_TIMEOUT_MS', DEFAULT_RECAPTCHA_TIMEOUT_MS);
}

export function getIceHttpTimeoutMs(): number {
  return readPositiveIntEnv('METERED_ICE_TIMEOUT_MS', DEFAULT_ICE_TIMEOUT_MS);
}

export function getErrorMessage(err: unknown): string | undefined {
  if (err instanceof Error) return err.message;
  if (
    err &&
    typeof err === 'object' &&
    'message' in err &&
    typeof (err as { message?: unknown }).message === 'string'
  ) {
    return (err as { message: string }).message;
  }
  return undefined;
}

export function getErrorName(err: unknown): string | undefined {
  if (err instanceof Error) return err.name;
  if (
    err &&
    typeof err === 'object' &&
    'name' in err &&
    typeof (err as { name?: unknown }).name === 'string'
  ) {
    return (err as { name: string }).name;
  }
  return undefined;
}

export function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  return name === 'TimeoutError' || name === 'AbortError';
}

export async function fetchWithTimeout(
  url: string | URL,
  init: RequestInit = {},
  timeoutMs: number = getUpstreamHttpTimeoutMs()
): Promise<Response> {
  const budgetMs =
    Number.isFinite(timeoutMs) && timeoutMs > 0
      ? Math.floor(timeoutMs)
      : DEFAULT_UPSTREAM_TIMEOUT_MS;
  const timeoutSignal = AbortSignal.timeout(budgetMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal;
  return fetch(url, {
    ...init,
    signal
  });
}

export type SafeJsonParseResult<T = unknown> =
  { ok: true; data: T; rawText: string } | { ok: false; data: null; rawText: string; error: Error };

export async function readResponseTextSafe(res: Pick<Response, 'text' | 'json'>): Promise<string> {
  if (typeof res.text === 'function') {
    return res.text();
  }
  if (typeof res.json === 'function') {
    const val = await res.json();
    return val === undefined ? '' : JSON.stringify(val);
  }
  return '';
}

export async function safeParseJson<T = unknown>(
  res: Pick<Response, 'text' | 'json'>
): Promise<SafeJsonParseResult<T>> {
  if (typeof res.text === 'function') {
    let rawText = '';
    try {
      rawText = await res.text();
    } catch (err) {
      return {
        ok: false,
        data: null,
        rawText: '',
        error: err instanceof Error ? err : new Error(String(err))
      };
    }

    if (!rawText.trim()) {
      return { ok: true, data: null as T, rawText };
    }

    try {
      const data = JSON.parse(rawText) as T;
      return { ok: true, data, rawText };
    } catch (err) {
      return {
        ok: false,
        data: null,
        rawText,
        error: err instanceof Error ? err : new Error(String(err))
      };
    }
  }

  if (typeof res.json === 'function') {
    try {
      const data = (await res.json()) as T;
      return { ok: true, data, rawText: '' };
    } catch (err) {
      return {
        ok: false,
        data: null,
        rawText: '',
        error: err instanceof Error ? err : new Error(String(err))
      };
    }
  }

  return { ok: true, data: null as T, rawText: '' };
}
