import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render } from 'svelte/server';
import {
  resolveAppRoute,
  resolveDocumentTitle,
  resolveLocaleFromPath,
  resolveSeoGuideFromPath,
  resolveDevlogSlugFromPath,
  resolveTrustPageFromPath,
  getLocalizedPath,
  NOT_FOUND_DOCUMENT_TITLE
} from '../../src/routing/appRoutes.js';
import { getGuideContent, getDevlogPosts } from '../../src/content/editorialContent.js';
import LandingPage from '../../src/ui/screens/LandingPage.svelte';
import SeoGuidePage from '../../src/ui/screens/SeoGuidePage.svelte';
import DevlogPage from '../../src/ui/screens/DevlogPage.svelte';
import TrustPage from '../../src/ui/screens/TrustPage.svelte';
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
    expect(resolveAppRoute('/futbol-online-con-amigos')).toEqual({
      view: 'seoPage',
      redirectTo: null
    });
    expect(resolveAppRoute('/como-jugar')).toEqual({ view: 'seoPage', redirectTo: null });
    expect(resolveAppRoute('/guias/efecto-magnus')).toEqual({ view: 'seoPage', redirectTo: null });
    expect(resolveAppRoute('/guias/estrategia-y-posiciones')).toEqual({
      view: 'seoPage',
      redirectTo: null
    });
    expect(resolveAppRoute('/en/games-like-haxball')).toEqual({
      view: 'seoPage',
      redirectTo: null
    });
    expect(resolveAppRoute('/en/soccer-with-friends')).toEqual({
      view: 'seoPage',
      redirectTo: null
    });
    expect(resolveAppRoute('/en/how-to-play')).toEqual({ view: 'seoPage', redirectTo: null });
    expect(resolveAppRoute('/en/guides/magnus-effect')).toEqual({
      view: 'seoPage',
      redirectTo: null
    });
    expect(resolveAppRoute('/en/guides/tactics-and-positions')).toEqual({
      view: 'seoPage',
      redirectTo: null
    });
    expect(resolveAppRoute('/pt/jogos-como-haxball')).toEqual({
      view: 'seoPage',
      redirectTo: null
    });

    expect(resolveAppRoute('/novedades')).toEqual({ view: 'devlog', redirectTo: null });
    expect(resolveAppRoute('/novedades/motor-fisico-60hz-ccd')).toEqual({
      view: 'devlog',
      redirectTo: null
    });
    expect(resolveAppRoute('/novedades/ruta-inexistente')).toEqual({
      view: 'notFound',
      redirectTo: null
    });
    expect(resolveDevlogSlugFromPath('/novedades/motor-fisico-60hz-ccd')).toBe(
      'motor-fisico-60hz-ccd'
    );

    expect(resolveAppRoute('/acerca-de')).toEqual({ view: 'trustPage', redirectTo: null });
    expect(resolveAppRoute('/en/about')).toEqual({ view: 'trustPage', redirectTo: null });
    expect(resolveAppRoute('/contacto')).toEqual({ view: 'trustPage', redirectTo: null });
    expect(resolveAppRoute('/en/contact')).toEqual({ view: 'trustPage', redirectTo: null });
    expect(resolveTrustPageFromPath('/en/contact')).toEqual({ kind: 'contact', locale: 'en' });

    expect(resolveLocaleFromPath('/en/games-like-haxball')).toBe('en');
    expect(resolveLocaleFromPath('/pt/jogos-como-haxball')).toBe('pt');
    expect(resolveLocaleFromPath('/como-jugar')).toBe('es');
    expect(resolveLocaleFromPath('/guias/efecto-magnus')).toBe('es');
    expect(resolveLocaleFromPath('/novedades')).toBe('es');
    expect(resolveLocaleFromPath('/acerca-de')).toBe('es');

    expect(resolveSeoGuideFromPath('/pt/jogos-como-haxball')).toEqual({
      slug: 'haxball',
      locale: 'pt'
    });
    expect(resolveSeoGuideFromPath('/guias/efecto-magnus')).toEqual({
      slug: 'magnus',
      locale: 'es'
    });
    expect(getLocalizedPath({ kind: 'seo', slug: 'haxball' }, 'en')).toBe('/en/games-like-haxball');
    expect(getLocalizedPath({ kind: 'seo', slug: 'friends' }, 'es')).toBe(
      '/futbol-online-con-amigos'
    );
    expect(getLocalizedPath({ kind: 'seo', slug: 'magnus' }, 'en')).toBe(
      '/en/guides/magnus-effect'
    );
    expect(getLocalizedPath({ kind: 'trust', page: 'about' }, 'es')).toBe('/acerca-de');
    expect(getLocalizedPath({ kind: 'trust', page: 'contact' }, 'en')).toBe('/en/contact');
    expect(getLocalizedPath({ kind: 'devlog', slug: 'motor-fisico-60hz-ccd' }, 'es')).toBe(
      '/novedades/motor-fisico-60hz-ccd'
    );
    expect(getLocalizedPath({ kind: 'landing' }, 'pt')).toBe('/pt/');
  });

  it('renders SeoGuidePage, DevlogPage and TrustPage with >=600 words for every ES guide/post and zero backdrop-filter blur', () => {
    const countWords = (html: string) =>
      html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ').length;

    const esSlugs = ['haxball', 'friends', 'howto', 'magnus', 'tactics'] as const;
    for (const slug of esSlugs) {
      const rendered = render(SeoGuidePage, { props: { slug, locale: 'es' } });
      expect(rendered.body).toContain('href="/play"');
      expect(countWords(rendered.body)).toBeGreaterThanOrEqual(600);
      expect(getGuideContent(slug, 'es').title.length).toBeGreaterThan(10);
    }

    const en = render(SeoGuidePage, { props: { slug: 'friends', locale: 'en' } });
    expect(en.body).toContain('friends');
    expect(en.body).toContain('href="/play"');

    const pt = render(SeoGuidePage, { props: { slug: 'haxball', locale: 'pt' } });
    expect(pt.body).toContain('HaxBall');
    expect(pt.body).toContain('href="/play"');

    const devlogHub = render(DevlogPage, { props: { slug: null } });
    expect(devlogHub.body).toContain('/novedades/motor-fisico-60hz-ccd');

    for (const post of getDevlogPosts()) {
      const renderedPost = render(DevlogPage, { props: { slug: post.slug } });
      expect(renderedPost.body).toContain(post.title);
      expect(countWords(renderedPost.body)).toBeGreaterThanOrEqual(600);
    }

    const aboutEs = render(TrustPage, { props: { kind: 'about', locale: 'es' } });
    expect(aboutEs.body).toContain('LegacyX-GO');
    const contactEs = render(TrustPage, { props: { kind: 'contact', locale: 'es' } });
    expect(contactEs.body).toContain('soporte@legacyxgo.com');

    for (const rel of [
      'src/ui/screens/SeoGuidePage.svelte',
      'src/ui/screens/DevlogPage.svelte',
      'src/ui/screens/TrustPage.svelte'
    ]) {
      const src = fs.readFileSync(path.resolve(import.meta.dirname, '../..', rel), 'utf8');
      expect(src).not.toMatch(/backdrop-filter\s*:\s*blur/i);
    }
  });

  it('renders LandingPage with Cyber-Pitch optimized assets, Discord, SEO guide links, FAQ, OAuth disclosure, and zero backdrop-filter blur', () => {
    const rendered = render(LandingPage);
    expect(rendered.body).toContain('/icons/logo-72.webp');
    expect(rendered.body).toContain('https://discord.gg/VBg4fqdY4N');
    expect(rendered.body).toContain('https://www.youtube.com/@LegacyX-GO');
    expect(rendered.body).toContain('/juegos-como-haxball');
    expect(rendered.body).toContain('/futbol-online-con-amigos');
    expect(rendered.body).toContain('/como-jugar');
    expect(rendered.body).toContain('id="about"');
    expect(rendered.body).toContain('/delete-account');
    expect(rendered.body).toContain('<details');

    const source = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../src/ui/screens/LandingPage.svelte'),
      'utf8'
    );
    expect(source).not.toMatch(/backdrop-filter\s*:\s*blur/i);
  });

  it('exports vertical 9:16 replay dimensions (720x1280)', () => {
    expect(REPLAY_VERTICAL_WIDTH).toBe(720);
    expect(REPLAY_VERTICAL_HEIGHT).toBe(1280);
  });

  it('resolveDocumentTitle returns distinct localized titles across landing, guides, devlog, trust, legal, play, room, delete-account, and 404 routes', () => {
    const landingEs = resolveDocumentTitle('/', 'landing', 'privacy', 'es');
    const landingEn = resolveDocumentTitle('/en/', 'landing', 'privacy', 'en');
    const landingPt = resolveDocumentTitle('/pt/', 'landing', 'privacy', 'pt');
    expect(landingEs).toBe(
      'LegacyX-GO — Juego de Fútbol 2D Multijugador Online Gratis (PC y Móvil)'
    );
    expect(landingEn).toBe('LegacyX-GO — Free 2D Multiplayer Online Soccer Game (PC & Mobile)');
    expect(landingPt).toBe(
      'LegacyX-GO — Jogo de Futebol 2D Multiplayer Online Grátis (PC e Celular)'
    );

    const guidePaths = [
      '/juegos-como-haxball',
      '/futbol-online-con-amigos',
      '/como-jugar',
      '/guias/efecto-magnus',
      '/guias/estrategia-y-posiciones',
      '/en/games-like-haxball',
      '/en/soccer-with-friends',
      '/en/how-to-play',
      '/en/guides/magnus-effect',
      '/en/guides/tactics-and-positions',
      '/pt/jogos-como-haxball'
    ];
    const guideTitles = guidePaths.map((p) =>
      resolveDocumentTitle(p, 'seoPage', 'privacy', resolveLocaleFromPath(p) ?? 'es')
    );
    expect(new Set(guideTitles).size).toBe(guidePaths.length);
    expect(guideTitles[0]).toBe('Juegos como HaxBall Gratis en PC y Móvil (2026) — LegacyX-GO');
    expect(guideTitles[5]).toBe('Best Games Like HaxBall Free on PC & Mobile — LegacyX-GO');
    expect(guideTitles[10]).toBe('Jogos Parecidos com HaxBall Grátis (PC e Celular) — LegacyX-GO');

    const devlogHubEs = resolveDocumentTitle('/novedades', 'devlog', 'privacy', 'es');
    const devlogHubEn = resolveDocumentTitle('/en/devlog', 'devlog', 'privacy', 'en');
    const devlogHubPt = resolveDocumentTitle('/pt/devlog', 'devlog', 'privacy', 'pt');
    expect(new Set([devlogHubEs, devlogHubEn, devlogHubPt]).size).toBe(3);

    const devlogPosts = [
      '/novedades/motor-fisico-60hz-ccd',
      '/novedades/netcode-webrtc-p2p-baja-latencia',
      '/novedades/actualizacion-v1-1-movil-replays-rendimiento'
    ].map((p) => resolveDocumentTitle(p, 'devlog', 'privacy', 'es'));
    expect(new Set(devlogPosts).size).toBe(3);
    expect(devlogPosts[0]).toContain('LegacyX-GO Devlog');

    const trustTitles = [
      resolveDocumentTitle('/acerca-de', 'trustPage', 'privacy', 'es'),
      resolveDocumentTitle('/en/about', 'trustPage', 'privacy', 'en'),
      resolveDocumentTitle('/contacto', 'trustPage', 'privacy', 'es'),
      resolveDocumentTitle('/en/contact', 'trustPage', 'privacy', 'en')
    ];
    expect(new Set(trustTitles).size).toBe(4);

    const legalDocs = ['privacy', 'terms', 'cookies', 'legal', 'rights'] as const;
    const legalEsTitles = legalDocs.map((doc) =>
      resolveDocumentTitle(`/legal/${doc}`, 'legal', doc, 'es')
    );
    expect(new Set(legalEsTitles).size).toBe(5);
    expect(resolveDocumentTitle('/legal', 'legal', 'privacy', 'es')).toBe(legalEsTitles[0]);

    const legalEnTitles = legalDocs.map((doc) =>
      resolveDocumentTitle(`/en/legal/${doc}`, 'legal', doc, 'en')
    );
    expect(new Set(legalEnTitles).size).toBe(5);
    expect(legalEnTitles[0]).toBe('Privacy Policy — LegacyX-GO');
    expect(legalEnTitles[1]).toBe('Terms of Service — LegacyX-GO');

    const playEs = resolveDocumentTitle('/play', 'play', 'privacy', 'es');
    const playEn = resolveDocumentTitle('/play', 'play', 'privacy', 'en');
    const playPt = resolveDocumentTitle('/play', 'play', 'privacy', 'pt');
    expect(new Set([playEs, playEn, playPt]).size).toBe(3);
    expect(resolveDocumentTitle('/room/ABCD12', 'play', 'privacy', 'es')).toBe(
      'Sala #ABCD12 — LegacyX-GO'
    );
    expect(resolveDocumentTitle('/index.html', 'play', 'privacy', 'es')).toBe(playEs);

    expect(resolveDocumentTitle('/delete-account', 'deleteAccount', 'privacy', 'es')).toBe(
      'Eliminar Cuenta — LegacyX-GO'
    );
    expect(resolveDocumentTitle('/en/delete-account', 'deleteAccount', 'privacy', 'en')).toBe(
      'Delete Account — LegacyX-GO'
    );
    expect(resolveDocumentTitle('/pt/delete-account', 'deleteAccount', 'privacy', 'pt')).toBe(
      'Excluir Conta — LegacyX-GO'
    );

    expect(resolveDocumentTitle('/replay/rep123', 'replay', 'privacy', 'es')).toBe(
      'Repetición de partida — LegacyX-GO'
    );
    expect(resolveDocumentTitle('/u/DaniPro', 'publicProfile', 'privacy', 'es')).toBe(
      'DaniPro — Perfil de Jugador | LegacyX-GO'
    );
    expect(resolveDocumentTitle('/club/LXG', 'publicClub', 'privacy', 'es')).toBe(
      'Club [LXG] — LegacyX-GO'
    );
    expect(resolveDocumentTitle('/invite/INV999', 'publicInvite', 'privacy', 'es')).toBe(
      'Invitación a Club (INV999) — LegacyX-GO'
    );

    const notFoundTitle = resolveDocumentTitle('/does-not-exist-404', 'notFound', 'privacy', 'es');
    expect(notFoundTitle).toBe(NOT_FOUND_DOCUMENT_TITLE);
    expect(notFoundTitle).not.toBe(landingEs);
  });
});
