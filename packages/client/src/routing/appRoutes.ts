import { isLegalRoute } from '../legal/legalContent.js';

export type AppView = 'landing' | 'play' | 'legal' | 'deleteAccount' | 'notFound';

export interface AppRouteResolution {
  view: AppView;
  redirectTo: string | null;
}

export const PLAY_PATH = '/play';
export const DELETE_ACCOUNT_PATH = '/delete-account';

export function isDeleteAccountRoute(pathname: string): boolean {
  const clean = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  return clean === '/delete-account' || clean === '/eliminar-cuenta';
}

const DEEP_LINK_QUERY_KEYS = ['room', 'code', 'error', 'error_description', 'legal', 'support'] as const;

export function hasPlayDeepLinkParams(search: string, hash: string): boolean {
  try {
    if (search) {
      const params = new URLSearchParams(search);
      for (const key of DEEP_LINK_QUERY_KEYS) {
        if (params.has(key)) return true;
      }
    }
  } catch {
    // Ignore malformed query strings
  }

  if (hash) {
    if (/(?:^#|&)(?:access_token|error|error_description|room)=/i.test(hash)) {
      return true;
    }
    if (/^#\/?room\//i.test(hash)) {
      return true;
    }
  }

  return false;
}

export function isEmbeddedAppRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (cap?.isNativePlatform?.()) return true;
    if ((window as { desktopAPI?: unknown }).desktopAPI) return true;
    if (window.location?.protocol === 'file:') return true;
  } catch {
    return false;
  }
  return false;
}

export function resolveAppRoute(
  pathname: string,
  search = '',
  hash = '',
  embedded = false
): AppRouteResolution {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';

  if (isLegalRoute(clean)) {
    return { view: 'legal', redirectTo: null };
  }

  if (isDeleteAccountRoute(clean)) {
    return { view: 'deleteAccount', redirectTo: null };
  }

  if (embedded) {
    return { view: 'play', redirectTo: null };
  }

  if (clean === '/' || clean === '/index.html') {
    if (hasPlayDeepLinkParams(search, hash)) {
      return { view: 'play', redirectTo: `${PLAY_PATH}${search}${hash}` };
    }
    return { view: 'landing', redirectTo: null };
  }

  if (clean === PLAY_PATH || /^\/room\/[A-Za-z0-9_-]+$/.test(clean)) {
    return { view: 'play', redirectTo: null };
  }

  return { view: 'notFound', redirectTo: null };
}
