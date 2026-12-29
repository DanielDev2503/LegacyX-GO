import { describe, it, expect, beforeEach } from 'vitest';
import { i18nState, ALL_LAZY_NAMESPACES } from '../src/i18n/locale.svelte.js';
import { FRAME_CATALOG, getRarityMeta } from '../src/ui/config/cosmeticsCatalog.js';
import { getLocalizedPath, resolveAppRoute } from '../src/routing/appRoutes.js';

describe('i18nState lazy namespaces & localization', () => {
  beforeEach(async () => {
    i18nState.setLocale('es');
    await i18nState.loadNamespaces(ALL_LAZY_NAMESPACES, 'es');
  });

  it('loads all lazy namespaces for es, en, and pt and switches copy dynamically', async () => {
    await i18nState.loadNamespaces(ALL_LAZY_NAMESPACES, 'en');
    i18nState.setLocale('en');
    expect(i18nState.locale).toBe('en');
    expect(i18nState.gatekeeper.tabLogin).toBe('SIGN IN');
    expect(i18nState.settings.languageLabel).toBe('Language');
    expect(i18nState.legal.deleteConfirmWord).toBe('DELETE');
    expect(i18nState.hud.teamRed).toBe('RED');

    await i18nState.loadNamespaces(ALL_LAZY_NAMESPACES, 'pt');
    i18nState.setLocale('pt');
    expect(i18nState.locale).toBe('pt');
    expect(i18nState.gatekeeper.tabLogin).toBe('ENTRAR');
    expect(i18nState.settings.languageLabel).toBe('Idioma');
    expect(i18nState.legal.deleteConfirmWord).toBe('EXCLUIR');
    expect(i18nState.hud.teamRed).toBe('VERMELHO');

    i18nState.setLocale('es');
    expect(i18nState.legal.deleteConfirmWord).toBe('ELIMINAR');
  });

  it('formats typed error codes with interpolated params and graceful fallback', async () => {
    await i18nState.loadNamespace('errors', 'en');
    i18nState.setLocale('en');

    const msg = i18nState.formatError('AD_COOLDOWN_ACTIVE', { seconds: 42 }, 'Fallback');
    expect(msg).toContain('42');
    expect(msg).not.toBe('Fallback');

    const unknown = i18nState.formatError('UNKNOWN_CUSTOM_CODE', undefined, 'Server fallback');
    expect(unknown).toBe('Server fallback');
  });

  it('localizes cosmeticsCatalog names, descriptions, and rarity labels by cosmetic ID', async () => {
    await i18nState.loadNamespace('cosmetics', 'en');
    await i18nState.loadNamespace('cosmetics', 'pt');

    const sampleFrame = FRAME_CATALOG[1] ?? FRAME_CATALOG[0];
    expect(sampleFrame).toBeDefined();

    i18nState.setLocale('es');
    const esName = sampleFrame!.name;
    const esRarity = getRarityMeta('legendary').label;

    i18nState.setLocale('en');
    const enName = sampleFrame!.name;
    const enRarity = getRarityMeta('legendary').label;

    i18nState.setLocale('pt');
    const ptName = sampleFrame!.name;
    const ptRarity = getRarityMeta('legendary').label;

    expect(enRarity).toBe('Legendary');
    expect(ptRarity).toBe('Lendário');
    expect(esRarity).toBe('Legendario');
    expect(enName).not.toBe(esName);
    expect(ptName.length).toBeGreaterThan(0);
  });

  it('formats numbers and dates using active Intl locale', () => {
    i18nState.setLocale('en');
    const enNum = i18nState.formatNumber(12345);
    expect(enNum).toContain('12');
    const enDate = i18nState.formatDateTime(Date.UTC(2026, 0, 15, 14, 30));
    expect(typeof enDate).toBe('string');
    expect(enDate.length).toBeGreaterThan(4);

    i18nState.setLocale('pt');
    const ptDate = i18nState.formatDateTime(Date.UTC(2026, 0, 15, 14, 30));
    expect(typeof ptDate).toBe('string');
    expect(ptDate.length).toBeGreaterThan(4);
  });

  it('resolves localized client routes for legal, delete-account, and devlog', () => {
    expect(resolveAppRoute('/en/legal/privacy')).toEqual({
      view: 'legal',
      redirectTo: null
    });
    expect(resolveAppRoute('/pt/legal/cookies')).toEqual({
      view: 'legal',
      redirectTo: null
    });
    expect(resolveAppRoute('/en/delete-account')).toEqual({
      view: 'deleteAccount',
      redirectTo: null
    });
    expect(resolveAppRoute('/pt/devlog')).toEqual({
      view: 'devlog',
      redirectTo: null
    });
    expect(getLocalizedPath({ kind: 'devlog' }, 'es')).toBe('/novedades');
    expect(getLocalizedPath({ kind: 'devlog' }, 'en')).toBe('/en/devlog');
    expect(getLocalizedPath({ kind: 'devlog' }, 'pt')).toBe('/pt/devlog');
    expect(getLocalizedPath({ kind: 'deleteAccount' }, 'pt')).toBe('/pt/delete-account');
  });
});
