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
