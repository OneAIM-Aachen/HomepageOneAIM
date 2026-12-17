// Calendar file for a booked interview, attached to the confirmation email.
// The same uid for every booking of an application: after changing the slot,
// the new file replaces the old entry instead of adding a second one.

export interface Interview {
  uid: string; title: string; start: string; minutes: number;
  /** Place, or "Online" */
  place: string; link?: string | null; changeLink?: string;
}

const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
const text = (s: string) => s.replace(/[\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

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
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//OneAIM//Interviews//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${i.uid}@one-aim.org`,
    `DTSTAMP:${utc(now)}`, `SEQUENCE:${Math.floor(now.getTime() / 1000)}`,
    `DTSTART:${utc(start)}`, `DTEND:${utc(end)}`,
    `SUMMARY:${text(i.title)}`,
    // Online: the link as place, so calendars show it directly in the entry
    `LOCATION:${text(i.link || i.place)}`,
    ...(details ? [`DESCRIPTION:${text(details)}`] : []),
    ...(i.link ? [`URL:${i.link}`] : []),
    "STATUS:CONFIRMED",
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Interview", "TRIGGER:-PT15M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}

/** Base64 as Brevo wants it (UTF-8) */
export const base64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), b => String.fromCharCode(b)).join(""));
