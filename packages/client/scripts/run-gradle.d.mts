import type { SpawnSyncOptions, SpawnSyncReturns } from 'node:child_process';

export const DEFAULT_ANDROID_DIR: string;

export interface GradleCommandResolution {
  command: string;
  cwd: string;
  shell: boolean;
  wrapperPath: string;
}

export interface RunGradleOptions {
  platform?: NodeJS.Platform;
  androidDir?: string;
  spawnImpl?: (
    command: string,
    args?: readonly string[],
    options?: SpawnSyncOptions
  ) => Partial<SpawnSyncReturns<string | Buffer>>;
  existsSync?: (path: string) => boolean;
  stderr?: { write: (chunk: string) => unknown };
}

export interface RunGradleOutcome {
  status: number;
  errorMessage?: string;
}

export function resolveGradleCommand(
  platform?: NodeJS.Platform,
  androidDir?: string
): GradleCommandResolution;

export function runGradle(
  gradleArgs: string[],
  options?: RunGradleOptions
): RunGradleOutcome;
