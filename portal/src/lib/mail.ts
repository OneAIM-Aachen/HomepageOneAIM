// Helpers shared by the Emails page and the unread badge in the menu.

/** One conversation per email address (case-insensitive), whatever name the sender used */
export const conversationKey = (email: string | undefined) => `e:${(email ?? "unknown").trim().toLowerCase()}`;

/**
 * Automatic notifications (no-reply senders, Instagram/Meta, Brevo, Cloudflare …).
 * The Emails page lists them under "Notifications" instead of "All", and they
 * don't count as unread in the menu.
 */
export function isNotificationSender(email: string | undefined): boolean {
  const [local = "", domain = ""] = (email ?? "").trim().toLowerCase().split("@");
  return /(^|[-_.])(no-?reply|do-?not-?reply|notifications?|alerts?|mailer-daemon|postmaster|bounces?)([-_.+]|$)/.test(local)
    || /(^|\.)(mail\.instagram\.com|facebookmail\.com|email\.meta\.com|t\.brevo\.com|cloudflare\.com|supabase\.com)$/.test(domain);
}
