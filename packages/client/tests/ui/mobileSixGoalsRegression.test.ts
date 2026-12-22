import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveApiUrl } from '../../src/net/apiBase.js';
import { resolveAppRoute, hasPlayDeepLinkParams } from '../../src/routing/appRoutes.js';

const CLIENT_ROOT = resolve(__dirname, '../..');
const SRC_ROOT = join(CLIENT_ROOT, 'src');

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (full.endsWith('.ts') || full.endsWith('.svelte')) {
      out.push(full);
    }
  }
  return out;
}

describe('Mobile & Android 6-goal regression suite', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('Goal 1: IntroVideoOverlay blocks pointer events, handles touch skip, and sits outside .ui-layer', () => {
    const intro = readFileSync(join(SRC_ROOT, 'ui/components/IntroVideoOverlay.svelte'), 'utf8');
    expect(intro).toContain('pointer-events: auto;');
    expect(intro).toContain('swallowPostSkipPointerEvents');
    expect(intro).toContain('ontouchstart={handleSkipTap}');
    expect(intro).toContain('onpointerdown={handleSkipTap}');
    expect(intro).toContain('onclick={handleSkipTap}');

    const playShell = readFileSync(join(SRC_ROOT, 'ui/PlayShell.svelte'), 'utf8');
    const uiLayerCloseIdx = playShell.indexOf('<!-- Video Intro de arranque: fuera de .ui-layer');
    expect(uiLayerCloseIdx).toBeGreaterThan(0);
    const beforeIntro = playShell.slice(0, uiLayerCloseIdx);
    expect(beforeIntro).toContain('</div>');
  });

  it('Goal 2: Native Google OAuth routes through in-app bridge and callback deep link', () => {
    expect(hasPlayDeepLinkParams('?native_oauth=start', '')).toBe(true);
    expect(resolveAppRoute('/', '?native_oauth=start', '', false)).toEqual({
      view: 'play',
      redirectTo: '/play?native_oauth=start'
    });

    const mobileRuntime = readFileSync(join(SRC_ROOT, 'controllers/MobileRuntime.ts'), 'utf8');
    expect(mobileRuntime).toContain("App.addListener('appUrlOpen'");
    expect(mobileRuntime).toContain('openInAppBrowser');
    expect(mobileRuntime).toContain('closeInAppBrowser');
    expect(mobileRuntime).toContain('@capacitor/browser');

    const userProfileSrc = readFileSync(join(SRC_ROOT, 'ui/state/userProfile.svelte.ts'), 'utf8');
    expect(userProfileSrc).toContain('handleOAuthCallbackUrl');
    expect(userProfileSrc).toContain('?native_oauth=start');
    expect(userProfileSrc).toContain('legacyx_native_oauth_return');

    const playShell = readFileSync(join(SRC_ROOT, 'ui/PlayShell.svelte'), 'utf8');
    expect(playShell).toContain('com.legacyx.go://auth/callback');
    expect(playShell).toContain('native-oauth-bridge');
    expect(playShell).toContain('onAppUrlOpen');
  });

  it('Goal 3: Gatekeeper keeps desktop max-height: 760px before mobile landscape rules and compacts mobile cards', () => {
    const gk = readFileSync(join(SRC_ROOT, 'ui/screens/Gatekeeper.svelte'), 'utf8');
    const idx760 = gk.indexOf('@media (max-height: 760px)');
    const idx520 = gk.indexOf('@media (max-height: 520px), (max-width: 960px)');
    expect(idx760).toBeGreaterThan(-1);
    expect(idx520).toBeGreaterThan(idx760);
    expect(gk).toContain('reg-fields-2col');
    expect(gk).toContain('@media (max-height: 440px)');
    expect(gk).toMatch(/\.benefits-list,\s*\.amber-warning-box\s*\{\s*display:\s*none;/);
  });

  it('Goal 4: Android MainActivity enforces permanent sticky immersive mode on resume/focus/insets', () => {
    const mainJava = readFileSync(
      join(CLIENT_ROOT, 'android/app/src/main/java/com/legacyx/go/MainActivity.java'),
      'utf8'
    );
    expect(mainJava).toContain('BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE');
    expect(mainJava).toContain('WindowInsetsCompat.Type.systemBars()');
    expect(mainJava).toContain('public void onResume()');
    expect(mainJava).toContain('public void onWindowFocusChanged(boolean hasFocus)');
    expect(mainJava).toContain('setOnApplyWindowInsetsListener');
    expect(mainJava).toContain('SYSTEM_UI_FLAG_IMMERSIVE_STICKY');

    const stylesXml = readFileSync(
      join(CLIENT_ROOT, 'android/app/src/main/res/values/styles.xml'),
      'utf8'
    );
    expect(stylesXml).toContain('windowLayoutInDisplayCutoutMode');
    expect(stylesXml).toContain('enforceNavigationBarContrast');
  });

  it('Goal 5: resolveApiUrl maps native localhost to https://www.legacyxgo.com and no raw /api fetches remain', () => {
    expect(resolveApiUrl('/api/clubs')).toBe('/api/clubs');

    vi.stubGlobal('window', {
      location: { protocol: 'https:', hostname: 'localhost', port: '' }
    });
    expect(resolveApiUrl('/api/clubs')).toBe('https://www.legacyxgo.com/api/clubs');
    expect(resolveApiUrl('/api/social/state')).toBe('https://www.legacyxgo.com/api/social/state');
    expect(resolveApiUrl('https://other.example/x')).toBe('https://other.example/x');

    const offenders: string[] = [];
    const rawApiRegex = /fetch\(\s*['"`]\/api\//;
    for (const file of walkSourceFiles(SRC_ROOT)) {
      const content = readFileSync(file, 'utf8');
      if (rawApiRegex.test(content)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('Goal 6: Mobile Stats in TeamSelectModal and PostMatchCarousel use team tabs and scrollable body', () => {
    for (const rel of ['ui/modals/TeamSelectModal.svelte', 'ui/hud/PostMatchCarousel.svelte']) {
      const src = readFileSync(join(SRC_ROOT, rel), 'utf8');
      expect(src).toContain('stats-mobile-team-tabs');
      expect(src).toContain('is-mobile-hidden');
      expect(src).toContain('touch-action: pan-y;');
      expect(src).toContain('-webkit-overflow-scrolling: touch;');
      expect(src).toContain('mobileStatsTeam');
    }
  });
});
