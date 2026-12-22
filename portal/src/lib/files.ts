// Stored files: Cloudflare R2 (paths "r2:…") or, until R2 is set up / files
// are moved, Supabase Storage. Uploading asks the edge function "files" for
// a signed upload link; opening asks it for a short-lived download link.
// Who may do what is checked there (SQL can_read_file / can_delete_file).
import type { FileRef } from "./types";
import { callFunction, FILES_BUCKET, supabase } from "./supabase";

type Kind = "application" | "receipt";
const isR2 = (path: string) => path.startsWith("r2:");

const MESSAGES = {
  invalid_file: "This file type or size isn't allowed (max. 10 MB).",
  not_allowed: "You're not allowed to open or change this file.",
  application_not_open: "This application is not open for submissions.",
  storage_not_configured: "File storage on Cloudflare isn't set up: the R2 keys are missing in the Supabase secrets.",
};
const call = <T>(body: object) => callFunction<T>("files", body, { messages: MESSAGES });

/** What the file belongs to (decides its folder and who may upload it) */
interface UploadContext { applicationId?: string; locationId?: string; year?: string }
/**
 * Where the file goes in Supabase Storage while R2 isn't set up:
 * uploads/<application>/… in application-files, <city>/<member>/… in finance-receipts
 */
interface SupabasePlace { bucket: string; path: string }

/** Uploads a file and returns its stored path. */
export async function uploadFile(file: File, kind: Kind, context: UploadContext, fallback: SupabasePlace): Promise<string> {
  const target = await call<{ provider?: "supabase"; path?: string; url?: string }>({
    action: "upload", kind, application_id: context.applicationId, location_id: context.locationId, year: context.year,
    file_name: file.name, content_type: file.type, size: file.size,
  });
  if (target.provider === "supabase" || !target.url || !target.path) {
    const { error } = await supabase.storage.from(fallback.bucket)
      .upload(fallback.path, file, { contentType: file.type || undefined });
    if (error) throw new Error(error.message);
    return fallback.path;
  }
  const res = await fetch(target.url, {
    method: "PUT", body: file, headers: { "Content-Type": file.type || "application/octet-stream" },
  });
  if (!res.ok) throw new Error(`Uploading failed (${res.status}). Please try again.`);
  return target.path;
}

/** Short-lived link to open a stored file */
export async function fileUrl(path: string, bucket: string): Promise<string> {
  if (isR2(path)) return (await call<{ url: string }>({ action: "download", path })).url;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 300);
  if (error || !data) throw new Error("Could not open the file.");
  return data.signedUrl;
}

/** Opens an applicant's file (CV, upload) in a new tab. */
export async function openFile(file: FileRef) {
  if (!file.path) throw new Error("This file has no stored copy.");
  // Opened before asking for the link: after a wait the browser would block the new tab
  const tab = window.open("", "_blank");
  try {
    const url = await fileUrl(file.path, FILES_BUCKET);
    (tab ?? window).location.href = url;
  } catch (e) {
    tab?.close();
    throw e;
  }
}

/** Removes a stored file (own unused receipts, or team for application files) */
export async function removeFile(path: string, bucket: string) {
  if (isR2(path)) await call({ action: "delete", path }).catch(() => undefined);
  else await supabase.storage.from(bucket).remove([path]);
}

// ── Moving existing files (one-time, after the R2 secrets are set) ───────
// Not wired to a button: docs/supabase-setup.md describes when to run it.

export const filesOnSupabase = () =>
  call<{ configured: boolean; on_supabase: number; cvs_on_supabase: number }>({ action: "status" });

/** Moves a batch of files from Supabase Storage to R2 (finance people only) */
export const moveFilesToR2 = (limit = 40) =>
  call<{ moved: number; failed: string[]; remaining: number }>({ action: "migrate", limit });
