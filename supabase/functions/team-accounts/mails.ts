// All account emails: one function per email with its text, and the sending at the end.
// Emails about the team portal and about a changed address always go to the real address;
// network emails follow the test mode, like all applicant emails.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { postToBrevo } from "../_shared/brevo.ts";
import { emailHtml } from "../_shared/email-html.ts";
import { areaLink } from "../_shared/links.ts";

export type LinkKind = "invite" | "recovery";
type Recipient = { email: string; name: string; first_name?: string | null };

/** First name(s) as stored; else the first word of the name */
const firstName = (p: { name: string; first_name?: string | null }) => p.first_name?.trim() || p.name.split(" ")[0];

/** An email text from its paragraphs, with an empty line between them */
const paragraphs = (...parts: string[]) => parts.join("\n\n");

async function emailSettings(db: SupabaseClient) {
  const { data } = await db.from("email_settings")
    .select("apply_base_url, team_url, apply_url, network_url, test_mode, test_recipient").single();
  if (!data) throw new Error("email_settings missing");
  return data;
}

/** One-time link: the /welcome page of the team area or the network site redeems the token (supabase.auth.verifyOtp) */
const welcomePath = (kind: LinkKind, token: string) => `/welcome?token_hash=${encodeURIComponent(token)}&type=${kind}`;

// ── Team portal ──────────────────────────────────────────────────────────

/**
 * Joining the team (invite, adding the email, sending the invitation again). There is one
 * OneAIM login for the team portal and the network: someone who already has a password
 * (e.g. a participant) just signs in with it; everyone else sets their password with the link.
 */
export async function sendTeamWelcome(db: SupabaseClient, to: Recipient, kind: LinkKind, token: string, userId: string) {
  const settings = await emailSettings(db);
  const { data: hasPassword } = await db.from("password_set").select("user_id").eq("user_id", userId).maybeSingle();
  const howToSignIn = hasPassword
    ? [
      "Sign in with your usual OneAIM login (the same email and password as for the OneAIM network):\n" +
        areaLink(settings, "team", "/login"),
      `Forgot your password? Use "Forgot password?" on the login page.`,
    ]
    : [
      `Set your password here:\n${areaLink(settings, "team", welcomePath(kind, token))}`,
      `The link works once and expires after a while. If it has expired, use "Forgot password?" on the login page. ` +
        "With this password you can also sign in to the OneAIM network.",
    ];
  await send(db, to, "Welcome to the OneAIM team", paragraphs(
    `Hi ${firstName(to)},`,
    "welcome to the OneAIM team! You now have access to the team portal.",
    ...howToSignIn,
    "See you in the portal!\nOneAIM",
  ));
}

/** "Forgot password?" of the team portal */
export async function sendTeamReset(db: SupabaseClient, to: Recipient, token: string) {
  const link = areaLink(await emailSettings(db), "team", welcomePath("recovery", token));
  await send(db, to, "Set a new password for the OneAIM team portal", paragraphs(
    `Hi ${firstName(to)},`,
    `set a new password for the OneAIM team portal here:\n${link}`,
    "The link works once and expires after a while. If you didn't ask for this, you can ignore this email.",
    "OneAIM",
  ));
}

// ── Yearly check ─────────────────────────────────────────────────────────

export type CheckMember = {
  id: string;
  email: string;
  name: string;
  first_name?: string | null;
  check_token: string | null;
  check_sent_at: string | null;
  locations: { name: string } | null;
};

const deadlineFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin",
});

/** Yearly "still active?" email; the link opens the team area's /checkin with Yes / No. */
export async function sendCheck(db: SupabaseClient, member: CheckMember, reminder: boolean) {
  const token = member.check_token ?? crypto.randomUUID();
  const link = areaLink(await emailSettings(db), "team", `/checkin?t=${token}`);
  // No answer within one month of the first email → alumni (database job expire_team_checkins)
  const deadline = new Date(reminder && member.check_sent_at ? member.check_sent_at : Date.now());
  deadline.setMonth(deadline.getMonth() + 1);

  const city = member.locations?.name ?? "";
  const subject = reminder ? "Reminder: still part of the OneAIM team?" : "Still part of the OneAIM team?";
  await send(db, member, subject, paragraphs(
    `Hi ${firstName(member)},`,
    `${reminder ? "a quick reminder: " : ""}once a year we check who is still active in OneAIM ${city}. ` +
      "Are you still an active part of the team?",
    `Please answer here (one click):\n${link}`,
    `Please answer by ${deadlineFormat.format(deadline)}. Without an answer, or if you have left, ` +
      "you'll move to our alumni and stay part of the OneAIM network.",
    "Thanks!\nOneAIM",
  ));

  const now = new Date().toISOString();
  const sentColumns = reminder ? { check_reminded_at: now } : { check_token: token, check_sent_at: now };
  await db.from("team_members").update(sentColumns).eq("id", member.id);
}

// ── Network ──────────────────────────────────────────────────────────────

/** "Forgot password?" of the network site */
export async function sendNetworkReset(db: SupabaseClient, to: Recipient, kind: LinkKind, token: string) {
  const settings = await emailSettings(db);
  const link = areaLink(settings, "network", welcomePath(kind, token));
  await sendNetwork(db, settings, to, "Your login for the OneAIM network", paragraphs(
    `Hi ${firstName(to)},`,
    `set your password for the OneAIM network here:\n${link}`,
    "The link works once and expires after a while. If you didn't ask for this, you can ignore this email.",
    "Your OneAIM team",
  ));
}

/** Welcome to the network. The link (personal invite code) works until the password is set,
 *  then leads to the login, or straight into the network when already logged in. */
export async function sendNetworkWelcome(db: SupabaseClient, to: Recipient, inviteToken: string) {
  const settings = await emailSettings(db);
  const link = areaLink(settings, "network", `/welcome?invite=${encodeURIComponent(inviteToken)}`);
  await sendNetwork(db, settings, to, "Welcome to the OneAIM network!", paragraphs(
    `Hi ${firstName(to)},`,
    "congratulations, you are now a member of the OneAIM network!",
    "OneAIM brings together students and young professionals from medicine, engineering, computer science, " +
      "business and beyond who want to shape the future of healthcare. As a member you are part of a community " +
      "full of amazing people: participants of our programs, our city teams and alumni, together with our partners " +
      "from industry, research and the startup world.",
    "On the OneAIM network site you can find the other members, see who studies what and where, " +
      "and get in touch with each other.",
    `Set your password and log in here:\n${link}`,
    "After logging in, take a minute to complete your profile (photo, studies, LinkedIn), so others can find you.",
    "The link stays valid until you've set your password; afterwards it takes you to the login.",
    "Welcome aboard!\nYour OneAIM team",
  ));
}

// ── Changed email address ────────────────────────────────────────────────

const ADDRESS_CHANGED = "Your OneAIM email address was changed";

/** To the new address: the link that confirms it */
export async function sendConfirmNewEmail(db: SupabaseClient, person: Recipient, newEmail: string, token: string) {
  const link = areaLink(await emailSettings(db), "network", `/confirm-email?t=${token}`);
  await send(db, { email: newEmail, name: person.name }, "Confirm your new email address for OneAIM", paragraphs(
    `Hi ${firstName(person)},`,
    `you asked to use this address for your OneAIM account from now on, instead of ${person.email}.`,
    `Confirm it here:\n${link}`,
    "The link works for 24 hours. Until you confirm, nothing changes. If you didn't ask for this, you can ignore this email.",
    "Your OneAIM team",
  ));
}

/** To the old address, after the person changed it themselves */
export async function sendEmailChanged(db: SupabaseClient, before: Recipient, newEmail: string) {
  await send(db, before, ADDRESS_CHANGED, paragraphs(
    `Hi ${firstName(before)},`,
    `the email address of your OneAIM account was changed to ${newEmail}. ` +
      "From now on, you log in with it and our emails go there.",
    "If you didn't do this, please reply to this email right away.",
    "Your OneAIM team",
  ));
}

/** The team changed the address: to the new address … */
export async function sendTeamChangedEmailToNew(
  db: SupabaseClient, before: Recipient & { hasLogin: boolean }, newEmail: string,
) {
  const login = before.hasLogin ? ", you log in with it (your password stays the same) and" : ",";
  await send(db, { email: newEmail, name: before.name }, ADDRESS_CHANGED, paragraphs(
    `Hi ${firstName(before)},`,
    `the OneAIM team changed the email address of your OneAIM account to this address (before: ${before.email}). ` +
      `From now on${login} our emails come here.`,
    "If you didn't expect this, please reply to this email.",
    "Your OneAIM team",
  ));
}

/** … and to the old address, so a change can't happen unnoticed */
export async function sendTeamChangedEmailToOld(
  db: SupabaseClient, before: Recipient & { hasLogin: boolean }, newEmail: string,
) {
  const login = before.hasLogin ? ", you log in with the new address and" : ",";
  await send(db, before, ADDRESS_CHANGED, paragraphs(
    `Hi ${firstName(before)},`,
    `the OneAIM team changed the email address of your OneAIM account from this address to ${newEmail}. ` +
      `From now on${login} our emails go there.`,
    "If you didn't expect this, please reply to this email right away.",
    "Your OneAIM team",
  ));
}

// ── Sending ──────────────────────────────────────────────────────────────

/** Like all applicant emails: in test mode everything goes to the test address */
async function sendNetwork(
  db: SupabaseClient, settings: { test_mode: boolean; test_recipient: string | null },
  to: Recipient, subject: string, body: string,
) {
  const target = settings.test_mode ? { email: settings.test_recipient ?? "", name: to.name } : to;
  if (!target.email) throw new Error("test mode without test recipient");
  await send(db, target, settings.test_mode ? `[TEST → ${to.email}] ${subject}` : subject, body);
}

async function send(db: SupabaseClient, to: { email: string; name: string }, subject: string, body: string) {
  const apiKey = Deno.env.get("BREVO_API_KEY");
  if (!apiKey) throw new Error("BREVO_API_KEY is not set");
  const { data: settings } = await db.from("email_settings").select("sender_email, reply_to").single();
  if (!settings) throw new Error("email_settings missing");
  const res = await postToBrevo(apiKey, {
    sender: { name: "OneAIM Team", email: settings.sender_email },
    to: [{ email: to.email, name: to.name }],
    replyTo: { email: settings.reply_to || settings.sender_email },
    subject,
    textContent: body,
    htmlContent: emailHtml(body),
  });
  const out = await res.json().catch(() => ({}));
  const error = res.ok ? null : `Brevo ${res.status}: ${out.message ?? ""}`;
  await logAccountMail(db, to, subject, body, error, out.messageId);
  if (error) throw new Error(error);
}

/** Shows account emails in the portal's email history. Personal links are not stored:
 *  every team member can read the history, and these links log someone in. */
async function logAccountMail(
  db: SupabaseClient, to: { email: string; name: string }, subject: string, body: string,
  error: string | null, messageId?: string,
) {
  try {
    const { data: person } = await db.from("people").select("id").ilike("email", to.email.trim()).maybeSingle();
    await db.from("email_log").insert({
      template: "account",
      person_id: person?.id ?? null,
      to_email: to.email,
      to_name: to.name || to.email,
      subject,
      body: body.replace(/https?:\/\/\S+/g, "[personal link, not stored]"),
      status: error ? "failed" : "sent",
      error,
      provider_message_id: messageId ?? null,
      queued_by: "OneAIM",
      sent_at: error ? null : new Date().toISOString(),
    });
  } catch { /* the email itself matters more than its log entry */ }
}
