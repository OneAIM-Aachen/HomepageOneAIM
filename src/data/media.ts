// Images of news, events, publications, partners and the team are stored on
// Cloudflare R2 (public bucket) and uploaded in the team area.
//
// The website shows them under its own address (/media/…, see
// src/pages/media/[...path].ts), so Netlify keeps copies close to the visitors
// and no visitor's browser has to contact Cloudflare.

/** Public address of the bucket (Cloudflare: bucket → Settings → Public Development URL) */
export const MEDIA_ORIGIN = "";

/** Address to use in <img src> for an image address from the database */
export function imageSrc(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (MEDIA_ORIGIN && url.startsWith(`${MEDIA_ORIGIN}/`)) return `/media/${url.slice(MEDIA_ORIGIN.length + 1)}`;
  // Not moved to Cloudflare yet: file of this website (public/images/…)
  return url.replace(/^https:\/\/one-aim\.org(?=\/images\/)/, "");
}
