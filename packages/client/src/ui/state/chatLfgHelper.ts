import {
  GLOBAL_CHAT_LFG_COOLDOWN_MS,
  resolveGlobalChatLfgPreset,
  type GlobalChatLfgPresetKey,
  type GlobalChatRegion
} from '@legacyx/core';
import { sharedSignaling } from '../../net/SignalingClient.js';
import { soundFX } from '../../audio/SoundFX.js';
import { clubStore } from './ClubStore.svelte.js';
import { gameUI } from './gameUI.svelte.js';
import { playerCardStore } from './playerCardStore.svelte.js';
import { presenceStore } from './PresenceStore.svelte.js';
import { userProfile } from './userProfile.svelte.js';

export interface LfgSendContext {
  canWriteGlobal: boolean;
  globalRegion: GlobalChatRegion;
  slowModeUntilMs: number;
  standardSlowModeMs: number;
  getFreshToken: () => Promise<string | undefined>;
  setSlowModeUntilMs: (nextMs: number) => void;
  setLastGlobalError: (err: string | null) => void;
}

export function dispatchGlobalLfgPreset(
  ctx: LfgSendContext,
  presetKey: GlobalChatLfgPresetKey,
  nowMs: number = Date.now()
): { ok: boolean; error?: string } {
  ctx.setLastGlobalError(null);
  if (userProfile.isGuest || !userProfile.isAuthenticated || !userProfile.isVerified) {
    const err = 'Solo cuentas verificadas pueden escribir en el Chat Global.';
    ctx.setLastGlobalError(err);
    return { ok: false, error: err };
  }
  const preset = resolveGlobalChatLfgPreset(presetKey);
  if (!preset) {
    const err = 'Mensaje rápido LFG inválido.';
    ctx.setLastGlobalError(err);
    return { ok: false, error: err };
  }
  if (nowMs < ctx.slowModeUntilMs) {
    const secs = Math.ceil((ctx.slowModeUntilMs - nowMs) / 1000);
    const err = `Modo lento: espera ${secs}s para volver a escribir.`;
    ctx.setLastGlobalError(err);
    return { ok: false, error: err };
  }

  ctx.setSlowModeUntilMs(
    nowMs + (ctx.canWriteGlobal ? ctx.standardSlowModeMs : GLOBAL_CHAT_LFG_COOLDOWN_MS)
  );

  void Promise.all([ctx.getFreshToken(), sharedSignaling.ensureConnected()])
    .then(([token]) => {
      sharedSignaling.send({
        type: 'GLOBAL_CHAT_SEND',
        region: ctx.globalRegion,
        text: preset.text,
        presetKey: preset.key,
        accessToken: token,
        level: userProfile.level,
        prestige: userProfile.prestige
      });
    })
    .catch(() => {});

  return { ok: true };
}

export function resolveChatTargetByNickname(
  nick: string,
  dmContacts: readonly { userId: string; username: string }[]
): { userId: string; username: string } | null {
  const clean = nick.trim().toLowerCase();
  if (!clean) return null;
  for (const c of dmContacts) {
    if (c.username.toLowerCase() === clean) return { userId: c.userId, username: c.username };
  }
  for (const f of presenceStore.friends) {
    if (f.username.toLowerCase() === clean) return { userId: f.userId, username: f.username };
  }
  for (const m of clubStore.members) {
    if (m.username.toLowerCase() === clean) return { userId: m.userId, username: m.username };
  }
  for (const r of gameUI.rosterPlayers) {
    const rName = (r.name || r.nickname || '').toLowerCase();
    if (rName === clean && r.accountId) {
      return { userId: r.accountId, username: r.name || r.nickname };
    }
  }
  return null;
}

export function openChatSenderCard(
  e: MouseEvent,
  msg: {
    senderId: string;
    senderUsername: string;
    senderAvatarUrl?: string | null;
    senderAvatarPresetId?: string;
    senderFrameId?: string;
    senderTagId?: string | null;
    senderLevel?: number;
    senderPrestige?: number;
  }
): void {
  soundFX.playUIClick();
  void playerCardStore.open(
    {
      accountId: msg.senderId,
      nickname: msg.senderUsername,
      isGuest: false,
      avatarUrl: msg.senderAvatarUrl ?? null,
      avatarPresetId: msg.senderAvatarPresetId ?? 'preset_cyber_01',
      frameId: msg.senderFrameId ?? 'frame_default',
      tagId: msg.senderTagId ?? null,
      level: msg.senderLevel ?? 1,
      prestige: msg.senderPrestige ?? 0
    },
    { x: e.clientX, y: e.clientY }
  );
}
