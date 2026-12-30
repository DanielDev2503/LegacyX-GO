// @vitest-environment happy-dom
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import {
  hasPlayDeepLinkParams,
  resolveAppRoute,
  resolveReplayIdFromPath,
  resolveRoomIdFromPath
} from '../../src/routing/appRoutes.js';
import LandingPage from '../../src/ui/screens/LandingPage.svelte';
import LegalPage from '../../src/ui/screens/LegalPage.svelte';
import DeleteAccountPage from '../../src/ui/screens/DeleteAccountPage.svelte';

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
    expect(resolveRoomIdFromPath('/room/ABC123')).toBe('ABC123');
    expect(hasPlayDeepLinkParams('', '', '/room/ABC123')).toBe(true);
    expect(resolveAppRoute('/replay/rep_001', '', '', false)).toEqual({
      view: 'replay',
      redirectTo: null
    });
    expect(resolveAppRoute('/replay/rep_001/', '', '', true)).toEqual({
      view: 'replay',
      redirectTo: null
    });
    expect(resolveReplayIdFromPath('/replay/rep_001')).toBe('rep_001');
    expect(resolveReplayIdFromPath('/replay/ab')).toBeNull();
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

  it('renders LandingPage with brand heading, /play CTA, visible #about Google disclosure, and legal links', () => {
    const { container, getByRole } = render(LandingPage);
    const heading = getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent(/LegacyX-GO/i);

    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/play');
    expect(hrefs).toContain('/legal');
    expect(hrefs).toContain('/legal/privacy');
    expect(hrefs).toContain('/legal/terms');
    expect(hrefs).toContain('/delete-account');

    expect(container.textContent).toContain('Política de Privacidad');
    expect(container.textContent).toContain('Condiciones del Servicio');
    expect(container.querySelector('#about')).not.toBeNull();
    expect(container.textContent).toContain('Google');
  });

  it('renders LegalPage for initialDoc="terms" with return links and without legacy back-game-btn', () => {
    const { container } = render(LegalPage, { props: { initialDoc: 'terms' } });
    expect(container.textContent).toContain('Términos de Servicio y Licencia de Uso (EULA)');
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/');
    expect(hrefs).toContain('/play');
    expect(container.textContent).not.toContain('Ir a LegacyX-GO');
    expect(container.querySelector('.back-game-btn')).toBeNull();
  });

  it('renders DeleteAccountPage with deletion disclosure, login/Google OAuth flow, and links from Legal rights doc', () => {
    const { container, getByTestId, unmount } = render(DeleteAccountPage);
    expect(container.textContent).toContain('Eliminar mi cuenta de LegacyX-GO');
    expect(container.querySelector('#delete-login-identifier')).not.toBeNull();
    expect(container.querySelector('#delete-login-password')).not.toBeNull();
    expect(getByTestId('delete-google-login-btn')).toBeInTheDocument();
    expect(container.textContent).toContain('soporte@legacyxgo.com');
    const deleteHrefs = Array.from(container.querySelectorAll('a')).map((a) =>
      a.getAttribute('href')
    );
    expect(deleteHrefs).toContain('/');
    expect(deleteHrefs).toContain('/play');
    unmount();

    const rightsPage = render(LegalPage, { props: { initialDoc: 'rights' } });
    const rightsHrefs = Array.from(rightsPage.container.querySelectorAll('a')).map((a) =>
      a.getAttribute('href')
    );
    expect(rightsHrefs).toContain('/delete-account');
  });
});
