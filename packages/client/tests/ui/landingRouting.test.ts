import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { resolveAppRoute } from '../../src/routing/appRoutes.js';
import LandingPage from '../../src/ui/screens/LandingPage.svelte';
import LegalPage from '../../src/ui/screens/LegalPage.svelte';
import DeleteAccountPage from '../../src/ui/screens/DeleteAccountPage.svelte';

const CLIENT_ROOT = resolve(__dirname, '../..');

describe('Landing & /play routing', () => {
  it('resolves web, deep-link, legal, unknown, and embedded routes accurately', () => {
    expect(resolveAppRoute('/', '', '', false)).toEqual({ view: 'landing', redirectTo: null });
    expect(resolveAppRoute('/', '', '#about', false)).toEqual({
      view: 'landing',
      redirectTo: null
    });

    expect(resolveAppRoute('/', '', '#room=ABC', false)).toEqual({
      view: 'play',
      redirectTo: '/play#room=ABC'
    });
    expect(resolveAppRoute('/', '?room=SALA_77', '', false)).toEqual({
      view: 'play',
      redirectTo: '/play?room=SALA_77'
    });
    expect(resolveAppRoute('/', '', '#/room/COPA2026', false)).toEqual({
      view: 'play',
      redirectTo: '/play#/room/COPA2026'
    });
    expect(resolveAppRoute('/', '', '#access_token=x&refresh_token=y', false)).toEqual({
      view: 'play',
      redirectTo: '/play#access_token=x&refresh_token=y'
    });
    expect(resolveAppRoute('/', '?code=abc', '', false)).toEqual({
      view: 'play',
      redirectTo: '/play?code=abc'
    });
    expect(resolveAppRoute('/', '', '#error=access_denied', false)).toEqual({
      view: 'play',
      redirectTo: '/play#error=access_denied'
    });
    expect(resolveAppRoute('/', '?legal=terms', '', false)).toEqual({
      view: 'play',
      redirectTo: '/play?legal=terms'
    });

    expect(resolveAppRoute('/play', '', '', false)).toEqual({ view: 'play', redirectTo: null });
    expect(resolveAppRoute('/play/', '', '', false)).toEqual({ view: 'play', redirectTo: null });
    expect(resolveAppRoute('/room/ABC123', '', '', false)).toEqual({
      view: 'play',
      redirectTo: null
    });
    expect(resolveAppRoute('/legal/terms', '', '', false)).toEqual({
      view: 'legal',
      redirectTo: null
    });
    expect(resolveAppRoute('/delete-account', '', '', false)).toEqual({
      view: 'deleteAccount',
      redirectTo: null
    });
    expect(resolveAppRoute('/delete-account/', '', '', false)).toEqual({
      view: 'deleteAccount',
      redirectTo: null
    });
    expect(resolveAppRoute('/eliminar-cuenta', '', '', false)).toEqual({
      view: 'deleteAccount',
      redirectTo: null
    });
    expect(resolveAppRoute('/nope', '', '', false)).toEqual({ view: 'notFound', redirectTo: null });

    expect(resolveAppRoute('/', '', '', true)).toEqual({ view: 'play', redirectTo: null });
    expect(resolveAppRoute('/C:/x/index.html', '', '', true)).toEqual({
      view: 'play',
      redirectTo: null
    });
    expect(resolveAppRoute('/legal', '', '', true)).toEqual({ view: 'legal', redirectTo: null });
    expect(resolveAppRoute('/delete-account', '', '', true)).toEqual({
      view: 'deleteAccount',
      redirectTo: null
    });
    expect(resolveAppRoute('/eliminar-cuenta', '', '', true)).toEqual({
      view: 'deleteAccount',
      redirectTo: null
    });
  });

  it('renders LandingPage with brand, /play CTA, visible #about Google disclosure, and legal links', () => {
    const { body } = render(LandingPage);
    expect(body).toContain('<h1');
    expect(body).toContain('LegacyX-GO');
    expect(body).toContain('href="/play"');
    expect(body).toContain('href="/legal"');
    expect(body).toContain('href="/legal/privacy"');
    expect(body).toContain('Política de Privacidad');
    expect(body).toContain('href="/legal/terms"');
    expect(body).toContain('Condiciones del Servicio');
    expect(body).toContain('href="/delete-account"');
    expect(body).toContain('id="about"');
    expect(body).toContain('Google');
  });

  it('renders LegalPage for initialDoc="terms" with return links and without legacy back-game-btn', () => {
    const { body } = render(LegalPage, { props: { initialDoc: 'terms' } });
    expect(body).toContain('Términos de Servicio y Licencia de Uso (EULA)');
    expect(body).toContain('href="/"');
    expect(body).toContain('href="/play"');
    expect(body).not.toContain('Ir a LegacyX-GO');
    expect(body).not.toContain('back-game-btn');
  });

  it('verifies static fallback in index.html, replaceChildren in main.ts, OAuth redirect, and server /play route', () => {
    const indexHtml = readFileSync(resolve(CLIENT_ROOT, 'index.html'), 'utf8');
    expect(indexHtml).toContain('<h1>LegacyX-GO</h1>');
    expect(indexHtml).toContain('href="/play"');
    expect(indexHtml).toContain('href="/legal/privacy"');
    expect(indexHtml).toContain('href="/legal/terms"');
    expect(indexHtml).toContain('name="description"');

    const mainTs = readFileSync(resolve(CLIENT_ROOT, 'src/main.ts'), 'utf8');
    expect(mainTs).toContain('replaceChildren');

    const userProfileTs = readFileSync(
      resolve(CLIENT_ROOT, 'src/ui/state/userProfile.svelte.ts'),
      'utf8'
    );
    expect(userProfileTs).toMatch(/loginWithGoogle[\s\S]*?PLAY_PATH/);

    const serverIndexTs = readFileSync(resolve(CLIENT_ROOT, '../server/src/index.ts'), 'utf8');
    const serverRoutesTs = readFileSync(
      resolve(CLIENT_ROOT, '../server/src/seo/routeMetadata.ts'),
      'utf8'
    );
    expect(serverIndexTs).toContain('isKnownServerRoute');
    expect(serverRoutesTs).toContain("'/play'");
    expect(serverRoutesTs).toContain("'/delete-account'");
    expect(serverRoutesTs).toContain("'/eliminar-cuenta'");
  });

  it('renders DeleteAccountPage with deletion disclosure, login/Google OAuth flow, and links from Legal rights doc', () => {
    const { body } = render(DeleteAccountPage);
    expect(body).toContain('Eliminar mi cuenta de LegacyX-GO');
    expect(body).toContain('delete-login-identifier');
    expect(body).toContain('delete-login-password');
    expect(body).toContain('delete-google-login-btn');
    expect(body).toContain('soporte@legacyxgo.com');
    expect(body).toContain('href="/"');
    expect(body).toContain('href="/play"');

    const rightsPage = render(LegalPage, { props: { initialDoc: 'rights' } });
    expect(rightsPage.body).toContain('href="/delete-account"');
  });
});
