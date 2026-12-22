// supabase/functions/send-emails
//
// Sends the queued emails (table email_log) through Brevo.
// • Called by the portal right after a submission or team decision, and
//   every few minutes by pg_cron (retries, emails held back by the limit).
// • Safe to call by anyone: it only sends what the database already queued.
// • {action: "test", subject, body, layout?, header?, location?}  (team only)
//   "Send a test to me" in the portal: sends that text in the email design
//   only to the signed-in team member's own address; nothing is queued or logged.
// • Settings (sender, test mode, daily limit) come from email_settings,
//   the Brevo key from the function secret BREVO_API_KEY.

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { callerClient } from "../_shared/access.ts";
import { postToBrevo } from "../_shared/brevo.ts";
import { emailHtml, type Layout } from "../_shared/email-html.ts";
import { defaultTemplates, type EmailTemplate, type TemplateKey } from "../_shared/email-templates.ts";
import { cors, errText, json } from "../_shared/http.ts";
import { areaLink } from "../_shared/links.ts";
import { base64, berlinTime, eventIcs, interviewIcs } from "./ics.ts";
import { berlinDate, fillPlaceholders, formatDate, formatSlot, interviewDates, tidy } from "./texts.ts";

const MAX_ATTEMPTS = 5;
const BATCH = 50;

// Already written when queued (by the team, or by the database: website sign-ups); sent as is
const WRITTEN = ["reply", "event_signup", "round_alert"];

/** A row from the database, with the columns its query selects */
// deno-lint-ignore no-explicit-any
type Row = any;

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const apiKey = Deno.env.get("BREVO_API_KEY");
  // deno-lint-ignore no-explicit-any
  const input: any = await req.json().catch(() => ({}));
  if (input?.action === "test") return sendTest(req, db, apiKey, input);
  if (!apiKey) return json({ sent: 0, skipped: "BREVO_API_KEY is not set" });

  const { data: settings, error: settingsError } = await db.from("email_settings").select("*").single();
  if (settingsError || !settings) return json({ error: "email_settings missing" }, 500);
  if (settings.test_mode && !settings.test_recipient) {
    return json({ sent: 0, skipped: "Test mode is on but no test recipient is set" });
  }

  // Daily limit (German calendar day)
  const dayStart = berlinTime(berlinDate(new Date()), "00:00");
  const { count: sentToday } = await db.from("email_log").select("id", { count: "exact", head: true })
    .eq("status", "sent").gte("sent_at", dayStart.toISOString());
  const budget = Math.min(BATCH, settings.daily_limit - (sentToday ?? 0));
  if (budget <= 0) return json({ sent: 0, skipped: "Daily limit reached, remaining emails go out tomorrow" });

  const retryBefore = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data: queued } = await db.from("email_log").select("*")
    .eq("status", "queued").lt("attempts", MAX_ATTEMPTS)
    .or(`last_attempt_at.is.null,last_attempt_at.lt.${retryBefore}`)
    .order("created_at").limit(budget);

  let sent = 0;
  let failed = 0;
  for (const mail of queued ?? []) {
    // Claim the row so parallel runs don't send it twice
    const { data: claimed } = await db.from("email_log")
      .update({ attempts: mail.attempts + 1, last_attempt_at: new Date().toISOString() })
      .eq("id", mail.id).eq("status", "queued").eq("attempts", mail.attempts)
      .select("id");
    if (!claimed?.length) continue;

    try {
      await sendQueued(db, apiKey, settings, mail);
      sent++;
    } catch (e) {
      const wasLastAttempt = mail.attempts + 1 >= MAX_ATTEMPTS;
      await db.from("email_log")
        .update({ status: wasLastAttempt ? "failed" : "queued", error: errText(e) })
        .eq("id", mail.id);
      failed++;
    }
  }

  return json({ sent, failed, testMode: settings.test_mode });
});

/** Puts one queued email together, sends it and records that in the email log */
async function sendQueued(db: SupabaseClient, apiKey: string, settings: Row, mail: Row) {
  const about = await loadAbout(db, mail);
  const template = chooseTemplate(mail, about);
  const values = await placeholderValues(db, settings, mail, about, template);

  const written = WRITTEN.includes(mail.template);
  const subject = written ? template.subject : tidy(fillPlaceholders(template.subject, values));
  let body = written ? template.body : tidy(fillPlaceholders(template.body, values));
  if (mail.template === "confirmation" && mail.submission_id) {
    body = await withProfileLink(db, settings, mail.submission_id, body);
  }

  const to = settings.test_mode ? settings.test_recipient : mail.to_email;
  const sender = { name: tidy(fillPlaceholders(settings.sender_name, values)) || "OneAIM", email: settings.sender_email };

  let attachment: Attachment | null = null;
  if (mail.template === "interview_booked") attachment = interviewAttachment(mail, about.slot!, values, sender, to);
  if (mail.template === "event_signup" && mail.event_id) attachment = await eventAttachment(db, settings, mail);

  // Design: replies look like a normal email, city updates and group emails like a newsletter
  const layout: Layout = mail.layout ?? (mail.template === "reply" ? "reply" : "personal");
  const unsubscribeToken = layout === "newsletter" ? await findUnsubscribeToken(db, mail) : null;
  const unsubscribeUrl = unsubscribeToken ? areaLink(settings, "apply", `/unsubscribe?t=${unsubscribeToken}`) : undefined;
  const headers = mailHeaders(mail, unsubscribeToken);

  // Further recipients and Cc (Reply all / Forward from the portal); test mode: only the test inbox
  const moreTo: string[] = settings.test_mode ? [] : mail.more_to ?? [];
  const cc: string[] = settings.test_mode ? [] : mail.cc_emails ?? [];

  // Entries that are undefined are left out of the request
  const res = await postToBrevo(apiKey, {
    sender,
    headers: Object.keys(headers).length ? headers : undefined,
    to: [{ email: to, name: mail.to_name }, ...moreTo.map(email => ({ email }))],
    cc: cc.length ? cc.map(email => ({ email })) : undefined,
    replyTo: { email: settings.reply_to || settings.sender_email },
    subject: settings.test_mode ? `[TEST → ${mail.to_email}] ${subject}` : subject,
    textContent: body,
    htmlContent: emailHtml(body, { layout, header: mail.header, unsubscribeUrl }),
    attachment: attachment ? [attachment] : undefined,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${out.message ?? JSON.stringify(out)}`);

  await db.from("email_log").update({
    status: "sent",
    subject,
    // The copy in the log has no working personal links (booking, sign-up, profile, feedback, …)
    body: body.replace(/([?&]t=)[0-9a-f-]{36}/gi, "$1…"),
    provider_message_id: out.messageId ?? null,
    sent_at: new Date().toISOString(),
    error: settings.test_mode ? `test mode: sent to ${to}` : null,
  }).eq("id", mail.id);
}

// ── What an email is about ───────────────────────────────────────────────

interface Slot { starts_at: string; duration_min: number; location: string; meeting_link: string | null }

interface About {
  application: Row | null;
  submission: Row | null;
  slot: Slot | null;
  feedback: Row | null;
}

/** Loads the application, submission, interview and feedback; fails if the template can't do without them */
async function loadAbout(db: SupabaseClient, mail: Row): Promise<About> {
  let application: Row | null = null;
  if (mail.application_id) {
    const columns = "id, title, pipeline, templates, deadline, starts_at, location_id, " +
      "interviews_from, interviews_to, interviews_label, programs(name), locations(name), semesters(label)";
    application = (await db.from("applications").select(columns).eq("id", mail.application_id).single()).data;
  }
  // Already written emails may have no application; all others need one
  if (!application && !WRITTEN.includes(mail.template)) throw new Error("application not found");

  let submission: Row | null = null;
  if (mail.submission_id) {
    const columns = "booking_token, feedback_token, interview_slots(starts_at, duration_min, location, meeting_link)";
    submission = (await db.from("submissions").select(columns).eq("id", mail.submission_id).single()).data;
  }
  const slot: Slot | null = submission?.interview_slots ?? null;
  if (mail.template === "interview_booked" && !slot) throw new Error("no interview slot booked");
  if (mail.template !== "feedback") return { application, submission, slot, feedback: null };

  if (!submission) throw new Error("no participant for the feedback link");
  let feedback: Row | null = null;
  if (mail.feedback_id) {
    feedback = (await db.from("feedback_forms").select("id, subject, body").eq("id", mail.feedback_id).single()).data;
  }
  if (!feedback) throw new Error("feedback not found");
  return { application, submission, slot, feedback };
}

// ── Text ─────────────────────────────────────────────────────────────────

/** Written emails as they are; else the text of the feedback or application, with our default where it has none */
function chooseTemplate(mail: Row, { application, feedback }: About): EmailTemplate {
  if (WRITTEN.includes(mail.template)) return { subject: mail.subject ?? "", body: mail.body ?? "" };

  const defaults = defaultTemplates(application.pipeline);
  if (feedback) {
    return { subject: feedback.subject || defaults.feedback.subject, body: feedback.body || defaults.feedback.body };
  }
  return { ...defaults[mail.template as TemplateKey], ...(application.templates?.[mail.template] ?? {}) };
}

async function placeholderValues(
  db: SupabaseClient, settings: Row, mail: Row, about: About, template: EmailTemplate,
): Promise<Record<string, string>> {
  const { application, submission, slot, feedback } = about;
  const program = application?.programs?.name ?? "";
  const semester = application?.semesters?.label ?? "";
  // A joint round for all cities is signed by "OneAIM", not by a city team
  const location = application?.location_id === "all" ? "" : application?.locations?.name ?? "";
  const title = application ? application.title || `${program} ${location} – ${semester}` : "";

  const usesDates = !WRITTEN.includes(mail.template) && /\{(interview_dates|book_by)\}/.test(template.subject + template.body);
  const interviews = usesDates ? await interviewDates(db, application) : null;

  // First name(s) as stored in the profile ("Anna Lena"); else the first word of the name
  const { data: person } = await db.from("people").select("first_name")
    .eq("email", String(mail.to_email).toLowerCase()).maybeSingle();
  const firstName = person?.first_name?.trim() || mail.to_name.trim().split(/\s+/)[0];

  const feedbackPath = `/feedback?t=${submission?.feedback_token}${feedback ? `&f=${feedback.id}` : ""}`;
  return {
    "{first_name}": firstName,
    "{full_name}": mail.to_name,
    "{application}": title,
    "{program}": program,
    "{location}": location,
    "{semester}": semester,
    "{deadline}": formatDate(application?.deadline),
    "{start_date}": application?.starts_at ? formatDate(application.starts_at) : "soon (date to be announced)",
    "{interview_dates}": interviews?.dates ?? "",
    "{book_by}": interviews?.bookBy ?? "",
    "{booking_link}": submission ? areaLink(settings, "apply", `/book?t=${submission.booking_token}`) : "",
    "{feedback_link}": submission ? areaLink(settings, "apply", feedbackPath) : "",
    "{interview_time}": slot ? `${formatSlot(slot.starts_at)} (${slot.duration_min} min, German time)` : "",
    "{interview_place}": slot?.location || "Online",
    "{meeting_link}": slot?.meeting_link || "follows in a separate email",
  };
}

/** Applied with the email of an existing profile: its details are only updated after a click on this link */
async function withProfileLink(db: SupabaseClient, settings: Row, submissionId: string, body: string): Promise<string> {
  const { data: row } = await db.from("tokens").select("token").eq("purpose", "profile_update").eq("ref_id", submissionId)
    .is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!row) return body;

  const link = areaLink(settings, "apply", `/profile-update?t=${row.token}`);
  const note = "\n\nYou already have a OneAIM profile with this email address. " +
    `To update it with the details from this application, click here:\n${link}`;
  // above the sign-off ("Best, …"), if the text has one
  const signOffs = ["\n\nBest", "\n\nKind regards", "\n\nCheers"];
  const end = Math.max(...signOffs.map(signOff => body.lastIndexOf(signOff)));
  return end > 0 ? body.slice(0, end) + note + body.slice(end) : body + note;
}

// ── Calendar files ───────────────────────────────────────────────────────

interface Attachment { name: string; content: string }

/** Booked interview: calendar invitation with the meeting link */
function interviewAttachment(
  mail: Row, slot: Slot, values: Record<string, string>, sender: { name: string; email: string }, to: string,
): Attachment {
  const ics = interviewIcs({
    uid: `interview-${mail.submission_id}`,
    title: `OneAIM interview: ${values["{application}"]}`,
    start: slot.starts_at,
    minutes: slot.duration_min,
    place: slot.location || "Online",
    link: slot.meeting_link,
    changeLink: values["{booking_link}"],
    organizer: sender,
    guest: { name: mail.to_name, email: to },
  });
  return { name: "invite.ics", content: base64(ics) };
}

/** Where an event is online, next to its venue and city */
const ONLINE_LABEL: Record<string, string> = { online: "Online", hybrid: "also online" };

/** Event sign-up ("You're in"): calendar entry of the event */
async function eventAttachment(db: SupabaseClient, settings: Row, mail: Row): Promise<Attachment | null> {
  const columns = "id, title, date, end_date, start_time, end_time, venue, format, meeting_url, text, locations:city(name)";
  const event: Row | null = (await db.from("website_events").select(columns).eq("id", mail.event_id).maybeSingle()).data;
  if (!event) return null;

  let cancelLink: string | undefined;
  if (mail.person_id) {
    const { data: signup } = await db.from("event_signups").select("token")
      .eq("event_id", event.id).eq("person_id", mail.person_id).maybeSingle();
    if (signup) cancelLink = areaLink(settings, "apply", `/signup?t=${signup.token}`);
  }
  const ics = eventIcs({
    uid: `event-${event.id}-${mail.person_id ?? mail.id}`,
    title: event.title,
    date: event.date,
    endDate: event.end_date,
    startTime: event.start_time,
    endTime: event.end_time,
    text: event.text,
    place: [event.venue, ONLINE_LABEL[event.format], event.locations?.name].filter(Boolean).join(", "),
    // Online / hybrid: the meeting link in the calendar entry too
    meetingLink: event.format === "in_person" ? undefined : event.meeting_url ?? undefined,
    cancelLink,
  });
  return { name: "event.ics", content: base64(ics) };
}

// ── Headers ──────────────────────────────────────────────────────────────

/** The token for the unsubscribe link: stored with the email, else the one of the person's city updates */
async function findUnsubscribeToken(db: SupabaseClient, mail: Row): Promise<string | null> {
  if (mail.unsubscribe_token) return mail.unsubscribe_token;
  if (!mail.person_id) return null;
  const { data: subscription } = await db.from("city_subscriptions").select("token").eq("person_id", mail.person_id)
    .not("confirmed_at", "is", null).limit(1).maybeSingle();
  return subscription?.token ?? null;
}

function mailHeaders(mail: Row, unsubscribeToken: string | null): Record<string, string> {
  const headers: Record<string, string> = {};
  // Keep replies in the same conversation in the recipient's mail program
  if (mail.in_reply_to) headers["In-Reply-To"] = mail.in_reply_to;
  if (mail.references_ids?.length) headers["References"] = mail.references_ids.join(" ");
  // One-click unsubscribe button of Gmail, Apple Mail and others (RFC 8058)
  if (unsubscribeToken) {
    headers["List-Unsubscribe"] = `<${Deno.env.get("SUPABASE_URL")}/functions/v1/unsubscribe?t=${unsubscribeToken}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  return headers;
}

// ── "Send a test to me" ──────────────────────────────────────────────────

/** The given text in the email design, only to the caller's own address */
// deno-lint-ignore no-explicit-any
async function sendTest(req: Request, db: SupabaseClient, apiKey: string | undefined, input: any): Promise<Response> {
  const { jwt, caller } = callerClient(req);
  const { data: who } = await caller.auth.getUser(jwt);
  const { data: isTeam } = await caller.rpc("is_team");
  const to = who.user?.email;
  if (!to || isTeam !== true) return json({ error: "not_allowed" }, 403);
  if (!apiKey) return json({ error: "BREVO_API_KEY is not set" }, 500);

  const subject = String(input.subject ?? "").slice(0, 300);
  const body = String(input.body ?? "").slice(0, 50_000);
  if (!body.trim()) return json({ error: "empty" }, 400);
  const layout: Layout = ["personal", "reply", "newsletter"].includes(input.layout) ? input.layout : "personal";
  const { data: settings } = await db.from("email_settings").select("sender_name, sender_email, reply_to").single();
  if (!settings) return json({ error: "email_settings missing" }, 500);

  const senderName = tidy(fillPlaceholders(settings.sender_name, { "{location}": String(input.location ?? "") }));
  const unsubscribeUrl = layout === "newsletter" ? "#" : undefined;
  const res = await postToBrevo(apiKey, {
    sender: { name: senderName || "OneAIM", email: settings.sender_email },
    to: [{ email: to }],
    replyTo: { email: settings.reply_to || settings.sender_email },
    subject: `[Test] ${subject}`,
    textContent: body,
    htmlContent: emailHtml(body, { layout, header: input.header, unsubscribeUrl }),
  });
  if (!res.ok) {
    const out = await res.json().catch(() => ({}));
    return json({ error: `Brevo ${res.status}: ${out.message ?? ""}` }, 502);
  }
  return json({ ok: true, to });
}
