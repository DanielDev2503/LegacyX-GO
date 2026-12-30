import type http from 'node:http';
import type { AuthService } from '../auth/AuthService.js';
import {
  CANONICAL_ORIGIN,
  injectRouteBody,
  injectRouteMetadata,
  resolveRouteSeoMeta
} from '../seo/routeMetadata.js';
import { DYNAMIC_REPLAY_ROUTE_RE } from './assetLinks.js';
import {
  getPublicReplayMetadataWithContext,
  getPublicReplayWithSignedUrlWithContext,
  setReplayPublicSharingWithContext
} from './ReplayShareService.js';

const DYNAMIC_ROOM_ROUTE_RE = /^\/room\/[A-Za-z0-9_-]+$/;

export async function tryRenderDynamicShareRouteHtml(
  cleanPathname: string,
  rawPathname: string,
  indexHtml: string,
  ssrBody: string | undefined,
  activeAuthService: AuthService,
  lookupRoom: (roomId: string) =>
    | {
        id: string;
        name: string;
        stadiumId: string;
        currentPlayers: number;
        maxPlayers: number;
        roomType: 'casual' | 'ranked';
      }
    | undefined
): Promise<string | null> {
  const replayMatch = cleanPathname.match(DYNAMIC_REPLAY_ROUTE_RE);
  if (replayMatch?.[1]) {
    const replayMeta = await getPublicReplayMetadataWithContext(
      activeAuthService.getReplayShareContext(),
      replayMatch[1]
    ).catch(() => null);
    const routeMeta = resolveRouteSeoMeta(rawPathname, undefined, () => replayMeta ?? undefined);
    return injectRouteBody(injectRouteMetadata(indexHtml, routeMeta), ssrBody);
  }
  if (DYNAMIC_ROOM_ROUTE_RE.test(cleanPathname)) {
    const routeMeta = resolveRouteSeoMeta(rawPathname, lookupRoom);
    return injectRouteBody(injectRouteMetadata(indexHtml, routeMeta), ssrBody);
  }
  return null;
}

export async function tryHandleReplayApiRoute(
  pathname: string,
  method: string | undefined,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  bearer: string,
  activeAuthService: AuthService,
  readJsonBody: (req: http.IncomingMessage) => Promise<unknown>,
  asJsonRecord: (value: unknown) => Record<string, unknown>,
  sendJson: (
    res: http.ServerResponse,
    status: number,
    body: unknown,
    extraHeaders?: Record<string, string>
  ) => void
): Promise<boolean> {
  const replayShareMatch = pathname.match(/^\/api\/replays\/([A-Za-z0-9_-]{3,64})\/share$/);
  if (replayShareMatch && method === 'POST') {
    const replayId = replayShareMatch[1] || '';
    const body = asJsonRecord(await readJsonBody(req));
    const result = await setReplayPublicSharingWithContext(
      activeAuthService.getReplayShareContext(),
      bearer,
      replayId,
      Boolean(body.isPublic)
    );
    const status = result.statusCode ?? (result.success ? 200 : 400);
    if (result.success && result.replay) {
      sendJson(res, 200, {
        success: true,
        replay: {
          ...result.replay,
          shareUrl: `${CANONICAL_ORIGIN}/replay/${encodeURIComponent(result.replay.id)}`
        }
      });
      return true;
    }
    sendJson(res, status, {
      success: false,
      error: result.error || 'No se pudo actualizar el enlace compartido.'
    });
    return true;
  }

  const publicReplayMatch = pathname.match(/^\/api\/replays\/public\/([A-Za-z0-9_-]{3,64})$/);
  if (publicReplayMatch && method === 'GET') {
    const replayId = publicReplayMatch[1] || '';
    const replay = await getPublicReplayWithSignedUrlWithContext(
      activeAuthService.getReplayShareContext(),
      replayId
    );
    if (!replay) {
      sendJson(
        res,
        404,
        { success: false, error: 'Repetición no encontrada o privada.' },
        { 'Cache-Control': 'no-store' }
      );
      return true;
    }
    sendJson(res, 200, { success: true, replay }, { 'Cache-Control': 'no-store' });
    return true;
  }

  return false;
}
