import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render } from 'svelte/server';
import {
  resolveAppRoute,
  resolveLocaleFromPath,
  resolveSeoGuideFromPath,
  getLocalizedPath
} from '../../src/routing/appRoutes.js';
import LandingPage from '../../src/ui/screens/LandingPage.svelte';
import SeoGuidePage from '../../src/ui/screens/SeoGuidePage.svelte';
import {
  REPLAY_VERTICAL_WIDTH,
  REPLAY_VERTICAL_HEIGHT
} from '../../src/recorder/ReplayHudCompositor.js';

describe('Multi-language routing, SEO guides, Landing conversion & 9:16 export constants', () => {
  it('resolves ES, EN and PT landing & SEO guide routes accurately', () => {
    expect(resolveAppRoute('/')).toEqual({ view: 'landing', redirectTo: null });
    expect(resolveAppRoute('/en/')).toEqual({ view: 'landing', redirectTo: null });
    expect(resolveAppRoute('/pt/')).toEqual({ view: 'landing', redirectTo: null });

    expect(resolveAppRoute('/juegos-como-haxball')).toEqual({ view: 'seoPage', redirectTo: null });
    expect(resolveAppRoute('/futbol-online-con-amigos')).toEqual({ view: 'seoPage', redirectTo: null });
    expect(resolveAppRoute('/como-jugar')).toEqual({ view: 'seoPage', redirectTo: null });
    expect(resolveAppRoute('/en/games-like-haxball')).toEqual({ view: 'seoPage', redirectTo: null });
    expect(resolveAppRoute('/en/soccer-with-friends')).toEqual({ view: 'seoPage', redirectTo: null });
    expect(resolveAppRoute('/en/how-to-play')).toEqual({ view: 'seoPage', redirectTo: null });
    expect(resolveAppRoute('/pt/jogos-como-haxball')).toEqual({ view: 'seoPage', redirectTo: null });

    expect(resolveLocaleFromPath('/en/games-like-haxball')).toBe('en');
    expect(resolveLocaleFromPath('/pt/jogos-como-haxball')).toBe('pt');
    expect(resolveLocaleFromPath('/como-jugar')).toBe('es');

    expect(resolveSeoGuideFromPath('/pt/jogos-como-haxball')).toEqual({ slug: 'haxball', locale: 'pt' });
    expect(getLocalizedPath({ kind: 'seo', slug: 'haxball' }, 'en')).toBe('/en/games-like-haxball');
    expect(getLocalizedPath({ kind: 'seo', slug: 'friends' }, 'es')).toBe('/futbol-online-con-amigos');
    expect(getLocalizedPath({ kind: 'landing' }, 'pt')).toBe('/pt/');
  });

  it('renders SeoGuidePage in ES, EN and PT with /play CTAs', () => {
    const es = render(SeoGuidePage, { props: { slug: 'haxball', locale: 'es' } });
    expect(es.body).toContain('HaxBall');
    expect(es.body).toContain('href="/play"');

    const en = render(SeoGuidePage, { props: { slug: 'friends', locale: 'en' } });
    expect(en.body).toContain('friends');
    expect(en.body).toContain('href="/play"');

    const pt = render(SeoGuidePage, { props: { slug: 'haxball', locale: 'pt' } });
    expect(pt.body).toContain('HaxBall');
    expect(pt.body).toContain('href="/play"');
  });

  it('renders LandingPage with Cyber-Pitch optimized assets, Discord, SEO guide links, FAQ, OAuth disclosure, and zero backdrop-filter blur', () => {
    const rendered = render(LandingPage);
    expect(rendered.body).toContain('/icons/logo-72.webp');
    expect(rendered.body).toContain('https://discord.gg/VBg4fqdY4N');
    expect(rendered.body).toContain('/juegos-como-haxball');
    expect(rendered.body).toContain('/futbol-online-con-amigos');
    expect(rendered.body).toContain('/como-jugar');
    expect(rendered.body).toContain('id="about"');
    expect(rendered.body).toContain('/delete-account');
    expect(rendered.body).toContain('<details');

    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/ui/screens/LandingPage.svelte'),
      'utf8'
    );
    expect(source).not.toMatch(/backdrop-filter\s*:\s*blur/i);
  });

  it('exports vertical 9:16 replay dimensions (720x1280)', () => {
    expect(REPLAY_VERTICAL_WIDTH).toBe(720);
    expect(REPLAY_VERTICAL_HEIGHT).toBe(1280);
  });
});
