// supabase/functions/team-accounts
//
// Personal team accounts. Accounts exist only by invitation; all members
// have the same rights.
// • invite  {name, email, location_id, role, department_id?}  (team only)
//   creates the login + team profile and emails a "set your password" link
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
// Changing an email address (login, network profile, team profile together):
// • email_change_request {email}            (signed in, own account) confirmation link to the new address
// • email_change_confirm {token}            (public) the link's page; changes it, notice to the old address
// • change_email {person_id, email}         (team only) changes it directly, notice to the new and the old address
//
// Links are one-time tokens that the team area's /welcome page redeems
// (supabase.auth.verifyOtp), so no redirect URL has to be allowed in Supabase.
// Emails go through Brevo with the sender from email_settings; test mode
// does not apply (these emails are for the team itself).

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { clientIp, cronOrTeam, withinLimit } from "../_shared/access.ts";
import { emailHtml } from "../_shared/email-html.ts";

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const RESET_PAUSE_MS = 2 * 60 * 1000;
const ROLES = ["president", "co_president", "lead", "member"];
const REMIND_AFTER_MS = 14 * 24 * 3600 * 1000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** Link into an area of the website: its own address if set (email_settings.*_url), else a path on apply_base_url */
type Urls = { apply_base_url: string; team_url?: string | null; apply_url?: string | null; network_url?: string | null };
function areaLink(s: Urls, area: "team" | "apply" | "network", path: string): string {
  const own = s[`${area}_url` as const];
  if (own) return `${own.replace(/\/$/, "")}${path}`;
  return `${s.apply_base_url.replace(/\/$/, "")}${area === "team" ? "" : `/${area}`}${path}`;
}

type Kind = "invite" | "recovery";

/** One-time link for the welcome page; creates the auth user for invites. */
async function makeLink(db: SupabaseClient, email: string, kind: Kind) {
  const { data, error } = await db.auth.admin.generateLink({ type: kind, email });
  if (error || !data.user) throw new Error(error?.message ?? "link_failed");
  return { userId: data.user.id, token: data.properties.hashed_token };
}

/**
 * Team portal emails. `welcome` (joining the team: invite, adding the email, sending
 * the invitation again) always says welcome. There is one OneAIM login for the team
 * portal and the network: someone who already has a password (e.g. a participant)
 * just signs in with it; everyone else sets their password with the link.
 * Without `welcome` it's the "Forgot password?" email.
 */
async function sendMail(db: SupabaseClient, to: { email: string; name: string; first_name?: string | null }, kind: Kind, token: string,
  welcome?: { userId: string }) {
  const { data: s } = await db.from("email_settings").select("apply_base_url, team_url, apply_url, network_url").single();
  if (!s) throw new Error("email_settings missing");
  const link = areaLink(s, "team", `/welcome?token_hash=${encodeURIComponent(token)}&type=${kind}`);
  const first = to.first_name?.trim() || to.name.split(" ")[0];
  if (welcome || kind === "invite") {
    const { data: pw } = welcome ? await db.from("password_set").select("user_id").eq("user_id", welcome.userId).maybeSingle() : { data: null };
    const body = pw
      ? `Hi ${first},\n\nwelcome to the OneAIM team! You now have access to the team portal.\n\nSign in with your usual OneAIM login (the same email and password as for the OneAIM network):\n${areaLink(s, "team", "/login")}\n\nForgot your password? Use "Forgot password?" on the login page.\n\nSee you in the portal!\nOneAIM`
      : `Hi ${first},\n\nwelcome to the OneAIM team! You now have access to the team portal.\n\nSet your password here:\n${link}\n\nThe link works once and expires after a while. If it has expired, use "Forgot password?" on the login page. With this password you can also sign in to the OneAIM network.\n\nSee you in the portal!\nOneAIM`;
    await brevo(db, to, "Welcome to the OneAIM team", body);
    return;
  }
  const body = `Hi ${first},\n\nset a new password for the OneAIM team portal here:\n${link}\n\nThe link works once and expires after a while. If you didn't ask for this, you can ignore this email.\n\nOneAIM`;
  await brevo(db, to, "Set a new password for the OneAIM team portal", body);
}

/** Password link for the network ("Forgot password?"): one-time link, /network/welcome?token_hash=… */
async function sendNetworkMail(db: SupabaseClient, to: { email: string; name: string; first_name?: string | null }, kind: Kind, token: string) {
  const { data: s } = await db.from("email_settings").select("apply_base_url, team_url, apply_url, network_url, test_mode, test_recipient").single();
  if (!s) throw new Error("email_settings missing");
  const link = areaLink(s, "network", `/welcome?token_hash=${encodeURIComponent(token)}&type=${kind}`);
  const first = to.first_name?.trim() || to.name.split(" ")[0];
  const subject = "Your login for the OneAIM network";
  const body = `Hi ${first},\n\nset your password for the OneAIM network here:\n${link}\n\nThe link works once and expires after a while. If you didn't ask for this, you can ignore this email.\n\nYour OneAIM team`;
  await sendNetwork(db, s, to, subject, body);
}

/** Welcome to the network. The link (personal invite code) works until the password is set,
 *  then leads to the login, or straight into the network when already logged in. */
async function sendNetworkWelcome(db: SupabaseClient, to: { email: string; name: string; first_name?: string | null }, inviteToken: string) {
  const { data: s } = await db.from("email_settings").select("apply_base_url, team_url, apply_url, network_url, test_mode, test_recipient").single();
  if (!s) throw new Error("email_settings missing");
  const link = areaLink(s, "network", `/welcome?invite=${encodeURIComponent(inviteToken)}`);
  const first = to.first_name?.trim() || to.name.split(" ")[0];
  const subject = "Welcome to the OneAIM network!";
  const body = `Hi ${first},\n\ncongratulations, you are now a member of the OneAIM network!\n\nOneAIM brings together students and young professionals from medicine, engineering, computer science, business and beyond who want to shape the future of healthcare. As a member you are part of a community full of amazing people: participants of our programs, our city teams and alumni, together with our partners from industry, research and the startup world.\n\nOn the OneAIM network site you can find the other members, see who studies what and where, and get in touch with each other.\n\nSet your password and log in here:\n${link}\n\nAfter logging in, take a minute to complete your profile (photo, studies, LinkedIn), so others can find you.\n\nThe link stays valid until you've set your password; afterwards it takes you to the login.\n\nWelcome aboard!\nYour OneAIM team`;
  await sendNetwork(db, s, to, subject, body);
}

// Like all applicant emails: in test mode everything goes to the test address
async function sendNetwork(db: SupabaseClient, s: { test_mode: boolean; test_recipient: string | null }, to: { email: string; name: string }, subject: string, body: string) {
  const target = s.test_mode ? { email: s.test_recipient ?? "", name: to.name } : to;
  if (!target.email) throw new Error("test mode without test recipient");
  await brevo(db, target, s.test_mode ? `[TEST → ${to.email}] ${subject}` : subject, body);
}

/** Login (without password yet) + welcome email for a person in the network. */
async function inviteToNetwork(db: SupabaseClient, personId: string) {
  const { data: p } = await db.from("people").select("id, email, name, first_name").eq("id", personId).single();
  if (!p) throw new Error("not_found");
  const { data: acc } = await db.from("network_accounts").select("user_id").eq("person_id", p.id).maybeSingle();
  let userId: string | null = acc?.user_id ?? null;
  if (!userId) userId = ((await db.rpc("auth_user_id", { p_email: p.email })).data as string | null) ?? null;
  if (!userId) {
    const { data, error } = await db.auth.admin.createUser({ email: p.email, email_confirm: true });
    if (error || !data.user) throw new Error(error?.message ?? "user_failed");
    userId = data.user.id;
  }
  const { data: row, error } = await db.from("network_accounts")
    .upsert({ person_id: p.id, user_id: userId, invited_at: new Date().toISOString() })
    .select("invite_token").single();
  if (error || !row) throw new Error(error?.message ?? "account_failed");
  await sendNetworkWelcome(db, p, row.invite_token);
}

async function brevo(db: SupabaseClient, to: { email: string; name: string }, subject: string, body: string) {
  const apiKey = Deno.env.get("BREVO_API_KEY");
  if (!apiKey) throw new Error("BREVO_API_KEY is not set");
  const { data: s } = await db.from("email_settings").select("sender_email, reply_to").single();
  if (!s) throw new Error("email_settings missing");
  const res = await fetch(BREVO_URL, {
    method: "POST",
    headers: { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "OneAIM Team", email: s.sender_email },
      to: [{ email: to.email, name: to.name }],
      replyTo: { email: s.reply_to || s.sender_email },
      subject,
      textContent: body,
      htmlContent: emailHtml(body),
    }),
  });
  const out = await res.json().catch(() => ({}));
  await logAccountMail(db, to, subject, body, res.ok ? null : `Brevo ${res.status}: ${out.message ?? ""}`, out.messageId);
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${out.message ?? ""}`);
}

/** Shows account emails in the portal's email history. Personal links are not stored:
 *  every team member can read the history, and these links log someone in. */
async function logAccountMail(db: SupabaseClient, to: { email: string; name: string }, subject: string, body: string, error: string | null, messageId?: string) {
  try {
    const { data: p } = await db.from("people").select("id").ilike("email", to.email.trim()).maybeSingle();
    await db.from("email_log").insert({
      template: "account", person_id: p?.id ?? null, to_email: to.email, to_name: to.name || to.email,
      subject, body: body.replace(/https?:\/\/\S+/g, "[personal link, not stored]"),
      status: error ? "failed" : "sent", error, provider_message_id: messageId ?? null,
      queued_by: "OneAIM", sent_at: error ? null : new Date().toISOString(),
    });
  } catch { /* the email itself matters more than its log entry */ }
}

const EMAIL_CHANGE_VALID_MS = 24 * 3600 * 1000;
const EMAIL_CHANGES_PER_HOUR = 3;

/** Login (auth) + network/team profile get the new address. Returns the person as before. */
async function applyEmailChange(db: SupabaseClient, personId: string, email: string) {
  const { data: p } = await db.from("people").select("id, email, name, first_name").eq("id", personId).maybeSingle();
  if (!p) throw new Error("not_found");
  const { data: tm } = await db.from("team_members").select("user_id").eq("person_id", personId).maybeSingle();
  const { data: acc } = await db.from("network_accounts").select("user_id").eq("person_id", personId).maybeSingle();
  const userId: string | null = tm?.user_id ?? acc?.user_id ?? null;
  if (userId) {
    const { data: city } = await db.from("team_accounts").select("user_id").eq("user_id", userId).maybeSingle();
    if (city) throw new Error("city_login");
  }
  const other = (await db.rpc("auth_user_id", { p_email: email })).data as string | null;
  if (other && other !== userId) throw new Error("email_taken");
  if (userId) {
    const { error } = await db.auth.admin.updateUserById(userId, { email, email_confirm: true });
    if (error) throw new Error(error.message);
  }
  const { error } = await db.rpc("change_person_email", { p_person: personId, p_email: email });
  if (error) {
    if (userId) await db.auth.admin.updateUserById(userId, { email: p.email, email_confirm: true });
    throw new Error(error.message);
  }
  return { ...p, hasLogin: !!userId } as { email: string; name: string; first_name: string | null; hasLogin: boolean };
}

const EMAIL_ERRORS = ["invalid_email", "same_email", "email_taken", "city_login", "not_found"];
const emailError = (e: unknown) => {
  const msg = String(e instanceof Error ? e.message : e);
  return EMAIL_ERRORS.find(x => msg.includes(x)) ?? null;
};

type CheckMember = {
  id: string; email: string; name: string; first_name?: string | null; check_token: string | null; check_sent_at: string | null; locations: { name: string } | null;
};
const deadlineFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" });

/** Yearly "still active?" email; the link opens the team area's /checkin with Yes / No. */
async function sendCheck(db: SupabaseClient, m: CheckMember, reminder: boolean) {
  const { data: s } = await db.from("email_settings").select("apply_base_url, team_url, apply_url, network_url").single();
  const token = m.check_token ?? crypto.randomUUID();
  const link = s ? areaLink(s, "team", `/checkin?t=${token}`) : `/checkin?t=${token}`;
  const city = m.locations?.name ?? "";
  const first = (m as { first_name?: string | null }).first_name?.trim() || m.name.split(" ")[0];
  // No answer within one month of the first email → alumni (database job expire_team_checkins)
  const deadline = new Date(reminder && m.check_sent_at ? m.check_sent_at : Date.now());
  deadline.setMonth(deadline.getMonth() + 1);
  const body = `Hi ${first},\n\n${reminder ? "a quick reminder: " : ""}once a year we check who is still active in OneAIM ${city}. Are you still an active part of the team?\n\nPlease answer here (one click):\n${link}\n\nPlease answer by ${deadlineFmt.format(deadline)}. Without an answer, or if you have left, you'll move to our alumni and stay part of the OneAIM network.\n\nThanks!\nOneAIM`;
  await brevo(db, m, reminder ? "Reminder: still part of the OneAIM team?" : "Still part of the OneAIM team?", body);
  const now = new Date().toISOString();
  await db.from("team_members").update(reminder ? { check_reminded_at: now } : { check_token: token, check_sent_at: now }).eq("id", m.id);
}

/** Invite link, or a password link when the login already exists (e.g. an old city login). */
async function linkFor(db: SupabaseClient, email: string): Promise<{ userId: string; token: string; kind: Kind }> {
  try {
    return { ...(await makeLink(db, email, "invite")), kind: "invite" };
  } catch {
    return { ...(await makeLink(db, email, "recovery")), kind: "recovery" };
  }
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const input = await req.json().catch(() => ({}));
  const action = String(input.action ?? "");

  try {
    // "Forgot password" (both sites): at most 5 per hour from one address and 100 per hour overall.
    // Still answers ok, so it reveals nothing.
    if (action === "reset" && !((await withinLimit(db, "password_reset", clientIp(req), 5, "1 hour")) && (await withinLimit(db, "password_reset_all", "all", 100, "1 hour")))) {
      return json({ ok: true });
    }

    // ── Public: forgot password. Always answers ok, so it reveals nothing.
    if (action === "reset" && input.site === "members") {
      const email = String(input.email ?? "").trim().toLowerCase();
      const { data: p } = await db.from("people").select("id, email, name, first_name").eq("email", email).maybeSingle();
      const { data: inNetwork } = p ? await db.rpc("person_in_network", { p_person: p.id }) : { data: false };
      if (p && inNetwork === true) {
        const { data: acc } = await db.from("network_accounts").select("user_id, reset_sent_at").eq("person_id", p.id).maybeSingle();
        const { data: tm } = await db.from("team_members").select("user_id").eq("person_id", p.id).maybeSingle();
        if (!acc?.reset_sent_at || Date.now() - Date.parse(acc.reset_sent_at) > RESET_PAUSE_MS) {
          const link = await linkFor(db, p.email);
          // Team members keep their team login; others get (or keep) a network login
          if (!tm?.user_id) await db.from("network_accounts").upsert({ person_id: p.id, user_id: link.userId, reset_sent_at: new Date().toISOString() });
          else await db.from("network_accounts").upsert({ person_id: p.id, user_id: null, reset_sent_at: new Date().toISOString() });
          await sendNetworkMail(db, p, link.kind, link.token);
        }
      }
      return json({ ok: true });
    }

    // ── Public: welcome link of the network (/network/welcome?invite=…)
    //    set_password while the account has no password, then login.
    if (action === "welcome_status" || action === "welcome_set_password") {
      const token = String(input.token ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(token)) return json({ state: "invalid" });
      const { data: rows } = await db.rpc("network_welcome_info", { p_token: token });
      const info = (rows as { user_id: string | null; email: string; name: string; has_password: boolean }[] | null)?.[0];
      if (!info?.user_id) return json({ state: "invalid" });
      if (info.has_password) return json({ state: "login", email: info.email });
      if (action === "welcome_status") return json({ state: "set_password", email: info.email, name: info.name });
      const password = String(input.password ?? "");
      if (password.length < 10) return json({ error: "password_too_short" }, 400);
      const { error } = await db.auth.admin.updateUserById(info.user_id, { password, email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, email: info.email });
    }

    // ── Signed in (network or team): confirmation link to the new address
    if (action === "email_change_request") {
      const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
        global: { headers: { Authorization: `Bearer ${jwt}` } },
      });
      // Who is calling: the logged-in user's network account (or team profile).
      // (my_person_id() isn't callable by logged-in users, so look it up here.)
      const { data: own } = await caller.auth.getUser(jwt);
      const uid = own.user?.id;
      if (!uid) return json({ error: "not_allowed" }, 403);
      const { data: acc } = await db.from("network_accounts").select("person_id").eq("user_id", uid).maybeSingle();
      const { data: tm } = acc ? { data: null } : await db.from("team_members").select("person_id").eq("user_id", uid).maybeSingle();
      const personId = acc?.person_id ?? tm?.person_id;
      if (!personId) return json({ error: "not_allowed" }, 403);
      const email = String(input.email ?? "").trim().toLowerCase();
      if (!validEmail(email)) return json({ error: "invalid_email" }, 400);
      const { data: p } = await db.from("people").select("id, email, name, first_name").eq("id", personId).single();
      if (!p) return json({ error: "not_found" }, 404);
      if (p.email.toLowerCase() === email) return json({ error: "same_email" }, 400);
      const { data: takenP } = await db.from("people").select("id").eq("email", email).neq("id", p.id).maybeSingle();
      const { data: takenM } = await db.from("team_members").select("id, person_id").eq("email", email).maybeSingle();
      const takenU = (await db.rpc("auth_user_id", { p_email: email })).data as string | null;
      if (takenP || (takenM && takenM.person_id !== p.id) || (takenU && takenU !== own.user?.id)) return json({ error: "email_taken" }, 409);
      const { count } = await db.from("email_changes").select("token", { count: "exact", head: true })
        .eq("person_id", p.id).gte("created_at", new Date(Date.now() - 3600_000).toISOString());
      if ((count ?? 0) >= EMAIL_CHANGES_PER_HOUR) return json({ error: "too_many" }, 429);
      const { data: row, error } = await db.from("email_changes").insert({ person_id: p.id, new_email: email }).select("token").single();
      if (error || !row) throw new Error(error?.message ?? "insert_failed");
      const { data: s } = await db.from("email_settings").select("apply_base_url, team_url, apply_url, network_url").single();
      if (!s) throw new Error("email_settings missing");
      const link = areaLink(s, "network", `/confirm-email?t=${row.token}`);
      const first = p.first_name?.trim() || p.name.split(" ")[0];
      await brevo(db, { email, name: p.name }, "Confirm your new email address for OneAIM",
        `Hi ${first},\n\nyou asked to use this address for your OneAIM account from now on, instead of ${p.email}.\n\nConfirm it here:\n${link}\n\nThe link works for 24 hours. Until you confirm, nothing changes. If you didn't ask for this, you can ignore this email.\n\nYour OneAIM team`);
      return json({ ok: true });
    }

    // ── Public: the confirmation link's page
    if (action === "email_change_confirm") {
      const token = String(input.token ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(token)) return json({ state: "invalid" });
      const { data: c } = await db.from("email_changes").select("token, person_id, new_email, created_at, confirmed_at").eq("token", token).maybeSingle();
      if (!c) return json({ state: "invalid" });
      if (c.confirmed_at) return json({ state: "done", email: c.new_email });
      const { data: newer } = await db.from("email_changes").select("token").eq("person_id", c.person_id).gt("created_at", c.created_at).limit(1);
      if (Date.now() - Date.parse(c.created_at) > EMAIL_CHANGE_VALID_MS || newer?.length) return json({ state: "expired" });
      let before;
      try {
        before = await applyEmailChange(db, c.person_id, c.new_email);
      } catch (e) {
        const code = emailError(e);
        if (code === "email_taken") return json({ state: "taken" });
        throw e;
      }
      await db.from("email_changes").update({ confirmed_at: new Date().toISOString() }).eq("token", c.token);
      const first = before.first_name?.trim() || before.name.split(" ")[0];
      try {
        await brevo(db, { email: before.email, name: before.name }, "Your OneAIM email address was changed",
          `Hi ${first},\n\nthe email address of your OneAIM account was changed to ${c.new_email}. From now on, you log in with it and our emails go there.\n\nIf you didn't do this, please reply to this email right away.\n\nYour OneAIM team`);
      } catch (e) { console.error(e); }
      return json({ state: "changed", email: c.new_email });
    }

    if ((action === "network_queue" || action === "checkins") && !(await cronOrTeam(req, db))) return json({ error: "not_allowed" }, 403);

    if (action === "network_queue") {
      const { data: due } = await db.from("network_invites").select("id, person_id").is("sent_at", null).is("error", null).limit(50);
      let sent = 0, failed = 0;
      for (const i of due ?? []) {
        try {
          await inviteToNetwork(db, i.person_id);
          await db.from("network_invites").update({ sent_at: new Date().toISOString() }).eq("id", i.id);
          sent++;
        } catch (e) {
          await db.from("network_invites").update({ error: String(e instanceof Error ? e.message : e).slice(0, 300) }).eq("id", i.id);
          failed++;
        }
      }
      return json({ sent, failed });
    }

    if (action === "reset") {
      const email = String(input.email ?? "").trim().toLowerCase();
      const { data: m } = await db.from("team_members").select("id, name, first_name, email, reset_sent_at").eq("email", email).maybeSingle();
      if (m && (!m.reset_sent_at || Date.now() - Date.parse(m.reset_sent_at) > RESET_PAUSE_MS)) {
        await db.from("team_members").update({ reset_sent_at: new Date().toISOString() }).eq("id", m.id);
        const { token } = await makeLink(db, m.email, "recovery");
        await sendMail(db, m, "recovery", token);
      }
      return json({ ok: true });
    }

    // ── Timer job (or team): due yearly checks and reminders
    if (action === "checkins") {
      const sel = "id, email, name, first_name, check_token, check_sent_at, locations(name)";
      const now = new Date();
      const { data: due } = await db.from("team_members").select(sel).eq("status", "active").not("email", "is", null)
        .not("user_id", "is", null).is("check_sent_at", null).lte("next_check_at", now.toISOString());
      const { data: remind } = await db.from("team_members").select(sel).eq("status", "active").not("check_token", "is", null)
        .is("check_reminded_at", null).lte("check_sent_at", new Date(now.getTime() - REMIND_AFTER_MS).toISOString());
      let sent = 0, failed = 0;
      for (const [list, reminder] of [[due ?? [], false], [remind ?? [], true]] as const) {
        for (const m of list as unknown as CheckMember[]) {
          try { await sendCheck(db, m, reminder); sent++; } catch { failed++; }
        }
      }
      return json({ sent, failed });
    }

    // ── Everything else: signed-in team members only
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const { data: who } = await caller.auth.getUser(jwt);
    const { data: isTeam } = await caller.rpc("is_team");
    if (!who.user || isTeam !== true) return json({ error: "not_allowed" }, 403);

    // A person was deleted in the CRM: remove their network login (only if nobody uses it any more)
    if (action === "delete_login") {
      const userId = String(input.user_id ?? "");
      const { data: orphan } = await db.rpc("login_is_orphan", { p_user: userId });
      if (!userId || orphan !== true) return json({ error: "not_allowed" }, 400);
      await db.auth.admin.deleteUser(userId);
      return json({ ok: true });
    }

    if (action === "network_invite") {
      const { data: inNetwork } = await db.rpc("person_in_network", { p_person: input.person_id });
      if (inNetwork !== true) return json({ error: "not_in_network" }, 400);
      const { data: tm } = await db.from("team_members").select("user_id").eq("person_id", input.person_id).maybeSingle();
      if (tm?.user_id) return json({ error: "team_has_login" }, 400);
      await inviteToNetwork(db, String(input.person_id));
      return json({ ok: true });
    }

    if (action === "change_email") {
      const email = String(input.email ?? "").trim().toLowerCase();
      if (!validEmail(email)) return json({ error: "invalid_email" }, 400);
      let before;
      try {
        before = await applyEmailChange(db, String(input.person_id ?? ""), email);
      } catch (e) {
        const code = emailError(e);
        if (code) return json({ error: code }, code === "not_found" ? 404 : 409);
        throw e;
      }
      // Open requests from the person no longer apply
      await db.from("email_changes").delete().eq("person_id", String(input.person_id)).is("confirmed_at", null);
      const first = before.first_name?.trim() || before.name.split(" ")[0];
      let mailError: string | undefined;
      try {
        await brevo(db, { email, name: before.name }, "Your OneAIM email address was changed",
          `Hi ${first},\n\nthe OneAIM team changed the email address of your OneAIM account to this address (before: ${before.email}). From now on${before.hasLogin ? ", you log in with it (your password stays the same) and" : ","} our emails come here.\n\nIf you didn't expect this, please reply to this email.\n\nYour OneAIM team`);
      } catch (e) { mailError = String(e instanceof Error ? e.message : e); }
      // The old address is told as well, so a change can't happen unnoticed
      if (before.email) {
        try {
          await brevo(db, { email: before.email, name: before.name }, "Your OneAIM email address was changed",
            `Hi ${first},\n\nthe OneAIM team changed the email address of your OneAIM account from this address to ${email}. From now on${before.hasLogin ? ", you log in with the new address and" : ","} our emails go there.\n\nIf you didn't expect this, please reply to this email right away.\n\nYour OneAIM team`);
        } catch (e) { mailError ??= String(e instanceof Error ? e.message : e); }
      }
      return json(mailError ? { ok: true, mailError } : { ok: true });
    }

    if (action === "invite") {
      const email = String(input.email ?? "").trim().toLowerCase();
      // First + last name (older portal versions: one full name, split by the database)
      const firstName = String(input.first_name ?? "").trim().replace(/\s+/g, " ");
      const lastName = String(input.last_name ?? "").trim().replace(/\s+/g, " ");
      const name = (firstName || lastName ? `${firstName} ${lastName}` : String(input.name ?? "")).trim();
      if (!name || !validEmail(email)) return json({ error: "missing_field" }, 400);
      if (!ROLES.includes(input.role)) return json({ error: "invalid_option" }, 400);
      const { data: exists } = await db.from("team_members").select("id").eq("email", email).maybeSingle();
      if (exists) return json({ error: "member_exists" }, 409);
      // Check the network profile before creating the login, so a refused
      // name doesn't leave a login without a member behind.
      const { data: person } = await db.from("people").select("name").eq("email", email).maybeSingle();
      const norm = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();
      if (person && norm(person.name) !== norm(name)) return json({ error: `member_name_mismatch:${person.name}` }, 409);

      const link = await linkFor(db, email);
      const { data: member, error } = await db.from("team_members").insert({
        user_id: link.userId, email, name, ...(firstName || lastName ? { first_name: firstName, last_name: lastName } : {}),
        location_id: input.location_id, role: input.role,
        department_id: input.department_id || null, position: input.position || null,
        invited_at: new Date().toISOString(),
      }).select("id").single();
      if (error) throw new Error(error.message);
      try {
        await sendMail(db, { email, name, first_name: firstName || null }, link.kind, link.token, { userId: link.userId });
      } catch (e) {
        return json({ id: member.id, mailError: String(e instanceof Error ? e.message : e) });
      }
      return json({ id: member.id });
    }

    const { data: m } = await db.from("team_members").select("id, user_id, email, name, first_name").eq("id", input.member_id ?? "").maybeSingle();
    if (!m) return json({ error: "not_found" }, 404);

    if (action === "activate") {
      const email = String(input.email ?? "").trim().toLowerCase();
      if (!validEmail(email)) return json({ error: "invalid_email" }, 400);
      if (m.user_id) return json({ error: "member_exists" }, 409);
      const { data: taken } = await db.from("team_members").select("id").eq("email", email).neq("id", m.id).maybeSingle();
      if (taken) return json({ error: "member_exists" }, 409);
      const { data: person } = await db.from("people").select("name").eq("email", email).maybeSingle();
      const norm = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();
      if (person && norm(person.name) !== norm(m.name)) return json({ error: `member_name_mismatch:${person.name}` }, 409);

      const link = await linkFor(db, email);
      const { error } = await db.from("team_members")
        .update({ email, user_id: link.userId, invited_at: new Date().toISOString() }).eq("id", m.id);
      if (error) throw new Error(error.message);
      try {
        await sendMail(db, { email, name: m.name, first_name: m.first_name }, link.kind, link.token, { userId: link.userId });
      } catch (e) {
        return json({ ok: true, mailError: String(e instanceof Error ? e.message : e) });
      }
      return json({ ok: true });
    }

    if (action === "checkin_now") {
      const { data: c } = await db.from("team_members").select("id, email, name, first_name, check_token, check_sent_at, status, locations(name)").eq("id", m.id).single();
      if (!c?.email || c.status !== "active") return json({ error: "missing_field" }, 400);
      await db.from("team_members").update({ check_reminded_at: null }).eq("id", m.id);
      await sendCheck(db, c as unknown as CheckMember, false);
      return json({ ok: true });
    }

    if (action === "resend") {
      if (!m.email) return json({ error: "missing_field" }, 400);
      const link = await linkFor(db, m.email);
      if (!m.user_id) await db.from("team_members").update({ user_id: link.userId }).eq("id", m.id);
      await db.from("team_members").update({ invited_at: new Date().toISOString() }).eq("id", m.id);
      await sendMail(db, m, link.kind, link.token, { userId: link.userId });
      return json({ ok: true });
    }

    // Leaving the team = alumni: profile, positions, claims and the login stay (one login for team and network)
    if (action === "remove") {
      if (m.user_id === who.user.id) return json({ error: "remove_self" }, 400);
      const { error } = await db.from("team_members").update({ status: "alumni" }).eq("id", m.id);
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }

    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    return json({ error: String(e instanceof Error ? e.message : e) }, 500);
  }
});
