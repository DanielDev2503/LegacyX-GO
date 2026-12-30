import * as path from 'node:path';

export interface ClientDistPathOptions {
  isPackaged?: boolean;
  resourcesPath?: string;
}

export function isSteamDeckEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.SteamDeck === '1' || env.SteamTenfoot === '1';
}

export function isSteamManagedBuild(env: NodeJS.ProcessEnv = process.env): boolean {
  return typeof env.SteamAppId === 'string' && env.SteamAppId.trim().length > 0;
}

export function shouldEnableAutoUpdater(
  isPackaged: boolean,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return isPackaged && !isSteamManagedBuild(env);
}

export function resolvePreloadPath(currentDir: string): string {
  return path.join(currentDir, 'preload.cjs');
}

export function resolveClientDistPath(
  currentDir: string,
  options: ClientDistPathOptions = {}
): string {
  if (options.isPackaged && options.resourcesPath) {
    return path.join(options.resourcesPath, 'client', 'index.html');
  }
  return path.resolve(currentDir, '../../client/dist/index.html');
}
