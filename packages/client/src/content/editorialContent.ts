import rawData from './editorialData.json';
import type { SeoGuideSlug, SupportedLocale } from '../routing/appRoutes.js';

export interface GuideTable {
  caption: string;
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}

export interface EditorialSection {
  heading: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
}

export interface EditorialFaq {
  q: string;
  a: string;
}

export interface GuideArticle {
  path: string;
  badge: string;
  title: string;
  description: string;
  lead: string;
  updatedAt: string;
  readingMinutes: number;
  diagramKind?: 'magnus' | 'formation';
  table?: GuideTable;
  sections: readonly EditorialSection[];
  faqs: readonly EditorialFaq[];
  related: readonly SeoGuideSlug[];
}

export interface DevlogPost {
  slug: string;
  date: string;
  author: string;
  category: string;
  readingMinutes: number;
  title: string;
  summary: string;
  tags: readonly string[];
  callout: string;
  sections: readonly EditorialSection[];
}

export interface TrustPageHighlight {
  label: string;
  value: string;
}

export interface TrustPageArticle {
  path: string;
  badge: string;
  title: string;
  description: string;
  lead: string;
  updatedAt: string;
  sections: readonly EditorialSection[];
  highlights: readonly TrustPageHighlight[];
}

export type TrustPageKind = 'about' | 'contact';

const DATA = rawData as unknown as {
  guides: Record<SeoGuideSlug, Partial<Record<SupportedLocale, GuideArticle>>>;
  devlogPosts: readonly DevlogPost[];
  trustPages: Record<TrustPageKind, Partial<Record<SupportedLocale, TrustPageArticle>>>;
};

export function getGuideContent(slug: SeoGuideSlug, locale: SupportedLocale): GuideArticle {
  const bucket = DATA.guides[slug];
  return bucket[locale] ?? bucket.es ?? bucket.en!;
}

export function getAllGuideSummaries(locale: SupportedLocale): Array<{
  slug: SeoGuideSlug;
  article: GuideArticle;
}> {
  const slugs: readonly SeoGuideSlug[] = ['haxball', 'friends', 'howto', 'magnus', 'tactics'];
  return slugs.map((slug) => ({
    slug,
    article: getGuideContent(slug, locale)
  }));
}

export function getDevlogPosts(): readonly DevlogPost[] {
  return DATA.devlogPosts;
}

export function getDevlogPost(slug: string): DevlogPost | undefined {
  return DATA.devlogPosts.find((p) => p.slug === slug);
}

export function getTrustPage(kind: TrustPageKind, locale: SupportedLocale): TrustPageArticle {
  const bucket = DATA.trustPages[kind];
  return bucket[locale] ?? bucket.es ?? bucket.en!;
}
