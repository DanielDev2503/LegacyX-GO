export const PENDING_VERIFICATION_STORAGE_KEY = 'legacyx_pending_verification_v1';
const PENDING_VERIFICATION_TTL_MS = 15 * 60 * 1000;
export const GENERIC_SMTP_ERROR_MESSAGE =
  'No pudimos enviar el correo de verificación en este momento. Inténtalo nuevamente en unos minutos.';

export function getEnvVar(name: string, fallback: string): string {
  try {
    const meta = (import.meta as { env?: Record<string, unknown> })?.env;
    const val = meta?.[name];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  } catch {
    // Ignorar entorno fuera de Vite
  }
  return fallback;
}

export function formatGuestNickname(raw: string): string {
  const stripped = raw
    .trim()
    .replace(/^(inv_)+/i, '')
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_\-]/gu, '')
    .slice(0, 18);
  const clean = stripped.length > 0 ? stripped : 'Jugador';
  return `inv_${clean}`;
}

export function decodeJwtExpirationMs(token: string | null): number | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    const decoded =
      typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(decoded) as { exp?: unknown };
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : null;
  } catch {
    return null;
  }
}

export function validateAccountUsername(raw: string): { valid: boolean; error?: string } {
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 15) {
    return { valid: false, error: 'El usuario debe tener entre 3 y 15 caracteres.' };
  }
  if (/^inv_/i.test(trimmed)) {
    return { valid: false, error: 'El prefijo inv_ está reservado exclusivamente para invitados.' };
  }
  if (!/^[a-zA-Z0-9_]{3,15}$/.test(trimmed)) {
    return {
      valid: false,
      error: 'Usa únicamente letras, números o guion bajo (_).'
    };
  }
  return { valid: true };
}

export function persistPendingVerificationEmail(email: string): void {
  const cleanEmail = String(email ?? '')
    .trim()
    .toLowerCase();
  if (!cleanEmail || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(
      PENDING_VERIFICATION_STORAGE_KEY,
      JSON.stringify({
        email: cleanEmail,
        expiresAt: Date.now() + PENDING_VERIFICATION_TTL_MS
      })
    );
  } catch {
    // Ignorar límites de almacenamiento (modo privado)
  }
}

export function readPendingVerificationEmail(): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PENDING_VERIFICATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { email?: unknown; expiresAt?: unknown };
    const email = typeof parsed?.email === 'string' ? parsed.email.trim().toLowerCase() : '';
    const expiresAt = typeof parsed?.expiresAt === 'number' ? parsed.expiresAt : 0;
    if (email && Number.isFinite(expiresAt) && expiresAt > Date.now()) {
      return email;
    }
    sessionStorage.removeItem(PENDING_VERIFICATION_STORAGE_KEY);
    return null;
  } catch {
    try {
      sessionStorage.removeItem(PENDING_VERIFICATION_STORAGE_KEY);
    } catch {
      // Ignorar límites de almacenamiento
    }
    return null;
  }
}

export function clearPendingVerificationStorage(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(PENDING_VERIFICATION_STORAGE_KEY);
  } catch {
    // Ignorar límites de almacenamiento
  }
}
