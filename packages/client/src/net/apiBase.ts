import { Capacitor } from '@capacitor/core';

export const DEFAULT_PUBLIC_WEB_ORIGIN = 'https://www.legacyxgo.com';

function stripToHttpOrigin(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  try {
    const normalized = clean
      .replace(/^wss:\/\//i, 'https://')
      .replace(/^ws:\/\//i, 'http://');
    const url = new URL(normalized);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function getPublicWebOrigin(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const fromApi = env?.VITE_API_URL ? stripToHttpOrigin(env.VITE_API_URL) : null;
  if (fromApi) return fromApi;

  const fromSig = env?.VITE_SIGNALING_URL ? stripToHttpOrigin(env.VITE_SIGNALING_URL) : null;
  if (fromSig) return fromSig;

  return DEFAULT_PUBLIC_WEB_ORIGIN;
}

export function isNativeOrEmbeddedOrigin(): boolean {
  try {
    if (Capacitor?.isNativePlatform?.()) return true;
  } catch {
    // Ignore runtime probe errors
  }

  if (typeof window === 'undefined' || !window.location) return false;
  const proto = String(window.location.protocol || '').toLowerCase();
  const host = String(window.location.hostname || '').toLowerCase();
  const port = String(window.location.port || '');

  if (proto === 'file:') return true;
  // Capacitor Android WebView serves bundled assets from https://localhost (no port)
  if (proto === 'https:' && host === 'localhost' && !port) return true;

  return false;
}

export function resolveApiUrl(path: string): string {
  const trimmed = String(path || '').trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (isNativeOrEmbeddedOrigin()) {
    return `${getPublicWebOrigin()}${cleanPath}`;
  }
  return cleanPath;
}
