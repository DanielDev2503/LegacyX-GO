import { randomUUID } from 'node:crypto';
import {
  GLOBAL_CHAT_LFG_COOLDOWN_MS,
  GLOBAL_CHAT_LFG_PRESETS,
  resolveGlobalChatLfgPreset,
  resolveGlobalChatLfgPresetByText,
  type ApiErrorCode,
  type ErrorParams,
  type GlobalChatLfgPresetKey,
  type GlobalChatMessage,
  type GlobalChatRegion,
  type UserRole
} from '@legacyx/core';

export type { GlobalChatLfgPresetKey, GlobalChatMessage, GlobalChatRegion, UserRole };
export { GLOBAL_CHAT_LFG_COOLDOWN_MS, GLOBAL_CHAT_LFG_PRESETS };

export const GLOBAL_CHAT_REGIONS: readonly GlobalChatRegion[] = [
  'canal_1',
  'canal_2',
  'canal_3'
] as const;
export const GLOBAL_CHAT_CHANNEL_LABELS: Readonly<Record<GlobalChatRegion, string>> = {
  canal_1: 'Canal 1',
  canal_2: 'Canal 2',
  canal_3: 'Canal 3'
};
export const GLOBAL_CHAT_SLOW_MODE_MS = 4000;
export const GLOBAL_CHAT_MAX_LENGTH = 240;
export const GLOBAL_CHAT_HISTORY_LIMIT = 50;
export const GLOBAL_CHAT_MIN_LEVEL = 3;

export function normalizeGlobalChatRegion(raw?: string | null): GlobalChatRegion {
  const lower = String(raw || '')
    .trim()
    .toLowerCase();
  if (lower === 'canal_1' || lower === '1' || lower === 'latam') return 'canal_1';
  if (lower === 'canal_2' || lower === '2' || lower === 'na') return 'canal_2';
  if (lower === 'canal_3' || lower === '3' || lower === 'eu') return 'canal_3';
  return 'canal_1';
}

export function mapCountryToRegion(_countryCode?: string | null): GlobalChatRegion {
  return 'canal_1';
}

export interface GlobalChatSender {
  userId?: string | null;
  username: string;
  role?: UserRole;
  isGuest: boolean;
  isVerified: boolean;
  level: number;
  prestige?: number;
  avatarUrl?: string | null;
  avatarPresetId?: string;
  frameId?: string;
  tagId?: string | null;
}

export interface MuteRecord {
  userId: string;
  expiresAt: number;
  reason?: string;
  mutedBy?: string;
}

export type GlobalChatPublishResult =
  | { ok: true; message: GlobalChatMessage }
  | {
      ok: false;
      code:
        | 'GUEST_READ_ONLY'
        | 'LEVEL_REQUIRED'
        | 'MUTED'
        | 'SLOW_MODE'
        | 'INVALID_MESSAGE'
        | 'SPAM_DUPLICATE';
      error_code: ApiErrorCode;
      error_params?: ErrorParams;
      error: string;
      retryAfterMs?: number;
    };

export class GlobalChatService {
  private readonly historyByRegion: Record<GlobalChatRegion, GlobalChatMessage[]> = {
    canal_1: [],
    canal_2: [],
    canal_3: []
  };
  private readonly lastSentAtByUser = new Map<string, number>();
  private readonly lastTextByUser = new Map<string, { text: string; at: number }>();
  private readonly mutesByUserId = new Map<string, MuteRecord>();

  public getHistory(region: GlobalChatRegion | string): GlobalChatMessage[] {
    const normalized = normalizeGlobalChatRegion(region);
    return [...(this.historyByRegion[normalized] ?? [])];
  }

  public seedHistory(region: GlobalChatRegion, messages: GlobalChatMessage[]): void {
    const normalized = normalizeGlobalChatRegion(region);
    const bucket = this.historyByRegion[normalized];
    const seen = new Set(bucket.map((m) => m.id));
    for (const msg of messages) {
      if (!msg?.id || seen.has(msg.id)) continue;
      seen.add(msg.id);
      bucket.push({ ...msg, region: normalized });
    }
    bucket.sort((a, b) => a.createdAt - b.createdAt);
    if (bucket.length > GLOBAL_CHAT_HISTORY_LIMIT) {
      bucket.splice(0, bucket.length - GLOBAL_CHAT_HISTORY_LIMIT);
    }
  }

  public getActiveMute(userId: string, nowMs: number = Date.now()): MuteRecord | null {
    const rec = this.mutesByUserId.get(userId);
    if (!rec) return null;
    if (rec.expiresAt <= nowMs) {
      this.mutesByUserId.delete(userId);
      return null;
    }
    return rec;
  }

  public setMuteFromRecord(
    userId: string,
    expiresAtMs: number,
    reason?: string,
    mutedBy?: string
  ): void {
    if (!userId || expiresAtMs <= Date.now()) return;
    this.mutesByUserId.set(userId, { userId, expiresAt: expiresAtMs, reason, mutedBy });
  }

  public muteUser(
    actorRole: UserRole | string | undefined,
    targetUserId: string,
    durationMs: number = 30 * 60 * 1000,
    reason?: string,
    nowMs: number = Date.now(),
    mutedBy?: string
  ): { ok: boolean; error?: string; error_code?: ApiErrorCode; mute?: MuteRecord } {
    if (actorRole !== 'superadmin' && actorRole !== 'representante') {
      return {
        ok: false,
        error_code: 'CHAT_MUTE_FORBIDDEN',
        error: 'Solo Superadmin o Representante pueden silenciar usuarios en Chat Global.'
      };
    }
    const cleanTarget = String(targetUserId || '').trim();
    if (!cleanTarget) {
      return { ok: false, error_code: 'CHAT_INVALID_TARGET', error: 'Usuario objetivo inválido.' };
    }
    const clampedMs = Math.max(60_000, Math.min(7 * 24 * 60 * 60 * 1000, Math.round(durationMs)));
    const mute: MuteRecord = {
      userId: cleanTarget,
      expiresAt: nowMs + clampedMs,
      reason: reason?.trim() || undefined,
      mutedBy
    };
    this.mutesByUserId.set(cleanTarget, mute);
    return { ok: true, mute };
  }

  public unmuteUser(actorRole: UserRole | string | undefined, targetUserId: string): boolean {
    if (actorRole !== 'superadmin' && actorRole !== 'representante') return false;
    return this.mutesByUserId.delete(targetUserId);
  }

  public validateAndPublish(
    sender: GlobalChatSender,
    rawRegion: string | undefined,
    rawText: string,
    nowMs: number = Date.now(),
    options?: { presetKey?: string }
  ): GlobalChatPublishResult {
    if (sender.isGuest || !sender.isVerified || !sender.userId || /^inv_/i.test(sender.username)) {
      return {
        ok: false,
        code: 'GUEST_READ_ONLY',
        error_code: 'CHAT_GUEST_READ_ONLY',
        error: 'El Chat Global es de solo lectura para invitados o cuentas sin verificar.'
      };
    }

    const level = Math.max(1, Math.floor(sender.level || 1));
    const prestige = Math.max(0, Math.floor(sender.prestige || 0));
    const isPrivilegedStaff = sender.role === 'superadmin' || sender.role === 'representante';
    const isBelowFreeTextLevel =
      !isPrivilegedStaff && prestige === 0 && level < GLOBAL_CHAT_MIN_LEVEL;

    const rawPresetKey = typeof options?.presetKey === 'string' ? options.presetKey.trim() : '';
    const hasExplicitPresetKey = rawPresetKey.length > 0;
    const presetFromKey = hasExplicitPresetKey ? resolveGlobalChatLfgPreset(rawPresetKey) : null;

    if (hasExplicitPresetKey && !presetFromKey) {
      if (isBelowFreeTextLevel) {
        return {
          ok: false,
          code: 'LEVEL_REQUIRED',
          error_code: 'CHAT_LEVEL_REQUIRED',
          error_params: { minLevel: GLOBAL_CHAT_MIN_LEVEL },
          error: `Necesitas alcanzar Nivel ${GLOBAL_CHAT_MIN_LEVEL} para escribir en el Chat Global.`
        };
      }
      return {
        ok: false,
        code: 'INVALID_MESSAGE',
        error_code: 'CHAT_INVALID_MESSAGE',
        error_params: { maxLength: GLOBAL_CHAT_MAX_LENGTH },
        error: `El mensaje debe tener entre 1 y ${GLOBAL_CHAT_MAX_LENGTH} caracteres.`
      };
    }

    const cleanedInput = String(rawText ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    const matchedLfgPreset =
      presetFromKey ??
      (!hasExplicitPresetKey ? resolveGlobalChatLfgPresetByText(cleanedInput) : null);
    const isLfgPreset = matchedLfgPreset !== null;

    if (isBelowFreeTextLevel && !isLfgPreset) {
      return {
        ok: false,
        code: 'LEVEL_REQUIRED',
        error_code: 'CHAT_LEVEL_REQUIRED',
        error_params: { minLevel: GLOBAL_CHAT_MIN_LEVEL },
        error: `Necesitas alcanzar Nivel ${GLOBAL_CHAT_MIN_LEVEL} para escribir en el Chat Global.`
      };
    }

    const activeMute = this.getActiveMute(sender.userId, nowMs);
    if (activeMute) {
      const remainingMs = Math.max(1000, activeMute.expiresAt - nowMs);
      const mins = Math.ceil(remainingMs / 60_000);
      return {
        ok: false,
        code: 'MUTED',
        error_code: 'CHAT_MUTED',
        error_params: { minutes: mins },
        error: `Estás silenciado en el Chat Global (${mins} min restantes)${activeMute.reason ? `: ${activeMute.reason}` : '.'}`,
        retryAfterMs: remainingMs
      };
    }

    const cleaned = matchedLfgPreset ? matchedLfgPreset.text : cleanedInput;

    if (!cleaned || cleaned.length > GLOBAL_CHAT_MAX_LENGTH) {
      return {
        ok: false,
        code: 'INVALID_MESSAGE',
        error_code: 'CHAT_INVALID_MESSAGE',
        error_params: { maxLength: GLOBAL_CHAT_MAX_LENGTH },
        error: `El mensaje debe tener entre 1 y ${GLOBAL_CHAT_MAX_LENGTH} caracteres.`
      };
    }

    const requiredCooldownMs =
      isBelowFreeTextLevel && isLfgPreset ? GLOBAL_CHAT_LFG_COOLDOWN_MS : GLOBAL_CHAT_SLOW_MODE_MS;
    const lastSentAt = this.lastSentAtByUser.get(sender.userId) ?? 0;
    const elapsed = nowMs - lastSentAt;
    if (lastSentAt > 0 && elapsed < requiredCooldownMs) {
      const retryAfterMs = requiredCooldownMs - elapsed;
      const seconds = Math.ceil(retryAfterMs / 1000);
      return {
        ok: false,
        code: 'SLOW_MODE',
        error_code: 'CHAT_SLOW_MODE',
        error_params: { seconds },
        error: `Modo lento activo. Espera ${seconds}s antes de enviar otro mensaje.`,
        retryAfterMs
      };
    }

    const prevText = this.lastTextByUser.get(sender.userId);
    if (
      !(isBelowFreeTextLevel && isLfgPreset) &&
      prevText &&
      prevText.text === cleaned.toLowerCase() &&
      nowMs - prevText.at < 15_000
    ) {
      return {
        ok: false,
        code: 'SPAM_DUPLICATE',
        error_code: 'CHAT_SPAM_DUPLICATE',
        error: 'Evita repetir exactamente el mismo mensaje en Chat Global.'
      };
    }

    const region = normalizeGlobalChatRegion(rawRegion);
    const message: GlobalChatMessage = {
      id: randomUUID(),
      region,
      senderId: sender.userId,
      senderUsername: sender.username,
      senderLevel: level,
      senderPrestige: prestige,
      senderRole: sender.role ?? 'jugador',
      senderAvatarUrl: sender.avatarUrl ?? null,
      senderAvatarPresetId: sender.avatarPresetId || 'preset_cyber_01',
      senderFrameId: sender.frameId || 'frame_default',
      senderTagId: sender.tagId ?? null,
      content: cleaned,
      createdAt: nowMs
    };

    const bucket = this.historyByRegion[region];
    bucket.push(message);
    if (bucket.length > GLOBAL_CHAT_HISTORY_LIMIT) {
      bucket.splice(0, bucket.length - GLOBAL_CHAT_HISTORY_LIMIT);
    }

    this.lastSentAtByUser.set(sender.userId, nowMs);
    this.lastTextByUser.set(sender.userId, { text: cleaned.toLowerCase(), at: nowMs });

    return { ok: true, message };
  }

  public toErrorPayload(res: Extract<GlobalChatPublishResult, { ok: false }>) {
    return {
      type: 'GLOBAL_CHAT_ERROR' as const,
      code: res.code,
      error_code: res.error_code,
      error_params: res.error_params,
      error: res.error,
      retryAfterMs: res.retryAfterMs
    };
  }
}
