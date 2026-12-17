// /media/<path> – images from the public Cloudflare bucket (see src/data/media.ts).
// Every upload gets a new file name, so copies can be kept for a long time.
import type { APIRoute } from "astro";
import { MEDIA_ORIGIN } from "../../data/media";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const path = (params.path ?? "").split("/");
  if (!MEDIA_ORIGIN || path.some(p => !p || p === "." || p === "..")) return new Response("Not found", { status: 404 });
  const res = await fetch(`${MEDIA_ORIGIN}/${path.map(encodeURIComponent).join("/")}`).catch(() => null);
  const type = res?.headers.get("content-type") ?? "";
  if (res?.status === 404 || (res?.ok && !type.startsWith("image/"))) return new Response("Not found", { status: 404 });
  if (!res?.ok) return new Response("Image storage not reachable", { status: 502 });
  return new Response(res.body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=604800",
      "Netlify-CDN-Cache-Control": "public, durable, s-maxage=31536000",
      // SVG files could contain scripts: never run them when opened directly
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
};
