import type { ApiErrorCode } from '@legacyx/core';
import { resolveLocaleFromPath, type SupportedLocale } from '../routing/appRoutes.js';
import { TRANSLATIONS, type LocaleBundle } from './translations.js';
import {
  GAMEPLAY_NAMESPACES,
  getIntlLocale,
  interpolate,
  type CosmeticsDict,
  type ErrorsDict,
  type GatekeeperDict,
  type HudDict,
  type LegalDict,
  type LobbyDict,
  type LocaleNamespace,
  type NamespaceMap,
  type SettingsDict
} from './types.js';

export const LOCALE_STORAGE_KEY = 'legacyx_locale_v1';
export const ALL_LAZY_NAMESPACES: readonly LocaleNamespace[] = [...GAMEPLAY_NAMESPACES, 'legal'];
export { interpolate };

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

const NAMESPACE_LOADERS: {
  [K in LocaleNamespace]: Record<SupportedLocale, () => Promise<NamespaceMap[K]>>;
} = {
  gatekeeper: {
    es: () => import('./namespaces/gatekeeper/es.js').then((m) => m.gatekeeperEs),
    en: () => import('./namespaces/gatekeeper/en.js').then((m) => m.gatekeeperEn),
    pt: () => import('./namespaces/gatekeeper/pt.js').then((m) => m.gatekeeperPt)
  },
  lobby: {
    es: () => import('./namespaces/lobby/es.js').then((m) => m.lobbyEs),
    en: () => import('./namespaces/lobby/en.js').then((m) => m.lobbyEn),
    pt: () => import('./namespaces/lobby/pt.js').then((m) => m.lobbyPt)
  },
  hud: {
    es: () => import('./namespaces/hud/es.js').then((m) => m.hudEs),
    en: () => import('./namespaces/hud/en.js').then((m) => m.hudEn),
    pt: () => import('./namespaces/hud/pt.js').then((m) => m.hudPt)
  },
  settings: {
    es: () => import('./namespaces/settings/es.js').then((m) => m.settingsEs),
    en: () => import('./namespaces/settings/en.js').then((m) => m.settingsEn),
    pt: () => import('./namespaces/settings/pt.js').then((m) => m.settingsPt)
  },
  cosmetics: {
    es: () => import('./namespaces/cosmetics/es.js').then((m) => m.cosmeticsEs),
    en: () => import('./namespaces/cosmetics/en.js').then((m) => m.cosmeticsEn),
    pt: () => import('./namespaces/cosmetics/pt.js').then((m) => m.cosmeticsPt)
  },
  legal: {
    es: () => import('./namespaces/legal/es.js').then((m) => m.legalEs),
    en: () => import('./namespaces/legal/en.js').then((m) => m.legalEn),
    pt: () => import('./namespaces/legal/pt.js').then((m) => m.legalPt)
  },
  errors: {
    es: () => import('./namespaces/errors/es.js').then((m) => m.errorsEs),
    en: () => import('./namespaces/errors/en.js').then((m) => m.errorsEn),
    pt: () => import('./namespaces/errors/pt.js').then((m) => m.errorsPt)
  }
};

type CachedNamespaces = {
  [K in LocaleNamespace]: Partial<Record<SupportedLocale, NamespaceMap[K]>>;
};

function createEmptyProxy<T extends object>(): T {
  const emptyList: readonly never[] = [];
  return new Proxy({} as T, {
    get(_target, prop) {
      if (
        prop === 'documents' ||
        prop === 'benefits' ||
        prop === 'deletePageRemovedItems' ||
        prop === 'deletePageNotesItems'
      ) {
        return emptyList;
      }
      if (prop === 'rarities' || prop === 'categories' || prop === 'items') {
        return {};
      }
      return '';
    }
  });
}

const EMPTY_FALLBACKS: NamespaceMap = {
  gatekeeper: createEmptyProxy<GatekeeperDict>(),
  lobby: createEmptyProxy<LobbyDict>(),
  hud: createEmptyProxy<HudDict>(),
  settings: createEmptyProxy<SettingsDict>(),
  cosmetics: createEmptyProxy<CosmeticsDict>(),
  legal: createEmptyProxy<LegalDict>(),
  errors: createEmptyProxy<ErrorsDict>()
};

class I18nState {
  public locale = $state<SupportedLocale>('es');
  public readonly t = $derived<LocaleBundle>(TRANSLATIONS[this.locale]);
  public readonly intlLocale = $derived<string>(getIntlLocale(this.locale));

  private cache = $state<CachedNamespaces>({
    gatekeeper: {},
    lobby: {},
    hud: {},
    settings: {},
    cosmetics: {},
    legal: {},
    errors: {}
  });

  private readonly requestedNamespaces = new Set<LocaleNamespace>();
  private readonly inflightLoads = new Map<string, Promise<void>>();
  private storageListenerAttached = false;

  public readonly gatekeeper = $derived<GatekeeperDict>(this.resolveNamespace('gatekeeper'));
  public readonly lobby = $derived<LobbyDict>(this.resolveNamespace('lobby'));
  public readonly hud = $derived<HudDict>(this.resolveNamespace('hud'));
  public readonly settings = $derived<SettingsDict>(this.resolveNamespace('settings'));
  public readonly cosmetics = $derived<CosmeticsDict>(this.resolveNamespace('cosmetics'));
  public readonly legal = $derived<LegalDict>(this.resolveNamespace('legal'));
  public readonly errors = $derived<ErrorsDict>(this.resolveNamespace('errors'));

  constructor() {
    this.attachStorageSync();
  }

  private attachStorageSync(): void {
    if (this.storageListenerAttached || typeof window === 'undefined') return;
    this.storageListenerAttached = true;
    window.addEventListener('storage', (event) => {
      if (event.key === LOCALE_STORAGE_KEY && isSupportedLocale(event.newValue)) {
        this.locale = event.newValue;
        this.applyHtmlLang(event.newValue);
        void this.reloadRequestedNamespaces(event.newValue);
      }
    });
  }

  private resolveNamespace<K extends LocaleNamespace>(ns: K): NamespaceMap[K] {
    const bucket = this.cache[ns];
    return bucket[this.locale] ?? bucket.es ?? EMPTY_FALLBACKS[ns];
  }

  public registerNamespaceFallback<K extends LocaleNamespace>(
    ns: K,
    dict: NamespaceMap[K],
    locale: SupportedLocale = 'es'
  ): void {
    if (!this.cache[ns][locale]) {
      this.cache[ns][locale] = dict;
    }
  }

  public async loadNamespace(
    ns: LocaleNamespace,
    targetLocale: SupportedLocale = this.locale
  ): Promise<void> {
    this.requestedNamespaces.add(ns);
    if (this.cache[ns][targetLocale]) return;

    const key = `${ns}:${targetLocale}`;
    let pending = this.inflightLoads.get(key);
    if (!pending) {
      pending = NAMESPACE_LOADERS[ns][targetLocale]()
        .then((dict) => {
          this.cache[ns][targetLocale] = dict as never;
        })
        .catch((err) => {
          console.error(`[i18n] Failed to load namespace "${ns}" for "${targetLocale}":`, err);
        })
        .finally(() => {
          this.inflightLoads.delete(key);
        });
      this.inflightLoads.set(key, pending);
    }
    await pending;
  }

  public async loadNamespaces(
    namespaces: readonly LocaleNamespace[],
    targetLocale: SupportedLocale = this.locale
  ): Promise<void> {
    await Promise.all(namespaces.map((ns) => this.loadNamespace(ns, targetLocale)));
  }

  public async loadGameplayNamespaces(targetLocale: SupportedLocale = this.locale): Promise<void> {
    await this.loadNamespaces(GAMEPLAY_NAMESPACES, targetLocale);
  }

  private async reloadRequestedNamespaces(targetLocale: SupportedLocale): Promise<void> {
    if (this.requestedNamespaces.size === 0) return;
    await this.loadNamespaces(Array.from(this.requestedNamespaces), targetLocale);
  }

  public isNamespaceLoaded(
    ns: LocaleNamespace,
    targetLocale: SupportedLocale = this.locale
  ): boolean {
    return Boolean(this.cache[ns][targetLocale]);
  }

  public formatError(
    errorCode?: string | null,
    errorParams?: Record<string, string | number> | null,
    fallbackMessage?: string | null
  ): string {
    const dict = this.errors;
    if (errorCode && Object.prototype.hasOwnProperty.call(dict, errorCode)) {
      const template = dict[errorCode as ApiErrorCode];
      if (template) {
        return interpolate(template, errorParams);
      }
    }
    if (fallbackMessage && fallbackMessage.trim()) {
      return fallbackMessage;
    }
    return dict.UNKNOWN_ERROR || 'Unexpected error';
  }

  public formatDateTime(
    value: Date | number | string,
    options?: Intl.DateTimeFormatOptions
  ): string {
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return '';
    return new Intl.DateTimeFormat(this.intlLocale, options).format(dt);
  }

  public formatTime(value: Date | number | string): string {
    return this.formatDateTime(value, { hour: '2-digit', minute: '2-digit' });
  }

  public formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
    return new Intl.NumberFormat(this.intlLocale, options).format(value);
  }

  public formatTemplate(template: string, params?: Record<string, string | number> | null): string {
    return interpolate(template, params);
  }

  public syncFromPathname(pathname: string, allowAutoDetect = false): void {
    const fromPath = resolveLocaleFromPath(pathname);
    if (fromPath && (pathname.startsWith('/en') || pathname.startsWith('/pt'))) {
      this.locale = fromPath;
      this.applyHtmlLang(fromPath);
      void this.reloadRequestedNamespaces(fromPath);
      return;
    }

    if (typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
        if (isSupportedLocale(saved)) {
          this.locale = saved;
          this.applyHtmlLang(saved);
          void this.reloadRequestedNamespaces(saved);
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
      void this.reloadRequestedNamespaces(detected);
      return;
    }

    this.locale = fromPath ?? 'es';
    this.applyHtmlLang(this.locale);
    void this.reloadRequestedNamespaces(this.locale);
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
    void this.reloadRequestedNamespaces(next);
  }

  private applyHtmlLang(lang: SupportedLocale): void {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = lang;
    }
  }
}

export const i18nState = new I18nState();
