import { getPublicWebOrigin, resolveApiUrl } from '../net/apiBase.js';
import { decompressReplayGzip, type LxrReplayFile } from './replayCodec.js';

let uniqueRecordingCounter = 0;

export function buildUniqueRecordingName(
  roomName: string,
  scoreRed: number,
  scoreBlue: number,
  now: Date = new Date()
): string {
  uniqueRecordingCounter = (uniqueRecordingCounter + 1) % 1000;
  const base =
    (roomName || 'Partida LegacyX-GO').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Partida';
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  return `${base} ${scoreRed}-${scoreBlue} · ${dd}/${mo} ${hh}:${mm}:${ss}.${uniqueRecordingCounter}`.slice(
    0,
    60
  );
}

export function formatReplayDurationShort(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '--:--';
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatReplayRecordedDate(raw: string | number | undefined | null): string {
  if (!raw) return 'Fecha desconocida';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return 'Fecha desconocida';
  return dt.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatReplayClockSec(sec: number, ceil = false): string {
  const clamped = Math.max(0, ceil ? Math.ceil(sec) : Math.floor(sec));
  const mins = Math.floor(clamped / 60)
    .toString()
    .padStart(2, '0');
  const secs = (clamped % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

export async function uploadReplayToSupabaseStorage(
  supabaseUrl: string,
  supabaseKey: string,
  accessToken: string,
  storagePath: string,
  compressed: Uint8Array
): Promise<void> {
  const uploadRes = await fetch(`${supabaseUrl}/storage/v1/object/replays/${storagePath}`, {
    method: 'POST',
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/gzip',
      'x-upsert': 'true'
    },
    body: compressed as unknown as BodyInit
  });
  if (!uploadRes.ok) {
    const err = await uploadRes.json().catch(() => ({}));
    throw new Error(
      (err as { message?: string }).message || 'Error al subir la repetición a Storage.'
    );
  }
}

export async function deleteReplayFromSupabaseStorage(
  supabaseUrl: string,
  supabaseKey: string,
  accessToken: string,
  storagePath: string
): Promise<void> {
  await fetch(`${supabaseUrl}/storage/v1/object/replays/${storagePath}`, {
    method: 'DELETE',
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${accessToken}`
    }
  });
}

export async function downloadReplayFromSupabaseStorage(
  supabaseUrl: string,
  supabaseKey: string,
  accessToken: string,
  storagePath: string
): Promise<LxrReplayFile> {
  const res = await fetch(`${supabaseUrl}/storage/v1/object/replays/${storagePath}`, {
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${accessToken}`
    }
  });
  if (!res.ok) {
    throw new Error('No se pudo descargar la repetición del servidor.');
  }
  const buf = await res.arrayBuffer();
  return decompressReplayGzip(buf);
}

export interface ReplayShareToggleResponse {
  ok: boolean;
  isPublic: boolean;
  shareUrl?: string;
  error?: string;
}

export function buildReplayShareUrl(id: string): string {
  return `${getPublicWebOrigin()}/replay/${encodeURIComponent(id.trim())}`;
}

export async function requestReplayPublicSharing(
  id: string,
  isPublic: boolean,
  accessToken: string
): Promise<ReplayShareToggleResponse> {
  const cleanId = id.trim();
  if (!cleanId) {
    return { ok: false, isPublic: false, error: 'ID de repetición inválido.' };
  }
  const res = await fetch(resolveApiUrl(`/api/replays/${encodeURIComponent(cleanId)}/share`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify({ isPublic: Boolean(isPublic) })
  });
  const payload = (await res.json().catch(() => null)) as {
    success?: boolean;
    error?: string;
    replay?: { id: string; isPublic: boolean; shareUrl?: string };
  } | null;

  if (!res.ok || !payload?.success) {
    return {
      ok: false,
      isPublic: !isPublic,
      error: payload?.error || 'No se pudo actualizar el enlace compartido.'
    };
  }

  return {
    ok: true,
    isPublic: Boolean(payload.replay?.isPublic ?? isPublic),
    shareUrl: payload.replay?.shareUrl || buildReplayShareUrl(cleanId)
  };
}
