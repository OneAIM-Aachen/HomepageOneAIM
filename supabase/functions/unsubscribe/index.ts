// supabase/functions/unsubscribe
//
// One-click unsubscribe for city updates and group emails (RFC 8058):
// • POST  – sent by Gmail, Apple Mail etc. when someone presses their
//           "Unsubscribe" button (header List-Unsubscribe). Unsubscribes.
// • GET   – someone opened the address in a browser: forwards to the
//           unsubscribe page on the apply site (which shows "Undo").
// Called without a login; the token in the address identifies the subscription.

import { createClient } from "jsr:@supabase/supabase-js@2";

Deno.serve(async req => {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(token)) return new Response("Invalid link", { status: 400 });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  if (req.method === "POST") {
    const { error } = await db.rpc("unsubscribe_updates", { p_token: token });
    return new Response(error ? "Error" : "Unsubscribed", { status: error ? 500 : 200 });
  }

  const { data: s } = await db.from("email_settings").select("apply_base_url, apply_url").single();
  const base = s?.apply_url ? s.apply_url.replace(/\/$/, "") : `${(s?.apply_base_url ?? "").replace(/\/$/, "")}/apply`;
  return Response.redirect(`${base}/unsubscribe?t=${token}`, 302);
});
