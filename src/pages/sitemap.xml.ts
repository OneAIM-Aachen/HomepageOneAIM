// /sitemap.xml – list of all pages for search engines. Built from the page files,
// the cities, the news and the publications; nothing to maintain here.
import type { APIRoute } from "astro";
import { cities } from "../data/cityData";
import { getSortedNews } from "../data/newsData";
import { getSortedPublications } from "../data/publicationsData";
import { liveContent } from "../data/liveContent";

export const prerender = false;

/** Pages that shouldn't be listed */
const HIDDEN = ["/404", "/participants"];

export const GET: APIRoute = async ({ site }) => {
  if (!(await liveContent())) return new Response("Please try again in a moment.", { status: 503 });
  const pages = Object.keys(import.meta.glob("./**/*.astro"))
    .map(f => f.replace(/^\.|\.astro$/g, "").replace(/\/index$/, "") || "/")
    .filter(p => !p.includes("[") && !HIDDEN.includes(p));
  const all = [
    ...pages,
    ...cities.map(c => `/${c.slug}`),
    ...getSortedNews().map(n => `/news/${n.id}`),
    ...getSortedPublications().map(p => `/publications/${p.id}`),
  ];
  const urls = [...new Set(all)].sort().map(p => `  <url><loc>${new URL(p, site)}</loc></url>`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
    { headers: { "Content-Type": "application/xml; charset=utf-8", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=86400" } },
  );
};
