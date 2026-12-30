import { isLegalRoute } from '../legal/legalContent.js';
import type { LegalDocId } from '../ui/state/gameUI.svelte.js';

export type AppView =
  | 'landing'
  | 'seoPage'
  | 'devlog'
  | 'trustPage'
  | 'play'
  | 'replay'
  | 'legal'
  | 'deleteAccount'
  | 'publicProfile'
  | 'publicClub'
  | 'publicInvite'
  | 'notFound';
export type SupportedLocale = 'es' | 'en' | 'pt';
export type SeoGuideSlug = 'haxball' | 'friends' | 'howto' | 'magnus' | 'tactics';
export type TrustPageKind = 'about' | 'contact';

export interface AppRouteResolution {
  view: AppView;
  redirectTo: string | null;
}

export const PLAY_PATH = '/play';

export const DEVLOG_SLUGS: readonly string[] = [
  'motor-fisico-60hz-ccd',
  'netcode-webrtc-p2p-baja-latencia',
  'actualizacion-v1-1-movil-replays-rendimiento'
];

const SEO_GUIDE_PATHS: Record<string, { slug: SeoGuideSlug; locale: SupportedLocale }> = {
  '/juegos-como-haxball': { slug: 'haxball', locale: 'es' },
  '/futbol-online-con-amigos': { slug: 'friends', locale: 'es' },
  '/como-jugar': { slug: 'howto', locale: 'es' },
  '/guias/efecto-magnus': { slug: 'magnus', locale: 'es' },
  '/guias/estrategia-y-posiciones': { slug: 'tactics', locale: 'es' },
  '/en/games-like-haxball': { slug: 'haxball', locale: 'en' },
  '/en/soccer-with-friends': { slug: 'friends', locale: 'en' },
  '/en/how-to-play': { slug: 'howto', locale: 'en' },
  '/en/guides/magnus-effect': { slug: 'magnus', locale: 'en' },
  '/en/guides/tactics-and-positions': { slug: 'tactics', locale: 'en' },
  '/pt/jogos-como-haxball': { slug: 'haxball', locale: 'pt' }
};

const TRUST_PAGE_PATHS: Record<string, { kind: TrustPageKind; locale: SupportedLocale }> = {
  '/acerca-de': { kind: 'about', locale: 'es' },
  '/en/about': { kind: 'about', locale: 'en' },
  '/contacto': { kind: 'contact', locale: 'es' },
  '/en/contact': { kind: 'contact', locale: 'en' }
};

export function normalizeAppPath(pathname: string): string {
  const clean = (pathname || '/').replace(/\/+$/, '');
  return clean || '/';
}

export function isDeleteAccountRoute(pathname: string): boolean {
  const clean = normalizeAppPath(pathname).toLowerCase();
  return (
    clean === '/delete-account' ||
    clean === '/eliminar-cuenta' ||
    clean === '/en/delete-account' ||
    clean === '/pt/delete-account'
  );
}

export function resolveSeoGuideFromPath(
  pathname: string
): { slug: SeoGuideSlug; locale: SupportedLocale } | null {
  const clean = normalizeAppPath(pathname).toLowerCase();
  return SEO_GUIDE_PATHS[clean] ?? null;
}

export function resolveTrustPageFromPath(
  pathname: string
): { kind: TrustPageKind; locale: SupportedLocale } | null {
  const clean = normalizeAppPath(pathname).toLowerCase();
  return TRUST_PAGE_PATHS[clean] ?? null;
}

export function resolveDevlogSlugFromPath(pathname: string): string | null {
  const clean = normalizeAppPath(pathname).toLowerCase();
  if (clean === '/novedades' || clean === '/en/devlog' || clean === '/pt/devlog') return null;
  const m = clean.match(/^\/(?:novedades|en\/devlog|pt\/devlog)\/([a-z0-9-]+)$/);
  if (!m || !m[1]) return null;
  return DEVLOG_SLUGS.includes(m[1]) ? m[1] : null;
}

export function isDevlogRoute(pathname: string): boolean {
  const clean = normalizeAppPath(pathname).toLowerCase();
  if (clean === '/novedades' || clean === '/en/devlog' || clean === '/pt/devlog') return true;
  return resolveDevlogSlugFromPath(clean) !== null;
}

export function resolvePublicProfileUsername(pathname: string): string | null {
  const clean = normalizeAppPath(pathname);
  const m = clean.match(/^\/u\/([A-Za-z0-9_.-]{2,32})$/);
  return m?.[1] ?? null;
}

export function resolvePublicClubAcronym(pathname: string): string | null {
  const clean = normalizeAppPath(pathname);
  const m = clean.match(/^\/club\/([A-Za-z0-9_-]{2,12})$/i);
  return m?.[1] ? m[1].toUpperCase() : null;
}

export function resolvePublicInviteCode(pathname: string): string | null {
  const clean = normalizeAppPath(pathname);
  const m = clean.match(/^\/invite\/([A-Za-z0-9_-]{4,32})$/i);
  return m?.[1] ? m[1].toUpperCase() : null;
}

export function resolveLocaleFromPath(pathname: string): SupportedLocale | null {
  const clean = normalizeAppPath(pathname).toLowerCase();
  if (clean === '/en' || clean.startsWith('/en/')) return 'en';
  if (clean === '/pt' || clean.startsWith('/pt/')) return 'pt';
  if (
    clean === '/' ||
    clean === '/index.html' ||
    clean === '/juegos-como-haxball' ||
    clean === '/futbol-online-con-amigos' ||
    clean === '/como-jugar' ||
    clean === '/guias/efecto-magnus' ||
    clean === '/guias/estrategia-y-posiciones' ||
    clean === '/acerca-de' ||
    clean === '/contacto' ||
    clean === '/novedades' ||
    clean.startsWith('/novedades/') ||
    clean === '/legal' ||
    clean.startsWith('/legal/') ||
    clean === '/delete-account' ||
    clean === '/eliminar-cuenta'
  ) {
    return 'es';
  }
  return null;
}

export function getLocalizedPath(
  target:
    | { kind: 'landing' }
    | { kind: 'seo'; slug: SeoGuideSlug }
    | { kind: 'trust'; page: TrustPageKind }
    | { kind: 'devlog'; slug?: string }
    | { kind: 'legal'; doc?: string }
    | { kind: 'deleteAccount' },
  locale: SupportedLocale
): string {
  if (target.kind === 'landing') {
    if (locale === 'en') return '/en/';
    if (locale === 'pt') return '/pt/';
    return '/';
  }

  if (target.kind === 'trust') {
    if (target.page === 'about') return locale === 'en' ? '/en/about' : '/acerca-de';
    return locale === 'en' ? '/en/contact' : '/contacto';
  }

  if (target.kind === 'devlog') {
    const base = locale === 'en' ? '/en/devlog' : locale === 'pt' ? '/pt/devlog' : '/novedades';
    return target.slug ? `${base}/${target.slug}` : base;
  }

  if (target.kind === 'legal') {
    const prefix = locale === 'es' ? '' : `/${locale}`;
    return target.doc ? `${prefix}/legal/${target.doc}` : `${prefix}/legal/privacy`;
  }

  if (target.kind === 'deleteAccount') {
    if (locale === 'en') return '/en/delete-account';
    if (locale === 'pt') return '/pt/delete-account';
    return '/delete-account';
  }

  switch (target.slug) {
    case 'haxball':
      if (locale === 'en') return '/en/games-like-haxball';
      if (locale === 'pt') return '/pt/jogos-como-haxball';
      return '/juegos-como-haxball';
    case 'friends':
      if (locale === 'en') return '/en/soccer-with-friends';
      if (locale === 'pt') return '/pt/';
      return '/futbol-online-con-amigos';
    case 'howto':
      if (locale === 'en') return '/en/how-to-play';
      if (locale === 'pt') return '/pt/';
      return '/como-jugar';
    case 'magnus':
      if (locale === 'en') return '/en/guides/magnus-effect';
      if (locale === 'pt') return '/guias/efecto-magnus';
      return '/guias/efecto-magnus';
    case 'tactics':
      if (locale === 'en') return '/en/guides/tactics-and-positions';
      if (locale === 'pt') return '/guias/estrategia-y-posiciones';
      return '/guias/estrategia-y-posiciones';
  }
}

const DEEP_LINK_QUERY_KEYS = [
  'room',
  'code',
  'error',
  'error_description',
  'legal',
  'support',
  'native_oauth'
] as const;

export function resolveReplayIdFromPath(pathname: string): string | null {
  const clean = normalizeAppPath(pathname);
  const match = clean.match(/^\/replay\/([A-Za-z0-9_-]{3,64})$/i);
  return match?.[1] ?? null;
}

export function resolveRoomIdFromPath(pathname: string): string | null {
  const clean = normalizeAppPath(pathname);
  const match = clean.match(/^\/room\/([A-Za-z0-9_-]{3,64})$/i);
  return match?.[1] ?? null;
}

export function hasPlayDeepLinkParams(search: string, hash: string, pathname = ''): boolean {
  if (pathname && resolveRoomIdFromPath(pathname) !== null) {
    return true;
  }

  try {
    if (search) {
      const params = new URLSearchParams(search);
      for (const key of DEEP_LINK_QUERY_KEYS) {
        if (params.has(key)) return true;
      }
    }
  } catch {
    // Ignore malformed query strings
  }

  if (hash) {
    if (/(?:^#|&)(?:access_token|error|error_description|room)=/i.test(hash)) {
      return true;
    }
    if (/^#\/?room\//i.test(hash)) {
      return true;
    }
  }

  return false;
}

export function isEmbeddedAppRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (cap?.isNativePlatform?.()) return true;
    if ((window as { desktopAPI?: unknown }).desktopAPI) return true;
    if (window.location?.protocol === 'file:') return true;
  } catch {
    return false;
  }
  return false;
}

export function resolveAppRoute(
  pathname: string,
  search = '',
  hash = '',
  embedded = false
): AppRouteResolution {
  const clean = normalizeAppPath(pathname);
  const lower = clean.toLowerCase();

  if (isLegalRoute(clean)) {
    return { view: 'legal', redirectTo: null };
  }

  if (isDeleteAccountRoute(clean)) {
    return { view: 'deleteAccount', redirectTo: null };
  }

  if (resolveReplayIdFromPath(clean) !== null) {
    return { view: 'replay', redirectTo: null };
  }

  if (embedded) {
    return { view: 'play', redirectTo: null };
  }

  if (clean === '/' || clean === '/index.html' || lower === '/en' || lower === '/pt') {
    if (hasPlayDeepLinkParams(search, hash)) {
      return { view: 'play', redirectTo: `${PLAY_PATH}${search}${hash}` };
    }
    return { view: 'landing', redirectTo: null };
  }

  if (SEO_GUIDE_PATHS[lower]) {
    return { view: 'seoPage', redirectTo: null };
  }

  if (TRUST_PAGE_PATHS[lower]) {
    return { view: 'trustPage', redirectTo: null };
  }

  if (isDevlogRoute(lower)) {
    return { view: 'devlog', redirectTo: null };
  }

  if (clean === PLAY_PATH || resolveRoomIdFromPath(clean) !== null) {
    return { view: 'play', redirectTo: null };
  }

  if (resolvePublicProfileUsername(clean)) {
    return { view: 'publicProfile', redirectTo: null };
  }

  if (resolvePublicClubAcronym(clean)) {
    return { view: 'publicClub', redirectTo: null };
  }

  if (resolvePublicInviteCode(clean)) {
    return { view: 'publicInvite', redirectTo: null };
  }

  return { view: 'notFound', redirectTo: null };
}

const LANDING_TITLES: Record<SupportedLocale, string> = {
  es: 'LegacyX-GO — Juego de Fútbol 2D Multijugador Online Gratis (PC y Móvil)',
  en: 'LegacyX-GO — Free 2D Multiplayer Online Soccer Game (PC & Mobile)',
  pt: 'LegacyX-GO — Jogo de Futebol 2D Multiplayer Online Grátis (PC e Celular)'
};

const PLAY_TITLES: Record<SupportedLocale, string> = {
  es: 'Jugar LegacyX-GO — Lobby Multijugador 2D Online',
  en: 'Play LegacyX-GO — 2D Online Multiplayer Soccer Lobby',
  pt: 'Jogar LegacyX-GO — Lobby Multiplayer 2D Online'
};

const DELETE_ACCOUNT_TITLES: Record<SupportedLocale, string> = {
  es: 'Eliminar Cuenta — LegacyX-GO',
  en: 'Delete Account — LegacyX-GO',
  pt: 'Excluir Conta — LegacyX-GO'
};

const DEVLOG_HUB_TITLES: Record<SupportedLocale, string> = {
  es: 'Novedades y Devlog de Ingeniería — LegacyX-GO',
  en: 'Engineering Devlog & Release Notes — LegacyX-GO',
  pt: 'Novidades e Devlog de Engenharia — LegacyX-GO'
};

const DEVLOG_POST_TITLES: Record<string, string> = {
  'motor-fisico-60hz-ccd':
    'Cómo construimos un motor físico determinista a 60 Hz con CCD en TypeScript — LegacyX-GO Devlog',
  'netcode-webrtc-p2p-baja-latencia':
    'Netcode WebRTC P2P en LegacyX-GO: baja latencia, cuantización binaria y autoridad del host — LegacyX-GO Devlog',
  'actualizacion-v1-1-movil-replays-rendimiento':
    'Actualización v1.1: controles táctiles, exportación 9:16, bots 24/7 y PageSpeed 100 — LegacyX-GO Devlog'
};

const SEO_GUIDE_TITLES: Record<SeoGuideSlug, Partial<Record<SupportedLocale, string>>> = {
  haxball: {
    es: 'Juegos como HaxBall Gratis en PC y Móvil (2026) — LegacyX-GO',
    en: 'Best Games Like HaxBall Free on PC & Mobile — LegacyX-GO',
    pt: 'Jogos Parecidos com HaxBall Grátis (PC e Celular) — LegacyX-GO'
  },
  friends: {
    es: 'Cómo Jugar Fútbol Online con Amigos Gratis y Sin Descargar — LegacyX-GO',
    en: 'Play Soccer Online With Friends Free (No Download) — LegacyX-GO'
  },
  howto: {
    es: 'Cómo Jugar LegacyX-GO: Controles, Efecto Magnus, Turbo y Dash',
    en: 'How to Play LegacyX-GO: Controls, Magnus Curve, Turbo & Dash'
  },
  magnus: {
    es: 'Guía del Efecto Magnus en LegacyX-GO: Física de Giro y Tiros Curvos',
    en: 'Magnus Effect Guide in LegacyX-GO: Spin Physics & Curve Shots'
  },
  tactics: {
    es: 'Estrategia y Posiciones 3v3 en LegacyX-GO: Rotaciones y Cobertura',
    en: '3v3 Tactics & Positions in LegacyX-GO: Rotations & Coverage'
  }
};

const TRUST_PAGE_TITLES: Record<TrustPageKind, Partial<Record<SupportedLocale, string>>> = {
  about: {
    es: 'Acerca de LegacyX-GO — Proyecto, Tecnología y Equipo',
    en: 'About LegacyX-GO — Project, Technology & Team'
  },
  contact: {
    es: 'Contacto y Soporte — LegacyX-GO',
    en: 'Contact & Support — LegacyX-GO'
  }
};

const LEGAL_DOC_TITLES: Record<SupportedLocale, Record<LegalDocId, string>> = {
  es: {
    privacy: 'Política de Privacidad — LegacyX-GO',
    terms: 'Condiciones del Servicio — LegacyX-GO',
    cookies: 'Política de Cookies — LegacyX-GO',
    legal: 'Aviso Legal y Titularidad — LegacyX-GO',
    rights: 'Derechos de Usuario (ARCO y GDPR) — LegacyX-GO'
  },
  en: {
    privacy: 'Privacy Policy — LegacyX-GO',
    terms: 'Terms of Service — LegacyX-GO',
    cookies: 'Cookie & Local Storage Policy — LegacyX-GO',
    legal: 'Legal Notice & Ownership — LegacyX-GO',
    rights: 'User Rights (GDPR, CCPA & LGPD) — LegacyX-GO'
  },
  pt: {
    privacy: 'Política de Privacidade — LegacyX-GO',
    terms: 'Termos de Serviço — LegacyX-GO',
    cookies: 'Política de Cookies — LegacyX-GO',
    legal: 'Aviso Legal e Titularidade — LegacyX-GO',
    rights: 'Direitos do Usuário (LGPD e GDPR) — LegacyX-GO'
  }
};

export const NOT_FOUND_DOCUMENT_TITLE = 'Página no encontrada (404) — LegacyX-GO';

function resolveExplicitPathLocale(pathname: string): SupportedLocale | null {
  const lower = normalizeAppPath(pathname).toLowerCase();
  if (lower === '/en' || lower.startsWith('/en/')) return 'en';
  if (lower === '/pt' || lower.startsWith('/pt/')) return 'pt';
  return null;
}

export function resolveDocumentTitle(
  pathname: string,
  view: AppView,
  legalDoc: LegalDocId = 'privacy',
  locale: SupportedLocale = 'es'
): string {
  const effectiveLocale = resolveExplicitPathLocale(pathname) ?? locale;

  switch (view) {
    case 'landing':
      return LANDING_TITLES[effectiveLocale] ?? LANDING_TITLES.es;
    case 'seoPage': {
      const guide = resolveSeoGuideFromPath(pathname);
      if (guide) {
        return (
          SEO_GUIDE_TITLES[guide.slug][guide.locale] ??
          SEO_GUIDE_TITLES[guide.slug].es ??
          LANDING_TITLES[guide.locale]
        );
      }
      return LANDING_TITLES[effectiveLocale] ?? LANDING_TITLES.es;
    }
    case 'devlog': {
      const slug = resolveDevlogSlugFromPath(pathname);
      if (slug && DEVLOG_POST_TITLES[slug]) {
        return DEVLOG_POST_TITLES[slug];
      }
      return DEVLOG_HUB_TITLES[effectiveLocale] ?? DEVLOG_HUB_TITLES.es;
    }
    case 'trustPage': {
      const trust = resolveTrustPageFromPath(pathname);
      if (trust) {
        return (
          TRUST_PAGE_TITLES[trust.kind][trust.locale] ??
          TRUST_PAGE_TITLES[trust.kind].es ??
          LANDING_TITLES[trust.locale]
        );
      }
      return TRUST_PAGE_TITLES.about[effectiveLocale] ?? TRUST_PAGE_TITLES.about.es!;
    }
    case 'legal': {
      const docTitles = LEGAL_DOC_TITLES[effectiveLocale] ?? LEGAL_DOC_TITLES.es;
      return docTitles[legalDoc] ?? docTitles.privacy;
    }
    case 'deleteAccount':
      return DELETE_ACCOUNT_TITLES[effectiveLocale] ?? DELETE_ACCOUNT_TITLES.es;
    case 'play': {
      const roomId = resolveRoomIdFromPath(pathname);
      if (roomId) {
        return `Sala #${roomId} — LegacyX-GO`;
      }
      return PLAY_TITLES[effectiveLocale] ?? PLAY_TITLES.es;
    }
    case 'replay':
      return 'Repetición de partida — LegacyX-GO';
    case 'publicProfile': {
      const username = resolvePublicProfileUsername(pathname);
      return username
        ? `${username} — Perfil de Jugador | LegacyX-GO`
        : 'Perfil de Jugador — LegacyX-GO';
    }
    case 'publicClub': {
      const acronym = resolvePublicClubAcronym(pathname);
      return acronym ? `Club [${acronym}] — LegacyX-GO` : 'Club — LegacyX-GO';
    }
    case 'publicInvite': {
      const code = resolvePublicInviteCode(pathname);
      return code ? `Invitación a Club (${code}) — LegacyX-GO` : 'Invitación a Club — LegacyX-GO';
    }
    case 'notFound':
      return NOT_FOUND_DOCUMENT_TITLE;
  }
}
