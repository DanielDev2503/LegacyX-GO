import type {
  LxrBallSkin,
  LxrBannerEvent,
  LxrChatEntry,
  LxrHudEvent,
  LxrReplayFile,
  LxrReplayV2,
  LxrReplayV3,
  LxrScoreboardDesign,
  LxrUiOverlayState
} from './replayTypes.js';

export type * from './replayTypes.js';

const VALID_SCOREBOARD_DESIGNS = new Set<LxrScoreboardDesign>([
  'original',
  'champions',
  'wc2006',
  'wc2010',
  'wc2014',
  'wc2018',
  'wc2022',
  'wc2026'
]);

const VALID_BALL_SKINS = new Set<LxrBallSkin>([
  'classic',
  'retro',
  'neon',
  'cyber',
  'gold',
  'solid',
  'champions',
  'wc2006',
  'wc2010',
  'wc2014',
  'wc2018',
  'wc2022',
  'wc2026',
  'futsal',
  'neon_pulse',
  'cyber_carbon',
  'gold_trophy',
  'plasma_core'
]);

export function normalizeScoreboardDesign(val: unknown): LxrScoreboardDesign {
  return typeof val === 'string' && VALID_SCOREBOARD_DESIGNS.has(val as LxrScoreboardDesign)
    ? (val as LxrScoreboardDesign)
    : 'original';
}

export function normalizeBallSkin(val: unknown): LxrBallSkin {
  return typeof val === 'string' && VALID_BALL_SKINS.has(val as LxrBallSkin)
    ? (val as LxrBallSkin)
    : 'classic';
}

export function cloneKit(kit?: Record<string, unknown>): Record<string, unknown> | undefined {
  return kit ? { ...kit } : undefined;
}

export function cloneJsonSafe<T>(val: T): T {
  if (val === null || val === undefined) return val;
  try {
    return JSON.parse(JSON.stringify(val)) as T;
  } catch {
    return val;
  }
}

export function defaultUiOverlay(partial?: Partial<LxrUiOverlayState> | null): LxrUiOverlayState {
  return {
    overlay: typeof partial?.overlay === 'string' && partial.overlay ? partial.overlay : 'NONE',
    activeSlide:
      typeof partial?.activeSlide === 'string' && partial.activeSlide
        ? partial.activeSlide
        : 'NONE',
    isPaused: Boolean(partial?.isPaused),
    postMatchStats:
      partial?.postMatchStats && typeof partial.postMatchStats === 'object'
        ? cloneJsonSafe(partial.postMatchStats)
        : null
  };
}

export function normalizeFiniteOpacity(raw: unknown, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

export function normalizeMinimapSize(raw: unknown): 'small' | 'medium' | 'large' | number {
  if (raw === 'small' || raw === 'medium' || raw === 'large') return raw;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  return 'medium';
}

export function normalizePositiveRadius(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return undefined;
  return raw;
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const c of chunks) {
    result.set(c, offset);
    offset += c.length;
  }
  return result;
}

export async function compressReplayGzip(replay: LxrReplayFile): Promise<Uint8Array> {
  const jsonStr = JSON.stringify(replay);
  const uncompressed = new TextEncoder().encode(jsonStr);
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    const writePromise = (async () => {
      await writer.write(uncompressed);
      await writer.close();
    })();

    const reader = cs.readable.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
    await writePromise;
    return concatChunks(chunks);
  }
  return uncompressed;
}

export function normalizeParsedReplay(parsed: Partial<LxrReplayFile>): LxrReplayFile {
  if (
    !parsed ||
    (parsed.magic !== 'LXR1' && parsed.magic !== 'LXR2' && parsed.magic !== 'LXR3') ||
    !Array.isArray(parsed.frames)
  ) {
    throw new Error('Archivo .lxr inválido o corrupto.');
  }

  const durationFallback =
    parsed.frames.length > 0 ? parsed.frames[parsed.frames.length - 1]!.t : 1;
  const durationSeconds = Math.max(0.5, Number(parsed.durationSeconds ?? durationFallback));

  if (parsed.magic === 'LXR3' || parsed.version === 3) {
    const v3 = parsed as Partial<LxrReplayV3>;
    const hudEvents: LxrHudEvent[] = Array.isArray(v3.hudEvents)
      ? v3.hudEvents
          .filter((ev): ev is LxrHudEvent => Boolean(ev && typeof ev.t === 'number' && ev.type))
          .map((ev) => ({ ...ev, payload: cloneJsonSafe(ev.payload) }) as LxrHudEvent)
          .sort((a, b) => a.t - b.t)
      : [];

    const initialChatMessages: LxrChatEntry[] = Array.isArray(v3.initialChatMessages)
      ? v3.initialChatMessages.map((m) => ({ ...m }))
      : [];

    const chatMessages: LxrChatEntry[] = Array.isArray(v3.chatMessages)
      ? v3.chatMessages.map((m) => ({ ...m }))
      : hudEvents
          .filter((ev): ev is Extract<LxrHudEvent, { type: 'chat' }> => ev.type === 'chat')
          .map((ev) => ({ t: ev.t, ...ev.payload }));

    const banners: LxrBannerEvent[] = Array.isArray(v3.banners)
      ? v3.banners.map((b) => ({ ...b, payload: { ...b.payload } }))
      : hudEvents
          .filter((ev): ev is Extract<LxrHudEvent, { type: 'banner' }> => ev.type === 'banner')
          .map((ev) => ({ t: ev.t, payload: { ...ev.payload } }));

    const ballRadius =
      normalizePositiveRadius(v3.ballRadius) ??
      normalizePositiveRadius(v3.meta?.ballRadius) ??
      normalizePositiveRadius(v3.modifiers?.ballRadius);
    const playerRadius =
      normalizePositiveRadius(v3.playerRadius) ??
      normalizePositiveRadius(v3.meta?.playerRadius) ??
      normalizePositiveRadius(v3.modifiers?.playerRadius);

    return {
      magic: 'LXR3',
      version: 3,
      createdAt: v3.createdAt || new Date().toISOString(),
      roomName: v3.roomName || 'Repetición LegacyX-GO',
      roomType: v3.roomType === 'ranked' ? 'ranked' : 'casual',
      stadiumId: v3.stadiumId || 'mediano',
      durationSeconds,
      redScore: Number(v3.redScore ?? 0),
      blueScore: Number(v3.blueScore ?? 0),
      recordingPlayerId: v3.recordingPlayerId ?? null,
      recordingPlayerName: String(v3.recordingPlayerName ?? ''),
      cameraZoom:
        typeof v3.cameraZoom === 'number' && Number.isFinite(v3.cameraZoom) && v3.cameraZoom > 0
          ? v3.cameraZoom
          : 1,
      viewportWidth:
        typeof v3.viewportWidth === 'number' &&
        Number.isFinite(v3.viewportWidth) &&
        v3.viewportWidth > 0
          ? v3.viewportWidth
          : 1280,
      viewportHeight:
        typeof v3.viewportHeight === 'number' &&
        Number.isFinite(v3.viewportHeight) &&
        v3.viewportHeight > 0
          ? v3.viewportHeight
          : 720,
      timeLimitSeconds:
        typeof v3.timeLimitSeconds === 'number' && Number.isFinite(v3.timeLimitSeconds)
          ? v3.timeLimitSeconds
          : 180,
      scoreboardDesign: normalizeScoreboardDesign(v3.scoreboardDesign),
      theme: v3.theme === 'light' ? 'light' : 'dark',
      ballMode: v3.ballMode === 'color' ? 'color' : 'texture',
      ballSkin: normalizeBallSkin(v3.ballSkin),
      ballCustomColor:
        typeof v3.ballCustomColor === 'string' && v3.ballCustomColor.trim()
          ? v3.ballCustomColor
          : '#ffffff',
      chatOpacity: normalizeFiniteOpacity(v3.chatOpacity, 0.95),
      minimapEnabled: v3.minimapEnabled !== false,
      minimapOpacity: normalizeFiniteOpacity(v3.minimapOpacity, 0.6),
      minimapSize: normalizeMinimapSize(v3.minimapSize),
      minimapCameraFrustum: v3.minimapCameraFrustum !== false,
      ...(ballRadius !== undefined ? { ballRadius } : {}),
      ...(playerRadius !== undefined ? { playerRadius } : {}),
      ...(typeof v3.pitchDesign === 'string' && v3.pitchDesign.trim()
        ? { pitchDesign: v3.pitchDesign.trim() }
        : {}),
      ...(v3.vfxCosmeticMode === 'all' ||
      v3.vfxCosmeticMode === 'self_only' ||
      v3.vfxCosmeticMode === 'basic'
        ? { vfxCosmeticMode: v3.vfxCosmeticMode }
        : {}),
      ...(ballRadius !== undefined || playerRadius !== undefined
        ? {
            meta: {
              ...(ballRadius !== undefined ? { ballRadius } : {}),
              ...(playerRadius !== undefined ? { playerRadius } : {})
            },
            modifiers: {
              ...(ballRadius !== undefined ? { ballRadius } : {}),
              ...(playerRadius !== undefined ? { playerRadius } : {})
            }
          }
        : {}),
      redKit: cloneKit(v3.redKit),
      blueKit: cloneKit(v3.blueKit),
      players: Array.isArray(v3.players) ? v3.players : [],
      initialChatMessages,
      initialUiOverlay: defaultUiOverlay(v3.initialUiOverlay),
      chatMessages,
      banners,
      hudEvents,
      frames: v3.frames ?? [],
      goals: Array.isArray(v3.goals) ? v3.goals : []
    };
  }

  if (parsed.magic === 'LXR2' || parsed.version === 2) {
    const v2 = parsed as Partial<LxrReplayV2>;
    return {
      magic: 'LXR2',
      version: 2,
      createdAt: v2.createdAt || new Date().toISOString(),
      roomName: v2.roomName || 'Repetición LegacyX-GO',
      stadiumId: v2.stadiumId || 'mediano',
      durationSeconds,
      redScore: Number(v2.redScore ?? 0),
      blueScore: Number(v2.blueScore ?? 0),
      recordingPlayerId: v2.recordingPlayerId ?? null,
      recordingPlayerName: String(v2.recordingPlayerName ?? ''),
      cameraZoom:
        typeof v2.cameraZoom === 'number' && Number.isFinite(v2.cameraZoom) && v2.cameraZoom > 0
          ? v2.cameraZoom
          : 1,
      viewportWidth:
        typeof v2.viewportWidth === 'number' &&
        Number.isFinite(v2.viewportWidth) &&
        v2.viewportWidth > 0
          ? v2.viewportWidth
          : 1280,
      viewportHeight:
        typeof v2.viewportHeight === 'number' &&
        Number.isFinite(v2.viewportHeight) &&
        v2.viewportHeight > 0
          ? v2.viewportHeight
          : 720,
      timeLimitSeconds:
        typeof v2.timeLimitSeconds === 'number' && Number.isFinite(v2.timeLimitSeconds)
          ? v2.timeLimitSeconds
          : 180,
      redKit: v2.redKit,
      blueKit: v2.blueKit,
      players: Array.isArray(v2.players) ? v2.players : [],
      chatMessages: Array.isArray(v2.chatMessages) ? v2.chatMessages : [],
      banners: Array.isArray(v2.banners) ? v2.banners : [],
      frames: v2.frames ?? [],
      goals: Array.isArray(v2.goals) ? v2.goals : []
    };
  }

  return {
    magic: 'LXR1',
    version: 1,
    createdAt: parsed.createdAt || new Date().toISOString(),
    roomName: parsed.roomName || 'Repetición LegacyX-GO',
    stadiumId: parsed.stadiumId || 'mediano',
    durationSeconds,
    redScore: Number(parsed.redScore ?? 0),
    blueScore: Number(parsed.blueScore ?? 0),
    redKit: parsed.redKit,
    blueKit: parsed.blueKit,
    players: Array.isArray(parsed.players) ? parsed.players : [],
    frames: parsed.frames,
    goals: Array.isArray(parsed.goals) ? parsed.goals : []
  };
}

export async function decompressReplayGzip(data: ArrayBuffer | Uint8Array): Promise<LxrReplayFile> {
  const uint8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (
    uint8.length >= 2 &&
    uint8[0] === 0x1f &&
    uint8[1] === 0x8b &&
    typeof DecompressionStream !== 'undefined'
  ) {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    const payloadBytes = new Uint8Array(uint8);
    const writePromise = (async () => {
      await writer.write(payloadBytes);
      await writer.close();
    })();
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
    await writePromise;
    const str = new TextDecoder().decode(concatChunks(chunks));
    return normalizeParsedReplay(JSON.parse(str) as Partial<LxrReplayFile>);
  }
  const str = new TextDecoder().decode(uint8);
  return normalizeParsedReplay(JSON.parse(str) as Partial<LxrReplayFile>);
}
