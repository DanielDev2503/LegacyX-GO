const CLIENT_SESSION_STORAGE_KEY = 'legacyx_client_session_id';
const AUTH_SESSION_STORAGE_KEYS = ['legacyx_auth_session_v1', 'legacyx_auth_session'];
let fallbackTabSessionId: string | null = null;

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

export function getOrCreateClientSessionId(): string {
  if (typeof sessionStorage !== 'undefined') {
    try {
      const existing = sessionStorage.getItem(CLIENT_SESSION_STORAGE_KEY);
      if (existing && existing.trim()) {
        fallbackTabSessionId = existing;
        return existing;
      }
      const created = generateUuid();
      sessionStorage.setItem(CLIENT_SESSION_STORAGE_KEY, created);
      fallbackTabSessionId = created;
      return created;
    } catch {
      // Fallback to in-memory UUID when sessionStorage is restricted
    }
  }
  if (!fallbackTabSessionId) {
    fallbackTabSessionId = generateUuid();
  }
  return fallbackTabSessionId;
}

export function readStoredUserId(): string | null {
  if (typeof localStorage === 'undefined') return null;
  for (const key of AUTH_SESSION_STORAGE_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, any>;
      const candidate = parsed?.profile?.id ?? parsed?.user?.id ?? parsed?.id;
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim();
      }
    } catch {
      // Ignore parse error
    }
  }
  return null;
}

export function readStoredAccessToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  for (const key of AUTH_SESSION_STORAGE_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, any>;
      const jwt = parsed?.jwt ?? parsed?.session?.access_token ?? parsed?.accessToken;
      if (typeof jwt === 'string' && jwt.trim()) {
        return jwt.trim();
      }
    } catch {
      // Ignore parse error
    }
  }
  return null;
}
