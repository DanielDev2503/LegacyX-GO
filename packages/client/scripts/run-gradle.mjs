#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ANDROID_DIR = path.resolve(currentDir, '../android');

export function resolveGradleCommand(
  platform = process.platform,
  androidDir = DEFAULT_ANDROID_DIR
) {
  if (platform === 'win32') {
    return {
      command: 'gradlew.bat',
      cwd: androidDir,
      shell: true,
      wrapperPath: path.join(androidDir, 'gradlew.bat')
    };
  }

  return {
    command: './gradlew',
    cwd: androidDir,
    shell: false,
    wrapperPath: path.join(androidDir, 'gradlew')
  };
}

export function runGradle(
  gradleArgs,
  {
    platform = process.platform,
    androidDir = DEFAULT_ANDROID_DIR,
    spawnImpl = spawnSync,
    existsSync = fs.existsSync,
    stderr = process.stderr
  } = {}
) {
  if (!Array.isArray(gradleArgs) || gradleArgs.length === 0) {
    const msg = '[android:gradle] No Gradle tasks specified (e.g. assembleDebug --no-daemon).';
    stderr.write(`${msg}\n`);
    return { status: 1, errorMessage: msg };
  }

  const target = resolveGradleCommand(platform, androidDir);
  if (!existsSync(target.wrapperPath)) {
    const msg = `[android:gradle] Gradle wrapper not found at ${target.wrapperPath}.`;
    stderr.write(`${msg}\n`);
    return { status: 1, errorMessage: msg };
  }

  const result = spawnImpl(target.command, gradleArgs, {
    cwd: target.cwd,
    stdio: 'inherit',
    shell: target.shell
  });

  if (result.error) {
    const msg =
      result.error.code === 'EACCES'
        ? `[android:gradle] Permission denied executing ${target.wrapperPath}. Run "chmod +x ${target.wrapperPath}" and retry.`
        : `[android:gradle] Failed to execute ${target.command}: ${result.error.message}`;
    stderr.write(`${msg}\n`);
    return { status: 1, errorMessage: msg };
  }

  return { status: result.status ?? 1 };
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const outcome = runGradle(process.argv.slice(2));
  process.exit(outcome.status);
}
