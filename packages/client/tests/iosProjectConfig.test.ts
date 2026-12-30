import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildExportOptionsPlist,
  resolveXcodeArchiveArgs,
  validateIosReleaseConfig
} from '../../../scripts/build-ios-release.mjs';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = path.resolve(currentDir, '..');
const IOS_APP_DIR = path.join(CLIENT_DIR, 'ios', 'App');

describe('Capacitor iOS project & cross-platform build configuration', () => {
  it('declares @capacitor/ios matching @capacitor/core and cross-platform scripts in package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(CLIENT_DIR, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
    };

    expect(pkg.dependencies['@capacitor/ios']).toBe(pkg.dependencies['@capacitor/core']);
    expect(pkg.scripts['cap:sync:ios']).toContain('cap sync ios');
    expect(pkg.scripts['ios:sync']).toBeTruthy();
    expect(pkg.scripts['ios:open']).toContain('cap open ios');
    expect(pkg.scripts['android:apk']).not.toContain('gradlew.bat');
    expect(pkg.scripts['android:aab']).not.toContain('gradlew.bat');
  });

  it('configures iOS Info.plist with landscape-only lock, OAuth URL scheme, AdMob, and ATT', () => {
    const plist = fs.readFileSync(path.join(IOS_APP_DIR, 'App', 'Info.plist'), 'utf8');

    expect(plist).toContain('<key>CFBundleURLSchemes</key>');
    expect(plist).toContain('<string>com.legacyx.go</string>');
    expect(plist).toContain('<key>GADApplicationIdentifier</key>');
    expect(plist).toContain('<key>NSUserTrackingUsageDescription</key>');
    expect(plist).toContain('<key>UIRequiresFullScreen</key>');
    expect(plist).toContain('UIInterfaceOrientationLandscapeLeft');
    expect(plist).toContain('UIInterfaceOrientationLandscapeRight');
    expect(plist).not.toContain('UIInterfaceOrientationPortrait');
  });

  it('configures Associated Domains, dark #050811 launch screen, and com.legacyx.go bundle ID', () => {
    const entitlements = fs.readFileSync(path.join(IOS_APP_DIR, 'App', 'App.entitlements'), 'utf8');
    expect(entitlements).toContain('com.apple.developer.associated-domains');
    expect(entitlements).toContain('applinks:www.legacyxgo.com');

    const launchScreen = fs.readFileSync(
      path.join(IOS_APP_DIR, 'App', 'Base.lproj', 'LaunchScreen.storyboard'),
      'utf8'
    );
    expect(launchScreen).toContain('orientation="landscape"');
    expect(launchScreen).toContain('red="0.019607843137254902"');
    expect(launchScreen).toContain('green="0.031372549019607843"');
    expect(launchScreen).toContain('blue="0.06666666666666667"');

    const pbxproj = fs.readFileSync(
      path.join(IOS_APP_DIR, 'App.xcodeproj', 'project.pbxproj'),
      'utf8'
    );
    expect(pbxproj).toContain('PRODUCT_BUNDLE_IDENTIFIER = com.legacyx.go;');
    expect(pbxproj).toContain('CODE_SIGN_ENTITLEMENTS = App/App.entitlements;');
    expect(pbxproj).toContain('ADMOB_IOS_APP_ID =');
  });

  it('validates macOS release script config and generates ExportOptions.plist & xcodebuild args', () => {
    const nonMac = validateIosReleaseConfig({
      platform: 'linux',
      env: { APPLE_TEAM_ID: 'ABCDE12345' }
    });
    expect(nonMac.ok).toBe(false);
    expect(nonMac.errors[0]).toContain('macOS');

    const syncOnly = validateIosReleaseConfig({
      platform: 'linux',
      env: {},
      syncOnly: true
    });
    expect(syncOnly.ok).toBe(true);
    expect(syncOnly.config.signalingUrl).toBe('wss://www.legacyxgo.com');

    const macValid = validateIosReleaseConfig({
      platform: 'darwin',
      env: {
        APPLE_TEAM_ID: 'abcde12345',
        ADMOB_IOS_APP_ID: 'ca-app-pub-1111111111111111~2222222222'
      }
    });
    expect(macValid.ok).toBe(true);
    expect(macValid.config.teamId).toBe('ABCDE12345');

    const exportPlist = buildExportOptionsPlist({
      teamId: 'ABCDE12345',
      bundleId: 'com.legacyx.go',
      signingStyle: 'manual',
      provisioningProfile: 'LegacyX-GO AppStore'
    });
    expect(exportPlist).toContain('<string>ABCDE12345</string>');
    expect(exportPlist).toContain('<string>LegacyX-GO AppStore</string>');

    const archiveArgs = resolveXcodeArchiveArgs({
      iosAppDir: IOS_APP_DIR,
      archivePath: '/tmp/LegacyX-GO.xcarchive',
      teamId: 'ABCDE12345',
      admobIosAppId: 'ca-app-pub-1111111111111111~2222222222',
      existsSync: () => false
    });
    expect(archiveArgs).toContain('-project');
    expect(archiveArgs).toContain('DEVELOPMENT_TEAM=ABCDE12345');
    expect(archiveArgs).toContain('ADMOB_IOS_APP_ID=ca-app-pub-1111111111111111~2222222222');
    expect(archiveArgs).toContain('-allowProvisioningUpdates');
  });
});
