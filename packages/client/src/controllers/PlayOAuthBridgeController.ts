import { userProfile } from '../ui/state/userProfile.svelte.js';

const NATIVE_OAUTH_RETURN_KEY = 'legacyx_native_oauth_return';
const NATIVE_OAUTH_COOKIE = 'legacyx_native_oauth';

export type NativeOAuthBridgeMode = 'none' | 'starting' | 'returning';

export interface NativeOAuthBridgeResult {
  active: boolean;
  mode: NativeOAuthBridgeMode;
  deepLink: string;
}

export function isNativeCapacitorRuntime(): boolean {
  try {
    const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function hasNativeOAuthReturnMarker(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.sessionStorage?.getItem(NATIVE_OAUTH_RETURN_KEY)) return true;
  } catch {
    // Ignore storage access errors
  }
  try {
    if (typeof document !== 'undefined' && document.cookie.includes(`${NATIVE_OAUTH_COOKIE}=1`)) {
      return true;
    }
  } catch {
    // Ignore cookie access errors
  }
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('native_oauth') === '1') return true;
  } catch {
    // Ignore malformed search string
  }
  return false;
}

export function clearNativeOAuthReturnMarker(): void {
  try {
    window.sessionStorage?.removeItem(NATIVE_OAUTH_RETURN_KEY);
  } catch {
    // Ignore
  }
  try {
    if (typeof document !== 'undefined') {
      const secure = window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${NATIVE_OAUTH_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
    }
  } catch {
    // Ignore
  }
}

export function initNativeOAuthBridge(): NativeOAuthBridgeResult {
  if (typeof window === 'undefined' || isNativeCapacitorRuntime()) {
    return { active: false, mode: 'none', deepLink: '' };
  }
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(window.location.search);
  } catch {
    return { active: false, mode: 'none', deepLink: '' };
  }

  if (params.get('native_oauth') === 'start') {
    try {
      window.sessionStorage?.setItem(NATIVE_OAUTH_RETURN_KEY, String(Date.now()));
    } catch {
      // Ignore
    }
    try {
      if (typeof document !== 'undefined') {
        const secure = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `${NATIVE_OAUTH_COOKIE}=1; Path=/; Max-Age=600; SameSite=Lax${secure}`;
      }
    } catch {
      // Ignore
    }
    const redirectUrl = `${window.location.origin}/play`;
    const authUrl = `${userProfile.getSupabaseUrl()}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectUrl)}`;
    window.location.replace(authUrl);
    return { active: true, mode: 'starting', deepLink: '' };
  }

  const hash = window.location.hash || '';
  const hasOAuthPayload =
    hash.includes('access_token=') ||
    hash.includes('error=') ||
    hash.includes('error_description=') ||
    params.has('error') ||
    params.has('error_description');

  if (hasOAuthPayload && hasNativeOAuthReturnMarker()) {
    clearNativeOAuthReturnMarker();
    const deepLink = `com.legacyx.go://auth/callback${hash || window.location.search}`;
    try {
      window.location.replace(deepLink);
    } catch {
      // Fallback manual link remains visible
    }
    return { active: true, mode: 'returning', deepLink };
  }

  return { active: false, mode: 'none', deepLink: '' };
}
