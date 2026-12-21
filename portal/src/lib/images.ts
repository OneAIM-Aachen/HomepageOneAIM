// Public images (main website, team photos, application headers). They go to
// the public Cloudflare bucket through the edge function "files", sorted into
// readable folders like news/2026/summit-aachen.jpg; until that bucket is set
// up, to Supabase Storage.
import { IMAGES_BUCKET, friendlyError, supabase } from "./supabase";

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("files", { body });
  if (!error) return data as T;
  const out = await (error as { context?: Response }).context?.json().catch(() => null);
  const code = out?.error as string | undefined;
  throw new Error(
    code === "invalid_image" ? "Please use a JPG, PNG, WebP or SVG image."
    : code === "not_allowed" ? "Your account is not allowed to do this."
    : code === "images_not_configured" ? "The image storage on Cloudflare isn't set up yet."
    : code ?? friendlyError(error));
}

export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/svg+xml";
const MAX_SIDE = 1800;

/** Phone photos are far too big for a website: reduce them (this also removes the place they were taken) */
async function shrink(file: File): Promise<Blob> {
  if (file.type === "image/svg+xml") return file;
  const img = await createImageBitmap(file).catch(() => { throw new Error("This image can't be read. Please use a JPG, PNG or WebP file."); });
  // Logos often come on a big transparent square: cut the empty edges off, so the logo
  // fills its tile on the website instead of looking tiny
  const box = file.type === "image/jpeg" ? null : visibleBox(img);
  const sx = box?.x ?? 0, sy = box?.y ?? 0, sw = box?.w ?? img.width, sh = box?.h ?? img.height;
  const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  canvas.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  // PNG and WebP can be transparent (logos): keep their type
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  const small = await new Promise<Blob | null>(done => canvas.toBlob(done, type, 0.85));
  if (!small) throw new Error("This image can't be read. Please use a JPG, PNG or WebP file.");
  return type === "image/png" && scale === 1 && !box && file.size < small.size ? file : small;
}

/** The part of a transparent image that isn't see-through, with a small margin; null if nothing to cut */
function visibleBox(img: ImageBitmap): { x: number; y: number; w: number; h: number } | null {
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (data[(y * c.width + x) * 4 + 3]! > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;   // fully transparent: leave it
  const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03);
  const x = Math.max(0, x0 - m), y = Math.max(0, y0 - m);
  const w = Math.min(c.width, x1 + m + 1) - x, h = Math.min(c.height, y1 + m + 1) - y;
  // Only worth it when at least 10 % of a side is empty
  return w < c.width * 0.9 || h < c.height * 0.9 ? { x, y, w, h } : null;
}

/**
 * Uploads an image and returns its public address.
 * folder: team/<city>, news/<year>, events/<year>, partners,
 * partners/aim-connect/<semester>/<city>, publications, applications
 * name: what the file is called, e.g. the person or the title
 */
export async function uploadImage(file: File, folder: string, name: string): Promise<string> {
  if (!IMAGE_ACCEPT.split(",").includes(file.type)) throw new Error("Please use a JPG, PNG, WebP or SVG image.");
  if (file.size > 30 * 1024 * 1024) throw new Error("Please use an image under 30 MB.");
  const image = await shrink(file);
  const target = await call<{ provider?: string; url?: string; put?: string }>({
    action: "image_upload", folder, name, content_type: image.type, size: image.size,
  });
  if (target.url && target.put) {
    const res = await fetch(target.put, { method: "PUT", body: image, headers: { "Content-Type": image.type } });
    if (!res.ok) throw new Error(`Uploading failed (${res.status}). Please try again.`);
    return target.url;
  }
  const path = `${folder}/${crypto.randomUUID()}.${image.type.split("/")[1]!.replace("svg+xml", "svg").replace("jpeg", "jpg")}`;
  const { error } = await supabase.storage.from(IMAGES_BUCKET).upload(path, image, { contentType: image.type });
  if (error) throw new Error(/mime/i.test(error.message) ? "SVG files can only be uploaded once the image storage on Cloudflare is set up. Please use a PNG for now." : error.message);
  return supabase.storage.from(IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Removes an image that was replaced (only if nothing uses it anymore); never an error for the user */
export function removeOldImage(url?: string | null) {
  if (url?.startsWith("https://") && !url.includes("/storage/v1/") && !url.startsWith("https://one-aim.org/")) {
    call({ action: "image_delete", url }).catch(() => undefined);
  }
}

/** Address for showing a saved image here: files of the main website have no domain */
export function imageUrl(url?: string | null): string | undefined {
  return url?.startsWith("/images/") ? `https://one-aim.org${url}` : url || undefined;
}

// ── One-time move of all images to Cloudflare ────────────────────────────

export const imageStatus = () => call<{ configured: boolean; elsewhere: number }>({ action: "image_status" });
export const moveImages = () => call<{ moved: number; failed: string[]; remaining: number }>({ action: "image_move" });
