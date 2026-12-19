// Events (summits, lecture series, expert talks): type and
// helpers. Maintained in the team area (Website → Events) and loaded by
// liveContent(). An event moves from "upcoming" to "past" by its date.

import { cityData, type CitySlug } from "./cityData";

export interface OneAimEvent {
  /** Unique identifier (URL-safe) */
  id: string;
  title: string;
  /** ISO YYYY-MM-DD – start */
  date: string;
  /** ISO YYYY-MM-DD – end for multi-day events */
  endDate?: string;
  /** Free-form date display, e.g. "Oct 2023 – Feb 2024" (overrides date/endDate) */
  dateLabel?: string;
  /** "18:00", German time */
  startTime?: string;
  endTime?: string;
  city?: CitySlug;
  /** Online event for all cities (then without city) */
  online?: boolean;
  /** Venue, e.g. "LMU Klinikum, Großhadern" */
  location?: string;
  /** 1–2 sentences: what it is about, who speaks */
  text?: string;
  image?: string;
  imageAlt?: string;
  /** Sign-up in the pop-up on our website (SignupDialog) … */
  signup?: boolean;
  /** … or on an external page */
  registerUrl?: string;
}

/** Filled by liveContent() */
export const events: OneAimEvent[] = [];

// ─────────────────────────────────────────────────────────────────────────────
// Derived helpers
// ─────────────────────────────────────────────────────────────────────────────

function day(iso: string): number {
  return new Date(`${iso}T00:00:00`).getTime();
}

/** "Today" as a German calendar date (the server runs on UTC). */
function todayBerlin(): number {
  return day(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()));
}

const dayMonthYear = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const dayOnly      = new Intl.DateTimeFormat("en-GB", { day: "2-digit" });

/** Date display: "28 Feb 2025", "21–24 Nov 2024" or dateLabel (its " to " shown as a dash too). */
export function getEventDateLabel(e: OneAimEvent): string {
  if (e.dateLabel) return e.dateLabel.replace(/\s+to\s+/gi, " – ");
  if (!e.endDate) return dayMonthYear.format(new Date(e.date));
  const a = new Date(e.date), b = new Date(e.endDate);
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  return sameMonth
    ? `${dayOnly.format(a)}–${dayMonthYear.format(b)}`
    : `${dayMonthYear.format(a)} – ${dayMonthYear.format(b)}`;
}

/** With the time: "14 Jan 2027, 18:00–20:00" */
export const getEventWhen = (e: OneAimEvent): string =>
  getEventDateLabel(e) + (e.startTime ? `, ${e.startTime}${e.endTime ? `–${e.endTime}` : ""}` : "");

export const getEventCity = (e: OneAimEvent): string => (e.city ? cityData[e.city].displayName : e.online ? "Online" : "All cities");

/** The event's card with all details: on its city's page, otherwise on the homepage */
export const getEventHref = (e: OneAimEvent): string => `/${e.city ?? ""}#event-${e.id}`;

/** Attributes that make a button or link open the sign-up pop-up (SignupDialog) */
export function signupAttributes(e: OneAimEvent) {
  return {
    "data-signup-event": e.id,
    "data-title": e.title,
    "data-meta": `${getEventCity(e)} · ${getEventWhen(e)}`,
    "data-text": [e.text, e.location && `Where: ${e.location}`].filter(Boolean).join("\n"),
    "data-news-city": e.city,
  };
}

/** Upcoming events (end ≥ today), earliest first. */
export function getUpcomingEvents(today?: Date): OneAimEvent[] {
  const now = today
    ? new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
    : todayBerlin();
  return events
    .filter(e => day(e.endDate ?? e.date) >= now)
    .sort((a, b) => day(a.date) - day(b.date));
}

/** Past events, most recent first. */
export function getPastEvents(today?: Date): OneAimEvent[] {
  const now = today
    ? new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
    : todayBerlin();
  return events
    .filter(e => day(e.endDate ?? e.date) < now)
    .sort((a, b) => day(b.date) - day(a.date));
}
