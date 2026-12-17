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
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  // PNG and WebP can be transparent (logos): keep their type
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  const small = await new Promise<Blob | null>(done => canvas.toBlob(done, type, 0.85));
  if (!small) throw new Error("This image can't be read. Please use a JPG, PNG or WebP file.");
  return type === "image/png" && scale === 1 && file.size < small.size ? file : small;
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
