// supabase/functions/files
//
// Files on Cloudflare R2 (S3-compatible): CVs and other application uploads,
// and claim receipts. Supabase keeps the data and, per file, its location
// ("r2:uploads/…", "r2:receipts/…"). This function checks who may do what
// and hands out short-lived signed links; the browser uploads/downloads
// directly to/from R2. Keys: Supabase secrets R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
// R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_JURISDICTION ("eu" or "default"),
// see docs/supabase-setup.md.
//
// • status                                              (team) configured? files still on Supabase?
// • check                                               (finance) writes, reads and deletes a test file
// • upload {kind: "application", application_id, file_name, content_type, size}
//                                                       (public, open applications only)
// • upload {kind: "receipt", location_id, year, file_name, content_type, size}   (team member)
//   → receipts/<city>/<year of the payment>/<file>
//   → {provider: "supabase"} while R2 isn't set up (the portal then uses Supabase Storage as before)
//   → {path, url} otherwise: PUT the file to url within 10 minutes, then save path
// • download {path}                                     (who may: SQL can_read_file) → {url} valid 5 minutes
// • delete {path}                                       (who may: SQL can_delete_file)
// • migrate {limit?}                                    (finance) copies files from Supabase Storage
//   to R2, updates their locations, removes the originals; call again until remaining = 0
//
// Images of the main website are in a second, PUBLIC bucket (secrets
// R2_PUBLIC_BUCKET and R2_PUBLIC_URL, its public address), sorted for people:
//   team/<city>/<name>.jpg      news/<year>/<article>.jpg     events/<year>/<event>.jpg
//   partners/<name>.svg         publications/<title>.jpg      applications/<application>.jpg
//   partners/aim-connect/<semester>/<city>/<name>.svg         (partners of the batches)
// • image_upload {folder, name, content_type, size}    (team) → {url, put}: PUT the file to put, then save url
// • image_delete {url}                                 (team) removes an image nothing uses anymore
// • image_status                                       (team) configured? images still elsewhere?
// • image_move {limit?}                                (team) copies images from the website's own files
//   and Supabase Storage to the public bucket and updates their addresses; call again until remaining = 0

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";
import { callerClient } from "../_shared/access.ts";
import { cors, errText, json } from "../_shared/http.ts";

const MAX_BYTES = 10 * 1024 * 1024;
const UPLOAD_SECONDS = 600;   // how long the signed links work
const DOWNLOAD_SECONDS = 300;
const TYPES: Record<"application" | "receipt", string[]> = {
  application: [
    "application/pdf", "image/png", "image/jpeg",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
  receipt: ["application/pdf", "image/png", "image/jpeg", "image/heic", "image/heif", "image/webp"],
};

const sizeOk = (size: number) => size > 0 && size <= MAX_BYTES;
const safeName = (n: string) => n.replace(/[^\w.\-]+/g, "_").slice(-100) || "file";
const yearOf = (date: string) => date.slice(0, 4);   // of YYYY-MM-DD

// ── R2 ───────────────────────────────────────────────────────────────────

class R2 {
  private constructor(private aws: AwsClient, private bucketUrl: string) {}

  /** The private bucket, or the public one with the website's images; null while the keys aren't set */
  static fromEnv(bucketSecret: "R2_BUCKET" | "R2_PUBLIC_BUCKET" = "R2_BUCKET"): R2 | null {
    const env = (name: string) => (Deno.env.get(name) ?? "").trim();
    const accountId = env("R2_ACCOUNT_ID").toLowerCase();
    const accessKeyId = env("R2_ACCESS_KEY_ID");
    const secretAccessKey = env("R2_SECRET_ACCESS_KEY");
    const bucket = env(bucketSecret);
    if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;

    const jurisdiction = env("R2_JURISDICTION") === "default" ? "" : ".eu";
    const aws = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" });
    return new R2(aws, `https://${accountId}${jurisdiction}.r2.cloudflarestorage.com/${bucket}`);
  }

  private url(key: string) {
    return `${this.bucketUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  /** Signed link for the browser to download a file */
  async downloadLink(key: string): Promise<string> {
    const req = new Request(`${this.url(key)}?X-Amz-Expires=${DOWNLOAD_SECONDS}`, { method: "GET" });
    return (await this.aws.sign(req, { aws: { signQuery: true, allHeaders: false } })).url;
  }

  /** Signed link for the browser to upload (PUT) a file; it only accepts exactly the declared type and size */
  async uploadLink(key: string, type: string, size: number): Promise<string> {
    const req = new Request(`${this.url(key)}?X-Amz-Expires=${UPLOAD_SECONDS}`, {
      method: "PUT",
      headers: { "Content-Type": type, "Content-Length": String(size) },
    });
    return (await this.aws.sign(req, { aws: { signQuery: true, allHeaders: true } })).url;
  }

  async put(key: string, body: Blob, type: string) {
    const headers = { "Content-Type": type || "application/octet-stream" };
    const res = await this.aws.fetch(new Request(this.url(key), { method: "PUT", body, headers }));
    if (!res.ok) throw new Error(`R2 upload ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }

  async get(key: string): Promise<Blob> {
    const res = await this.aws.fetch(new Request(this.url(key), { method: "GET" }));
    if (!res.ok) throw new Error(`R2 download ${res.status}`);
    return await res.blob();
  }

  /** null if there is no such file */
  async size(key: string): Promise<number | null> {
    const res = await this.aws.fetch(new Request(this.url(key), { method: "HEAD" }));
    if (!res.ok) return null;
    // Compressed answers (SVG, text) come without a length: measure the file itself
    return Number(res.headers.get("content-length")) || (await this.get(key)).size;
  }

  async remove(key: string) {
    const res = await this.aws.fetch(new Request(this.url(key), { method: "DELETE" }));
    if (!res.ok && res.status !== 404) throw new Error(`R2 delete ${res.status}`);
  }
}

const keyOf = (path: string) => path.replace(/^r2:/, "");

/** A stored file's path as the database knows it ("r2:<folder>/…/<file>"); null for anything
 *  that could leave its folder (../, //, %, \\, control characters) */
function safePath(input: unknown): string | null {
  const path = String(input ?? "");
  if (!path.startsWith("r2:") || path.length > 600) return null;
  if (/[%\\\u0000-\u001f\u007f]/.test(path)) return null;
  if (keyOf(path).split("/").some(part => part === "" || part === "." || part === "..")) return null;
  return path;
}

/** receipts/<city>/<year>/<file name>; adds -2, -3, … before the extension while the name is taken */
async function freeReceiptKey(
  db: SupabaseClient, r2: R2, location: string, year: string, fileName: string,
): Promise<string> {
  const name = safeName(fileName);
  const dot = name.lastIndexOf(".");
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  const folder = `receipts/${location}/${year}`;
  for (let i = 1; i < 1000; i++) {
    const key = `${folder}/${base}${i === 1 ? "" : `-${i}`}${ext}`;
    const { data: taken } = await db.from("file_uploads").select("path").eq("path", `r2:${key}`).maybeSingle();
    if (!taken && (await r2.size(key)) === null) return key;
  }
  return `${folder}/${base}-${crypto.randomUUID().slice(0, 8)}${ext}`;
}

// ── Moving files from Supabase Storage to R2 ─────────────────────────────

/** An uploaded file (answer or CV) that is still on Supabase Storage */
function isOnSupabase(v: unknown): v is { path: string } {
  const path = (v as { path?: unknown } | null)?.path;
  return typeof path === "string" && !path.startsWith("r2:");
}

/** How many files are still on Supabase Storage: uploads and receipts, and separately the CVs of network profiles */
async function countOnSupabase(db: SupabaseClient): Promise<{ files: number; cvs: number }> {
  const { data: submissions } = await db.from("submissions").select("id, answers");
  const { data: claims } = await db.from("claims").select("id, receipt_path").not("receipt_path", "like", "r2:%");
  const { data: people } = await db.from("people").select("id, cv").not("cv", "is", null);
  const uploads = (submissions ?? []).flatMap(s => Object.values(s.answers ?? {})).filter(isOnSupabase);
  const cvs = (people ?? []).filter(p => isOnSupabase(p.cv));
  return { files: uploads.length + (claims?.length ?? 0), cvs: cvs.length };
}

async function migrate(db: SupabaseClient, r2: R2, limit: number) {
  const moved = new Map<string, string>();   // old path → new "r2:" path
  const originals: { bucket: string; path: string }[] = [];
  const failed: string[] = [];

  /** Returns the new "r2:" path, or null if the file wasn't copied */
  const copy = async (bucket: string, from: string, to: string): Promise<string | null> => {
    if (moved.has(from)) return moved.get(from)!;
    if (moved.size >= limit) return null;
    const { data: blob, error } = await db.storage.from(bucket).download(from);
    if (error || !blob) {
      failed.push(`${from}: ${error?.message ?? "not found"}`);
      return null;
    }
    await r2.put(to, blob, blob.type);
    if ((await r2.size(to)) !== blob.size) {
      failed.push(`${from}: size check failed`);
      return null;
    }
    moved.set(from, `r2:${to}`);
    originals.push({ bucket, path: from });
    return `r2:${to}`;
  };

  // Application uploads (answers of submissions)
  const { data: submissions } = await db.from("submissions").select("id, answers");
  for (const submission of submissions ?? []) {
    const answers = { ...(submission.answers ?? {}) };
    let changed = false;
    for (const [field, answer] of Object.entries(answers)) {
      if (!isOnSupabase(answer)) continue;
      const to = await copy("application-files", answer.path, answer.path);
      if (!to) continue;
      answers[field] = { ...answer, path: to };
      changed = true;
    }
    if (!changed) continue;
    const { error } = await db.from("submissions").update({ answers }).eq("id", submission.id);
    if (error) throw new Error(error.message);
  }

  // Latest CV on the network profile points to the same file
  const { data: people } = await db.from("people").select("id, cv").not("cv", "is", null);
  for (const person of people ?? []) {
    if (!isOnSupabase(person.cv)) continue;
    const to = await copy("application-files", person.cv.path, person.cv.path);
    if (!to) continue;
    const { error } = await db.from("people").update({ cv: { ...person.cv, path: to } }).eq("id", person.id);
    if (error) throw new Error(error.message);
  }

  // Claim receipts: <city>/<member>/…/<file> → receipts/<city>/<year of the payment>/<file>
  const { data: claims } = await db.from("claims").select("id, receipt_path, paid_on").not("receipt_path", "like", "r2:%");
  for (const claim of claims ?? []) {
    const parts: string[] = claim.receipt_path.split("/");
    const city = parts[0];
    const key = await freeReceiptKey(db, r2, city, yearOf(claim.paid_on), parts[parts.length - 1]);
    const to = await copy("finance-receipts", claim.receipt_path, key);
    if (!to) continue;
    await db.from("file_uploads").insert({ path: to, member_id: null, location_id: city });
    const { error } = await db.from("claims").update({ receipt_path: to }).eq("id", claim.id);
    if (error) throw new Error(error.message);
  }

  // Only now, with every reference updated, remove the originals
  for (const bucket of ["application-files", "finance-receipts"]) {
    const paths = originals.filter(o => o.bucket === bucket).map(o => o.path);
    for (let i = 0; i < paths.length; i += 100) await db.storage.from(bucket).remove(paths.slice(i, i + 100));
  }
  return { moved: moved.size, failed, remaining: (await countOnSupabase(db)).files };
}

// ── Images of the main website (public bucket) ───────────────────────────

const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/svg+xml": "svg", "image/gif": "gif",
};

/** The folders images may be saved in (see the list at the top) */
const IMAGE_FOLDERS = [
  /^team\/[a-z0-9-]+$/,
  /^news\/\d{4}$/,
  /^events\/\d{4}$/,
  /^publications$/,
  /^partners$/,
  /^partners\/aim-connect\/[a-z0-9]+\/[a-z0-9-]+$/,
  /^applications$/,
];
const folderOk = (folder: string) => IMAGE_FOLDERS.some(pattern => pattern.test(folder));

interface ImageSource {
  table: string;
  column: string;
  /** Further columns, needed for `folder` and `name` */
  fields: string;
  // deno-lint-ignore no-explicit-any
  folder: (row: any) => string;
  /** The column with the name for the file */
  name: "slug" | "name";
}

/** Every place where image addresses are saved, and the folder and file name an image from there gets */
const IMAGE_SOURCES: ImageSource[] = [
  { table: "website_news", column: "image_url", fields: "slug, date", folder: r => `news/${yearOf(r.date)}`, name: "slug" },
  { table: "website_events", column: "image_url", fields: "slug, date", folder: r => `events/${yearOf(r.date)}`, name: "slug" },
  { table: "website_publications", column: "image_url", fields: "slug", folder: () => "publications", name: "slug" },
  { table: "website_partners", column: "logo_url", fields: "slug", folder: () => "partners", name: "slug" },
  {
    table: "website_batch_partners", column: "logo_url", fields: "name, city, semester_id",
    folder: r => `partners/aim-connect/${r.semester_id}/${r.city}`, name: "name",
  },
  {
    table: "team_members", column: "photo_url", fields: "name, location_id",
    folder: r => `team/${r.location_id}`, name: "name",
  },
  { table: "applications", column: "image_path", fields: "slug", folder: () => "applications", name: "slug" },
];

/** The images that came with the website's code; the first address that has the file is used */
const WEBSITE_ORIGINS = ["https://oneaim-test.netlify.app", "https://one-aim.org"];

const storageUrl = () => `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/`;
const publicUrl = () => (Deno.env.get("R2_PUBLIC_URL") ?? "").trim().replace(/\/+$/, "");
const publicStore = () => publicUrl().startsWith("https://") ? R2.fromEnv("R2_PUBLIC_BUCKET") : null;

/** "Jürgen Groß" → "juergen-gross" */
function readable(s: string): string {
  const name = s.toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")   // é → e
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return name || "image";
}

/** <folder>/<name>.<ext>; -2, -3, … while the name is taken (a new image never replaces an old one in place) */
async function freeImageKey(r2: R2, folder: string, name: string, type: string): Promise<string> {
  for (let i = 1; i < 200; i++) {
    const key = `${folder}/${readable(name)}${i === 1 ? "" : `-${i}`}.${IMAGE_EXT[type]}`;
    if ((await r2.size(key)) === null) return key;
  }
  throw new Error("no free file name");
}

interface SavedImage { table: string; column: string; id: string; url: string; folder: string; name: string }

/** Saved images that are not in the public bucket yet (other websites' images are left alone) */
async function imagesElsewhere(db: SupabaseClient): Promise<SavedImage[]> {
  const movable = ["/images/", "https://one-aim.org/images/", storageUrl()];
  const images: SavedImage[] = [];
  for (const { table, column, fields, folder, name } of IMAGE_SOURCES) {
    const { data, error } = await db.from(table).select(`id, ${fields}, ${column}`);
    if (error) throw new Error(error.message);
    // deno-lint-ignore no-explicit-any
    for (const row of data as any[]) {
      const url: string | null = row[column];
      if (!url || !movable.some(start => url.startsWith(start))) continue;
      // "/images/…" of an application is one of the portal's built-in header images: it stays there
      if (table === "applications" && url.startsWith("/images/")) continue;
      images.push({ table, column, id: row.id, url, folder: folder(row), name: row[name] });
    }
  }
  return images;
}

async function imageUsed(db: SupabaseClient, url: string): Promise<boolean> {
  for (const { table, column } of IMAGE_SOURCES) {
    const { count, error } = await db.from(table).select("id", { count: "exact", head: true }).eq(column, url);
    if (error) throw new Error(error.message);
    if (count) return true;
  }
  return false;
}

/** The image behind a saved address, or null; "/images/…" is a path on the website */
async function fetchImage(savedUrl: string): Promise<Blob | null> {
  const path = savedUrl.replace("https://one-aim.org", "");
  const addresses = path.startsWith("/") ? WEBSITE_ORIGINS.map(origin => origin + path) : [path];
  for (const address of addresses) {
    const res = await fetch(address);
    const type = (res.headers.get("content-type") ?? "").split(";")[0];
    if (res.ok && IMAGE_EXT[type]) return new Blob([await res.arrayBuffer()], { type });
    await res.body?.cancel();
  }
  return null;
}

async function moveImage(db: SupabaseClient, r2: R2, image: SavedImage) {
  const blob = await fetchImage(image.url);
  if (!blob) throw new Error("image not found");
  const key = await freeImageKey(r2, image.folder, image.name, blob.type);
  await r2.put(key, blob, blob.type);
  if ((await r2.size(key)) !== blob.size) {
    await r2.remove(key);
    throw new Error("size check failed");
  }
  // Only if nobody changed the image in the meantime
  const { error } = await db.from(image.table).update({ [image.column]: `${publicUrl()}/${key}` })
    .eq("id", image.id).eq(image.column, image.url);
  if (error) throw new Error(error.message);

  const oldBucketUrl = `${storageUrl()}public-images/`;
  if (image.url.startsWith(oldBucketUrl) && !(await imageUsed(db, image.url))) {
    await db.storage.from("public-images").remove([decodeURIComponent(image.url.slice(oldBucketUrl.length))]);
  }
}

async function moveImages(db: SupabaseClient, r2: R2, limit: number) {
  const images = await imagesElsewhere(db);
  const failed: string[] = [];
  let moved = 0;
  for (const image of images.slice(0, limit)) {
    try {
      await moveImage(db, r2, image);
      moved++;
    } catch (e) {
      failed.push(`${image.folder}/${image.name}: ${errText(e)}`);
    }
  }
  return { moved, failed, remaining: (await imagesElsewhere(db)).length };
}

// ── Requests ─────────────────────────────────────────────────────────────

/** Calls a database function with the caller's own rights */
type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<unknown>;

/** How many files to move in one call: the number from the request, at least 1 and at most `max` */
const batchSize = (requested: unknown, standard: number, max: number) =>
  Math.min(max, Math.max(1, Number(requested) || standard));

const noStorage = () => json({ error: "storage_not_configured" }, 409);

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const input = await req.json().catch(() => ({}));
  const action = String(input.action ?? "");
  const { caller } = callerClient(req);
  const rpc: Rpc = async (fn, args = {}) => (await caller.rpc(fn, args)).data;

  try {
    if (action === "upload") return await startUpload(db, rpc, input);

    if (action === "download") {
      const path = safePath(input.path);
      if (!path || (await rpc("can_read_file", { p_path: path })) !== true) return json({ error: "not_allowed" }, 403);
      const r2 = R2.fromEnv();
      if (!r2) return noStorage();
      return json({ url: await r2.downloadLink(keyOf(path)) });
    }

    if (action === "delete") {
      const path = safePath(input.path);
      if (!path || (await rpc("can_delete_file", { p_path: path })) !== true) return json({ error: "not_allowed" }, 403);
      await R2.fromEnv()?.remove(keyOf(path));
      await db.from("file_uploads").delete().eq("path", path);
      return json({ ok: true });
    }

    // ── Images and status: every team member
    const isTeam = (await rpc("is_team")) === true;
    if (action.startsWith("image_")) {
      if (!isTeam) return json({ error: "not_allowed" }, 403);
      return await handleImage(db, action, input);
    }
    if (action === "status") {
      if (!isTeam) return json({ error: "not_allowed" }, 403);
      const left = await countOnSupabase(db);
      return json({ configured: !!R2.fromEnv(), on_supabase: left.files, cvs_on_supabase: left.cvs });
    }

    // ── Testing the storage and moving files: finance people (presidents, Finance & Legal lead)
    if ((await rpc("is_finance", { p_location: null })) !== true) return json({ error: "not_allowed" }, 403);
    const r2 = R2.fromEnv();
    if (action === "check") return r2 ? await checkStorage(r2) : noStorage();
    if (action === "migrate") return r2 ? json(await migrate(db, r2, batchSize(input.limit, 40, 200))) : noStorage();
    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    return json({ error: errText(e) }, 500);
  }
});

/** upload: where the browser may put a file of an application form or a claim receipt */
// deno-lint-ignore no-explicit-any
async function startUpload(db: SupabaseClient, rpc: Rpc, input: any): Promise<Response> {
  const { kind } = input;
  if (kind !== "application" && kind !== "receipt") return json({ error: "invalid_option" }, 400);
  const type = String(input.content_type ?? "");
  const size = Number(input.size);
  const fileName = String(input.file_name ?? "");
  if (!TYPES[kind as keyof typeof TYPES].includes(type) || !sizeOk(size)) return json({ error: "invalid_file" }, 400);

  if (kind === "application") {
    const application = String(input.application_id ?? "");
    const { data: open } = await db.rpc("is_application_open", { p_application_id: application });
    if (open !== true) return json({ error: "application_not_open" }, 400);
    const r2 = R2.fromEnv();
    if (!r2) return json({ provider: "supabase" });
    const key = `uploads/${application}/${crypto.randomUUID()}/${safeName(fileName)}`;
    return json({ path: `r2:${key}`, url: await r2.uploadLink(key, type, size) });
  }

  const member = await rpc("my_member_id");
  const location = String(input.location_id ?? "");
  const { data: knownLocation } = await db.from("locations").select("id").eq("id", location).maybeSingle();
  if (!member || !knownLocation) return json({ error: "not_allowed" }, 403);
  const r2 = R2.fromEnv();
  if (!r2) return json({ provider: "supabase" });
  const givenYear = String(input.year);
  const year = /^20\d{2}$/.test(givenYear) ? givenYear : String(new Date().getFullYear());
  const key = await freeReceiptKey(db, r2, location, year, fileName);
  // Who uploaded it (SQL can_read_file / can_delete_file)
  const { error } = await db.from("file_uploads").insert({ path: `r2:${key}`, member_id: member, location_id: location });
  if (error) throw new Error(error.message);
  return json({ path: `r2:${key}`, url: await r2.uploadLink(key, type, size) });
}

/** image_…: the public images of the main website */
// deno-lint-ignore no-explicit-any
async function handleImage(db: SupabaseClient, action: string, input: any): Promise<Response> {
  const store = publicStore();
  if (action === "image_status") return json({ configured: !!store, elsewhere: (await imagesElsewhere(db)).length });

  if (action === "image_upload") {
    const folder = String(input.folder ?? "");
    const type = String(input.content_type ?? "");
    const size = Number(input.size);
    if (!folderOk(folder)) return json({ error: "invalid_option" }, 400);
    if (!IMAGE_EXT[type] || !sizeOk(size)) return json({ error: "invalid_image" }, 400);
    if (!store) return json({ provider: "supabase" });
    const key = await freeImageKey(store, folder, String(input.name ?? ""), type);
    return json({ url: `${publicUrl()}/${key}`, put: await store.uploadLink(key, type, size) });
  }

  if (!store) return json({ error: "images_not_configured" }, 409);
  if (action === "image_delete") {
    const url = String(input.url ?? "");
    const key = url.slice(publicUrl().length + 1);
    const folder = key.split("/").slice(0, -1).join("/");
    const isOurs = url.startsWith(`${publicUrl()}/`) && safePath(`r2:${key}`) && folderOk(folder);
    if (!isOurs) return json({ error: "invalid_option" }, 400);
    if (await imageUsed(db, url)) return json({ ok: false });
    await store.remove(key);
    return json({ ok: true });
  }
  if (action === "image_move") return json(await moveImages(db, store, batchSize(input.limit, 15, 40)));
  return json({ error: "unknown_action" }, 400);
}

/** check: writes, reads and deletes a test file */
async function checkStorage(r2: R2): Promise<Response> {
  try {
    const key = `_check/${crypto.randomUUID()}.txt`;
    await r2.put(key, new Blob(["OneAIM storage check"]), "text/plain");
    if ((await r2.size(key)) === null) throw new Error("test file not found after upload");
    await r2.remove(key);
  } catch (e) {
    return json({ ok: false, error: errText(e) });
  }
  return json({ ok: true });
}
