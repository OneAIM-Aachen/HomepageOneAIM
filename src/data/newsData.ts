// News posts of the main website: type and helpers. The posts themselves are
// written in the team area (Website → News) and loaded by liveContent().

import type { CitySlug } from "./cityData";

export interface NewsItem {
  /** Address: /news/<id> */
  id: string;
  title: string;
  /** ISO date YYYY-MM-DD – sorting and year filter */
  date: string;
  /** Teaser – on the cards and at the top of the article */
  excerpt: string;
  /** Full text, see src/lib/richText.ts for the formatting */
  body?: string;
  image?: string;
  imageAlt?: string;
  cities?: CitySlug[];
  /** Slugs from programs.ts */
  programs?: string[];
  /** Free extra labels on the cards */
  tags?: string[];
}

/** Filled by liveContent() */
export const newsItems: NewsItem[] = [];

/** Shown instead of the photo where a post has none (news cards; the big story on /news uses the white logo) */
export const NEWS_FALLBACK_IMAGE = "/logo.png";

// ─────────────────────────────────────────────────────────────────────────────
// Helper functions
// ─────────────────────────────────────────────────────────────────────────────

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** "1 September 2026" */
export const newsDateLabel = (item: NewsItem) => longDate.format(new Date(item.date));

/** All posts, newest first. */
export function getSortedNews(): NewsItem[] {
  return [...newsItems].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

/**
 * The newest posts for a location – feeds the news band on the
 * location pages (CityBlueprint.astro). Filtering happens via the
 * `cities` field, sorted by date. A new post with a matching slug
 * therefore appears there automatically, without touching the page.
 */
export function getNewsByCity(city: CitySlug, count = 2): NewsItem[] {
  return getSortedNews()
    .filter(item => item.cities?.includes(city))
    .slice(0, count);
}

/** The newest posts for a program (slug from programs.ts) – for the program pages. */
export function getNewsByProgram(program: string, count = 3): NewsItem[] {
  return getSortedNews()
    .filter(item => item.programs?.includes(program))
    .slice(0, count);
}

/** All years occurring in the data, descending – for the year filter. */
export function getNewsYears(): number[] {
  const years = new Set(newsItems.map(n => Number(n.date.slice(0, 4))));
  return [...years].sort((a, b) => b - a);
}
