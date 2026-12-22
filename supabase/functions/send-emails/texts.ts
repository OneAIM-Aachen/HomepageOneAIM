// Fills the {placeholders} of an email text, and writes dates the way our emails do.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Berlin",
});
const slotFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin",
});
const isoFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" });

/** "2027-01-12" → "12 Jan 2027" */
export function formatDate(iso?: string | null): string {
  if (!iso) return "–";
  return dateFormat.format(new Date(`${iso}T12:00:00Z`)).replace("Sept", "Sep");
}

/** "Tuesday 12 January at 10:00" (German time) */
export const formatSlot = (startsAt: string) => slotFormat.format(new Date(startsAt));

/** The day in Germany at that moment, as YYYY-MM-DD */
export const berlinDate = (d: Date) => isoFormat.format(d);

export function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text
    .replace(/\{[a-z_]+\}/g, placeholder => values[placeholder] ?? placeholder)
    .replace(/\bby as soon as possible\b/g, "as soon as possible");
}

/** An empty {location} (joint rounds for all cities) leaves "OneAIM  team" behind: close the gap */
export const tidy = (text: string) => text.replace(/ {2,}/g, " ").replace(/ +$/gm, "");

/** "12–16 Jan 2027", "28 Jan – 3 Feb 2027", "12 Jan 2027" (same as the portal, fields.ts dateRange) */
function dateRange(from?: string | null, to?: string | null): string {
  if (!from) return "";
  if (!to || to === from) return formatDate(from);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  if (sameMonth) return `${Number(from.slice(8, 10))}–${formatDate(to)}`;
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const start = sameYear ? formatDate(from).replace(/ \d{4}$/, "") : formatDate(from);
  return `${start} – ${formatDate(to)}`;
}

/** {interview_dates} and {book_by} (the day before the first interview, information only:
 *  booking stays open until each slot starts) */
export async function interviewDates(
  db: SupabaseClient,
  application: { id: string; interviews_label?: string | null; interviews_from?: string | null; interviews_to?: string | null },
): Promise<{ dates: string; bookBy: string }> {
  const { data: slots } = await db.from("interview_slots").select("starts_at")
    .eq("application_id", application.id).order("starts_at");
  const days: string[] = (slots ?? []).map(s => berlinDate(new Date(s.starts_at)));

  const dates = application.interviews_label?.trim()
    || dateRange(application.interviews_from, application.interviews_to)
    || dateRange(days[0], days[days.length - 1])
    || "in the coming weeks";

  const firstDay = days[0] ?? application.interviews_from;
  if (!firstDay) return { dates, bookBy: "as soon as possible" };
  const dayBefore = new Date(`${firstDay}T12:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  const bookBy = dayBefore.toISOString().slice(0, 10);
  const alreadyPast = bookBy < berlinDate(new Date());
  return { dates, bookBy: alreadyPast ? "as soon as possible" : formatDate(bookBy) };
}
