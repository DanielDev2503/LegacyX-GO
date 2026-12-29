import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  checkDockerAvailability,
  resolveNpxCommand,
  runSupabaseCommand
} from '../../../scripts/run-supabase.mjs';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, '../../..');

describe('Local Supabase configuration and runner', () => {
  it('provides supabase/config.toml pointing to ./seed.sql', () => {
    const configPath = path.join(repoRoot, 'supabase', 'config.toml');
    expect(fs.existsSync(configPath)).toBe(true);
    const content = fs.readFileSync(configPath, 'utf8');
    expect(content).toContain('project_id = "legacyx-go"');
    expect(content).toContain('[db.seed]');
    expect(content).toContain('./seed.sql');
  });

  it('provides an idempotent supabase/seed.sql aligned with migrations', () => {
    const seedPath = path.join(repoRoot, 'supabase', 'seed.sql');
    expect(fs.existsSync(seedPath)).toBe(true);
    const content = fs.readFileSync(seedPath, 'utf8');
    expect(content).toContain('ON CONFLICT');
    expect(content).toContain('public.profiles');
    expect(content).toContain('public.player_rankings');
    expect(content).toContain('storage.buckets');
  });

  it('resolves npx command across Windows and Unix platforms', () => {
    expect(resolveNpxCommand('win32')).toEqual({ command: 'npx.cmd', shell: true });
    expect(resolveNpxCommand('linux')).toEqual({ command: 'npx', shell: false });
    expect(resolveNpxCommand('darwin')).toEqual({ command: 'npx', shell: false });
  });

  it('returns a clear error message when Docker is not installed', () => {
    const err = Object.assign(new Error('spawn docker ENOENT'), { code: 'ENOENT' });
    const spawnImpl = vi.fn().mockReturnValue({ error: err, status: null });

    const check = checkDockerAvailability(spawnImpl, 'linux');
    expect(check.ok).toBe(false);
    expect(check.message).toContain('Docker is not installed');
  });

  it('returns a clear error message when Docker daemon is not running', () => {
    const spawnImpl = vi.fn().mockReturnValue({ status: 1 });
    const stderr = { write: vi.fn() };

    const outcome = runSupabaseCommand(['start'], {
      platform: 'linux',
      spawnImpl,
      stderr
    });

    expect(outcome.status).toBe(1);
    expect(outcome.errorMessage).toContain('Docker daemon is not running');
    expect(stderr.write).toHaveBeenCalled();
  });

  it('invokes npx supabase when Docker is available', () => {
    const spawnImpl = vi
      .fn()
      .mockReturnValueOnce({ status: 0 }) // docker info
      .mockReturnValueOnce({ status: 0 }); // npx supabase status
    const stderr = { write: vi.fn() };

    const outcome = runSupabaseCommand(['status'], {
      platform: 'linux',
      cwd: repoRoot,
      spawnImpl,
      stderr
    });

    expect(outcome.status).toBe(0);
    expect(spawnImpl).toHaveBeenNthCalledWith(2, 'npx', ['supabase', 'status'], {
      cwd: repoRoot,
      stdio: 'inherit',
      shell: false
    });
  });

  it('returns a clear error message when npx / Supabase CLI is missing', () => {
    const err = Object.assign(new Error('spawn npx ENOENT'), { code: 'ENOENT' });
    const spawnImpl = vi
      .fn()
      .mockReturnValueOnce({ status: 0 }) // docker info
      .mockReturnValueOnce({ error: err, status: null }); // npx supabase
    const stderr = { write: vi.fn() };

    const outcome = runSupabaseCommand(['start'], {
      platform: 'linux',
      spawnImpl,
      stderr
    });

    expect(outcome.status).toBe(1);
    expect(outcome.errorMessage).toContain('Supabase CLI');
  });
});
