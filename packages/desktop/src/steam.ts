/**
 * Adaptador y hooks para Steamworks API
 * Permite integración plug-and-play con steamworks.js si está presente en el entorno.
 */

export const DEFAULT_DEV_STEAM_APP_ID = 480;

export interface SteamClientWrapper {
  isInitialized: boolean;
  appId?: number;
  steamId?: string;
  name?: string;
  unlockAchievement(achievementName: string): boolean;
  setStat(statName: string, value: number): boolean;
  shutdown(): void;
}

export interface SteamAppIdResolution {
  appId: number | null;
  isMockAllowed: boolean;
  error?: string;
}

interface NativeSteamworksClient {
  localplayer?: {
    getSteamId?: () => { steamId64?: { toString(): string } };
    getName?: () => string;
  };
  achievement?: {
    activate?: (name: string) => boolean;
  };
  stats?: {
    setInt?: (name: string, value: number) => boolean;
  };
}

export interface SteamworksModule {
  init?: (appId?: number) => NativeSteamworksClient;
}

export interface InitSteamworksOptions {
  env?: NodeJS.ProcessEnv;
  loadSteamworks?: () => Promise<SteamworksModule | null>;
  forceReinit?: boolean;
}

let activeClient: SteamClientWrapper | null = null;

class MockSteamClient implements SteamClientWrapper {
  public isInitialized = false;
  public steamId = '00000000000000000';
  public name = 'Offline Player';

  unlockAchievement(achievementName: string): boolean {
    console.log(`[Steamworks:Mock] Logro desbloqueado: ${achievementName}`);
    return true;
  }

  setStat(statName: string, value: number): boolean {
    console.log(`[Steamworks:Mock] Estadística guardada: ${statName} = ${value}`);
    return true;
  }

  shutdown(): void {
    console.log('[Steamworks:Mock] Sesión de Steam cerrada.');
    activeClient = null;
  }
}

class DisabledSteamClient implements SteamClientWrapper {
  public isInitialized = false;
  public steamId = undefined;
  public name = undefined;

  unlockAchievement(_achievementName: string): boolean {
    return false;
  }

  setStat(_statName: string, _value: number): boolean {
    return false;
  }

  shutdown(): void {
    activeClient = null;
  }
}

function parsePositiveInteger(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function resolveSteamAppId(
  explicitAppId?: number,
  env: NodeJS.ProcessEnv = process.env
): SteamAppIdResolution {
  const isProduction = env.NODE_ENV === 'production';
  const isMockAllowed = !isProduction || env.ALLOW_MOCK_STEAM === 'true';

  let parsedAppId: number | null = null;

  if (explicitAppId !== undefined) {
    if (!Number.isInteger(explicitAppId) || explicitAppId <= 0) {
      return {
        appId: null,
        isMockAllowed,
        error: `Invalid explicit Steam AppID: ${String(explicitAppId)}. Expected a positive integer.`
      };
    }
    parsedAppId = explicitAppId;
  } else {
    const rawEnvAppId = env.STEAM_APP_ID ?? env.SteamAppId;
    if (rawEnvAppId !== undefined && rawEnvAppId.trim() !== '') {
      parsedAppId = parsePositiveInteger(rawEnvAppId);
      if (parsedAppId === null) {
        return {
          appId: null,
          isMockAllowed,
          error: `Invalid STEAM_APP_ID environment variable: "${rawEnvAppId}". Expected a positive integer.`
        };
      }
    } else if (isMockAllowed) {
      parsedAppId = DEFAULT_DEV_STEAM_APP_ID;
    } else {
      return {
        appId: null,
        isMockAllowed,
        error: 'STEAM_APP_ID is required in production builds (test AppID 480 is disabled).'
      };
    }
  }

  if (parsedAppId === DEFAULT_DEV_STEAM_APP_ID && !isMockAllowed) {
    return {
      appId: null,
      isMockAllowed,
      error: `Test Steam AppID ${DEFAULT_DEV_STEAM_APP_ID} is disallowed in production unless ALLOW_MOCK_STEAM=true.`
    };
  }

  return { appId: parsedAppId, isMockAllowed };
}

export async function initSteamworks(
  appId?: number,
  options: InitSteamworksOptions = {}
): Promise<SteamClientWrapper> {
  if (activeClient && !options.forceReinit) return activeClient;

  const env = options.env ?? process.env;
  const resolved = resolveSteamAppId(appId, env);

  if (resolved.appId === null) {
    console.error(`[Steamworks] ${resolved.error ?? 'Invalid Steam AppID configuration.'}`);
    activeClient = resolved.isMockAllowed ? new MockSteamClient() : new DisabledSteamClient();
    return activeClient;
  }

  const targetAppId = resolved.appId;

  try {
    const load =
      options.loadSteamworks ??
      (() => import('steamworks.js') as unknown as Promise<SteamworksModule>);
    const steamworks = await load();
    if (!steamworks || typeof steamworks.init !== 'function') {
      throw new Error('steamworks.js module does not export init()');
    }

    const client = steamworks.init(targetAppId);
    console.log(`[Steamworks] Inicializado exitosamente con AppID: ${targetAppId}`);

    activeClient = {
      isInitialized: true,
      appId: targetAppId,
      steamId: client.localplayer?.getSteamId?.().steamId64?.toString(),
      name: client.localplayer?.getName?.(),
      unlockAchievement: (name: string) => client.achievement?.activate?.(name) ?? false,
      setStat: (name: string, value: number) => client.stats?.setInt?.(name, value) ?? false,
      shutdown: () => {
        activeClient = null;
      }
    };
    return activeClient;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (resolved.isMockAllowed) {
      console.warn(
        `[Steamworks] SDK nativo no disponible (${message}). Usando emulador mock para desarrollo.`
      );
      activeClient = new MockSteamClient();
    } else {
      console.error(
        `[Steamworks] Error al inicializar SDK nativo con AppID ${targetAppId}: ${message}. Ejecutando sin integración de Steam.`
      );
      activeClient = new DisabledSteamClient();
    }
    return activeClient;
  }
}

export function getSteamClient(): SteamClientWrapper {
  return activeClient ?? new DisabledSteamClient();
}
