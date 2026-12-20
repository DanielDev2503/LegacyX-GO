import { resolveLocaleFromPath, type SupportedLocale } from '../routing/appRoutes.js';
import { TRANSLATIONS, type LocaleBundle } from './translations.js';

export const LOCALE_STORAGE_KEY = 'legacyx_locale_v1';

function isSupportedLocale(v: string | null | undefined): v is SupportedLocale {
  return v === 'es' || v === 'en' || v === 'pt';
}

function detectBrowserLocale(): SupportedLocale {
  if (typeof navigator === 'undefined') return 'es';
  const raw = (navigator.language || '').toLowerCase();
  if (raw.startsWith('en')) return 'en';
  if (raw.startsWith('pt')) return 'pt';
  return 'es';
}

class I18nState {
  public locale = $state<SupportedLocale>('es');
  public readonly t = $derived<LocaleBundle>(TRANSLATIONS[this.locale]);

  public syncFromPathname(pathname: string, allowAutoDetect = false): void {
    const fromPath = resolveLocaleFromPath(pathname);
    if (fromPath && (pathname.startsWith('/en') || pathname.startsWith('/pt'))) {
      this.locale = fromPath;
      this.applyHtmlLang(fromPath);
      return;
    }

    if (typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
        if (isSupportedLocale(saved)) {
          this.locale = saved;
          this.applyHtmlLang(saved);
          return;
        }
      } catch {
        // Ignore storage restrictions
      }
    }

    if (allowAutoDetect) {
      const detected = detectBrowserLocale();
      this.locale = detected;
      this.applyHtmlLang(detected);
      return;
    }

    this.locale = fromPath ?? 'es';
    this.applyHtmlLang(this.locale);
  }

  public setLocale(next: SupportedLocale): void {
    this.locale = next;
    this.applyHtmlLang(next);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  private applyHtmlLang(lang: SupportedLocale): void {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = lang;
    }
  }
}

export const i18nState = new I18nState();
