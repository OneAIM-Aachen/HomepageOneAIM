// /sitemap.xml – list of all pages for search engines. Built from the page files,
// the cities, the news and the publications; nothing to maintain here.
import type { APIRoute } from "astro";
import { cities } from "../data/cityData";
import { getSortedNews } from "../data/newsData";
import { getSortedPublications } from "../data/publicationsData";
import { liveContent } from "../data/liveContent";

export const prerender = false;

/** Pages that shouldn't be listed */
const HIDDEN = ["/404"];

/** "./news/index.astro" → "/news" */
const toAddress = (file: string) => file.replace(/^\.|\.astro$/g, "").replace(/\/index$/, "") || "/";

export const GET: APIRoute = async ({ site }) => {
  if (!(await liveContent())) return new Response("Please try again in a moment.", { status: 503 });

  const pages = Object.keys(import.meta.glob("./**/*.astro"))
    .filter(file => !file.includes("["))   // pages like news/[article].astro: listed one by one below
    .map(toAddress)
    .filter(address => !HIDDEN.includes(address));
  const all = [
    ...pages,
    ...cities.map(c => `/${c.slug}`),
    ...getSortedNews().map(n => `/news/${n.id}`),
    ...getSortedPublications().map(p => `/publications/${p.id}`),
  ];
  const urls = [...new Set(all)].sort().map(address => `  <url><loc>${new URL(address, site)}</loc></url>`);

  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls,
    `</urlset>`,
  ];
  return new Response(`${lines.join("\n")}\n`, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
};
