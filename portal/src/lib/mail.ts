// Emails: starting the sender, and which conversation an email belongs to
// (shared by the Emails page and the unread badge in the menu).
import { supabase } from "./supabase";

/** What the email sender reports; `skipped` = why nothing went out (e.g. test mode without test inbox) */
export interface SendResult { sent?: number; failed?: number; skipped?: string }

/**
 * Sends the queued emails now. The database also starts the sender by itself;
 * calling it here is faster and tells us the outcome. Never fails: without an
 * answer the result is empty.
 */
export async function sendQueuedEmails(): Promise<SendResult> {
  const { data } = await supabase.functions.invoke("send-emails", { body: {} });
  return data ?? {};
}

/** One conversation per email address (case-insensitive), whatever name the sender used */
export const conversationKey = (email: string | undefined) => `e:${(email ?? "unknown").trim().toLowerCase()}`;

const NO_REPLY =
  /(^|[-_.])(no-?reply|do-?not-?reply|notifications?|alerts?|mailer-daemon|postmaster|bounces?)([-_.+]|$)/;
const NOTIFICATION_DOMAIN =
  /(^|\.)(mail\.instagram\.com|facebookmail\.com|email\.meta\.com|t\.brevo\.com|cloudflare\.com|supabase\.com)$/;

/**
 * Automatic notifications (no-reply senders, Instagram/Meta, Brevo, Cloudflare …).
 * The Emails page lists them under "Notifications" instead of "All", and they
 * don't count as unread in the menu.
 */
export function isNotificationSender(email: string | undefined): boolean {
  const [local = "", domain = ""] = (email ?? "").trim().toLowerCase().split("@");
  return NO_REPLY.test(local) || NOTIFICATION_DOMAIN.test(domain);
}
