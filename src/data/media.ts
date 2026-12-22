// Images of news, events, publications, partners and the team are stored on
// Cloudflare R2 (public bucket) and uploaded in the team area.
//
// The website shows them under its own address (/media/…, see
// src/pages/media/[...path].ts), so Netlify keeps copies close to the visitors
// and no visitor's browser has to contact Cloudflare.

/** Public address of the bucket (Cloudflare: bucket → Settings → Public Development URL) */
export const MEDIA_ORIGIN = "https://pub-1c11663683da4d1e932b43064a86021b.r2.dev";

/** Address to use in <img src> for an image address from the database */
export function imageSrc(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (url.startsWith(`${MEDIA_ORIGIN}/`)) return `/media/${url.slice(MEDIA_ORIGIN.length + 1)}`;
  // Not moved to Cloudflare yet: file of this website (public/images/…)
  return url.replace(/^https:\/\/one-aim\.org(?=\/images\/)/, "");
}

// ── Smaller versions ─────────────────────────────────────────────────────────
// Netlify delivers photos of this website (/images/…, /media/…) in the size and
// file format a visitor needs. Drawings (.svg) and images from other addresses
// are used as they are. Pictures are never enlarged.

const canResize = (src: string) => src.startsWith("/") && !src.endsWith(".svg");

/**
 * Address of a version that is `width` pixels wide. For photos that always have the
 * same size, take about three times the size they are shown in (sharp on every phone).
 * `options` are extra settings of Netlify, e.g. "&h=300&fit=cover" or "&q=70" (quality).
 */
export function resized(src: string, width: number, options?: string): string;
export function resized(src: string | undefined, width: number, options?: string): string | undefined;
export function resized(src: string | undefined, width: number, options = "") {
  if (!src || !canResize(src)) return src;
  return `/.netlify/images?url=${encodeURIComponent(src)}&w=${width}${options}`;
}

/**
 * Several widths for <img srcset>: the browser picks the one that fits the screen.
 * Always give `sizes` as well (how wide the photo is shown). Not for logos with
 * automatic width, they would change their size.
 */
export function srcSet(src: string | undefined, widths: number[], options = ""): string | undefined {
  if (!src || !canResize(src)) return undefined;
  return widths.map(width => `${resized(src, width, options)} ${width}w`).join(", ");
}
