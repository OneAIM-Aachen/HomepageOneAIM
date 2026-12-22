// /media/<path> – images from the public Cloudflare bucket (see src/data/media.ts).
// Every upload gets a new file name, so copies can be kept for a long time.
import type { APIRoute } from "astro";
import { MEDIA_ORIGIN } from "../../data/media";

export const prerender = false;

const notFound = () => new Response("Not found", { status: 404 });

export const GET: APIRoute = async ({ params }) => {
  const parts = (params.path ?? "").split("/");
  if (parts.some(part => !part || part === "." || part === "..")) return notFound();

  const res = await fetch(`${MEDIA_ORIGIN}/${parts.map(encodeURIComponent).join("/")}`).catch(() => null);
  if (res?.status === 404) return notFound();
  if (!res?.ok) return new Response("Image storage not reachable", { status: 502 });

  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) return notFound();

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
