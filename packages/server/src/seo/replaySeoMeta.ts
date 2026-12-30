export const LEGAL_ROUTE_META: Record<string, { title: string; description: string }> = {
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

export interface ReplayPreviewInfo {
  id: string;
  name: string;
  stadiumId: string;
  durationSeconds: number;
  redScore: number;
  blueScore: number;
  redAcronym: string;
  blueAcronym: string;
}

function formatReplayDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function buildReplaySeoMeta(
  rawId: string,
  replay: ReplayPreviewInfo | undefined,
  canonicalOrigin: string,
  defaultOgImage: string,
  buildJsonLd: (url: string, description: string, inLanguage: string[]) => Record<string, unknown>
) {
  const url = `${canonicalOrigin}/replay/${encodeURIComponent(rawId)}`;
  if (replay) {
    const redTag = (replay.redAcronym || 'RED').trim().slice(0, 6);
    const blueTag = (replay.blueAcronym || 'BLUE').trim().slice(0, 6);
    const scoreText = `${redTag} ${replay.redScore}-${replay.blueScore} ${blueTag}`;
    const durationText = formatReplayDuration(replay.durationSeconds);
    const stadiumText = (replay.stadiumId || 'mediano').toUpperCase();
    const title = `${replay.name} (${scoreText}) — Replay LegacyX-GO`;
    const description = `Repetición en ${stadiumText} · Marcador ${scoreText} · Duración ${durationText}. Mírala directamente en el navegador sin descargar.`;
    return {
      lang: 'es' as const,
      title,
      description,
      canonical: url,
      ogLocale: 'es_ES',
      ogType: 'video.other',
      ogTitle: title,
      ogDescription: description,
      ogUrl: url,
      ogImage: defaultOgImage,
      robots: 'noindex, follow',
      alternates: [] as const,
      jsonLd: buildJsonLd(url, description, ['es', 'en', 'pt'])
    };
  }
  const title = 'Repetición de partida — LegacyX-GO';
  const description =
    'Mira esta repetición de fútbol 2D en LegacyX-GO directamente desde tu navegador sin descargar.';
  return {
    lang: 'es' as const,
    title,
    description,
    canonical: url,
    ogLocale: 'es_ES',
    ogType: 'video.other',
    ogTitle: title,
    ogDescription: description,
    ogUrl: url,
    ogImage: defaultOgImage,
    robots: 'noindex, follow',
    alternates: [] as const,
    jsonLd: buildJsonLd(url, description, ['es', 'en', 'pt'])
  };
}
