// Connection to the database (Supabase) for the content of the main website.
// Needs the two public Supabase settings, see docs/deployment.md.

/** A setting, read at build time or (pages created when opened) from the server's environment */
export const env = (name: string): string | undefined =>
  (import.meta.env[name] as string | undefined)
  || (typeof process !== "undefined" ? process.env?.[name] : undefined)
  || undefined;

export const SUPABASE_URL = env("PUBLIC_SUPABASE_URL")?.trim().replace(/\/$/, "");
export const SUPABASE_KEY = env("PUBLIC_SUPABASE_ANON_KEY")?.trim();

/** Calls one of the database's public read functions */
export async function callDatabase<T>(name: string): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_ANON_KEY missing");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
  return (await res.json()) as T;
}
