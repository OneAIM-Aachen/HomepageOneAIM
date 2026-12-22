// supabase/functions/team-accounts
//
// Personal team accounts. Accounts exist only by invitation; all members
// have the same rights.
// • invite  {first_name, last_name, email, location_id, role, department_id?, position?}  (team only)
//   creates the login + team profile and emails a "set your password" link
//   (older portal versions send one `name` instead of first and last name)
// • activate {member_id, email}                              (team only)
//   gives an existing profile without login (e.g. imported from the
//   website) its email + login and sends the invitation
// • resend  {member_id}                                       (team only)
// • remove  {member_id}                                       (team only, not yourself) → alumni; the login stays (network)
// • reset   {email}                                           (public: "Forgot password?")
// • delete_login {user_id}                                   (team) login of a person deleted in the CRM
// • checkins                                                  (timer job with its key, or team; daily)
//   yearly "still active?" emails, one reminder after 14 days
// • checkin_now {member_id}                                   (team only) asks right away
// Network site (/network):
// • welcome_status / welcome_set_password {token[, password]}  (public)
//   welcome link of the network: works until the password is set, then → login
// • network_queue                                             (timer job with its key, or team; every 5 min)
//   welcome emails for people who just joined the network
// • network_invite {person_id}                                (team only)
// • reset {email, site: "members"}                            (public) password link for the
//   network site; also creates the login if someone in the network has none yet
// Changing an email address (login, network profile, team profile together), see email-change.ts:
// • email_change_request {email}            (signed in, own account) confirmation link to the new address
// • email_change_confirm {token}            (public) the link's page; changes it, notice to the old address
// • change_email {person_id, email}         (team only) changes it directly, notice to the new and the old address
//
// Links are one-time tokens that the /welcome page of the team area or the network
// site redeems (supabase.auth.verifyOtp), so no redirect URL has to be allowed in Supabase.
// Emails (texts in mails.ts) go through Brevo with the sender from email_settings.
// Team emails ignore the test mode; network emails follow it.

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { callerClient, clientIp, cronOrTeam, withinLimit } from "../_shared/access.ts";
import { cors, errText, json } from "../_shared/http.ts";
import { changeEmailByTeam, confirmEmailChange, requestEmailChange, validEmail } from "./email-change.ts";
import {
  type CheckMember, type LinkKind, sendCheck, sendNetworkReset, sendNetworkWelcome, sendTeamReset, sendTeamWelcome,
} from "./mails.ts";

const RESET_PAUSE_MS = 2 * 60 * 1000;
const ROLES = ["president", "co_president", "lead", "member"];
const REMIND_AFTER_MS = 14 * 24 * 3600 * 1000;

/** The team profile a request is about */
type Member = { id: string; user_id: string | null; email: string | null; name: string; first_name: string | null };

// ── Requests: who may do what ────────────────────────────────────────────

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const input = await req.json().catch(() => ({}));
  const action = String(input.action ?? "");

  try {
    const email = String(input.email ?? "").trim().toLowerCase();

    // Public
    if (action === "reset") return await resetPassword(req, db, email, input.site === "members");
    if (action === "welcome_status") return await networkWelcome(db, String(input.token ?? ""), null);
    if (action === "welcome_set_password") {
      return await networkWelcome(db, String(input.token ?? ""), String(input.password ?? ""));
    }
    if (action === "email_change_confirm") return await confirmEmailChange(db, String(input.token ?? ""));

    // Signed in (network or team), only for the own account
    if (action === "email_change_request") return await requestEmailChange(req, db, email);

    // Timer job or team
    if (action === "network_queue" || action === "checkins") {
      if (!(await cronOrTeam(req, db))) return json({ error: "not_allowed" }, 403);
      return action === "checkins" ? await sendDueChecks(db) : await sendNetworkQueue(db);
    }

    // Everything else: signed-in team members only
    const { jwt, caller } = callerClient(req);
    const { data: who } = await caller.auth.getUser(jwt);
    const { data: isTeam } = await caller.rpc("is_team");
    if (!who.user || isTeam !== true) return json({ error: "not_allowed" }, 403);

    if (action === "delete_login") return await deleteLogin(db, String(input.user_id ?? ""));
    if (action === "network_invite") return await inviteToNetworkByTeam(db, input.person_id);
    if (action === "change_email") return await changeEmailByTeam(db, String(input.person_id ?? ""), email);
    if (action === "invite") return await inviteMember(db, input, email);

    // … about one team member
    const { data: member } = await db.from("team_members").select("id, user_id, email, name, first_name")
      .eq("id", input.member_id ?? "").maybeSingle();
    if (!member) return json({ error: "not_found" }, 404);

    if (action === "activate") return await activateMember(db, member, email);
    if (action === "resend") return await resendInvitation(db, member);
    if (action === "checkin_now") return await checkNow(db, member.id);
    if (action === "remove") return await removeMember(db, member, who.user.id);

    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    return json({ error: errText(e) }, 500);
  }
});

// ── Logins and one-time links ────────────────────────────────────────────

/** One-time link for the welcome page; creates the auth user for invites. */
async function makeLink(db: SupabaseClient, email: string, kind: LinkKind) {
  const { data, error } = await db.auth.admin.generateLink({ type: kind, email });
  if (error || !data.user) throw new Error(error?.message ?? "link_failed");
  return { userId: data.user.id, token: data.properties.hashed_token };
}

/** Invite link, or a password link when the login already exists (e.g. an old city login). */
async function linkFor(db: SupabaseClient, email: string): Promise<{ userId: string; token: string; kind: LinkKind }> {
  try {
    return { ...(await makeLink(db, email, "invite")), kind: "invite" };
  } catch {
    return { ...(await makeLink(db, email, "recovery")), kind: "recovery" };
  }
}

/** A person was deleted in the CRM: remove their network login (only if nobody uses it any more) */
async function deleteLogin(db: SupabaseClient, userId: string): Promise<Response> {
  const { data: orphan } = await db.rpc("login_is_orphan", { p_user: userId });
  if (!userId || orphan !== true) return json({ error: "not_allowed" }, 400);
  await db.auth.admin.deleteUser(userId);
  return json({ ok: true });
}

// ── Forgot password ──────────────────────────────────────────────────────

const sentJustNow = (sentAt?: string | null) => !!sentAt && Date.now() - Date.parse(sentAt) <= RESET_PAUSE_MS;

/** "Forgot password" (both sites). Always answers ok, so it reveals nothing. */
async function resetPassword(req: Request, db: SupabaseClient, email: string, networkSite: boolean): Promise<Response> {
  // At most 5 per hour from one address and 100 per hour overall
  const allowed = await withinLimit(db, "password_reset", clientIp(req), 5, "1 hour")
    && await withinLimit(db, "password_reset_all", "all", 100, "1 hour");
  if (!allowed) return json({ ok: true });

  if (networkSite) await resetNetworkPassword(db, email);
  else await resetTeamPassword(db, email);
  return json({ ok: true });
}

async function resetTeamPassword(db: SupabaseClient, email: string) {
  const { data: member } = await db.from("team_members").select("id, name, first_name, email, reset_sent_at")
    .eq("email", email).maybeSingle();
  if (!member || sentJustNow(member.reset_sent_at)) return;
  await db.from("team_members").update({ reset_sent_at: new Date().toISOString() }).eq("id", member.id);
  const { token } = await makeLink(db, member.email, "recovery");
  await sendTeamReset(db, member, token);
}

async function resetNetworkPassword(db: SupabaseClient, email: string) {
  const { data: person } = await db.from("people").select("id, email, name, first_name").eq("email", email).maybeSingle();
  if (!person) return;
  const { data: inNetwork } = await db.rpc("person_in_network", { p_person: person.id });
  if (inNetwork !== true) return;
  const { data: account } = await db.from("network_accounts").select("user_id, reset_sent_at")
    .eq("person_id", person.id).maybeSingle();
  const { data: member } = await db.from("team_members").select("user_id").eq("person_id", person.id).maybeSingle();
  if (sentJustNow(account?.reset_sent_at)) return;

  const link = await linkFor(db, person.email);
  // Team members keep their team login; others get (or keep) a network login
  const networkLogin = member?.user_id ? null : link.userId;
  await db.from("network_accounts")
    .upsert({ person_id: person.id, user_id: networkLogin, reset_sent_at: new Date().toISOString() });
  await sendNetworkReset(db, person, link.kind, link.token);
}

// ── Network: welcome link and invitations ────────────────────────────────

/** Welcome link of the network (/network/welcome?invite=…). `password` is null when the page only asks
 *  for the status; it can be set while the account has none, then the link leads to the login. */
async function networkWelcome(db: SupabaseClient, token: string, password: string | null): Promise<Response> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return json({ state: "invalid" });
  const { data: rows } = await db.rpc("network_welcome_info", { p_token: token });
  const info = (rows as { user_id: string | null; email: string; name: string; has_password: boolean }[] | null)?.[0];
  if (!info?.user_id) return json({ state: "invalid" });
  if (info.has_password) return json({ state: "login", email: info.email });
  if (password === null) return json({ state: "set_password", email: info.email, name: info.name });

  if (password.length < 10) return json({ error: "password_too_short" }, 400);
  const { error } = await db.auth.admin.updateUserById(info.user_id, { password, email_confirm: true });
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true, email: info.email });
}

/** Login (without password yet) + welcome email for a person in the network. */
async function inviteToNetwork(db: SupabaseClient, personId: string) {
  const { data: person } = await db.from("people").select("id, email, name, first_name").eq("id", personId).single();
  if (!person) throw new Error("not_found");

  const { data: account } = await db.from("network_accounts").select("user_id").eq("person_id", person.id).maybeSingle();
  let userId: string | null = account?.user_id ?? null;
  if (!userId) userId = (await db.rpc("auth_user_id", { p_email: person.email })).data;
  if (!userId) {
    const { data, error } = await db.auth.admin.createUser({ email: person.email, email_confirm: true });
    if (error || !data.user) throw new Error(error?.message ?? "user_failed");
    userId = data.user.id;
  }

  const { data: invited, error } = await db.from("network_accounts")
    .upsert({ person_id: person.id, user_id: userId, invited_at: new Date().toISOString() })
    .select("invite_token").single();
  if (error || !invited) throw new Error(error?.message ?? "account_failed");
  await sendNetworkWelcome(db, person, invited.invite_token);
}

async function inviteToNetworkByTeam(db: SupabaseClient, personId: unknown): Promise<Response> {
  const { data: inNetwork } = await db.rpc("person_in_network", { p_person: personId });
  if (inNetwork !== true) return json({ error: "not_in_network" }, 400);
  const { data: member } = await db.from("team_members").select("user_id").eq("person_id", personId).maybeSingle();
  if (member?.user_id) return json({ error: "team_has_login" }, 400);
  await inviteToNetwork(db, String(personId));
  return json({ ok: true });
}

/** Welcome emails for people who just joined the network */
async function sendNetworkQueue(db: SupabaseClient): Promise<Response> {
  const { data: due } = await db.from("network_invites").select("id, person_id")
    .is("sent_at", null).is("error", null).limit(50);
  let sent = 0;
  let failed = 0;
  for (const invite of due ?? []) {
    try {
      await inviteToNetwork(db, invite.person_id);
      await db.from("network_invites").update({ sent_at: new Date().toISOString() }).eq("id", invite.id);
      sent++;
    } catch (e) {
      await db.from("network_invites").update({ error: errText(e, 300) }).eq("id", invite.id);
      failed++;
    }
  }
  return json({ sent, failed });
}

// ── Joining and leaving the team ─────────────────────────────────────────

/** If this address belongs to someone with another name in the network: that name, else null */
async function otherPersonsName(db: SupabaseClient, email: string, name: string): Promise<string | null> {
  const { data: person } = await db.from("people").select("name").eq("email", email).maybeSingle();
  if (!person) return null;
  const comparable = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();
  return comparable(person.name) === comparable(name) ? null : person.name;
}

// deno-lint-ignore no-explicit-any
async function inviteMember(db: SupabaseClient, input: any, email: string): Promise<Response> {
  // First + last name (older portal versions: one full name, split by the database)
  const firstName = String(input.first_name ?? "").trim().replace(/\s+/g, " ");
  const lastName = String(input.last_name ?? "").trim().replace(/\s+/g, " ");
  const hasParts = firstName || lastName;
  const name = (hasParts ? `${firstName} ${lastName}` : String(input.name ?? "")).trim();
  if (!name || !validEmail(email)) return json({ error: "missing_field" }, 400);
  if (!ROLES.includes(input.role)) return json({ error: "invalid_option" }, 400);
  const { data: exists } = await db.from("team_members").select("id").eq("email", email).maybeSingle();
  if (exists) return json({ error: "member_exists" }, 409);
  // Check the network profile before creating the login, so a refused
  // name doesn't leave a login without a member behind.
  const otherName = await otherPersonsName(db, email, name);
  if (otherName !== null) return json({ error: `member_name_mismatch:${otherName}` }, 409);

  const link = await linkFor(db, email);
  const { data: member, error } = await db.from("team_members").insert({
    user_id: link.userId,
    email,
    name,
    ...(hasParts ? { first_name: firstName, last_name: lastName } : {}),
    location_id: input.location_id,
    role: input.role,
    department_id: input.department_id || null,
    position: input.position || null,
    invited_at: new Date().toISOString(),
  }).select("id").single();
  if (error) throw new Error(error.message);
  try {
    await sendTeamWelcome(db, { email, name, first_name: firstName || null }, link.kind, link.token, link.userId);
  } catch (e) {
    return json({ id: member.id, mailError: errText(e) });
  }
  return json({ id: member.id });
}

async function activateMember(db: SupabaseClient, member: Member, email: string): Promise<Response> {
  if (!validEmail(email)) return json({ error: "invalid_email" }, 400);
  if (member.user_id) return json({ error: "member_exists" }, 409);
  const { data: taken } = await db.from("team_members").select("id").eq("email", email).neq("id", member.id).maybeSingle();
  if (taken) return json({ error: "member_exists" }, 409);
  const otherName = await otherPersonsName(db, email, member.name);
  if (otherName !== null) return json({ error: `member_name_mismatch:${otherName}` }, 409);

  const link = await linkFor(db, email);
  const { error } = await db.from("team_members")
    .update({ email, user_id: link.userId, invited_at: new Date().toISOString() }).eq("id", member.id);
  if (error) throw new Error(error.message);
  try {
    await sendTeamWelcome(db, { ...member, email }, link.kind, link.token, link.userId);
  } catch (e) {
    return json({ ok: true, mailError: errText(e) });
  }
  return json({ ok: true });
}

async function resendInvitation(db: SupabaseClient, member: Member): Promise<Response> {
  const { email } = member;
  if (!email) return json({ error: "missing_field" }, 400);
  const link = await linkFor(db, email);
  if (!member.user_id) await db.from("team_members").update({ user_id: link.userId }).eq("id", member.id);
  await db.from("team_members").update({ invited_at: new Date().toISOString() }).eq("id", member.id);
  await sendTeamWelcome(db, { ...member, email }, link.kind, link.token, link.userId);
  return json({ ok: true });
}

/** Leaving the team = alumni: profile, positions, claims and the login stay (one login for team and network) */
async function removeMember(db: SupabaseClient, member: Member, ownUserId: string): Promise<Response> {
  if (member.user_id === ownUserId) return json({ error: "remove_self" }, 400);
  const { error } = await db.from("team_members").update({ status: "alumni" }).eq("id", member.id);
  if (error) throw new Error(error.message);
  return json({ ok: true });
}

// ── Yearly "still active?" check ─────────────────────────────────────────

const CHECK_COLUMNS = "id, email, name, first_name, check_token, check_sent_at, locations(name)";

/** Emails that are due: the yearly question, and one reminder for those who haven't answered */
async function sendDueChecks(db: SupabaseClient): Promise<Response> {
  const now = new Date();
  const remindBefore = new Date(now.getTime() - REMIND_AFTER_MS);
  const { data: toAsk } = await db.from("team_members").select(CHECK_COLUMNS)
    .eq("status", "active").not("email", "is", null).not("user_id", "is", null)
    .is("check_sent_at", null).lte("next_check_at", now.toISOString());
  const { data: toRemind } = await db.from("team_members").select(CHECK_COLUMNS)
    .eq("status", "active").not("check_token", "is", null)
    .is("check_reminded_at", null).lte("check_sent_at", remindBefore.toISOString());

  const emails = [
    ...(toAsk ?? []).map(member => ({ member, reminder: false })),
    ...(toRemind ?? []).map(member => ({ member, reminder: true })),
  ];
  let sent = 0;
  let failed = 0;
  for (const { member, reminder } of emails) {
    try {
      await sendCheck(db, member as unknown as CheckMember, reminder);
      sent++;
    } catch {
      failed++;
    }
  }
  return json({ sent, failed });
}

/** The question right away, without waiting for the yearly date */
async function checkNow(db: SupabaseClient, memberId: string): Promise<Response> {
  const { data: member } = await db.from("team_members")
    .select("id, email, name, first_name, check_token, check_sent_at, status, locations(name)").eq("id", memberId).single();
  if (!member?.email || member.status !== "active") return json({ error: "missing_field" }, 400);
  await db.from("team_members").update({ check_reminded_at: null }).eq("id", memberId);
  await sendCheck(db, member as unknown as CheckMember, false);
  return json({ ok: true });
}
