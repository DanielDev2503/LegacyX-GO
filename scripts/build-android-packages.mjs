import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CLIENT_DIR = path.join(ROOT_DIR, 'packages', 'client');
const ANDROID_DIR = path.join(CLIENT_DIR, 'android');
const OUT_DIR = path.join(ROOT_DIR, 'builds', 'android');

function loadEnvDefaults(envFilePath) {
  const loaded = {};
  if (!fs.existsSync(envFilePath)) return loaded;
  const content = fs.readFileSync(envFilePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) loaded[key] = val;
  }
  return loaded;
}

function runCommand(cmd, args, cwd, env) {
  console.log(`\n> [${path.relative(ROOT_DIR, cwd) || '.'}] ${cmd} ${args.join(' ')}`);
  const isWin = process.platform === 'win32';
  const result = isWin
    ? spawnSync([cmd, ...args].join(' '), {
        cwd,
        env,
        stdio: 'inherit',
        shell: true
      })
    : spawnSync(cmd, args, {
        cwd,
        env,
        stdio: 'inherit',
        shell: false
      });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const fileEnv = loadEnvDefaults(path.join(CLIENT_DIR, '.env.production'));
const buildEnv = {
  ...fileEnv,
  ...process.env,
  VITE_SIGNALING_URL: process.env.VITE_SIGNALING_URL || fileEnv.VITE_SIGNALING_URL || 'wss://www.legacyxgo.com'
};

console.log(`[android:builds] Signaling URL embebida: ${buildEnv.VITE_SIGNALING_URL}`);
if (buildEnv.VITE_GA4_MEASUREMENT_ID) {
  console.log(`[android:builds] GA4 Measurement ID: ${buildEnv.VITE_GA4_MEASUREMENT_ID}`);
}

runCommand('npm', ['run', 'build', '-w', '@legacyx/core'], ROOT_DIR, buildEnv);
runCommand('npm', ['run', 'cap:sync', '-w', '@legacyx/client'], ROOT_DIR, buildEnv);

const gradleCmd = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
runCommand(
  gradleCmd,
  ['assembleDebug', 'assembleRelease', 'bundleRelease', '--no-daemon'],
  ANDROID_DIR,
  buildEnv
);

const artifacts = [
  {
    src: path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
    dest: path.join(OUT_DIR, 'LegacyX-GO-debug.apk')
  },
  {
    src: path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
    dest: path.join(OUT_DIR, 'LegacyX-GO-release.apk')
  },
  {
    src: path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab'),
    dest: path.join(OUT_DIR, 'LegacyX-GO-release.aab')
  }
];

fs.mkdirSync(OUT_DIR, { recursive: true });
console.log('\n[android:builds] Paquetes actualizados:');
for (const item of artifacts) {
  if (!fs.existsSync(item.src)) {
    throw new Error(`No se encontró el artefacto esperado: ${item.src}`);
  }
  fs.copyFileSync(item.src, item.dest);
  const stat = fs.statSync(item.dest);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
  console.log(`  - ${path.relative(ROOT_DIR, item.dest)} (${sizeMb} MB, ${stat.mtime.toISOString()})`);
}
