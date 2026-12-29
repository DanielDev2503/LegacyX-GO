import {
  selectFromTable,
  updateTable,
  type PostgrestRequestConfig,
  type TableRow
} from '@legacyx/core';
import { fetchWithTimeout, getUpstreamHttpTimeoutMs, safeParseJson } from '../upstreamHttp.js';

export interface PublicReplayMetadata {
  id: string;
  name: string;
  stadiumId: string;
  durationSeconds: number;
  redScore: number;
  blueScore: number;
  redAcronym: string;
  blueAcronym: string;
  createdAt: string;
}

export interface PublicReplayPlaybackRecord extends PublicReplayMetadata {
  downloadUrl: string;
  expiresInSeconds: number;
}

export interface ReplayShareToggleResult {
  success: boolean;
  statusCode?: number;
  error?: string;
  replay?: {
    id: string;
    isPublic: boolean;
  };
}

export interface ReplayShareAuthContext {
  supabaseUrl: string;
  apiKey: string;
  serviceRoleKey: string;
  getPostgrestConfig: (accessToken?: string, useServiceRole?: boolean) => PostgrestRequestConfig;
  verifySession: (accessToken: string) => Promise<{ id: string } | null>;
}

const VALID_REPLAY_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;

export async function setReplayPublicSharingWithContext(
  ctx: ReplayShareAuthContext,
  accessToken: string,
  replayId: string,
  isPublic: boolean
): Promise<ReplayShareToggleResult> {
  const cleanId = String(replayId || '').trim();
  if (!VALID_REPLAY_ID_RE.test(cleanId)) {
    return { success: false, statusCode: 400, error: 'ID de repetición inválido.' };
  }
  const profile = await ctx.verifySession(accessToken);
  if (!profile) {
    return { success: false, statusCode: 401, error: 'Sesión expirada o no válida.' };
  }
  if (!ctx.supabaseUrl || !ctx.apiKey) {
    return { success: false, statusCode: 503, error: 'Supabase no configurado en el servidor.' };
  }

  try {
    const cfg = ctx.getPostgrestConfig(accessToken, Boolean(ctx.serviceRoleKey));
    const res = await updateTable(
      cfg,
      'user_replays',
      `id=eq.${encodeURIComponent(cleanId)}&user_id=eq.${encodeURIComponent(profile.id)}`,
      { is_public: Boolean(isPublic) },
      { prefer: 'return=representation' }
    );
    if (!res.ok) {
      return {
        success: false,
        statusCode: res.status >= 400 && res.status < 600 ? res.status : 500,
        error: res.errorMessage || 'No se pudo actualizar la visibilidad de la repetición.'
      };
    }
    const updated = Array.isArray(res.data) ? res.data[0] : null;
    if (!updated) {
      return { success: false, statusCode: 404, error: 'Repetición no encontrada.' };
    }
    return {
      success: true,
      statusCode: 200,
      replay: {
        id: String(updated.id),
        isPublic: Boolean(updated.is_public)
      }
    };
  } catch {
    return {
      success: false,
      statusCode: 500,
      error: 'Error interno actualizando la visibilidad de la repetición.'
    };
  }
}

export async function getPublicReplayMetadataWithContext(
  ctx: ReplayShareAuthContext,
  replayId: string
): Promise<PublicReplayMetadata | null> {
  const cleanId = String(replayId || '').trim();
  if (!VALID_REPLAY_ID_RE.test(cleanId)) return null;
  if (!ctx.supabaseUrl || !ctx.serviceRoleKey) return null;

  try {
    const cfg = ctx.getPostgrestConfig(undefined, true);
    const res = await selectFromTable<
      'user_replays',
      Pick<
        TableRow<'user_replays'>,
        | 'id'
        | 'name'
        | 'stadium_id'
        | 'duration_seconds'
        | 'red_score'
        | 'blue_score'
        | 'red_acronym'
        | 'blue_acronym'
        | 'created_at'
      >
    >(cfg, 'user_replays', {
      filter: `id=eq.${encodeURIComponent(cleanId)}&is_public=eq.true`,
      select:
        'id,name,stadium_id,duration_seconds,red_score,blue_score,red_acronym,blue_acronym,created_at',
      limit: 1
    });
    if (!res.ok || !Array.isArray(res.data) || !res.data[0]) return null;
    const row = res.data[0];
    return {
      id: String(row.id),
      name: String(row.name || 'Partida grabada'),
      stadiumId: String(row.stadium_id || 'mediano'),
      durationSeconds: Number(row.duration_seconds) || 0,
      redScore: Number(row.red_score) || 0,
      blueScore: Number(row.blue_score) || 0,
      redAcronym: String(row.red_acronym || 'RED'),
      blueAcronym: String(row.blue_acronym || 'BLUE'),
      createdAt: String(row.created_at || '')
    };
  } catch {
    return null;
  }
}

export async function getPublicReplayWithSignedUrlWithContext(
  ctx: ReplayShareAuthContext,
  replayId: string,
  expiresInSeconds = 300
): Promise<PublicReplayPlaybackRecord | null> {
  const cleanId = String(replayId || '').trim();
  if (!VALID_REPLAY_ID_RE.test(cleanId)) return null;
  if (!ctx.supabaseUrl || !ctx.serviceRoleKey) return null;

  const ttl = Math.max(60, Math.min(900, Math.floor(expiresInSeconds)));
  try {
    const cfg = ctx.getPostgrestConfig(undefined, true);
    const res = await selectFromTable<'user_replays', TableRow<'user_replays'>>(
      cfg,
      'user_replays',
      {
        filter: `id=eq.${encodeURIComponent(cleanId)}&is_public=eq.true`,
        select:
          'id,name,storage_path,stadium_id,duration_seconds,red_score,blue_score,red_acronym,blue_acronym,created_at,is_public',
        limit: 1
      }
    );
    if (!res.ok || !Array.isArray(res.data) || !res.data[0]) return null;
    const row = res.data[0];
    const storagePath = String(row.storage_path || '').replace(/^\/+/, '');
    if (!storagePath || storagePath.includes('..')) return null;

    const encodedPath = storagePath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const signRes = await fetchWithTimeout(
      `${ctx.supabaseUrl}/storage/v1/object/sign/replays/${encodedPath}`,
      {
        method: 'POST',
        headers: {
          apikey: ctx.serviceRoleKey,
          Authorization: `Bearer ${ctx.serviceRoleKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ expiresIn: ttl })
      },
      getUpstreamHttpTimeoutMs()
    );
    if (!signRes.ok) return null;
    const parsed = await safeParseJson<{ signedURL?: string; signedUrl?: string }>(signRes);
    const rawSigned = parsed.ok ? parsed.data?.signedURL || parsed.data?.signedUrl || '' : '';
    if (!rawSigned) return null;
    const downloadUrl = /^https?:\/\//i.test(rawSigned)
      ? rawSigned
      : `${ctx.supabaseUrl}/storage/v1${rawSigned.startsWith('/') ? rawSigned : `/${rawSigned}`}`;

    return {
      id: String(row.id),
      name: String(row.name || 'Partida grabada'),
      stadiumId: String(row.stadium_id || 'mediano'),
      durationSeconds: Number(row.duration_seconds) || 0,
      redScore: Number(row.red_score) || 0,
      blueScore: Number(row.blue_score) || 0,
      redAcronym: String(row.red_acronym || 'RED'),
      blueAcronym: String(row.blue_acronym || 'BLUE'),
      createdAt: String(row.created_at || ''),
      downloadUrl,
      expiresInSeconds: ttl
    };
  } catch {
    return null;
  }
}
