#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');
export const CLIENT_DIR = path.join(ROOT_DIR, 'packages', 'client');
export const IOS_APP_DIR = path.join(CLIENT_DIR, 'ios', 'App');
export const IOS_OUT_DIR = path.join(ROOT_DIR, 'builds', 'ios');

const APPLE_TEAM_ID_RE = /^[A-Z0-9]{10}$/;
const DEFAULT_BUNDLE_ID = 'com.legacyx.go';
const DEFAULT_SIGNALING_URL = 'wss://www.legacyxgo.com';
const DEFAULT_EXPORT_METHOD = 'app-store-connect';

export function loadEnvDefaults(envFilePath) {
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
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key) loaded[key] = val;
  }
  return loaded;
}

export function validateIosReleaseConfig({
  platform = process.platform,
  env = process.env,
  syncOnly = false,
  dryRun = false,
  upload = false
} = {}) {
  const errors = [];
  if (!syncOnly && !dryRun && platform !== 'darwin') {
    errors.push(
      'iOS archiving and IPA export require a macOS host with Xcode installed. Re-run with --sync-only on Linux/Windows to build web assets and sync packages/client/ios.'
    );
  }

  const teamId = String(env.APPLE_TEAM_ID || '')
    .trim()
    .toUpperCase();
  const bundleId = String(env.IOS_BUNDLE_ID || DEFAULT_BUNDLE_ID).trim() || DEFAULT_BUNDLE_ID;
  const exportMethod =
    String(env.IOS_EXPORT_METHOD || DEFAULT_EXPORT_METHOD).trim() || DEFAULT_EXPORT_METHOD;
  const signingStyle =
    String(env.IOS_SIGNING_STYLE || 'automatic')
      .trim()
      .toLowerCase() === 'manual'
      ? 'manual'
      : 'automatic';
  const provisioningProfile = String(env.IOS_PROVISIONING_PROFILE_SPECIFIER || '').trim();
  const admobIosAppId = String(env.ADMOB_IOS_APP_ID || '').trim();
  const signalingUrl = String(env.VITE_SIGNALING_URL || DEFAULT_SIGNALING_URL).trim();

  if (!syncOnly && !APPLE_TEAM_ID_RE.test(teamId)) {
    errors.push(
      'APPLE_TEAM_ID must be set to your 10-character Apple Developer Team ID (e.g. ABCDE12345).'
    );
  }

  if (!syncOnly && signingStyle === 'manual' && !provisioningProfile) {
    errors.push('IOS_PROVISIONING_PROFILE_SPECIFIER is required when IOS_SIGNING_STYLE=manual.');
  }

  const apiKeyId = String(env.APPLE_API_KEY_ID || '').trim();
  const apiIssuerId = String(env.APPLE_API_ISSUER_ID || '').trim();
  if (upload && (!apiKeyId || !apiIssuerId)) {
    errors.push(
      'App Store Connect upload (--upload) requires APPLE_API_KEY_ID and APPLE_API_ISSUER_ID (with the matching AuthKey_<KEY_ID>.p8 in ~/.appstoreconnect/private_keys).'
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    config: {
      teamId,
      bundleId,
      exportMethod,
      signingStyle,
      provisioningProfile,
      admobIosAppId,
      signalingUrl,
      apiKeyId,
      apiIssuerId
    }
  };
}

function escapeXml(raw) {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildExportOptionsPlist({
  teamId,
  bundleId = DEFAULT_BUNDLE_ID,
  exportMethod = DEFAULT_EXPORT_METHOD,
  signingStyle = 'automatic',
  provisioningProfile = ''
}) {
  const manualBlock =
    signingStyle === 'manual' && provisioningProfile
      ? `\t<key>provisioningProfiles</key>\n\t<dict>\n\t\t<key>${escapeXml(bundleId)}</key>\n\t\t<string>${escapeXml(provisioningProfile)}</string>\n\t</dict>\n`
      : '';

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '\t<key>destination</key>',
    '\t<string>export</string>',
    '\t<key>method</key>',
    `\t<string>${escapeXml(exportMethod)}</string>`,
    '\t<key>signingStyle</key>',
    `\t<string>${escapeXml(signingStyle)}</string>`,
    `\t<key>teamID</key>`,
    `\t<string>${escapeXml(teamId)}</string>`,
    manualBlock ? manualBlock.trimEnd() : null,
    '\t<key>stripSwiftSymbols</key>',
    '\t<true/>',
    '\t<key>uploadSymbols</key>',
    '\t<true/>',
    '</dict>',
    '</plist>',
    ''
  ]
    .filter((line) => line !== null)
    .join('\n');
}

export function resolveXcodeArchiveArgs({
  iosAppDir = IOS_APP_DIR,
  archivePath = path.join(IOS_OUT_DIR, 'LegacyX-GO.xcarchive'),
  teamId,
  signingStyle = 'automatic',
  provisioningProfile = '',
  admobIosAppId = '',
  existsSync = fs.existsSync
}) {
  const workspacePath = path.join(iosAppDir, 'App.xcworkspace');
  const projectPath = path.join(iosAppDir, 'App.xcodeproj');
  const containerArgs = existsSync(workspacePath)
    ? ['-workspace', workspacePath]
    : ['-project', projectPath];

  const args = [
    ...containerArgs,
    '-scheme',
    'App',
    '-configuration',
    'Release',
    '-destination',
    'generic/platform=iOS',
    '-archivePath',
    archivePath,
    `DEVELOPMENT_TEAM=${teamId}`,
    `CODE_SIGN_STYLE=${signingStyle === 'manual' ? 'Manual' : 'Automatic'}`
  ];

  if (signingStyle === 'manual' && provisioningProfile) {
    args.push(`PROVISIONING_PROFILE_SPECIFIER=${provisioningProfile}`);
  }
  if (admobIosAppId) {
    args.push(`ADMOB_IOS_APP_ID=${admobIosAppId}`);
  }
  if (signingStyle === 'automatic') {
    args.push('-allowProvisioningUpdates');
  }
  args.push('archive');
  return args;
}

function runCommand(cmd, args, cwd, env, dryRun) {
  console.log(`\n> [${path.relative(ROOT_DIR, cwd) || '.'}] ${cmd} ${args.join(' ')}`);
  if (dryRun) return;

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

function main() {
  const argv = process.argv.slice(2);
  const syncOnly = argv.includes('--sync-only');
  const dryRun = argv.includes('--dry-run');
  const upload = argv.includes('--upload') || process.env.IOS_APP_STORE_UPLOAD === 'true';

  const fileEnv = loadEnvDefaults(path.join(CLIENT_DIR, '.env.production'));
  const buildEnv = {
    ...fileEnv,
    ...process.env,
    VITE_SIGNALING_URL:
      process.env.VITE_SIGNALING_URL || fileEnv.VITE_SIGNALING_URL || DEFAULT_SIGNALING_URL
  };

  const validation = validateIosReleaseConfig({
    platform: process.platform,
    env: buildEnv,
    syncOnly,
    dryRun,
    upload
  });

  if (!validation.ok) {
    for (const err of validation.errors) {
      console.error(`[ios:release] ERROR: ${err}`);
    }
    process.exit(1);
  }

  const { config } = validation;
  console.log(`[ios:release] Signaling URL embebida: ${config.signalingUrl}`);
  if (config.admobIosAppId) {
    console.log(`[ios:release] AdMob iOS App ID: ${config.admobIosAppId}`);
  }

  runCommand('npm', ['run', 'build', '-w', '@legacyx/core'], ROOT_DIR, buildEnv, dryRun);
  runCommand('npm', ['run', 'cap:sync:ios', '-w', '@legacyx/client'], ROOT_DIR, buildEnv, dryRun);

  if (syncOnly) {
    console.log(
      '\n[ios:release] Sync complete (--sync-only). Open packages/client/ios in Xcode on macOS to archive.'
    );
    return;
  }

  const archivePath = path.join(IOS_OUT_DIR, 'LegacyX-GO.xcarchive');
  const exportDir = path.join(IOS_OUT_DIR, 'export');
  const exportOptionsPath = path.join(IOS_OUT_DIR, 'ExportOptions.plist');

  if (!dryRun) {
    fs.mkdirSync(IOS_OUT_DIR, { recursive: true });
    fs.rmSync(archivePath, { recursive: true, force: true });
    fs.rmSync(exportDir, { recursive: true, force: true });
    fs.writeFileSync(exportOptionsPath, buildExportOptionsPlist(config), 'utf8');
  }

  const archiveArgs = resolveXcodeArchiveArgs({
    iosAppDir: IOS_APP_DIR,
    archivePath,
    teamId: config.teamId,
    signingStyle: config.signingStyle,
    provisioningProfile: config.provisioningProfile,
    admobIosAppId: config.admobIosAppId
  });
  runCommand('xcodebuild', archiveArgs, IOS_APP_DIR, buildEnv, dryRun);

  const exportArgs = [
    '-exportArchive',
    '-archivePath',
    archivePath,
    '-exportPath',
    exportDir,
    '-exportOptionsPlist',
    exportOptionsPath
  ];
  if (config.signingStyle === 'automatic') {
    exportArgs.push('-allowProvisioningUpdates');
  }
  runCommand('xcodebuild', exportArgs, IOS_APP_DIR, buildEnv, dryRun);

  if (upload) {
    const ipaPath = path.join(exportDir, 'App.ipa');
    runCommand(
      'xcrun',
      [
        'altool',
        '--upload-app',
        '--type',
        'ios',
        '--file',
        ipaPath,
        '--apiKey',
        config.apiKeyId,
        '--apiIssuer',
        config.apiIssuerId
      ],
      IOS_OUT_DIR,
      buildEnv,
      dryRun
    );
  }

  console.log(
    `\n[ios:release] Archive and IPA exported under ${path.relative(ROOT_DIR, IOS_OUT_DIR)}.`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
