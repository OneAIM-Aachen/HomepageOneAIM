// /robots.txt – test copies (PUBLIC_NOINDEX = "true") ask search engines to stay away
import type { APIRoute } from "astro";

export const GET: APIRoute = ({ site }) => {
  const rules = import.meta.env.PUBLIC_NOINDEX === "true"
    ? "User-agent: *\nDisallow: /\n"
    : `User-agent: *\nAllow: /\n\nSitemap: ${new URL("sitemap.xml", site)}\n`;
  return new Response(rules, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
