// Calendar files (iCalendar format) attached to emails:
//
// • interviewIcs: invitation for a booked interview, with the confirmation email.
//   Mail programs show it with Yes / No, or add it to the calendar by themselves;
//   everyone else can open it like any calendar file. Replies go to the organizer
//   (our mailbox); sync-mailbox leaves out the plain "Yes" ones.
//   The same uid for every booking of an application: after changing the slot,
//   the new file replaces the old entry instead of adding a second one.
// • eventIcs: entry for a website event someone signed up for ("You're in" email);
//   just added, no Yes / No.

const HOUR_MS = 3600_000;

interface Interview {
  uid: string;
  title: string;
  start: string;
  minutes: number;
  /** Place, or "Online" */
  place: string;
  link?: string | null;
  changeLink?: string;
  /** Our sender address */
  organizer: { name: string; email: string };
  /** The person invited (the address the email goes to) */
  guest: { name: string; email: string };
}

interface CalendarEvent {
  uid: string;
  title: string;
  /** YYYY-MM-DD (Berlin) */
  date: string;
  endDate?: string | null;
  /** HH:MM[:SS], or null for an all-day entry */
  startTime?: string | null;
  endTime?: string | null;
  place: string;
  text?: string | null;
  cancelLink?: string;
  /** Zoom / Meet link of an online or hybrid event */
  meetingLink?: string;
}

// ── The iCalendar format ─────────────────────────────────────────────────

const utcTime = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
const calendarDay = (iso: string) => iso.replace(/-/g, "");
const text = (s: string) => s.replace(/[\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
const quotedName = (s: string) => `"${s.replace(/["\r\n]/g, "")}"`;

/** Lines may have at most 75 bytes; longer ones continue after a line break and a space */
function fold(line: string): string {
  let out = "";
  let size = 0;
  for (const c of line) {
    const bytes = new TextEncoder().encode(c).length;
    if (size + bytes > 74) {
      out += "\r\n ";
      size = 1;
    }
    out += c;
    size += bytes;
  }
  return out;
}

/** The file from its lines; lines without a value (null) are left out */
const icsFile = (lines: (string | null)[]) => lines.filter(l => l !== null).map(fold).join("\r\n");

// ── Interview ────────────────────────────────────────────────────────────

export function interviewIcs(i: Interview, now = new Date()): string {
  const start = new Date(i.start);
  const end = new Date(start.getTime() + i.minutes * 60_000);
  const details = [
    i.link && `Meeting link: ${i.link}`,
    i.changeLink && `Need a different time? ${i.changeLink}`,
  ].filter(Boolean).join("\n\n");
  return icsFile([
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//OneAIM//Interviews//EN", "CALSCALE:GREGORIAN", "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${i.uid}@one-aim.org`,
    `DTSTAMP:${utcTime(now)}`,
    `SEQUENCE:${Math.floor(now.getTime() / 1000)}`,
    `DTSTART:${utcTime(start)}`,
    `DTEND:${utcTime(end)}`,
    `ORGANIZER;CN=${quotedName(i.organizer.name)}:mailto:${i.organizer.email}`,
    "ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE" +
      `;CN=${quotedName(i.guest.name)}:mailto:${i.guest.email}`,
    `SUMMARY:${text(i.title)}`,
    // Online: the link as place, so calendars show it directly in the entry
    `LOCATION:${text(i.link || i.place)}`,
    details ? `DESCRIPTION:${text(details)}` : null,
    i.link ? `URL:${i.link}` : null,
    "STATUS:CONFIRMED", "TRANSP:OPAQUE",
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Interview", "TRIGGER:-PT15M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ]);
}

// ── Website event ────────────────────────────────────────────────────────

/** Berlin wall-clock time as UTC (event times are stored without time zone) */
export function berlinTime(date: string, time: string): Date {
  const guess = new Date(`${date}T${time.slice(0, 5)}:00Z`);
  // "sv-SE" writes 2027-01-31 18:00:00: what a clock in Berlin shows at that moment
  const berlinClock = guess.toLocaleString("sv-SE", { timeZone: "Europe/Berlin" });
  const offset = new Date(`${berlinClock.replace(" ", "T")}Z`).getTime() - guess.getTime();
  return new Date(guess.getTime() - offset);
}

/** Start and end of an event; without an end time, or with one before the start, it takes two hours */
function timedLines(e: CalendarEvent, startTime: string): string[] {
  const start = berlinTime(e.date, startTime);
  const twoHoursLater = new Date(start.getTime() + 2 * HOUR_MS);
  const givenEnd = e.endTime ? berlinTime(e.endDate ?? e.date, e.endTime) : twoHoursLater;
  const end = givenEnd > start ? givenEnd : twoHoursLater;
  return [`DTSTART:${utcTime(start)}`, `DTEND:${utcTime(end)}`];
}

/** All-day entry: calendars expect the day after the last one as its end */
function allDayLines(e: CalendarEvent): string[] {
  const dayAfter = new Date(`${e.endDate ?? e.date}T12:00:00Z`);
  dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
  return [
    `DTSTART;VALUE=DATE:${calendarDay(e.date)}`,
    `DTEND;VALUE=DATE:${calendarDay(dayAfter.toISOString().slice(0, 10))}`,
  ];
}

export function eventIcs(e: CalendarEvent, now = new Date()): string {
  const details = [
    e.meetingLink && `Join online: ${e.meetingLink}`,
    e.text,
    e.cancelLink && `Can't make it? Please cancel here: ${e.cancelLink}`,
  ].filter(Boolean).join("\n\n");
  return icsFile([
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//OneAIM//Events//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}@one-aim.org`,
    `DTSTAMP:${utcTime(now)}`,
    ...(e.startTime ? timedLines(e, e.startTime) : allDayLines(e)),
    `SUMMARY:${text(e.title)}`,
    e.place ? `LOCATION:${text(e.place)}` : null,
    details ? `DESCRIPTION:${text(details)}` : null,
    e.meetingLink ? `URL:${e.meetingLink}` : null,
    "STATUS:CONFIRMED", "TRANSP:OPAQUE",
    "END:VEVENT", "END:VCALENDAR", "",
  ]);
}

/** Base64 as Brevo wants it (UTF-8) */
export const base64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), b => String.fromCharCode(b)).join(""));
