import { describe, it, expect } from 'vitest';
import { buildOtpVerificationEmail } from '../src/auth/otpEmailTemplates.js';
import { attachErrorCode, enrichSignalError } from '../src/httpErrors.js';
import { resolveRouteSeoMeta } from '../src/seo/routeMetadata.js';

describe('server i18n: OTP emails, typed error codes, and localized SEO', () => {
  it('generates localized 6-digit OTP verification emails in ES, EN, and PT', () => {
    const esMail = buildOtpVerificationEmail('Daniel', '123456', 'es');
    const enMail = buildOtpVerificationEmail('Daniel', '123456', 'en-US');
    const ptMail = buildOtpVerificationEmail('Daniel', '123456', 'pt-BR');
    const fallbackMail = buildOtpVerificationEmail('Daniel', '123456', 'fr-FR');

    expect(esMail.locale).toBe('es');
    expect(esMail.subject).toContain('123456');
    expect(esMail.html).toContain('123456');

    expect(enMail.locale).toBe('en');
    expect(enMail.subject).toContain('verification code');
    expect(enMail.html).toContain('6-digit code');

    expect(ptMail.locale).toBe('pt');
    expect(ptMail.subject).toContain('código de verificação');
    expect(ptMail.html).toContain('6 dígitos');

    expect(fallbackMail.locale).toBe('es');
  });

  it('attaches typed error_code while preserving legacy error strings', () => {
    const payload = attachErrorCode(
      {
        success: false,
        error: 'Credenciales inválidas'
      },
      401
    ) as Record<string, unknown>;
    expect(payload.error).toBe('Credenciales inválidas');
    expect(payload.error_code).toBe('AUTH_INVALID_CREDENTIALS');

    const wsPayload = enrichSignalError({
      type: 'ERROR',
      error: 'La sala está llena',
      code: 'ROOM_FULL'
    }) as Record<string, unknown>;
    expect(wsPayload.error).toBe('La sala está llena');
    expect(wsPayload.error_code).toBe('ROOM_FULL');
  });

  it('aligns /play HTML lang and metadata with Accept-Language', () => {
    const enPlay = resolveRouteSeoMeta('/play', undefined, undefined, 'en-US,en;q=0.9');
    expect(enPlay.lang).toBe('en');
    expect(enPlay.title).toContain('Play');

    const ptPlay = resolveRouteSeoMeta('/play', undefined, undefined, 'pt-BR,pt;q=0.9');
    expect(ptPlay.lang).toBe('pt');
    expect(ptPlay.title).toContain('Jogar');

    const esPlay = resolveRouteSeoMeta('/play', undefined, undefined, 'es-ES,es;q=0.9');
    expect(esPlay.lang).toBe('es');
  });

  it('emits localized metadata and es/en/pt/x-default hreflang alternates for legal, delete-account, and devlog routes', () => {
    for (const path of [
      '/legal/privacy',
      '/en/legal/privacy',
      '/pt/legal/privacy',
      '/delete-account',
      '/en/delete-account',
      '/pt/delete-account',
      '/novedades',
      '/en/devlog',
      '/pt/devlog'
    ]) {
      const meta = resolveRouteSeoMeta(path);
      const hreflangs = meta.alternates.map((a) => a.hreflang);
      expect(hreflangs).toContain('es');
      expect(hreflangs).toContain('en');
      expect(hreflangs).toContain('pt');
      expect(hreflangs).toContain('x-default');
    }

    expect(resolveRouteSeoMeta('/en/legal/privacy').lang).toBe('en');
    expect(resolveRouteSeoMeta('/pt/delete-account').lang).toBe('pt');
    expect(resolveRouteSeoMeta('/en/devlog').lang).toBe('en');
  });
});
