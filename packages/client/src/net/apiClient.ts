import type {
  HttpApiMethod,
  HttpApiPath,
  HttpApiQuery,
  HttpApiRequestBody,
  HttpApiResponse
} from '@legacyx/core';
import { resolveApiUrl } from './apiBase';

export interface ApiFetchOptions<P extends HttpApiPath> {
  method?: HttpApiMethod<P>;
  body?: HttpApiRequestBody<P>;
  query?: HttpApiQuery<P>;
  params?: Record<string, string>;
  token?: string | null;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface ApiFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
}

/**
 * Typed fetch wrapper for all /api/* endpoints defined in @legacyx/core's HttpApiContract.
 */
export async function apiFetch<P extends HttpApiPath>(
  path: P,
  options: ApiFetchOptions<P> = {}
): Promise<ApiFetchResult<HttpApiResponse<P>>> {
  let resolvedPath: string = path;
  if (options.params) {
    for (const [key, value] of Object.entries(options.params)) {
      resolvedPath = resolvedPath.replace(`:${key}`, encodeURIComponent(value));
    }
  }

  if (options.query) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(options.query as Record<string, unknown>)) {
      if (value !== undefined && value !== null && value !== '') {
        search.set(key, String(value));
      }
    }
    const qs = search.toString();
    if (qs) {
      resolvedPath = `${resolvedPath}?${qs}`;
    }
  }

  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET');
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token && !headers.Authorization) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(resolveApiUrl(resolvedPath), {
    method,
    headers: Object.keys(headers).length > 0 ? headers : undefined,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal
  });

  const data = (await res.json().catch(() => null)) as HttpApiResponse<P> | null;
  return {
    ok: res.ok,
    status: res.status,
    data
  };
}
