// supabase/functions/sync-mailbox
//
// Reads new emails from the sender account's inbox (IMAP, e.g. Strato) and
// stores them in mailbox_messages, matched to people and applications.
// • Runs every 2 minutes (pg_cron) and on "Sync now" in the portal.
// • Only for the timer job (with its key) or a signed-in team member:
//   every call logs in to the mailbox.
// • Secrets: IMAP_USER, IMAP_PASSWORD (set by you), IMAP_HOST (optional,
//   default imap.strato.de).

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import PostalMime from "npm:postal-mime@2.4.4";
import { cronOrTeam } from "../_shared/access.ts";
import { cors, errText, json } from "../_shared/http.ts";
import { findIn, Imap, imapDate } from "./imap.ts";

const BATCH = 30;                       // messages per run (cron catches up)
const MAX_BODY_BYTES = 8 * 1024 * 1024; // bigger mails: headers only

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const user = Deno.env.get("IMAP_USER");
  const pass = Deno.env.get("IMAP_PASSWORD");
  const host = Deno.env.get("IMAP_HOST") ?? "imap.strato.de";
  if (!user || !pass) return json({ synced: 0, skipped: "IMAP_USER / IMAP_PASSWORD are not set" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (!(await cronOrTeam(req, db))) return json({ error: "not_allowed" }, 403);
  const { data: state } = await db.from("mailbox_state").select("*").single();
  if (!state) return json({ error: "mailbox_state missing" }, 500);

  // Don't retry credentials the server already rejected (avoids a mailbox lock)
  const credentialsHash = await sha256(`${host}\n${user}\n${pass}`);
  if (state.failed_credentials_hash === credentialsHash) {
    return json({ synced: 0, error: "Mailbox login was rejected. Store the correct password (IMAP_PASSWORD) to try again." });
  }

  let imap: Imap | null = null;
  let synced = 0;
  try {
    imap = await Imap.open(host);
    try {
      await imap.login(user, pass);
    } catch (e) {
      await db.from("mailbox_state").update({ failed_credentials_hash: credentialsHash }).eq("id", true);
      throw e;
    }
    const inbox = await imap.command('SELECT "INBOX"');
    const uidValidity = Number(findIn(inbox, /UIDVALIDITY (\d+)/) ?? 0);

    // Mailbox was rebuilt on the server: start over from sync_since (duplicates are skipped by Message-ID)
    const lastUid = state.uid_validity === uidValidity ? Number(state.last_uid) : 0;
    const uids = await newUids(imap, lastUid, new Date(state.sync_since));
    for (const uid of uids) {
      const email = await fetchEmail(imap, uid);
      if (email && await saveEmail(db, email, uidValidity)) synced++;
      await db.from("mailbox_state").update({ uid_validity: uidValidity, last_uid: uid }).eq("id", true);
    }

    await db.from("mailbox_state").update({
      uid_validity: uidValidity, last_sync_at: new Date().toISOString(), last_error: null, failed_credentials_hash: null,
    }).eq("id", true);
    return json({ synced, more: uids.length === BATCH });
  } catch (e) {
    const message = errText(e);
    await db.from("mailbox_state").update({ last_sync_at: new Date().toISOString(), last_error: message }).eq("id", true);
    return json({ synced, error: message }, 500);
  } finally {
    await imap?.close();
  }
});

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

// ── Reading the mailbox ──────────────────────────────────────────────────

/** The numbers (UIDs) of the emails after `lastUid`, or since a date on the first run; the oldest first */
async function newUids(imap: Imap, lastUid: number, since: Date): Promise<number[]> {
  const search = lastUid > 0
    ? await imap.command(`UID SEARCH UID ${lastUid + 1}:*`)
    : await imap.command(`UID SEARCH SINCE ${imapDate(since)}`);
  const prefix = "* SEARCH";
  return search
    .filter(r => r.line.startsWith(prefix))
    .flatMap(r => r.line.slice(prefix.length).trim().split(/\s+/).filter(Boolean).map(Number))
    .filter(uid => uid > lastUid)   // servers always return at least the newest one
    .sort((a, b) => a - b)
    .slice(0, BATCH);
}

interface FetchedEmail {
  uid: number;
  raw: Uint8Array;
  tooLarge: boolean;
  /** When the server received it */
  serverDate?: string;
}

async function fetchEmail(imap: Imap, uid: number): Promise<FetchedEmail | null> {
  const info = await imap.command(`UID FETCH ${uid} (UID RFC822.SIZE INTERNALDATE)`);
  const size = Number(findIn(info, /RFC822\.SIZE (\d+)/) ?? 0);
  const tooLarge = size > MAX_BODY_BYTES;
  const content = await imap.command(`UID FETCH ${uid} (${tooLarge ? "BODY.PEEK[HEADER]" : "BODY.PEEK[]"})`);
  const raw = content.flatMap(r => r.literals)[0];
  if (!raw) return null;
  return { uid, raw, tooLarge, serverDate: findIn(info, /INTERNALDATE "([^"]+)"/) };
}

// ── Saving an email ──────────────────────────────────────────────────────

/** Returns false for emails that are already saved or not worth reading */
async function saveEmail(db: SupabaseClient, email: FetchedEmail, uidValidity: number): Promise<boolean> {
  // deno-lint-ignore no-explicit-any
  const mail: any = await PostalMime.parse(email.raw);
  const messageId = mail.messageId ?? null;
  if (messageId) {
    const { data: known } = await db.from("mailbox_messages").select("id").eq("message_id", messageId).limit(1);
    if (known?.length) return false;
  }
  if (isPlainCalendarReply(mail)) return false;

  const references = [...messageIds(mail.inReplyTo), ...messageIds(mail.references)];
  const fromEmail: string | null = mail.from?.address?.toLowerCase() ?? null;
  const match = await findPerson(db, references, fromEmail);
  await db.from("mailbox_messages").upsert({
    uid_validity: uidValidity,
    uid: email.uid,
    message_id: messageId,
    in_reply_to: mail.inReplyTo ?? null,
    references_ids: references,
    from_email: fromEmail,
    from_name: mail.from?.name || null,
    to_text: addressList(mail.to),
    cc_text: addressList(mail.cc),
    subject: mail.subject ?? "",
    body_text: bodyText(mail, email.tooLarge).slice(0, 50_000),
    // deno-lint-ignore no-explicit-any
    attachments: (mail.attachments ?? []).map((a: any) => ({
      fileName: a.filename ?? "attachment",
      size: a.content?.byteLength ?? 0,
      mimeType: a.mimeType,
    })),
    received_at: new Date(mail.date ?? email.serverDate ?? Date.now()).toISOString(),
    ...match,
  }, { onConflict: "uid_validity,uid", ignoreDuplicates: true });
  return true;
}

/** Someone clicked "Yes" or "Maybe" on our interview invitation, without a note: nothing to read. A "No" stays visible. */
// deno-lint-ignore no-explicit-any
function isPlainCalendarReply(mail: any): boolean {
  return (mail.attachments ?? []).some((a: { mimeType?: string; content?: ArrayBuffer | string }) => {
    if (!/calendar|\/ics/i.test(a.mimeType ?? "") || !a.content) return false;
    const content = typeof a.content === "string" ? a.content : new TextDecoder().decode(a.content);
    const ics = content.replace(/\r?\n[ \t]/g, "");   // joins lines that were folded
    return /^METHOD:REPLY/mi.test(ics)
      && /^UID:interview-[0-9a-f-]+@one-aim\.org/mi.test(ics)
      && /PARTSTAT=(ACCEPTED|TENTATIVE)/i.test(ics)
      && !/^COMMENT[;:]/mi.test(ics);
  });
}

/** The ids in a header like "References: <a@x> <b@y>" */
const messageIds = (header?: string | null) => (header ?? "").match(/<[^>]+>/g) ?? [];

/** "Anna <anna@x.org>, bob@x.org" */
function addressList(people?: { address?: string; name?: string }[]): string | null {
  return (people ?? []).map(p => p.name ? `${p.name} <${p.address}>` : p.address).join(", ") || null;
}

function bodyText(mail: { text?: string; html?: string }, tooLarge: boolean): string {
  if (mail.text) return mail.text;
  const fromHtml = mail.html ? htmlToText(mail.html) : "";
  if (fromHtml) return fromHtml;
  return tooLarge ? "(Email too large to show. Open it in the mailbox.)" : "";
}

function htmlToText(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li|\/tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ── Who is it from ───────────────────────────────────────────────────────

interface Match {
  person_id: string | null;
  submission_id: string | null;
  matched_by: "thread" | "sender" | null;
}

/** The thread an email belongs to tells the exact application; else a known sender address */
async function findPerson(db: SupabaseClient, references: string[], fromEmail: string | null): Promise<Match> {
  const thread = references.length ? await findThread(db, references) : null;
  if (thread?.person_id || !fromEmail) return thread ?? { person_id: null, submission_id: null, matched_by: null };

  const { data: person } = await db.from("people").select("id").eq("email", fromEmail).maybeSingle();
  if (!person) return thread ?? { person_id: null, submission_id: null, matched_by: null };
  // The application of the sender, if they have only one; else the one of a thread without a person
  const { data: submissions } = await db.from("submissions").select("id").eq("person_id", person.id);
  const onlySubmission = submissions?.length === 1 ? submissions[0].id : null;
  return { person_id: person.id, submission_id: onlySubmission ?? thread?.submission_id ?? null, matched_by: "sender" };
}

async function findThread(db: SupabaseClient, references: string[]): Promise<Match | null> {
  // Reply to one of our emails
  const { data: ours } = await db.from("email_log").select("submission_id, person_id")
    .in("provider_message_id", references).limit(1);
  if (ours?.length) return { person_id: ours[0].person_id, submission_id: ours[0].submission_id, matched_by: "thread" };
  // Reply to an earlier incoming message (thread continues)
  const { data: earlier } = await db.from("mailbox_messages").select("submission_id, person_id")
    .in("message_id", references).not("person_id", "is", null).limit(1);
  if (!earlier?.length) return null;
  return { person_id: earlier[0].person_id, submission_id: earlier[0].submission_id, matched_by: "thread" };
}
