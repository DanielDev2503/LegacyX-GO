import { isPublicEntityRoute } from './publicRouteMetadata.js';
export const CANONICAL_ORIGIN = 'https://www.legacyxgo.com';
export const DEFAULT_OG_IMAGE = `${CANONICAL_ORIGIN}/og-legacyxgo.png`;

export interface HreflangAlternate {
  hreflang: string;
  href: string;
}

export interface RoomPreviewInfo {
  id: string;
  name: string;
  stadiumId: string;
  currentPlayers: number;
  maxPlayers: number;
  roomType: 'casual' | 'ranked';
}

export interface RouteSeoMeta {
  lang: 'es' | 'en' | 'pt';
  title: string;
  description: string;
  canonical: string;
  ogLocale: string;
  ogType: string;
  ogTitle: string;
  ogDescription: string;
  ogUrl: string;
  ogImage: string;
  robots: string;
  alternates: readonly HreflangAlternate[];
  jsonLd: Record<string, unknown>;
}

const HOME_ALTERNATES: readonly HreflangAlternate[] = [
  { hreflang: 'es', href: `${CANONICAL_ORIGIN}/` },
  { hreflang: 'en', href: `${CANONICAL_ORIGIN}/en/` },
  { hreflang: 'pt', href: `${CANONICAL_ORIGIN}/pt/` },
  { hreflang: 'x-default', href: `${CANONICAL_ORIGIN}/` }
];

const HAXBALL_ALTERNATES: readonly HreflangAlternate[] = [
  { hreflang: 'es', href: `${CANONICAL_ORIGIN}/juegos-como-haxball` },
  { hreflang: 'en', href: `${CANONICAL_ORIGIN}/en/games-like-haxball` },
  { hreflang: 'pt', href: `${CANONICAL_ORIGIN}/pt/jogos-como-haxball` },
  { hreflang: 'x-default', href: `${CANONICAL_ORIGIN}/juegos-como-haxball` }
];

const FRIENDS_ALTERNATES: readonly HreflangAlternate[] = [
  { hreflang: 'es', href: `${CANONICAL_ORIGIN}/futbol-online-con-amigos` },
  { hreflang: 'en', href: `${CANONICAL_ORIGIN}/en/soccer-with-friends` },
  { hreflang: 'x-default', href: `${CANONICAL_ORIGIN}/futbol-online-con-amigos` }
];

const HOWTO_ALTERNATES: readonly HreflangAlternate[] = [
  { hreflang: 'es', href: `${CANONICAL_ORIGIN}/como-jugar` },
  { hreflang: 'en', href: `${CANONICAL_ORIGIN}/en/how-to-play` },
  { hreflang: 'x-default', href: `${CANONICAL_ORIGIN}/como-jugar` }
];

const MAGNUS_ALTERNATES: readonly HreflangAlternate[] = [
  { hreflang: 'es', href: `${CANONICAL_ORIGIN}/guias/efecto-magnus` },
  { hreflang: 'en', href: `${CANONICAL_ORIGIN}/en/guides/magnus-effect` },
  { hreflang: 'x-default', href: `${CANONICAL_ORIGIN}/guias/efecto-magnus` }
];

const TACTICS_ALTERNATES: readonly HreflangAlternate[] = [
  { hreflang: 'es', href: `${CANONICAL_ORIGIN}/guias/estrategia-y-posiciones` },
  { hreflang: 'en', href: `${CANONICAL_ORIGIN}/en/guides/tactics-and-positions` },
  { hreflang: 'x-default', href: `${CANONICAL_ORIGIN}/guias/estrategia-y-posiciones` }
];

const ABOUT_ALTERNATES: readonly HreflangAlternate[] = [
  { hreflang: 'es', href: `${CANONICAL_ORIGIN}/acerca-de` },
  { hreflang: 'en', href: `${CANONICAL_ORIGIN}/en/about` },
  { hreflang: 'x-default', href: `${CANONICAL_ORIGIN}/acerca-de` }
];

const CONTACT_ALTERNATES: readonly HreflangAlternate[] = [
  { hreflang: 'es', href: `${CANONICAL_ORIGIN}/contacto` },
  { hreflang: 'en', href: `${CANONICAL_ORIGIN}/en/contact` },
  { hreflang: 'x-default', href: `${CANONICAL_ORIGIN}/contacto` }
];

const DEVLOG_ARTICLES: Record<
  string,
  { title: string; description: string; datePublished: string; category: string }
> = {
  'motor-fisico-60hz-ccd': {
    title: 'Cómo construimos un motor físico determinista a 60 Hz con CCD en TypeScript',
    description:
      'Desglose técnico de la simulación de paso fijo, substepping continuo para disparos de alta velocidad y efecto Magnus sin dependencias externas.',
    datePublished: '2026-12-12',
    category: 'Ingeniería'
  },
  'netcode-webrtc-p2p-baja-latencia': {
    title:
      'Netcode WebRTC P2P en LegacyX-GO: baja latencia, cuantización binaria y autoridad del host',
    description:
      'Cómo serializamos estados en ArrayBuffer, evitamos el bloqueo Head-of-Line con DataChannels no ordenados y mantenemos partidas justas entre PC y móvil.',
    datePublished: '2026-12-18',
    category: 'Redes'
  },
  'actualizacion-v1-1-movil-replays-rendimiento': {
    title: 'Actualización v1.1: controles táctiles, exportación 9:16, bots 24/7 y PageSpeed 100',
    description:
      'Resumen completo de la actualización v1.1 de LegacyX-GO: code splitting extremo, compresión Brotli, vídeo intro ligero y app Android nativa.',
    datePublished: '2026-12-24',
    category: 'Actualizaciones'
  }
};

interface FaqItem {
  q: string;
  a: string;
}

const LANDING_FAQS: Record<'es' | 'en' | 'pt', readonly FaqItem[]> = {
  es: [
    {
      q: '¿LegacyX-GO es gratis y funciona sin descargar?',
      a: 'Sí. Es 100% gratuito y se juega directamente desde el navegador en PC o móvil. También cuenta con versión Android instalable.'
    },
    {
      q: '¿Necesito crear cuenta para jugar?',
      a: 'No. Puedes entrar como invitado en 1 clic con un apodo editable. Crear cuenta con Google o correo es opcional para guardar ELO, cosméticos y replays.'
    },
    {
      q: '¿Qué diferencia a LegacyX-GO de HaxBall?',
      a: 'Añade controles táctiles nativos para móvil, física determinista a 60 Hz con efecto Magnus, turbo y dash con estamina, exportación de replays 16:9 y 9:16, bots inteligentes y ranking ELO.'
    },
    {
      q: '¿Puedo jugar en celular con amigos de PC?',
      a: 'Sí, las salas P2P WebRTC son multiplataforma entre navegador de escritorio, móvil y Android.'
    }
  ],
  en: [
    {
      q: 'Is LegacyX-GO free and browser-based?',
      a: 'Yes. Play 100% free in any modern browser on PC or mobile with no downloads, plus an installable Android app.'
    },
    {
      q: 'Do I need an account to play?',
      a: 'No. Jump in as a guest in 1 click with a custom nickname. Signing in with Google or email is optional for ELO, cosmetics, and cloud replays.'
    },
    {
      q: 'How is LegacyX-GO different from HaxBall?',
      a: 'It adds native mobile touch controls, 60 Hz deterministic physics with Magnus curve, stamina-based turbo and dash, 16:9 & 9:16 replay export, bots, and ELO ranked ladders.'
    },
    {
      q: 'Can mobile players join PC friends?',
      a: 'Yes. WebRTC P2P rooms are cross-platform across desktop browsers, mobile web, and Android.'
    }
  ],
  pt: [
    {
      q: 'LegacyX-GO é grátis e roda sem baixar?',
      a: 'Sim! É 100% gratuito direto no navegador no PC ou celular, além de contar com app Android.'
    },
    {
      q: 'Preciso criar conta para jogar?',
      a: 'Não. Entre como convidado em 1 clique. O login com Google ou e-mail é opcional para salvar ELO, cosméticos e replays.'
    },
    {
      q: 'Qual a diferença entre LegacyX-GO e HaxBall?',
      a: 'Controles táteis nativos no celular, física 60 Hz com efeito Magnus, turbo e dash com stamina, exportação de replays 16:9 e 9:16, bots e ranking ELO.'
    },
    {
      q: 'Quem joga no celular pode jogar com amigos no PC?',
      a: 'Sim, as salas P2P WebRTC são multiplataforma entre PC, mobile web e Android.'
    }
  ]
};

const OFFICIAL_SAME_AS: readonly string[] = [
  'https://discord.gg/VBg4fqdY4N',
  'https://www.youtube.com/@LegacyX-GO',
  'https://www.instagram.com/legacyxgo/',
  'https://www.tiktok.com/@legacyxgo'
];

function baseVideoGameJsonLd(
  url: string,
  description: string,
  inLanguage: string[]
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': ['VideoGame', 'WebApplication'],
    name: 'LegacyX-GO',
    url,
    image: DEFAULT_OG_IMAGE,
    description,
    genre: 'Sports / Arcade Soccer',
    applicationCategory: 'Game',
    operatingSystem: 'Web, Android',
    playMode: 'MultiPlayer',
    inLanguage,
    sameAs: OFFICIAL_SAME_AS,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD'
    }
  };
}

function buildLandingJsonLd(
  url: string,
  description: string,
  inLanguage: string[],
  faqItems: readonly FaqItem[]
): Record<string, unknown> {
  const videoGame = {
    '@type': ['VideoGame', 'WebApplication'],
    name: 'LegacyX-GO',
    url,
    image: DEFAULT_OG_IMAGE,
    description,
    genre: 'Sports / Arcade Soccer',
    applicationCategory: 'Game',
    operatingSystem: 'Web, Android',
    playMode: 'MultiPlayer',
    inLanguage,
    sameAs: OFFICIAL_SAME_AS,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD'
    }
  };
  const faqPage = {
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a
      }
    }))
  };
  return {
    '@context': 'https://schema.org',
    '@graph': [videoGame, faqPage]
  };
}

function buildArticleJsonLd(
  url: string,
  headline: string,
  description: string,
  inLanguage: string,
  dateModified: string,
  faqItems?: readonly FaqItem[]
): Record<string, unknown> {
  const publisher = {
    '@type': 'Organization',
    name: 'LegacyX-GO',
    url: `${CANONICAL_ORIGIN}/`,
    logo: {
      '@type': 'ImageObject',
      url: `${CANONICAL_ORIGIN}/icons/icon-512.png`
    }
  };
  const article = {
    '@type': 'Article',
    headline,
    description,
    image: DEFAULT_OG_IMAGE,
    inLanguage,
    datePublished: '2026-12-01',
    dateModified,
    author: { '@type': 'Organization', name: 'Equipo LegacyX-GO' },
    publisher,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url }
  };
  if (!faqItems || !faqItems.length) {
    return { '@context': 'https://schema.org', ...article };
  }
  return {
    '@context': 'https://schema.org',
    '@graph': [
      article,
      {
        '@type': 'FAQPage',
        mainEntity: faqItems.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a }
        }))
      }
    ]
  };
}

function buildBlogPostingJsonLd(
  url: string,
  headline: string,
  description: string,
  datePublished: string
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline,
    description,
    image: DEFAULT_OG_IMAGE,
    inLanguage: 'es',
    datePublished,
    dateModified: datePublished,
    author: { '@type': 'Organization', name: 'Equipo LegacyX-GO' },
    publisher: {
      '@type': 'Organization',
      name: 'LegacyX-GO',
      url: `${CANONICAL_ORIGIN}/`,
      logo: {
        '@type': 'ImageObject',
        url: `${CANONICAL_ORIGIN}/icons/icon-512.png`
      }
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url }
  };
}

const LEGAL_ROUTE_META: Record<string, { title: string; description: string }> = {
  '/legal': {
    title: 'Centro Legal y Documentación — LegacyX-GO',
    description:
      'Consulta la documentación oficial de LegacyX-GO: Política de Privacidad, Condiciones del Servicio, Política de Cookies, Aviso Legal y Derechos de Usuario.'
  },
  '/legal/privacy': {
    title: 'Política de Privacidad — LegacyX-GO',
    description:
      'Política de Privacidad de LegacyX-GO: modo invitado, uso mínimo de datos con Google OAuth, publicidad Google AdSense/AdMob, seguridad y eliminación de cuenta.'
  },
  '/legal/terms': {
    title: 'Condiciones del Servicio — LegacyX-GO',
    description:
      'Términos y condiciones de uso de LegacyX-GO: reglas de juego limpio, salas P2P WebRTC, conducta comunitaria, cosméticos y propiedad intelectual.'
  },
  '/legal/cookies': {
    title: 'Política de Cookies — LegacyX-GO',
    description:
      'Información sobre cookies técnicas, almacenamiento local de idioma/ajustes y cookies publicitarias de Google AdSense en LegacyX-GO, además de cómo gestionarlas.'
  },
  '/legal/legal': {
    title: 'Aviso Legal y Titularidad — LegacyX-GO',
    description:
      'Aviso legal oficial de LegacyX-GO (https://www.legacyxgo.com): titularidad, propiedad intelectual, limitación de responsabilidad y canal oficial de notificaciones.'
  },
  '/legal/rights': {
    title: 'Derechos de Usuario (ARCO y GDPR) — LegacyX-GO',
    description:
      'Ejerce tus derechos de acceso, rectificación, portabilidad y supresión total de datos personales en LegacyX-GO conforme a GDPR y normativas de tiendas móviles.'
  }
};

function buildWebPageJsonLd(
  type: 'WebPage' | 'AboutPage' | 'ContactPage',
  url: string,
  name: string,
  description: string,
  inLanguage: string
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': type,
    name,
    url,
    description,
    inLanguage,
    isPartOf: {
      '@type': 'WebSite',
      name: 'LegacyX-GO',
      url: `${CANONICAL_ORIGIN}/`
    }
  };
}

export function normalizePathname(pathname: string): string {
  const clean = (pathname || '/').replace(/\/+$/, '');
  return clean || '/';
}

export function isKnownServerRoute(pathname: string): boolean {
  const clean = normalizePathname(pathname);
  if (clean === '/' || clean === '/index.html' || clean === '/play') return true;
  if (/^\/room\/[A-Za-z0-9_-]+$/.test(clean) || isPublicEntityRoute(clean)) return true;

  const lower = clean.toLowerCase();
  if (
    lower === '/en' ||
    lower === '/pt' ||
    lower === '/juegos-como-haxball' ||
    lower === '/futbol-online-con-amigos' ||
    lower === '/como-jugar' ||
    lower === '/guias/efecto-magnus' ||
    lower === '/guias/estrategia-y-posiciones' ||
    lower === '/en/games-like-haxball' ||
    lower === '/en/soccer-with-friends' ||
    lower === '/en/how-to-play' ||
    lower === '/en/guides/magnus-effect' ||
    lower === '/en/guides/tactics-and-positions' ||
    lower === '/pt/jogos-como-haxball' ||
    lower === '/novedades' ||
    lower === '/acerca-de' ||
    lower === '/en/about' ||
    lower === '/contacto' ||
    lower === '/en/contact' ||
    lower === '/delete-account' ||
    lower === '/eliminar-cuenta' ||
    lower === '/legal' ||
    /^\/legal\/(privacy|terms|legal|cookies|rights)$/.test(lower)
  ) {
    return true;
  }

  if (lower.startsWith('/novedades/')) {
    return Boolean(DEVLOG_ARTICLES[lower.slice('/novedades/'.length)]);
  }

  return false;
}

function escapeHtmlAttr(val: string): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(val: string): string {
  return String(val).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function resolveRouteSeoMeta(
  pathname: string,
  roomLookup?: (roomId: string) => RoomPreviewInfo | undefined
): RouteSeoMeta {
  const clean = normalizePathname(pathname);
  const lower = clean.toLowerCase();

  // Dynamic room invite Open Graph
  const roomMatch = clean.match(/^\/room\/([A-Za-z0-9_-]+)$/);
  if (roomMatch && roomMatch[1]) {
    const rawId = roomMatch[1];
    const room = roomLookup?.(rawId) ?? roomLookup?.(rawId.toUpperCase());
    const url = `${CANONICAL_ORIGIN}/room/${encodeURIComponent(rawId)}`;
    if (room) {
      const modeLabel = room.roomType === 'ranked' ? 'Ranked' : 'Casual';
      const title = `Únete a "${room.name}" — LegacyX-GO`;
      const description = `Sala ${modeLabel} en ${room.stadiumId} · ${room.currentPlayers}/${room.maxPlayers} jugadores. Únete a esta partida en 1 clic sin descargar.`;
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'noindex, follow',
        alternates: [],
        jsonLd: baseVideoGameJsonLd(url, description, ['es', 'en', 'pt'])
      };
    }
    const title = `Sala #${rawId} — LegacyX-GO`;
    const description =
      'Únete a esta partida de fútbol 2D en 1 clic sin descargar desde PC o móvil.';
    return {
      lang: 'es',
      title,
      description,
      canonical: url,
      ogLocale: 'es_ES',
      ogType: 'website',
      ogTitle: title,
      ogDescription: description,
      ogUrl: url,
      ogImage: DEFAULT_OG_IMAGE,
      robots: 'noindex, follow',
      alternates: [],
      jsonLd: baseVideoGameJsonLd(url, description, ['es', 'en', 'pt'])
    };
  }

  switch (lower) {
    case '/en': {
      const url = `${CANONICAL_ORIGIN}/en/`;
      const title = 'LegacyX-GO — Free 2D Multiplayer Online Soccer Game (PC & Mobile)';
      const description =
        'Play LegacyX-GO free online with no download: real-time 2D multiplayer soccer with 60 Hz physics, Magnus curve, P2P rooms, ELO ranked, and touch controls.';
      return {
        lang: 'en',
        title,
        description,
        canonical: url,
        ogLocale: 'en_US',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: HOME_ALTERNATES,
        jsonLd: buildLandingJsonLd(url, description, ['en', 'es', 'pt'], LANDING_FAQS.en)
      };
    }
    case '/pt': {
      const url = `${CANONICAL_ORIGIN}/pt/`;
      const title = 'LegacyX-GO — Jogo de Futebol 2D Multiplayer Online Grátis (PC e Celular)';
      const description =
        'Jogue LegacyX-GO grátis online sem baixar: futebol 2D multiplayer em tempo real com física 60 Hz, efeito Magnus, salas P2P, ranking ELO e controles táteis.';
      return {
        lang: 'pt',
        title,
        description,
        canonical: url,
        ogLocale: 'pt_BR',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: HOME_ALTERNATES,
        jsonLd: buildLandingJsonLd(url, description, ['pt', 'es', 'en'], LANDING_FAQS.pt)
      };
    }
    case '/juegos-como-haxball': {
      const url = `${CANONICAL_ORIGIN}/juegos-como-haxball`;
      const title = 'Juegos como HaxBall Gratis en PC y Móvil (2026) — LegacyX-GO';
      const description =
        'Descubre la mejor alternativa moderna a HaxBall: LegacyX-GO ofrece controles táctiles nativos en móvil, física 60 Hz, efecto Magnus, turbo/dash, replays en la nube y ranking ELO.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: HAXBALL_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'es', '2026-12-24', [
          {
            q: '¿Cuál es la mejor alternativa a HaxBall para jugar en móvil?',
            a: 'LegacyX-GO incluye controles táctiles nativos horizontales, joystick responsivo y app Android sin perder compatibilidad con salas de PC.'
          },
          {
            q: '¿Necesito descargar algo para jugar?',
            a: 'No. Se ejecuta directamente en el navegador gratis y en 1 clic como invitado.'
          }
        ])
      };
    }
    case '/en/games-like-haxball': {
      const url = `${CANONICAL_ORIGIN}/en/games-like-haxball`;
      const title = 'Best Games Like HaxBall Free on PC & Mobile — LegacyX-GO';
      const description =
        'Looking for a modern HaxBall alternative? LegacyX-GO adds native mobile touch controls, 60 Hz deterministic physics, Magnus curve, turbo/dash, cloud replays, and ELO ranked.';
      return {
        lang: 'en',
        title,
        description,
        canonical: url,
        ogLocale: 'en_US',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: HAXBALL_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'en', '2026-12-24')
      };
    }
    case '/pt/jogos-como-haxball': {
      const url = `${CANONICAL_ORIGIN}/pt/jogos-como-haxball`;
      const title = 'Jogos Parecidos com HaxBall Grátis (PC e Celular) — LegacyX-GO';
      const description =
        'Conheça a melhor alternativa ao HaxBall: LegacyX-GO traz controles táteis no celular, física 60 Hz, efeito Magnus, turbo/dash, replays na nuvem e ranking ELO.';
      return {
        lang: 'pt',
        title,
        description,
        canonical: url,
        ogLocale: 'pt_BR',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: HAXBALL_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'pt', '2026-12-24')
      };
    }
    case '/futbol-online-con-amigos': {
      const url = `${CANONICAL_ORIGIN}/futbol-online-con-amigos`;
      const title = 'Cómo Jugar Fútbol Online con Amigos Gratis y Sin Descargar — LegacyX-GO';
      const description =
        'Crea una sala privada en 3 pasos, comparte el enlace por WhatsApp o Discord y juega fútbol 2D con tus amigos desde PC o móvil sin registros obligatorios.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: FRIENDS_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'es', '2026-12-24', [
          {
            q: '¿Cuántos amigos pueden entrar a una sala privada?',
            a: 'Puedes configurar partidos desde 1v1 hasta 11v11 con contraseña opcional.'
          }
        ])
      };
    }
    case '/en/soccer-with-friends': {
      const url = `${CANONICAL_ORIGIN}/en/soccer-with-friends`;
      const title = 'Play Soccer Online With Friends Free (No Download) — LegacyX-GO';
      const description =
        'Create a private room in 3 simple steps, share the invite link on Discord or WhatsApp, and play 2D soccer with friends on PC or mobile instantly.';
      return {
        lang: 'en',
        title,
        description,
        canonical: url,
        ogLocale: 'en_US',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: FRIENDS_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'en', '2026-12-24')
      };
    }
    case '/como-jugar': {
      const url = `${CANONICAL_ORIGIN}/como-jugar`;
      const title = 'Cómo Jugar LegacyX-GO: Controles, Efecto Magnus, Turbo y Dash';
      const description =
        'Guía completa de controles para teclado, ratón 360°, mando Gamepad y pantalla táctil. Aprende a curvar tiros con efecto Magnus y dominar tu estamina.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: HOWTO_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'es', '2026-12-24', [
          {
            q: '¿Qué controles soporta LegacyX-GO?',
            a: 'Teclado (WASD o flechas), ratón 360° opcional, mandos Gamepad y controles táctiles nativos en móvil.'
          }
        ])
      };
    }
    case '/en/how-to-play': {
      const url = `${CANONICAL_ORIGIN}/en/how-to-play`;
      const title = 'How to Play LegacyX-GO: Controls, Magnus Curve, Turbo & Dash';
      const description =
        'Complete guide to keyboard, 360° mouse aim, gamepad, and mobile touch controls. Master Magnus curve shots, stamina timing, and dash tackles.';
      return {
        lang: 'en',
        title,
        description,
        canonical: url,
        ogLocale: 'en_US',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: HOWTO_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'en', '2026-12-24')
      };
    }
    case '/guias/efecto-magnus': {
      const url = `${CANONICAL_ORIGIN}/guias/efecto-magnus`;
      const title = 'Guía del Efecto Magnus en LegacyX-GO: Física de Giro y Tiros Curvos';
      const description =
        'Aprende cómo funciona la física real de efecto Magnus en LegacyX-GO, cómo curvar disparos al ángulo y superar al portero rival.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: MAGNUS_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'es', '2026-12-24', [
          {
            q: '¿El efecto Magnus depende del ping?',
            a: 'No. La curva se calcula dentro del motor determinista a 60 Hz con el mismo resultado para todos los jugadores.'
          }
        ])
      };
    }
    case '/en/guides/magnus-effect': {
      const url = `${CANONICAL_ORIGIN}/en/guides/magnus-effect`;
      const title = 'Magnus Effect Guide in LegacyX-GO: Spin Physics & Curve Shots';
      const description =
        'Master real Magnus curve physics in LegacyX-GO. Learn spin angles, lateral bend trajectories, and how to beat keepers in 1v1 and 3v3.';
      return {
        lang: 'en',
        title,
        description,
        canonical: url,
        ogLocale: 'en_US',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: MAGNUS_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'en', '2026-12-24')
      };
    }
    case '/guias/estrategia-y-posiciones': {
      const url = `${CANONICAL_ORIGIN}/guias/estrategia-y-posiciones`;
      const title = 'Estrategia y Posiciones 3v3 en LegacyX-GO: Rotaciones y Cobertura';
      const description =
        'Domina las posiciones de cierre, pivote y delantero en 3v3. Consejos de estamina, presión coordinada y salidas limpias desde portería.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: TACTICS_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'es', '2026-12-24', [
          {
            q: '¿Cuál es la mejor formación para empezar en 3v3?',
            a: 'Una estructura escalonada de Cierre/Portero, Pivote y Delantero permite cubrir contragolpes sin quedarse sin estamina.'
          }
        ])
      };
    }
    case '/en/guides/tactics-and-positions': {
      const url = `${CANONICAL_ORIGIN}/en/guides/tactics-and-positions`;
      const title = '3v3 Tactics & Positions in LegacyX-GO: Rotations & Coverage';
      const description =
        'Learn anchor, pivot, and striker roles in 3v3 matches. Improve spacing, stamina management, and defensive transitions.';
      return {
        lang: 'en',
        title,
        description,
        canonical: url,
        ogLocale: 'en_US',
        ogType: 'article',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: TACTICS_ALTERNATES,
        jsonLd: buildArticleJsonLd(url, title, description, 'en', '2026-12-24')
      };
    }
    case '/novedades': {
      const url = `${CANONICAL_ORIGIN}/novedades`;
      const title = 'Novedades y Devlog de Ingeniería — LegacyX-GO';
      const description =
        'Diario de desarrollo y notas de versión de LegacyX-GO: motor físico determinista a 60 Hz, netcode WebRTC P2P y mejoras móviles.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: [],
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Blog',
          name: title,
          description,
          url,
          inLanguage: 'es',
          blogPost: Object.entries(DEVLOG_ARTICLES).map(([slug, post]) => ({
            '@type': 'BlogPosting',
            headline: post.title,
            description: post.description,
            datePublished: post.datePublished,
            url: `${CANONICAL_ORIGIN}/novedades/${slug}`
          }))
        }
      };
    }
    case '/acerca-de': {
      const url = `${CANONICAL_ORIGIN}/acerca-de`;
      const title = 'Acerca de LegacyX-GO — Proyecto, Tecnología y Equipo';
      const description =
        'Conoce la historia, arquitectura técnica y filosofía de juego limpio detrás de LegacyX-GO, fútbol 2D competitivo para navegador y móvil.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: ABOUT_ALTERNATES,
        jsonLd: buildWebPageJsonLd('AboutPage', url, title, description, 'es')
      };
    }
    case '/en/about': {
      const url = `${CANONICAL_ORIGIN}/en/about`;
      const title = 'About LegacyX-GO — Project, Technology & Team';
      const description =
        'Discover the engineering philosophy, 60 Hz physics architecture, and fair-play mission behind LegacyX-GO.';
      return {
        lang: 'en',
        title,
        description,
        canonical: url,
        ogLocale: 'en_US',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: ABOUT_ALTERNATES,
        jsonLd: buildWebPageJsonLd('AboutPage', url, title, description, 'en')
      };
    }
    case '/contacto': {
      const url = `${CANONICAL_ORIGIN}/contacto`;
      const title = 'Contacto y Soporte — LegacyX-GO';
      const description =
        'Contacta al equipo de LegacyX-GO por soporte técnico, reportes de errores, privacidad o comunidad oficial en Discord.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: CONTACT_ALTERNATES,
        jsonLd: buildWebPageJsonLd('ContactPage', url, title, description, 'es')
      };
    }
    case '/en/contact': {
      const url = `${CANONICAL_ORIGIN}/en/contact`;
      const title = 'Contact & Support — LegacyX-GO';
      const description =
        'Reach the LegacyX-GO team for technical support, bug reports, privacy inquiries, or community tournaments on Discord.';
      return {
        lang: 'en',
        title,
        description,
        canonical: url,
        ogLocale: 'en_US',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: CONTACT_ALTERNATES,
        jsonLd: buildWebPageJsonLd('ContactPage', url, title, description, 'en')
      };
    }
    case '/play': {
      const url = `${CANONICAL_ORIGIN}/play`;
      const title = 'Jugar LegacyX-GO — Lobby Multijugador 2D Online';
      const description =
        'Entra al lobby de LegacyX-GO, únete a salas P2P en vivo o juega 3v3 vs bots al instante como invitado o con tu cuenta.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'noindex, follow',
        alternates: [],
        jsonLd: baseVideoGameJsonLd(url, description, ['es', 'en', 'pt'])
      };
    }
    case '/delete-account':
    case '/eliminar-cuenta': {
      const url = `${CANONICAL_ORIGIN}/delete-account`;
      const title = 'Eliminar Cuenta — LegacyX-GO';
      const description =
        'Elimina permanentemente tu cuenta de LegacyX-GO y todos los datos asociados en cumplimiento de GDPR y tiendas móviles.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        alternates: [],
        jsonLd: buildWebPageJsonLd('WebPage', url, title, description, 'es')
      };
    }
    default: {
      if (lower.startsWith('/novedades/')) {
        const slug = lower.slice('/novedades/'.length);
        const post = DEVLOG_ARTICLES[slug];
        if (post) {
          const url = `${CANONICAL_ORIGIN}/novedades/${slug}`;
          const title = `${post.title} — LegacyX-GO Devlog`;
          return {
            lang: 'es',
            title,
            description: post.description,
            canonical: url,
            ogLocale: 'es_ES',
            ogType: 'article',
            ogTitle: title,
            ogDescription: post.description,
            ogUrl: url,
            ogImage: DEFAULT_OG_IMAGE,
            robots: 'index, follow',
            alternates: [],
            jsonLd: buildBlogPostingJsonLd(url, post.title, post.description, post.datePublished)
          };
        }
      }
      if (lower === '/legal' || lower.startsWith('/legal/')) {
        const meta = LEGAL_ROUTE_META[lower] ?? LEGAL_ROUTE_META['/legal'];
        const url = `${CANONICAL_ORIGIN}${lower}`;
        return {
          lang: 'es',
          title: meta.title,
          description: meta.description,
          canonical: url,
          ogLocale: 'es_ES',
          ogType: 'website',
          ogTitle: meta.title,
          ogDescription: meta.description,
          ogUrl: url,
          ogImage: DEFAULT_OG_IMAGE,
          robots: 'index, follow',
          alternates: [],
          jsonLd: buildWebPageJsonLd('WebPage', url, meta.title, meta.description, 'es')
        };
      }
      const url = `${CANONICAL_ORIGIN}/`;
      const title = 'LegacyX-GO — Juego de Fútbol 2D Multijugador Online Gratis (PC y Móvil)';
      const description =
        'Juega LegacyX-GO gratis online sin descargar: fútbol 2D multijugador en tiempo real con física a 60 Hz, efecto Magnus, salas P2P, ranking ELO y controles para PC y móvil.';
      return {
        lang: 'es',
        title,
        description,
        canonical: url,
        ogLocale: 'es_ES',
        ogType: 'website',
        ogTitle: title,
        ogDescription: description,
        ogUrl: url,
        ogImage: DEFAULT_OG_IMAGE,
        robots: isKnownServerRoute(clean) ? 'index, follow' : 'noindex, nofollow',
        alternates: HOME_ALTERNATES,
        jsonLd: buildLandingJsonLd(url, description, ['es', 'en', 'pt'], LANDING_FAQS.es)
      };
    }
  }
}

export function injectRouteMetadata(html: string, meta: RouteSeoMeta): string {
  const safeTitle = escapeHtmlText(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeCanon = escapeHtmlAttr(meta.canonical);
  const safeOgTitle = escapeHtmlAttr(meta.ogTitle);
  const safeOgDesc = escapeHtmlAttr(meta.ogDescription);
  const safeOgUrl = escapeHtmlAttr(meta.ogUrl);
  const safeOgImg = escapeHtmlAttr(meta.ogImage);
  const safeRobots = escapeHtmlAttr(meta.robots);
  const safeLocale = escapeHtmlAttr(meta.ogLocale);
  const safeType = escapeHtmlAttr(meta.ogType);
  const safeJsonLd = JSON.stringify(meta.jsonLd).replace(/</g, '\\u003c');

  const hreflangBlock = meta.alternates.length
    ? `<!-- hreflang-start -->\n${meta.alternates
        .map(
          (a) =>
            `    <link rel="alternate" hreflang="${escapeHtmlAttr(a.hreflang)}" href="${escapeHtmlAttr(a.href)}" />`
        )
        .join('\n')}\n    <!-- hreflang-end -->`
    : '<!-- hreflang-start --><!-- hreflang-end -->';

  let out = html;
  out = out.replace(/<html\s+lang="[^"]*"/i, `<html lang="${meta.lang}"`);
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = out.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  out = out.replace(
    /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="robots" content="${safeRobots}" />`
  );
  out = out.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${safeCanon}" />`
  );
  out = out.replace(/<!--\s*hreflang-start\s*-->[\s\S]*?<!--\s*hreflang-end\s*-->/i, hreflangBlock);
  out = out.replace(
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:type" content="${safeType}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeOgTitle}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeOgDesc}" />`
  );
  out = out.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${safeOgUrl}" />`
  );
  out = out.replace(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${safeOgImg}" />`
  );
  out = out.replace(
    /<meta\s+property="og:locale"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:locale" content="${safeLocale}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${safeOgTitle}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${safeOgDesc}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${safeOgImg}" />`
  );
  out = out.replace(
    /<script\s+type="application\/ld\+json"\s+id="ld-json-primary">[\s\S]*?<\/script>/i,
    `<script type="application/ld+json" id="ld-json-primary">${safeJsonLd}</script>`
  );

  return out;
}

export function injectRouteBody(html: string, ssrBody: string | undefined): string {
  if (!ssrBody) return html;
  return html.replace(
    /<!--\s*ssr-body-start\s*-->[\s\S]*?<!--\s*ssr-body-end\s*-->/i,
    () => `<!-- ssr-body-start -->\n      ${ssrBody}\n      <!-- ssr-body-end -->`
  );
}
