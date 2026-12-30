import { parseAcceptLanguageHeader, type SupportedLocaleCode } from '@legacyx/core';

export interface LocalizedMetaCopy {
  title: string;
  description: string;
}

export interface HreflangAlt {
  hreflang: string;
  href: string;
}

const ORIGIN = 'https://www.legacyxgo.com';

export function ogLocaleFor(lang: SupportedLocaleCode): string {
  if (lang === 'en') return 'en_US';
  if (lang === 'pt') return 'pt_BR';
  return 'es_ES';
}

export function buildTriLocaleAlternates(
  esPath: string,
  enPath: string,
  ptPath: string
): readonly HreflangAlt[] {
  return [
    { hreflang: 'es', href: `${ORIGIN}${esPath}` },
    { hreflang: 'en', href: `${ORIGIN}${enPath}` },
    { hreflang: 'pt', href: `${ORIGIN}${ptPath}` },
    { hreflang: 'x-default', href: `${ORIGIN}${esPath}` }
  ];
}

const PLAY_ROUTE_COPY: Record<SupportedLocaleCode, LocalizedMetaCopy> = {
  es: {
    title: 'Jugar LegacyX-GO — Lobby Multijugador 2D Online',
    description:
      'Entra al lobby de LegacyX-GO, únete a salas P2P en vivo o juega 3v3 vs bots al instante como invitado o con tu cuenta.'
  },
  en: {
    title: 'Play LegacyX-GO — 2D Online Multiplayer Soccer Lobby',
    description:
      'Enter the LegacyX-GO lobby, join live P2P rooms, or play 3v3 vs bots instantly as a guest or with your account.'
  },
  pt: {
    title: 'Jogar LegacyX-GO — Lobby Multiplayer 2D Online',
    description:
      'Entre no lobby do LegacyX-GO, participe de salas P2P ao vivo ou jogue 3v3 vs bots na hora como convidado ou com sua conta.'
  }
};

const DELETE_ACCOUNT_COPY: Record<SupportedLocaleCode, LocalizedMetaCopy> = {
  es: {
    title: 'Eliminar Cuenta — LegacyX-GO',
    description:
      'Elimina permanentemente tu cuenta de LegacyX-GO y todos los datos asociados en cumplimiento de GDPR y tiendas móviles.'
  },
  en: {
    title: 'Delete Account — LegacyX-GO',
    description:
      'Permanently delete your LegacyX-GO account and all associated data in compliance with GDPR, CCPA, and app store rules.'
  },
  pt: {
    title: 'Excluir Conta — LegacyX-GO',
    description:
      'Exclua permanentemente sua conta LegacyX-GO e todos os dados associados em conformidade com a LGPD, GDPR e lojas de apps.'
  }
};

const DELETE_ACCOUNT_ALTERNATES = buildTriLocaleAlternates(
  '/delete-account',
  '/en/delete-account',
  '/pt/delete-account'
);

export const DEVLOG_HUB_COPY: Record<SupportedLocaleCode, LocalizedMetaCopy> = {
  es: {
    title: 'Novedades y Devlog de Ingeniería — LegacyX-GO',
    description:
      'Diario de desarrollo y notas de versión de LegacyX-GO: motor físico determinista a 60 Hz, netcode WebRTC P2P y mejoras móviles.'
  },
  en: {
    title: 'Engineering Devlog & Release Notes — LegacyX-GO',
    description:
      'LegacyX-GO engineering devlog and patch notes: deterministic 60 Hz physics engine, WebRTC P2P netcode, and mobile updates.'
  },
  pt: {
    title: 'Novidades e Devlog de Engenharia — LegacyX-GO',
    description:
      'Diário de desenvolvimento e notas de atualização do LegacyX-GO: motor físico 60 Hz, netcode WebRTC P2P e melhorias mobile.'
  }
};

export const DEVLOG_HUB_ALTERNATES = buildTriLocaleAlternates(
  '/novedades',
  '/en/devlog',
  '/pt/devlog'
);

export const LEGAL_META_BY_LOCALE: Record<
  SupportedLocaleCode,
  Record<string, LocalizedMetaCopy>
> = {
  es: {
    '/legal': {
      title: 'Centro Legal y Documentación — LegacyX-GO',
      description:
        'Consulta la documentación oficial de LegacyX-GO: Política de Privacidad, Condiciones del Servicio, Cookies, Aviso Legal y Derechos de Usuario.'
    },
    '/legal/privacy': {
      title: 'Política de Privacidad — LegacyX-GO',
      description:
        'Política de Privacidad de LegacyX-GO: modo invitado, uso mínimo de datos con Google OAuth, publicidad, seguridad y eliminación de cuenta.'
    },
    '/legal/terms': {
      title: 'Condiciones del Servicio — LegacyX-GO',
      description:
        'Términos y condiciones de uso de LegacyX-GO: reglas de juego limpio, salas P2P WebRTC, conducta comunitaria y propiedad intelectual.'
    },
    '/legal/cookies': {
      title: 'Política de Cookies — LegacyX-GO',
      description:
        'Información sobre cookies técnicas, almacenamiento local de idioma/ajustes y cookies publicitarias en LegacyX-GO.'
    },
    '/legal/legal': {
      title: 'Aviso Legal y Titularidad — LegacyX-GO',
      description:
        'Aviso legal oficial de LegacyX-GO: titularidad, propiedad intelectual, limitación de responsabilidad y canal oficial de contacto.'
    },
    '/legal/rights': {
      title: 'Derechos de Usuario (ARCO y GDPR) — LegacyX-GO',
      description:
        'Ejerce tus derechos de acceso, rectificación, portabilidad y supresión total de datos personales en LegacyX-GO.'
    }
  },
  en: {
    '/legal': {
      title: 'Legal Center & Documentation — LegacyX-GO',
      description:
        'Review official LegacyX-GO policies: Privacy Policy, Terms of Service, Cookie Policy, Legal Notice, and User Rights.'
    },
    '/legal/privacy': {
      title: 'Privacy Policy — LegacyX-GO',
      description:
        'LegacyX-GO Privacy Policy: Guest Mode, minimal Google OAuth data, ads, security, GDPR/CCPA/LGPD compliance, and account deletion.'
    },
    '/legal/terms': {
      title: 'Terms of Service — LegacyX-GO',
      description:
        'LegacyX-GO Terms of Service: fair-play rules, WebRTC P2P rooms, community conduct, cosmetics, and intellectual property.'
    },
    '/legal/cookies': {
      title: 'Cookie & Local Storage Policy — LegacyX-GO',
      description:
        'Details on technical localStorage for language and controls, analytics, and advertising cookies on LegacyX-GO.'
    },
    '/legal/legal': {
      title: 'Legal Notice & Ownership — LegacyX-GO',
      description:
        'Official Legal Notice for LegacyX-GO: operator identity, non-affiliation statement, copyright, and official contact channel.'
    },
    '/legal/rights': {
      title: 'User Rights (GDPR, CCPA & LGPD) — LegacyX-GO',
      description:
        'Exercise your rights of access, rectification, portability, and permanent account deletion on LegacyX-GO.'
    }
  },
  pt: {
    '/legal': {
      title: 'Centro Legal e Documentação — LegacyX-GO',
      description:
        'Consulte a documentação oficial do LegacyX-GO: Política de Privacidade, Termos de Serviço, Cookies, Aviso Legal e Direitos do Usuário.'
    },
    '/legal/privacy': {
      title: 'Política de Privacidade — LegacyX-GO',
      description:
        'Política de Privacidade do LegacyX-GO: Modo Convidado, Google OAuth, anúncios, conformidade com LGPD/GDPR e exclusão de conta.'
    },
    '/legal/terms': {
      title: 'Termos de Serviço — LegacyX-GO',
      description:
        'Termos de Serviço do LegacyX-GO: regras de jogo limpo, salas P2P WebRTC, conduta comunitária e propriedade intelectual.'
    },
    '/legal/cookies': {
      title: 'Política de Cookies — LegacyX-GO',
      description:
        'Informações sobre armazenamento local de idioma/ajustes, analítica e cookies publicitários no LegacyX-GO.'
    },
    '/legal/legal': {
      title: 'Aviso Legal e Titularidade — LegacyX-GO',
      description:
        'Aviso legal oficial do LegacyX-GO: titularidade, declaração de não afiliação, propriedade intelectual e contato oficial.'
    },
    '/legal/rights': {
      title: 'Direitos do Usuário (LGPD e GDPR) — LegacyX-GO',
      description:
        'Exerça seus direitos de acesso, retificação, portabilidade e exclusão permanente de dados pessoais no LegacyX-GO.'
    }
  }
};

export function getLegalAlternates(baseLegalPath: string): readonly HreflangAlt[] {
  const clean = baseLegalPath.startsWith('/legal') ? baseLegalPath : '/legal';
  return buildTriLocaleAlternates(clean, `/en${clean}`, `/pt${clean}`);
}

export function buildPlayRouteMeta(
  acceptLanguage: string | undefined,
  canonicalOrigin: string,
  defaultOgImage: string,
  buildJsonLd: (url: string, description: string, languages: string[]) => Record<string, unknown>
) {
  const lang = parseAcceptLanguageHeader(acceptLanguage);
  const copy = PLAY_ROUTE_COPY[lang];
  const url = `${canonicalOrigin}/play`;
  return {
    lang,
    title: copy.title,
    description: copy.description,
    canonical: url,
    ogLocale: ogLocaleFor(lang),
    ogType: 'website' as const,
    ogTitle: copy.title,
    ogDescription: copy.description,
    ogUrl: url,
    ogImage: defaultOgImage,
    robots: 'noindex, follow',
    alternates: [] as readonly HreflangAlt[],
    jsonLd: buildJsonLd(url, copy.description, ['es', 'en', 'pt'])
  };
}

export function buildDeleteAccountMeta(
  lowerPath: string,
  canonicalOrigin: string,
  defaultOgImage: string,
  buildWebPageJsonLd: (
    type: 'WebPage',
    url: string,
    title: string,
    description: string,
    inLanguage: string
  ) => Record<string, unknown>
) {
  const lang: SupportedLocaleCode = lowerPath.startsWith('/en/')
    ? 'en'
    : lowerPath.startsWith('/pt/')
      ? 'pt'
      : 'es';
  const copy = DELETE_ACCOUNT_COPY[lang];
  const canonicalPath = lang === 'es' ? '/delete-account' : `/${lang}/delete-account`;
  const url = `${canonicalOrigin}${canonicalPath}`;
  return {
    lang,
    title: copy.title,
    description: copy.description,
    canonical: url,
    ogLocale: ogLocaleFor(lang),
    ogType: 'website' as const,
    ogTitle: copy.title,
    ogDescription: copy.description,
    ogUrl: url,
    ogImage: defaultOgImage,
    robots: 'index, follow',
    alternates: DELETE_ACCOUNT_ALTERNATES,
    jsonLd: buildWebPageJsonLd('WebPage', url, copy.title, copy.description, lang)
  };
}
