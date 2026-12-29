#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(currentDir, '..');
const ALLOWED_COMMANDS = new Set(['start', 'stop', 'reset', 'status']);

export function resolveNpxCommand(platform = process.platform) {
  return platform === 'win32'
    ? { command: 'npx.cmd', shell: true }
    : { command: 'npx', shell: false };
}

export function checkDockerAvailability(spawnImpl = spawnSync, platform = process.platform) {
  const result = spawnImpl('docker', ['info'], {
    stdio: 'pipe',
    encoding: 'utf8',
    shell: platform === 'win32'
  });

  if (result.error) {
    if (result.error.code === 'ENOENT') {
      return {
        ok: false,
        message:
          '[supabase] Docker is not installed or not in PATH. Install Docker Desktop (or Docker Engine) to run local Supabase.'
      };
    }
    return {
      ok: false,
      message: `[supabase] Failed to check Docker availability: ${result.error.message}`
    };
  }

  if (result.status !== 0) {
    return {
      ok: false,
      message:
        '[supabase] Docker is installed, but the Docker daemon is not running. Start Docker Desktop / dockerd and retry.'
    };
  }

  return { ok: true };
}

export function runSupabaseCommand(
  args,
  {
    platform = process.platform,
    cwd = REPO_ROOT,
    spawnImpl = spawnSync,
    stderr = process.stderr
  } = {}
) {
  const [subcommand, ...rest] = args;
  if (!subcommand || !ALLOWED_COMMANDS.has(subcommand)) {
    const msg = `[supabase] Unsupported command "${subcommand ?? ''}". Expected one of: ${[...ALLOWED_COMMANDS].join(', ')}.`;
    stderr.write(`${msg}\n`);
    return { status: 1, errorMessage: msg };
  }

  const dockerCheck = checkDockerAvailability(spawnImpl, platform);
  if (!dockerCheck.ok) {
    stderr.write(`${dockerCheck.message}\n`);
    return { status: 1, errorMessage: dockerCheck.message };
  }

  const { command, shell } = resolveNpxCommand(platform);
  const supabaseArgs = ['supabase', subcommand, ...rest];
  const result = spawnImpl(command, supabaseArgs, {
    cwd,
    stdio: 'inherit',
    shell
  });

  if (result.error) {
    const msg =
      result.error.code === 'ENOENT'
        ? '[supabase] Supabase CLI (via npx) could not be found. Ensure Node.js/npm is installed or install the Supabase CLI (https://supabase.com/docs/guides/local-development/cli/getting-started).'
        : `[supabase] Failed to run Supabase CLI: ${result.error.message}`;
    stderr.write(`${msg}\n`);
    return { status: 1, errorMessage: msg };
  }

  return { status: result.status ?? 1 };
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const outcome = runSupabaseCommand(process.argv.slice(2));
  process.exit(outcome.status);
}
