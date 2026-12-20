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

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES: Record<"application" | "receipt", string[]> = {
  application: [
    "application/pdf", "image/png", "image/jpeg",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
  receipt: ["application/pdf", "image/png", "image/jpeg", "image/heic", "image/heif", "image/webp"],
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
const errText = (e: unknown) => String(e instanceof Error ? e.message : e).slice(0, 500);
const safeName = (n: string) => n.replace(/[^\w.\-]+/g, "_").slice(-100) || "file";

// ── R2 ───────────────────────────────────────────────────────────────────

interface R2Config { account_id: string; access_key_id: string; secret_access_key: string; bucket: string; jurisdiction: string }

class R2 {
  private aws: AwsClient;
  private base: string;
  constructor(c: R2Config) {
    this.aws = new AwsClient({ accessKeyId: c.access_key_id, secretAccessKey: c.secret_access_key, service: "s3", region: "auto" });
    this.base = `https://${c.account_id}${c.jurisdiction === "eu" ? ".eu" : ""}.r2.cloudflarestorage.com/${c.bucket}`;
  }
  /** The private bucket, or the public one with the website's images */
  // deno-lint-ignore no-unused-vars
  static async from(_db?: SupabaseClient, bucket = "R2_BUCKET"): Promise<R2 | null> {
    const env = (k: string) => (Deno.env.get(k) ?? "").trim();
    const c: R2Config = {
      account_id: env("R2_ACCOUNT_ID").toLowerCase(), access_key_id: env("R2_ACCESS_KEY_ID"), secret_access_key: env("R2_SECRET_ACCESS_KEY"),
      bucket: env(bucket), jurisdiction: env("R2_JURISDICTION") === "default" ? "default" : "eu",
    };
    return c.account_id && c.access_key_id && c.secret_access_key && c.bucket ? new R2(c) : null;
  }
  private url(key: string) { return `${this.base}/${key.split("/").map(encodeURIComponent).join("/")}`; }
  /** Signed link for the browser (PUT upload or GET download). An upload link only accepts exactly the declared type and size. */
  async signed(method: "PUT" | "GET", key: string, seconds: number, upload?: { type: string; size: number }): Promise<string> {
    const headers = upload ? { "Content-Type": upload.type, "Content-Length": String(upload.size) } : undefined;
    const req = await this.aws.sign(new Request(`${this.url(key)}?X-Amz-Expires=${seconds}`, { method, headers }), { aws: { signQuery: true, allHeaders: !!upload } });
    return req.url;
  }
  async put(key: string, body: Blob, type: string) {
    const res = await this.aws.fetch(new Request(this.url(key), { method: "PUT", body, headers: { "Content-Type": type || "application/octet-stream" } }));
    if (!res.ok) throw new Error(`R2 upload ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  async get(key: string): Promise<Blob> {
    const res = await this.aws.fetch(new Request(this.url(key), { method: "GET" }));
    if (!res.ok) throw new Error(`R2 download ${res.status}`);
    return await res.blob();
  }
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
/** A stored file's path as the database knows it ("r2:<folder>/…/<file>"); null for anything that could leave its folder (../, //, %, \\, control characters) */
function safePath(input: unknown): string | null {
  const path = String(input ?? "");
  if (!path.startsWith("r2:") || path.length > 600) return null;
  const parts = keyOf(path).split("/");
  if (parts.some(p => p === "" || p === "." || p === "..") || /[%\\\u0000-\u001f\u007f]/.test(path)) return null;
  return path;
}

/** receipts/<city>/<year>/<file name>; adds -2, -3, … before the extension while the name is taken */
async function freeReceiptKey(db: SupabaseClient, r2: R2, location: string, year: string, fileName: string): Promise<string> {
  const name = safeName(fileName);
  const dot = name.lastIndexOf(".");
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let i = 1; i < 1000; i++) {
    const key = `receipts/${location}/${year}/${i === 1 ? base : `${base}-${i}`}${ext}`;
    const { data: taken } = await db.from("file_uploads").select("path").eq("path", `r2:${key}`).maybeSingle();
    if (!taken && (await r2.size(key)) === null) return key;
  }
  return `receipts/${location}/${year}/${base}-${crypto.randomUUID().slice(0, 8)}${ext}`;
}

// ── Moving files from Supabase Storage to R2 ─────────────────────────────

interface Todo { bucket: string; from: string; to: string; apply: () => Promise<void> }

// deno-lint-ignore no-explicit-any
const isFile = (v: any) => v && typeof v === "object" && !Array.isArray(v) && typeof v.path === "string";

async function pending(db: SupabaseClient) {
  const todo: Omit<Todo, "apply">[] = [];
  const { data: subs } = await db.from("submissions").select("id, answers");
  for (const s of subs ?? []) for (const v of Object.values(s.answers ?? {})) {
    if (isFile(v) && !(v as { path: string }).path.startsWith("r2:")) todo.push({ bucket: "application-files", from: (v as { path: string }).path, to: (v as { path: string }).path });
  }
  const { data: claims } = await db.from("claims").select("id, receipt_path").not("receipt_path", "like", "r2:%");
  for (const c of claims ?? []) todo.push({ bucket: "finance-receipts", from: c.receipt_path, to: `receipts/${c.receipt_path}` });
  const { data: people } = await db.from("people").select("id, cv").not("cv", "is", null);
  const cvs = (people ?? []).filter(p => isFile(p.cv) && !p.cv.path.startsWith("r2:")).length;
  return { files: todo, cvs };
}

async function migrate(db: SupabaseClient, r2: R2, limit: number) {
  const moved = new Map<string, string>();   // old path → new "r2:" path
  const originals: { bucket: string; path: string }[] = [];
  const failed: string[] = [];
  const copy = async (bucket: string, from: string, to: string): Promise<string | null> => {
    if (moved.has(from)) return moved.get(from)!;
    if (moved.size >= limit) return null;
    const { data: blob, error } = await db.storage.from(bucket).download(from);
    if (error || !blob) { failed.push(`${from}: ${error?.message ?? "not found"}`); return null; }
    await r2.put(to, blob, blob.type);
    if ((await r2.size(to)) !== blob.size) { failed.push(`${from}: size check failed`); return null; }
    moved.set(from, `r2:${to}`);
    originals.push({ bucket, path: from });
    return `r2:${to}`;
  };

  // Application uploads (answers of submissions)
  const { data: subs } = await db.from("submissions").select("id, answers");
  for (const s of subs ?? []) {
    const answers = { ...(s.answers ?? {}) };
    let changed = false;
    for (const [k, v] of Object.entries(answers)) {
      if (!isFile(v) || (v as { path: string }).path.startsWith("r2:")) continue;
      const to = await copy("application-files", (v as { path: string }).path, (v as { path: string }).path);
      if (to) { answers[k] = { ...(v as object), path: to }; changed = true; }
    }
    if (changed) {
      const { error } = await db.from("submissions").update({ answers }).eq("id", s.id);
      if (error) throw new Error(error.message);
    }
  }
  // Latest CV on the network profile points to the same file
  const { data: people } = await db.from("people").select("id, cv").not("cv", "is", null);
  for (const p of people ?? []) {
    if (!isFile(p.cv) || p.cv.path.startsWith("r2:")) continue;
    const to = moved.get(p.cv.path) ?? await copy("application-files", p.cv.path, p.cv.path);
    if (to) {
      const { error } = await db.from("people").update({ cv: { ...p.cv, path: to } }).eq("id", p.id);
      if (error) throw new Error(error.message);
    }
  }
  // Claim receipts: <city>/<member>/… → receipts/<city>/<member>/…
  const { data: claims } = await db.from("claims").select("id, receipt_path").not("receipt_path", "like", "r2:%");
  for (const c of claims ?? []) {
    const key = await freeReceiptKey(db, r2, c.receipt_path.split("/")[0], c.receipt_path.split("/").pop() ?? "receipt");
    const to = await copy("finance-receipts", c.receipt_path, key);
    if (to) await db.from("file_uploads").insert({ path: to, member_id: null, location_id: c.receipt_path.split("/")[0] });
    if (to) {
      const { error } = await db.from("claims").update({ receipt_path: to }).eq("id", c.id);
      if (error) throw new Error(error.message);
    }
  }
  // Only now, with every reference updated, remove the originals
  for (const bucket of ["application-files", "finance-receipts"]) {
    const paths = originals.filter(o => o.bucket === bucket).map(o => o.path);
    for (let i = 0; i < paths.length; i += 100) await db.storage.from(bucket).remove(paths.slice(i, i + 100));
  }
  const rest = await pending(db);
  return { moved: moved.size, failed, remaining: rest.files.length };
}

// ── Images of the main website (public bucket) ───────────────────────────

const IMAGE_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/svg+xml": "svg", "image/gif": "gif" };
const IMAGE_FOLDER = /^(team\/[a-z0-9-]+|news\/\d{4}|events\/\d{4}|publications|partners|partners\/aim-connect\/[a-z0-9]+\/[a-z0-9-]+|applications)$/;
/** Where image addresses are saved */
const IMAGE_COLUMNS = [
  ["website_news", "image_url"], ["website_events", "image_url"], ["website_publications", "image_url"],
  ["website_partners", "logo_url"], ["website_batch_partners", "logo_url"], ["team_members", "photo_url"], ["applications", "image_path"],
] as const;
/** The images that came with the website's code; the first address that has the file is used */
const WEBSITE_ORIGINS = ["https://oneaim-test.netlify.app", "https://one-aim.org"];

const publicUrl = () => (Deno.env.get("R2_PUBLIC_URL") ?? "").trim().replace(/\/+$/, "");
async function publicStore(): Promise<R2 | null> {
  return /^https:\/\//.test(publicUrl()) ? await R2.from(undefined, "R2_PUBLIC_BUCKET") : null;
}

/** "Jürgen Groß" → "juergen-gross" */
const readable = (s: string) => s.toLowerCase()
  .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
  .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "") || "image";

/** <folder>/<name>.<ext>; -2, -3, … while the name is taken (a new image never replaces an old one in place) */
async function freeImageKey(r2: R2, folder: string, name: string, type: string): Promise<string> {
  for (let i = 1; i < 200; i++) {
    const key = `${folder}/${readable(name)}${i === 1 ? "" : `-${i}`}.${IMAGE_EXT[type]}`;
    if ((await r2.size(key)) === null) return key;
  }
  throw new Error("no free file name");
}

interface ImageRow { table: string; column: string; id: string; url: string; folder: string; name: string }

/** Saved images that are not in the public bucket yet (other websites' images are left alone) */
async function imagesElsewhere(db: SupabaseClient): Promise<ImageRow[]> {
  const storage = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/`;
  const here = (u: unknown): u is string =>
    typeof u === "string" && (u.startsWith("/images/") || u.startsWith("https://one-aim.org/images/") || u.startsWith(storage));
  const rows = async (table: string, columns: string) => {
    const { data, error } = await db.from(table).select(columns);
    if (error) throw new Error(error.message);
    // deno-lint-ignore no-explicit-any
    return data as any[];
  };
  const out: ImageRow[] = [];
  for (const r of await rows("website_news", "id, slug, date, image_url")) out.push({ table: "website_news", column: "image_url", id: r.id, url: r.image_url, folder: `news/${r.date.slice(0, 4)}`, name: r.slug });
  for (const r of await rows("website_events", "id, slug, date, image_url")) out.push({ table: "website_events", column: "image_url", id: r.id, url: r.image_url, folder: `events/${r.date.slice(0, 4)}`, name: r.slug });
  for (const r of await rows("website_publications", "id, slug, image_url")) out.push({ table: "website_publications", column: "image_url", id: r.id, url: r.image_url, folder: "publications", name: r.slug });
  for (const r of await rows("website_partners", "id, slug, logo_url")) out.push({ table: "website_partners", column: "logo_url", id: r.id, url: r.logo_url, folder: "partners", name: r.slug });
  for (const r of await rows("website_batch_partners", "id, name, city, semester_id, logo_url")) out.push({ table: "website_batch_partners", column: "logo_url", id: r.id, url: r.logo_url, folder: `partners/aim-connect/${r.semester_id}/${r.city}`, name: r.name });
  for (const r of await rows("team_members", "id, name, location_id, photo_url")) out.push({ table: "team_members", column: "photo_url", id: r.id, url: r.photo_url, folder: `team/${r.location_id}`, name: r.name });
  // "/images/…" of an application is one of the portal's built-in header images: it stays there
  for (const r of await rows("applications", "id, slug, image_path")) if (!r.image_path?.startsWith("/images/")) out.push({ table: "applications", column: "image_path", id: r.id, url: r.image_path, folder: "applications", name: r.slug });
  return out.filter(r => here(r.url));
}

async function imageUsed(db: SupabaseClient, url: string): Promise<boolean> {
  for (const [table, column] of IMAGE_COLUMNS) {
    const { count, error } = await db.from(table).select("id", { count: "exact", head: true }).eq(column, url);
    if (error) throw new Error(error.message);
    if (count) return true;
  }
  return false;
}

async function moveImages(db: SupabaseClient, r2: R2, limit: number) {
  const todo = await imagesElsewhere(db);
  const failed: string[] = [];
  const bucketUrl = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/public-images/`;
  let moved = 0;
  for (const row of todo.slice(0, limit)) {
    try {
      const path = row.url.replace("https://one-aim.org", "");
      const from = path.startsWith("/") ? WEBSITE_ORIGINS.map(o => o + path) : [path];
      let blob: Blob | null = null;
      for (const u of from) {
        const res = await fetch(u);
        const type = (res.headers.get("content-type") ?? "").split(";")[0];
        if (res.ok && IMAGE_EXT[type]) { blob = new Blob([await res.arrayBuffer()], { type }); break; }
        await res.body?.cancel();
      }
      if (!blob) throw new Error("image not found");
      const key = await freeImageKey(r2, row.folder, row.name, blob.type);
      await r2.put(key, blob, blob.type);
      if ((await r2.size(key)) !== blob.size) { await r2.remove(key); throw new Error("size check failed"); }
      // Only if nobody changed the image in the meantime
      const { error } = await db.from(row.table).update({ [row.column]: `${publicUrl()}/${key}` }).eq("id", row.id).eq(row.column, row.url);
      if (error) throw new Error(error.message);
      if (row.url.startsWith(bucketUrl) && !(await imageUsed(db, row.url))) {
        await db.storage.from("public-images").remove([decodeURIComponent(row.url.slice(bucketUrl.length))]);
      }
      moved++;
    } catch (e) {
      failed.push(`${row.folder}/${row.name}: ${errText(e)}`);
    }
  }
  return { moved, failed, remaining: (await imagesElsewhere(db)).length };
}

// ── Requests ─────────────────────────────────────────────────────────────

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const input = await req.json().catch(() => ({}));
  const action = String(input.action ?? "");

  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const rpc = async (fn: string, args: Record<string, unknown> = {}) => (await caller.rpc(fn, args)).data;

  try {
    if (action === "upload") {
      const kind = input.kind === "receipt" ? "receipt" : input.kind === "application" ? "application" : null;
      if (!kind) return json({ error: "invalid_option" }, 400);
      const type = String(input.content_type ?? "");
      if (!TYPES[kind].includes(type) || !(Number(input.size) > 0) || Number(input.size) > MAX_BYTES) return json({ error: "invalid_file" }, 400);
      let key: string;
      if (kind === "application") {
        const app = String(input.application_id ?? "");
        const { data: open } = await db.rpc("is_application_open", { p_application_id: app });
        if (open !== true) return json({ error: "application_not_open" }, 400);
        key = `uploads/${app}/${crypto.randomUUID()}/${safeName(String(input.file_name ?? ""))}`;
      } else {
        const member = await rpc("my_member_id");
        const location = String(input.location_id ?? "");
        const { data: loc } = await db.from("locations").select("id").eq("id", location).maybeSingle();
        if (!member || !loc) return json({ error: "not_allowed" }, 403);
        const r2 = await R2.from(db);
        if (!r2) return json({ provider: "supabase" });
        // receipts/<city>/<year>/<file name>, with -2, -3, … if the name is taken; the uploader is recorded in file_uploads
        const year = /^20\d{2}$/.test(String(input.year)) ? String(input.year) : String(new Date().getFullYear());
        key = await freeReceiptKey(db, r2, location, year, String(input.file_name ?? ""));
        const { error } = await db.from("file_uploads").insert({ path: `r2:${key}`, member_id: member, location_id: location });
        if (error) throw new Error(error.message);
        return json({ path: `r2:${key}`, url: await r2.signed("PUT", key, 600, { type, size: Number(input.size) }) });
      }
      const r2 = await R2.from(db);
      if (!r2) return json({ provider: "supabase" });
      return json({ path: `r2:${key}`, url: await r2.signed("PUT", key, 600, { type, size: Number(input.size) }) });
    }

    if (action === "download") {
      const path = safePath(input.path);
      if (!path || (await rpc("can_read_file", { p_path: path })) !== true) return json({ error: "not_allowed" }, 403);
      const r2 = await R2.from(db);
      if (!r2) return json({ error: "storage_not_configured" }, 409);
      return json({ url: await r2.signed("GET", keyOf(path), 300) });
    }

    if (action === "delete") {
      const path = safePath(input.path);
      if (!path || (await rpc("can_delete_file", { p_path: path })) !== true) return json({ error: "not_allowed" }, 403);
      const r2 = await R2.from(db);
      if (r2) await r2.remove(keyOf(path));
      await db.from("file_uploads").delete().eq("path", path);
      return json({ ok: true });
    }

    // ── Settings and moving files: finance people (presidents, Finance & Legal lead)
    const isTeam = (await rpc("is_team")) === true;
    if (action.startsWith("image_")) {
      if (!isTeam) return json({ error: "not_allowed" }, 403);
      const store = await publicStore();
      if (action === "image_status") return json({ configured: !!store, elsewhere: (await imagesElsewhere(db)).length });
      if (action === "image_upload") {
        const folder = String(input.folder ?? ""), type = String(input.content_type ?? "");
        if (!IMAGE_FOLDER.test(folder)) return json({ error: "invalid_option" }, 400);
        if (!IMAGE_EXT[type] || !(Number(input.size) > 0) || Number(input.size) > MAX_BYTES) return json({ error: "invalid_image" }, 400);
        if (!store) return json({ provider: "supabase" });
        const key = await freeImageKey(store, folder, String(input.name ?? ""), type);
        return json({ url: `${publicUrl()}/${key}`, put: await store.signed("PUT", key, 600, { type, size: Number(input.size) }) });
      }
      if (!store) return json({ error: "images_not_configured" }, 409);
      if (action === "image_delete") {
        const url = String(input.url ?? ""), key = url.slice(publicUrl().length + 1);
        if (!url.startsWith(`${publicUrl()}/`) || !safePath(`r2:${key}`) || !IMAGE_FOLDER.test(key.split("/").slice(0, -1).join("/"))) return json({ error: "invalid_option" }, 400);
        if (await imageUsed(db, url)) return json({ ok: false });
        await store.remove(key);
        return json({ ok: true });
      }
      if (action === "image_move") return json(await moveImages(db, store, Math.min(40, Math.max(1, Number(input.limit) || 15))));
      return json({ error: "unknown_action" }, 400);
    }

    if (action === "status") {
      if (!isTeam) return json({ error: "not_allowed" }, 403);
      const p = await pending(db);
      return json({ configured: !!(await R2.from(db)), on_supabase: p.files.length, cvs_on_supabase: p.cvs });
    }
    if ((await rpc("is_finance", { p_location: null })) !== true) return json({ error: "not_allowed" }, 403);

    if (action === "check") {
      const r2 = await R2.from(db);
      if (!r2) return json({ error: "storage_not_configured" }, 409);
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

    if (action === "migrate") {
      const r2 = await R2.from(db);
      if (!r2) return json({ error: "storage_not_configured" }, 409);
      return json(await migrate(db, r2, Math.min(200, Math.max(1, Number(input.limit) || 40))));
    }

    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    return json({ error: errText(e) }, 500);
  }
});
