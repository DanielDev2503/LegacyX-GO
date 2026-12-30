import type {
  PublicClubProfileDto,
  PublicInvitePreviewDto,
  PublicPlayerProfileDto
} from '@legacyx/core';
import type { RouteSeoMeta } from './routeMetadata.js';

const CANONICAL_ORIGIN = 'https://www.legacyxgo.com';
const DEFAULT_OG_IMAGE = `${CANONICAL_ORIGIN}/og-legacyxgo.png`;

export const PUBLIC_PROFILE_ROUTE_RE = /^\/u\/([A-Za-z0-9_.-]{2,32})$/;
export const PUBLIC_CLUB_ROUTE_RE = /^\/club\/([A-Za-z0-9_-]{2,12})$/i;
export const PUBLIC_INVITE_ROUTE_RE = /^\/invite\/([A-Za-z0-9_-]{4,32})$/i;

export type PublicEntityRouteMatch =
  | { kind: 'profile'; param: string }
  | { kind: 'club'; param: string }
  | { kind: 'invite'; param: string };

export function matchPublicEntityRoute(pathname: string): PublicEntityRouteMatch | null {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  const profileMatch = clean.match(PUBLIC_PROFILE_ROUTE_RE);
  if (profileMatch?.[1]) {
    return { kind: 'profile', param: profileMatch[1] };
  }
  const clubMatch = clean.match(PUBLIC_CLUB_ROUTE_RE);
  if (clubMatch?.[1]) {
    return { kind: 'club', param: clubMatch[1] };
  }
  const inviteMatch = clean.match(PUBLIC_INVITE_ROUTE_RE);
  if (inviteMatch?.[1]) {
    return { kind: 'invite', param: inviteMatch[1] };
  }
  return null;
}

export function isPublicEntityRoute(pathname: string): boolean {
  return matchPublicEntityRoute(pathname) !== null;
}

function sanitizeMetaText(value: string, maxLen: number = 180): string {
  return String(value || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function recruitmentLabel(mode: string): string {
  if (mode === 'open') return 'Reclutamiento Abierto';
  if (mode === 'approval') return 'Solicitud de Ingreso';
  return 'Solo por Invitación';
}

export function buildPublicProfileSeoMeta(
  rawUsername: string,
  profile: PublicPlayerProfileDto | null
): RouteSeoMeta {
  const safeUsername = sanitizeMetaText(profile?.username ?? rawUsername, 32);
  const url = `${CANONICAL_ORIGIN}/u/${encodeURIComponent(safeUsername)}`;

  const title = profile
    ? `${safeUsername} (${profile.elo} ELO · Nvl ${profile.level}) — Perfil LegacyX-GO`
    : `${safeUsername} — Perfil de Jugador | LegacyX-GO`;

  const clubSuffix = profile?.club ? ` · Club [${profile.club.acronym}] ${profile.club.name}` : '';
  const description = profile
    ? sanitizeMetaText(
        `Perfil oficial de ${safeUsername} en LegacyX-GO: ${profile.elo} ELO, Nivel ${profile.level}, ${profile.matchesPlayed} PJ, ${profile.wins} V, ${profile.goals} goles${clubSuffix}. Añádelo como amigo y entra a jugar gratis.`,
        220
      )
    : `Consulta el perfil de ${safeUsername} en LegacyX-GO, fútbol 2D multijugador online a 60 Hz.`;

  return {
    lang: 'es',
    title,
    description,
    canonical: url,
    ogLocale: 'es_ES',
    ogType: 'profile',
    ogTitle: title,
    ogDescription: description,
    ogUrl: url,
    ogImage: DEFAULT_OG_IMAGE,
    robots: profile ? 'index, follow' : 'noindex, follow',
    alternates: [],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      name: title,
      url,
      description,
      mainEntity: {
        '@type': 'Person',
        name: safeUsername,
        url
      }
    }
  };
}

export function buildPublicClubSeoMeta(
  rawAcronym: string,
  club: PublicClubProfileDto | null
): RouteSeoMeta {
  const safeAcronym = sanitizeMetaText(club?.acronym ?? rawAcronym.toUpperCase(), 12);
  const url = `${CANONICAL_ORIGIN}/club/${encodeURIComponent(safeAcronym)}`;

  const safeName = club ? sanitizeMetaText(club.name, 40) : safeAcronym;
  const title = club
    ? `[${safeAcronym}] ${safeName} (${club.clubElo} ELO) — Club LegacyX-GO`
    : `Club [${safeAcronym}] — LegacyX-GO`;

  const description = club
    ? sanitizeMetaText(
        `${club.description || `Club competitivo [${safeAcronym}] ${safeName}`} · ${club.clubElo} ELO · ${club.memberCount} miembros · ${club.matchesPlayed} PJ · ${recruitmentLabel(club.recruitmentMode)}.`,
        220
      )
    : `Explora el club [${safeAcronym}] en LegacyX-GO, fútbol 2D competitivo multijugador online.`;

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
    robots: club ? 'index, follow' : 'noindex, follow',
    alternates: [],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SportsTeam',
      name: `[${safeAcronym}] ${safeName}`,
      sport: 'Soccer',
      url,
      description
    }
  };
}

export function buildPublicInviteSeoMeta(
  rawCode: string,
  invite: PublicInvitePreviewDto | null
): RouteSeoMeta {
  const safeCode = sanitizeMetaText(invite?.code ?? rawCode.toUpperCase(), 32);
  const url = `${CANONICAL_ORIGIN}/invite/${encodeURIComponent(safeCode)}`;

  const club = invite?.club ?? null;
  const title = club
    ? `Invitación a [${sanitizeMetaText(club.acronym, 12)}] ${sanitizeMetaText(club.name, 40)} — LegacyX-GO`
    : `Invitación a Club (${safeCode}) — LegacyX-GO`;

  const inviterPart = invite?.inviterUsername
    ? `${sanitizeMetaText(invite.inviterUsername, 32)} te invitó a unirte a `
    : 'Has recibido una invitación oficial para unirte a ';

  const description = club
    ? sanitizeMetaText(
        `${inviterPart}[${club.acronym}] ${club.name} (${club.clubElo} ELO · ${club.memberCount} miembros) en LegacyX-GO. Entra a jugar en 1 clic.`,
        220
      )
    : 'Abre esta invitación de club en LegacyX-GO y entra a jugar fútbol 2D multijugador online en 1 clic.';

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
    robots: 'noindex, nofollow',
    alternates: [],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      url,
      description
    }
  };
}
