// Calendar files: invitation for a booked interview (interviewIcs), and an entry for
// a website event someone signed up for (eventIcs).
//
// Calendar invitation for a booked interview, attached to the confirmation email.
// Mail programs show it with Yes / No, or add it to the calendar by themselves;
// everyone else can open it like any calendar file. Replies go to the organizer
// (our mailbox); sync-mailbox leaves out the plain "Yes" ones.
// The same uid for every booking of an application: after changing the slot,
// the new file replaces the old entry instead of adding a second one.

export interface Interview {
  uid: string; title: string; start: string; minutes: number;
  /** Place, or "Online" */
  place: string; link?: string | null; changeLink?: string;
  /** Our sender address, and the person invited (the address the email goes to) */
  organizer: { name: string; email: string }; guest: { name: string; email: string };
}

const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
const text = (s: string) => s.replace(/[\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

const name = (s: string) => `"${s.replace(/["\r\n]/g, "")}"`;

/** Lines may have at most 75 bytes; longer ones continue after a line break and a space */
function fold(line: string): string {
  let out = "", size = 0;
  for (const c of line) {
    const n = new TextEncoder().encode(c).length;
    if (size + n > 74) { out += "\r\n "; size = 1; }
    out += c; size += n;
  }
  return out;
}

export function interviewIcs(i: Interview, now = new Date()): string {
  const start = new Date(i.start), end = new Date(start.getTime() + i.minutes * 60_000);
  const details = [i.link && `Meeting link: ${i.link}`, i.changeLink && `Need a different time? ${i.changeLink}`].filter(Boolean).join("\n\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//OneAIM//Interviews//EN", "CALSCALE:GREGORIAN", "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${i.uid}@one-aim.org`,
    `DTSTAMP:${utc(now)}`, `SEQUENCE:${Math.floor(now.getTime() / 1000)}`,
    `DTSTART:${utc(start)}`, `DTEND:${utc(end)}`,
    `ORGANIZER;CN=${name(i.organizer.name)}:mailto:${i.organizer.email}`,
    `ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=${name(i.guest.name)}:mailto:${i.guest.email}`,
    `SUMMARY:${text(i.title)}`,
    // Online: the link as place, so calendars show it directly in the entry
    `LOCATION:${text(i.link || i.place)}`,
    ...(details ? [`DESCRIPTION:${text(details)}`] : []),
    ...(i.link ? [`URL:${i.link}`] : []),
    "STATUS:CONFIRMED", "TRANSP:OPAQUE",
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Interview", "TRIGGER:-PT15M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}

export interface Event {
  uid: string; title: string;
  /** YYYY-MM-DD (Berlin), times HH:MM[:SS] or null for an all-day entry */
  date: string; endDate?: string | null; startTime?: string | null; endTime?: string | null;
  place: string; text?: string | null; cancelLink?: string;
  /** Zoom / Meet link of an online or hybrid event */
  meetingLink?: string;
}

/** Berlin wall-clock time as UTC (event times are stored without time zone) */
function berlin(date: string, time: string): Date {
  const guess = new Date(`${date}T${time.slice(0, 5)}:00Z`);
  const local = new Date(guess.toLocaleString("en-US", { timeZone: "Europe/Berlin" }));
  const asUtc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (local.getTime() - asUtc.getTime()));
}

const day = (iso: string) => iso.replace(/-/g, "");

/** Calendar entry for a website event someone signed up for ("You're in" email); just added, no Yes/No */
export function eventIcs(e: Event, now = new Date()): string {
  let when: string[];
  if (e.startTime) {
    const start = berlin(e.date, e.startTime);
    const end = e.endTime ? berlin(e.endDate ?? e.date, e.endTime) : new Date(start.getTime() + 2 * 3600_000);
    when = [`DTSTART:${utc(start)}`, `DTEND:${utc(end > start ? end : new Date(start.getTime() + 2 * 3600_000))}`];
  } else {
    const after = new Date(`${e.endDate ?? e.date}T12:00:00Z`);
    after.setUTCDate(after.getUTCDate() + 1);
    when = [`DTSTART;VALUE=DATE:${day(e.date)}`, `DTEND;VALUE=DATE:${day(after.toISOString().slice(0, 10))}`];
  }
  const details = [e.meetingLink && `Join online: ${e.meetingLink}`, e.text, e.cancelLink && `Can't make it? Please cancel here: ${e.cancelLink}`].filter(Boolean).join("\n\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//OneAIM//Events//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}@one-aim.org`,
    `DTSTAMP:${utc(now)}`,
    ...when,
    `SUMMARY:${text(e.title)}`,
    ...(e.place ? [`LOCATION:${text(e.place)}`] : []),
    ...(details ? [`DESCRIPTION:${text(details)}`] : []),
    ...(e.meetingLink ? [`URL:${e.meetingLink}`] : []),
    "STATUS:CONFIRMED", "TRANSP:OPAQUE",
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}

/** Base64 as Brevo wants it (UTF-8) */
export const base64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), b => String.fromCharCode(b)).join(""));
