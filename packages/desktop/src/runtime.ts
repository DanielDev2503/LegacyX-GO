import * as path from 'node:path';

export function isSteamDeckEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.SteamAppId !== undefined || env.SteamDeck === '1';
}

export function resolvePreloadPath(currentDir: string): string {
  return path.join(currentDir, 'preload.cjs');
}

export function resolveClientDistPath(currentDir: string): string {
  return path.resolve(currentDir, '../../client/dist/index.html');
}
