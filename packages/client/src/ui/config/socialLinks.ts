export type SocialIconKind = 'discord' | 'youtube' | 'instagram' | 'tiktok';

export interface SocialLinkEntry {
  id: string;
  label: string;
  description: string;
  cta: string;
  badge: string;
  url: string | null;
  accentColor: string;
  iconKind: SocialIconKind;
}

/**
 * Catálogo centralizado de redes oficiales y comunidad.
 * Agregar o activar nuevas redes requiere únicamente completar `url`.
 */
export const SOCIAL_LINKS: readonly SocialLinkEntry[] = [
  {
    id: 'discord',
    label: 'Discord Oficial',
    description:
      'Torneos, novedades, soporte directo, búsqueda de equipo y reportes de la comunidad.',
    cta: 'Unirse al servidor',
    badge: 'Activo',
    url: 'https://discord.gg/VBg4fqdY4N',
    accentColor: '#5865f2',
    iconKind: 'discord'
  },
  {
    id: 'youtube',
    label: 'YouTube',
    description: 'Goles con efecto Magnus, guías tácticas, torneos 3v3 y devlogs oficiales.',
    cta: 'Suscribirse en YouTube',
    badge: 'Activo',
    url: 'https://www.youtube.com/@LegacyX-GO',
    accentColor: '#ff0033',
    iconKind: 'youtube'
  },
  {
    id: 'instagram',
    label: 'Instagram',
    description: 'Clips destacados, resúmenes de torneos y actualizaciones visuales.',
    cta: 'Seguir en Instagram',
    badge: 'Activo',
    url: 'https://www.instagram.com/legacyxgo/',
    accentColor: '#e1306c',
    iconKind: 'instagram'
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    description: 'Jugadas virales, goles con efecto Magnus y tutoriales rápidos.',
    cta: 'Seguir en TikTok',
    badge: 'Activo',
    url: 'https://www.tiktok.com/@legacyxgo',
    accentColor: '#00f2ea',
    iconKind: 'tiktok'
  }
];

export function getLiveSocialLinks(
  links: readonly SocialLinkEntry[] = SOCIAL_LINKS
): readonly SocialLinkEntry[] {
  return links.filter((item) => item.url !== null && item.url.trim().length > 0);
}
