import type { SpawnSyncOptions, SpawnSyncReturns } from 'node:child_process';

export interface NpxCommandResolution {
  command: string;
  shell: boolean;
}

export interface DockerAvailabilityResult {
  ok: boolean;
  message?: string;
}

export interface RunSupabaseOptions {
  platform?: NodeJS.Platform;
  cwd?: string;
  spawnImpl?: (
    command: string,
    args?: readonly string[],
    options?: SpawnSyncOptions
  ) => Partial<SpawnSyncReturns<string | Buffer>>;
  stderr?: { write: (chunk: string) => unknown };
}

export interface RunSupabaseOutcome {
  status: number;
  errorMessage?: string;
}

export function resolveNpxCommand(platform?: NodeJS.Platform): NpxCommandResolution;

export function checkDockerAvailability(
  spawnImpl?: (
    command: string,
    args?: readonly string[],
    options?: SpawnSyncOptions
  ) => Partial<SpawnSyncReturns<string | Buffer>>,
  platform?: NodeJS.Platform
): DockerAvailabilityResult;

export function runSupabaseCommand(
  args: string[],
  options?: RunSupabaseOptions
): RunSupabaseOutcome;
