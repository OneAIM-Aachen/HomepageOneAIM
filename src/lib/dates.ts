// Small date helpers for the website. Dates in the data are German calendar days
// written as "2026-09-01".

/** A day as a number, to compare days with each other */
export const day = (iso: string): number => new Date(`${iso}T00:00:00`).getTime();

const germanDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" });

/** Today in Germany. The server runs on UTC, where it is still yesterday shortly after midnight. */
export const todayBerlin = (): number => day(germanDate.format(new Date()));

const dayAndMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "1 Sep" */
export function shortDate(iso: string): string {
  // Noon is the same day in every time zone. en-GB writes "Sept", all other months have three letters.
  return dayAndMonth.format(new Date(`${iso}T12:00:00`)).replace("Sept", "Sep");
}

/** "18–22 Sep" or "19 Oct–13 Dec" */
export function shortDateRange(from: string, to: string): string {
  const sameMonth = from.slice(5, 7) === to.slice(5, 7);
  const start = sameMonth ? String(Number(from.slice(8))) : shortDate(from);
  return `${start}–${shortDate(to)}`;
}

/** Keeps a text such as "SS 27" on one line */
export const noBreak = (text: string): string => text.replace(/ /g, "\u00A0");
