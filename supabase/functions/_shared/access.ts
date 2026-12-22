// Who is calling, and may they? Used by the edge functions.
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

/** The caller's access token, and a database client that only has the caller's own rights */
export function callerClient(req: Request): { jwt: string; caller: SupabaseClient } {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  return { jwt, caller };
}

/**
 * For actions that run without a person's request: the timer jobs (secret key from
 * the vault, header x-cron-key, SQL cron_headers()) or a signed-in, active team
 * member (e.g. the portal's "refresh" buttons).
 */
export async function cronOrTeam(req: Request, db: SupabaseClient): Promise<boolean> {
  const key = req.headers.get("x-cron-key");
  if (key) {
    const { data } = await db.rpc("cron_key_ok", { p_key: key });
    if (data === true) return true;
  }
  const { jwt, caller } = callerClient(req);
  if (!jwt) return false;
  const { data } = await caller.rpc("is_team");
  return data === true;
}

/** The caller's address, for rate limits */
export const clientIp = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";

/** Counts one use of a limited action; false = over the limit (SQL rate_ok, shared with the website forms) */
export async function withinLimit(
  db: SupabaseClient, form: string, key: string, max: number, window: string,
): Promise<boolean> {
  const { data, error } = await db.rpc("rate_ok", { p_form: form, p_key: key, p_max: max, p_window: window });
  return !error && data === true;
}
