import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ANDROID_DIR, resolveGradleCommand, runGradle } from '../scripts/run-gradle.mjs';

describe('packages/client/scripts/run-gradle.mjs', () => {
  it('resolves gradlew.bat with shell on Windows', () => {
    const resolved = resolveGradleCommand('win32', '/repo/packages/client/android');
    expect(resolved.command).toBe('gradlew.bat');
    expect(resolved.shell).toBe(true);
    expect(resolved.cwd).toBe('/repo/packages/client/android');
    expect(resolved.wrapperPath).toBe(path.join('/repo/packages/client/android', 'gradlew.bat'));
  });

  it('resolves ./gradlew without shell on Linux and macOS', () => {
    for (const platform of ['linux', 'darwin'] as const) {
      const resolved = resolveGradleCommand(platform, '/repo/packages/client/android');
      expect(resolved.command).toBe('./gradlew');
      expect(resolved.shell).toBe(false);
      expect(resolved.wrapperPath).toBe(path.join('/repo/packages/client/android', 'gradlew'));
    }
  });

  it('spawns the resolved Gradle wrapper with forwarded arguments', () => {
    const spawnImpl = vi.fn().mockReturnValue({ status: 0 });
    const stderr = { write: vi.fn() };

    const outcome = runGradle(['assembleDebug', '--no-daemon'], {
      platform: 'linux',
      androidDir: '/repo/packages/client/android',
      spawnImpl,
      existsSync: () => true,
      stderr
    });

    expect(outcome.status).toBe(0);
    expect(spawnImpl).toHaveBeenCalledWith('./gradlew', ['assembleDebug', '--no-daemon'], {
      cwd: '/repo/packages/client/android',
      stdio: 'inherit',
      shell: false
    });
    expect(stderr.write).not.toHaveBeenCalled();
  });

  it('returns a clear error when no Gradle arguments are provided', () => {
    const stderr = { write: vi.fn() };
    const outcome = runGradle([], { stderr });
    expect(outcome.status).toBe(1);
    expect(outcome.errorMessage).toContain('No Gradle tasks specified');
    expect(stderr.write).toHaveBeenCalled();
  });

  it('returns a clear error when gradlew lacks executable permissions', () => {
    const err = Object.assign(new Error('spawn EACCES'), { code: 'EACCES' });
    const spawnImpl = vi.fn().mockReturnValue({ error: err, status: null });
    const stderr = { write: vi.fn() };

    const outcome = runGradle(['assembleDebug'], {
      platform: 'linux',
      androidDir: '/repo/packages/client/android',
      spawnImpl,
      existsSync: () => true,
      stderr
    });

    expect(outcome.status).toBe(1);
    expect(outcome.errorMessage).toContain('Permission denied');
    expect(outcome.errorMessage).toContain('chmod +x');
  });

  it('has executable permissions on packages/client/android/gradlew on Unix', () => {
    const gradlewPath = path.join(DEFAULT_ANDROID_DIR, 'gradlew');
    expect(fs.existsSync(gradlewPath)).toBe(true);
    if (process.platform !== 'win32') {
      const mode = fs.statSync(gradlewPath).mode;
      expect(mode & 0o111).not.toBe(0);
    }
  });
});
