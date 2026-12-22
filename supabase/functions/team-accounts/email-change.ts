// Changing someone's email address: login, network profile and team profile together.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { callerClient } from "../_shared/access.ts";
import { errText, json } from "../_shared/http.ts";
import { sendConfirmNewEmail, sendEmailChanged, sendTeamChangedEmailToNew, sendTeamChangedEmailToOld } from "./mails.ts";

const LINK_VALID_MS = 24 * 3600 * 1000;
const REQUESTS_PER_HOUR = 3;

export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** The user id that signs in with this address, or null */
const loginOf = async (db: SupabaseClient, email: string) =>
  (await db.rpc("auth_user_id", { p_email: email })).data as string | null;

/** Login (auth) + network/team profile get the new address. Returns the person as before. */
async function applyEmailChange(db: SupabaseClient, personId: string, email: string) {
  const { data: person } = await db.from("people").select("id, email, name, first_name").eq("id", personId).maybeSingle();
  if (!person) throw new Error("not_found");
  const { data: member } = await db.from("team_members").select("user_id").eq("person_id", personId).maybeSingle();
  const { data: account } = await db.from("network_accounts").select("user_id").eq("person_id", personId).maybeSingle();
  const userId: string | null = member?.user_id ?? account?.user_id ?? null;
  if (userId) {
    const { data: cityLogin } = await db.from("team_accounts").select("user_id").eq("user_id", userId).maybeSingle();
    if (cityLogin) throw new Error("city_login");
  }
  const otherUser = await loginOf(db, email);
  if (otherUser && otherUser !== userId) throw new Error("email_taken");

  if (userId) {
    const { error } = await db.auth.admin.updateUserById(userId, { email, email_confirm: true });
    if (error) throw new Error(error.message);
  }
  const { error } = await db.rpc("change_person_email", { p_person: personId, p_email: email });
  if (error) {
    // The profile kept its old address, so the login gets it back as well
    if (userId) await db.auth.admin.updateUserById(userId, { email: person.email, email_confirm: true });
    throw new Error(error.message);
  }
  return { ...person, hasLogin: !!userId } as { email: string; name: string; first_name: string | null; hasLogin: boolean };
}

const KNOWN_ERRORS = ["invalid_email", "same_email", "email_taken", "city_login", "not_found"];
const knownError = (e: unknown) => KNOWN_ERRORS.find(code => errText(e).includes(code)) ?? null;

/** email_change_request, for the signed-in person's own account: sends the confirmation link to the new address */
export async function requestEmailChange(req: Request, db: SupabaseClient, email: string): Promise<Response> {
  // Who is calling: the logged-in user's network account (or team profile).
  // (my_person_id() isn't callable by logged-in users, so look it up here.)
  const { jwt, caller } = callerClient(req);
  const { data: own } = await caller.auth.getUser(jwt);
  const userId = own.user?.id;
  if (!userId) return json({ error: "not_allowed" }, 403);
  const { data: account } = await db.from("network_accounts").select("person_id").eq("user_id", userId).maybeSingle();
  const { data: member } = account
    ? { data: null }
    : await db.from("team_members").select("person_id").eq("user_id", userId).maybeSingle();
  const personId = account?.person_id ?? member?.person_id;
  if (!personId) return json({ error: "not_allowed" }, 403);

  if (!validEmail(email)) return json({ error: "invalid_email" }, 400);
  const { data: person } = await db.from("people").select("id, email, name, first_name").eq("id", personId).single();
  if (!person) return json({ error: "not_found" }, 404);
  if (person.email.toLowerCase() === email) return json({ error: "same_email" }, 400);

  const { data: otherPerson } = await db.from("people").select("id").eq("email", email).neq("id", person.id).maybeSingle();
  const { data: otherMember } = await db.from("team_members").select("id, person_id").eq("email", email).maybeSingle();
  const otherUser = await loginOf(db, email);
  const taken = otherPerson
    || (otherMember && otherMember.person_id !== person.id)
    || (otherUser && otherUser !== userId);
  if (taken) return json({ error: "email_taken" }, 409);

  const anHourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from("email_changes").select("token", { count: "exact", head: true })
    .eq("person_id", person.id).gte("created_at", anHourAgo);
  if ((count ?? 0) >= REQUESTS_PER_HOUR) return json({ error: "too_many" }, 429);

  const { data: change, error } = await db.from("email_changes")
    .insert({ person_id: person.id, new_email: email }).select("token").single();
  if (error || !change) throw new Error(error?.message ?? "insert_failed");
  await sendConfirmNewEmail(db, person, email, change.token);
  return json({ ok: true });
}

/** email_change_confirm, the page of the confirmation link: changes the address, with a notice to the old one */
export async function confirmEmailChange(db: SupabaseClient, token: string): Promise<Response> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return json({ state: "invalid" });
  const { data: change } = await db.from("email_changes")
    .select("token, person_id, new_email, created_at, confirmed_at").eq("token", token).maybeSingle();
  if (!change) return json({ state: "invalid" });
  if (change.confirmed_at) return json({ state: "done", email: change.new_email });

  // Only the newest link of a person counts
  const { data: newer } = await db.from("email_changes").select("token")
    .eq("person_id", change.person_id).gt("created_at", change.created_at).limit(1);
  const tooOld = Date.now() - Date.parse(change.created_at) > LINK_VALID_MS;
  if (tooOld || newer?.length) return json({ state: "expired" });

  let before;
  try {
    before = await applyEmailChange(db, change.person_id, change.new_email);
  } catch (e) {
    if (knownError(e) === "email_taken") return json({ state: "taken" });
    throw e;
  }
  await db.from("email_changes").update({ confirmed_at: new Date().toISOString() }).eq("token", change.token);
  try {
    await sendEmailChanged(db, before, change.new_email);
  } catch (e) {
    console.error(e);
  }
  return json({ state: "changed", email: change.new_email });
}

/** change_email, by the team: changes the address directly, with a notice to the new and the old one */
export async function changeEmailByTeam(db: SupabaseClient, personId: string, email: string): Promise<Response> {
  if (!validEmail(email)) return json({ error: "invalid_email" }, 400);
  let before;
  try {
    before = await applyEmailChange(db, personId, email);
  } catch (e) {
    const code = knownError(e);
    if (code) return json({ error: code }, code === "not_found" ? 404 : 409);
    throw e;
  }
  // Open requests from the person no longer apply
  await db.from("email_changes").delete().eq("person_id", personId).is("confirmed_at", null);

  // The change stands even if an email fails; the answer carries the first error
  let mailError: string | undefined;
  try {
    await sendTeamChangedEmailToNew(db, before, email);
  } catch (e) {
    mailError = errText(e);
  }
  if (before.email) {
    try {
      await sendTeamChangedEmailToOld(db, before, email);
    } catch (e) {
      mailError ??= errText(e);
    }
  }
  return json(mailError ? { ok: true, mailError } : { ok: true });
}
