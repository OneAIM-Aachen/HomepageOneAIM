// src/data/applications.ts
//
// Application rounds on the main website. They come ONLY from the database:
// created and published in the team area (Applications), loaded by liveRounds()
// when a page with rounds is opened. There is no list to maintain here.
//
// This file holds the round type and the helpers the pages use to show rounds:
// status (upcoming / open / closed, computed from the dates), labels, deadlines.

import { cityData, type CitySlug } from "./cityData";
import { getProgram } from "./programs";

export type ApplicationStatus = "upcoming" | "open" | "closed";

/** WS = winter semester, SS = summer semester. */
export type Semester = "WS" | "SS";

/** A date of the program (team area → application → Program dates). Without `from` and `when`: TBA. */
export interface ProgramDate { title: string; from?: string; to?: string; when?: string; text?: string }

export interface Application {
  /** Stable key, one round: "munich-aim-connect-ws26" */
  id: string;
  /** "munich" | "aachen" | "frankfurt" */
  city: CitySlug;
  /** Slug from programs.ts, e.g. "aim-connect" */
  program: string;
  /** Semester of the round */
  semester: Semester;
  /**
   * Starting year of the semester, four digits.
   * WS 2026 → "WS 26/27", SS 2026 → "SS 26".
   * The label is derived from this – it is not maintained by hand.
   */
  year: number;

  /** ISO YYYY-MM-DD – applications open from this date */
  opensAt: string;
  /** ISO YYYY-MM-DD – last day */
  /**
   * ISO YYYY-MM-DD – application deadline. May be missing as long as it is
   * not fixed yet: the round then counts as open from opensAt, the pages show
   * "to be announced". Once the date is fixed, enter it here.
   */
  deadline?: string;
  /**
   * Optional time of day of the deadline, "HH:MM" (German time), e.g. "12:00".
   * If set, the cards show the deadline written out with the time
   * ("6 November 12:00") instead of the short form ("6 Nov").
   * Note: the round still counts as open for the whole deadline day –
   * the static site only switches at the next nightly build.
   */
  deadlineTime?: string;
  /** ISO YYYY-MM-DD – interviews from/to */
  interviewsFrom?: string;
  interviewsTo?: string;
  /** Free-form display instead of from/to, e.g. "Oct", while only the month is fixed */
  interviewsLabel?: string;
  /** ISO YYYY-MM-DD – offers sent by this date at the latest */
  decisionBy?: string;
  /** ISO YYYY-MM-DD – program start (first of the program dates) */
  startsAt?: string;
  /** Kickoff, visits, makeathon … */
  schedule?: ProgramDate[];
  /** Number of spots */
  spots?: number;
  /** The city's own text about the round (team area → Applications → intro) */
  intro?: string;
  /** Participation fee as entered in the team area, e.g. "50 EUR" */
  fee?: string;
  /** What the fee includes, one item per line */
  feeIncludes?: string;

  /** Application link – required at the latest once the round is open */
  applyUrl?: string;
  /** Optional extra line for the card */
  note?: string;
}

/** The rounds currently shown; filled by liveRounds() from the database. */
export const applications: Application[] = [];

// ─────────────────────────────────────────────────────────────────────────────
// Derived helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Day-precise comparison – times of day do not matter here. */
function day(iso: string): number {
  return new Date(`${iso}T00:00:00`).getTime();
}

/**
 * "Today" as a GERMAN calendar date. The build may run on a UTC server
 * (Netlify), where a plain new Date() is still yesterday between
 * midnight and 2 am German time – a date flip published at midnight
 * would silently not happen there.
 */
function todayBerlin(): number {
  return day(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()));
}

export function getStatus(app: Application, today?: Date): ApplicationStatus {
  const now = today
    ? new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
    : todayBerlin();
  if (now < day(app.opensAt))  return "upcoming";
  if (!app.deadline || now <= day(app.deadline)) return "open";
  return "closed";
}

/** Two-digit year, e.g. 2026 → "26". */
function yy(year: number): string {
  return String(year % 100).padStart(2, "0");
}

/**
 * Semester label in a fixed notation:
 *   WS 2026 → "WS 26/27"   (spans the turn of the year)
 *   SS 2026 → "SS 26"
 */
export function getTermLabel(app: Application): string {
  return app.semester === "WS"
    ? `WS ${yy(app.year)}/${yy(app.year + 1)}`
    : `SS ${yy(app.year)}`;
}

/** Names of locations that have no city page on the website yet (added in the
 *  team portal's settings), as the database delivers them with their rounds. */
const extraCityNames = new Map<string, string>();

/** Location of a joint round for all cities (team portal: "All cities") */
export const ALL_CITIES = "all";
/** Joint round: counts for every city, applicants pick their city on the form */
export const isJointRound = (a: Application): boolean => (a.city as string) === ALL_CITIES;

/** Does this location have its own page on the website? */
export const hasCityPage = (city: string): boolean => city in cityData;

/** Display name of the location. */
export function getCityName(city: CitySlug): string {
  return cityData[city]?.displayName ?? extraCityNames.get(city) ?? city;
}

/** Display name of the program – from programs.ts, so it lives only there. */
export function getProgramName(app: Application): string {
  return getProgram(app.program)?.name ?? app.program;
}

/**
 * Full title of a round, built the same way everywhere:
 *   "<Program> <City> – <Semester>"
 *   e.g. "AIM Connect Aachen – WS 26/27" or "AIM Code Munich – SS 26"
 * Program name, city name and semester each come from their own
 * source – this only assembles them.
 */
export function getApplicationTitle(app: Application): string {
  if (isJointRound(app)) return `${getProgramName(app)} – ${getTermLabel(app)} (all cities)`;
  return `${getProgramName(app)} ${getCityName(app.city)} – ${getTermLabel(app)}`;
}

/**
 * Deadline for display on the cards:
 *   with deadlineTime → "6 November 12:00"
 *   without           → short form "6 Nov" (as before)
 */
export function getDeadlineLabel(app: Application): string {
  if (!app.deadline) return "To be announced";
  const d = new Date(`${app.deadline}T00:00:00`);
  if (app.deadlineTime) {
    return `${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" }).format(d)} ${app.deadlineTime}`;
  }
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(d).replace("Sept", "Sep");
}

/** Days left until the deadline (negative once it has passed). */
export function getDaysLeft(app: Application, today?: Date): number {
  if (!app.deadline) return Number.POSITIVE_INFINITY;
  const now = today
    ? new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
    : todayBerlin();
  const ms = day(app.deadline) - now;
  return Math.round(ms / 86_400_000);
}

function matches(city?: CitySlug, program?: string) {
  return (a: Application) =>
    // A city's rounds include the joint rounds for all cities
    (city ? a.city === city || isJointRound(a) : true) && (program ? a.program === program : true);
}

/** Open rounds, nearest deadline first. Without arguments: all locations. */
export function getOpenApplications(
  city?: CitySlug, program?: string, today?: Date,
): Application[] {
  return applications
    .filter(matches(city, program))
    .filter(a => getStatus(a, today) === "open")
    .sort((a, b) => (a.deadline ? day(a.deadline) : Infinity) - (b.deadline ? day(b.deadline) : Infinity));
}

/**
 * Where a general "Apply" button leads (homepage, program pages): straight to
 * the form while exactly one round is open, with several to the overview of open
 * applications to choose from. Nothing open: undefined.
 */
export function getApplyLink(program?: string): string | undefined {
  const open = getOpenApplications(undefined, program);
  if (open.length < 2) return open[0]?.applyUrl;
  const name = program && getProgram(program)?.name;
  return `${APPLY_URL}/${name ? `?program=${encodeURIComponent(name)}` : ""}`;
}

/** Upcoming rounds, earliest opening first. */
export function getUpcomingApplications(
  city?: CitySlug, program?: string, today?: Date,
): Application[] {
  return applications
    .filter(matches(city, program))
    .filter(a => getStatus(a, today) === "upcoming")
    .sort((a, b) => day(a.opensAt) - day(b.opensAt));
}

/**
 * The relevant round for city + program – first the open one with the
 * nearest deadline, otherwise the next upcoming one. Feeds the program
 * pages per location (/munich/aim-connect …).
 */
export function getApplicationFor(
  city: CitySlug, program: string, today?: Date,
): Application | undefined {
  return getOpenApplications(city, program, today)[0]
      ?? getUpcomingApplications(city, program, today)[0];
}

/**
 * Like getApplicationFor, but falls back to a round that is already closed and
 * whose program hasn't started yet. Feeds "Upcoming batch" on the city pages.
 */
export function getNextRoundFor(
  city: CitySlug, program: string, today?: Date,
): Application | undefined {
  return getApplicationFor(city, program, today)
      ?? applications
           .filter(matches(city, program))
           .filter(a => getStatus(a, today) === "closed" && getProgramPhase(a) === "upcoming")
           .sort((a, b) => day(b.opensAt) - day(a.opensAt))[0];
}

/** "ws26", "ss27": the semester's id in the database */
export const getTermId = (a: Application): string => `${a.semester}${yy(a.year)}`.toLowerCase();

/**
 * Where the program of a round stands: "upcoming" until its first date,
 * then "current", and "past" once the last date is over. If the last date isn't
 * fixed to a day (e.g. "January"), it runs until the end of the semester.
 */
export function getProgramPhase(a: Application): "upcoming" | "current" | "past" {
  const now = todayBerlin();
  const last = a.schedule?.at(-1);
  const semesterEnd = a.semester === "WS" ? `${a.year + 1}-03-31` : `${a.year}-09-30`;
  const end = last?.to ?? last?.from ?? semesterEnd;
  if (now > day(end)) return "past";
  return a.startsAt && now >= day(a.startsAt) ? "current" : "upcoming";
}

/** All rounds of a program in a city whose program is in this phase, latest semester first */
export function getRoundsInPhase(city: CitySlug, program: string, phase: ReturnType<typeof getProgramPhase>): Application[] {
  return applications
    .filter(matches(city, program))
    .filter(a => getProgramPhase(a) === phase)
    .sort((a, b) => day(b.startsAt ?? b.opensAt) - day(a.startsAt ?? a.opensAt));
}

/**
 * The round highlighted in the hero of a location page:
 * the open one with the nearest deadline – if there is none, the next upcoming one.
 */
export function getFeaturedApplication(city: CitySlug, today?: Date): Application | undefined {
  return getOpenApplications(city, undefined, today)[0]
      ?? getUpcomingApplications(city, undefined, today)[0];
}

/** What the program looks like in this city: dates, visits, partners (CityProgramsPanel). */
export const getProgramInfoHref = (city: CitySlug, program: string): string =>
  // A new location without its own page: the program page instead
  hasCityPage(city) ? `/${city}#${program}-timeline` : `/programs/${program}`;

/** The round for the "Coming up" line – the next one that is not yet running. */
export function getNextUpcoming(city: CitySlug, today?: Date): Application | undefined {
  return getUpcomingApplications(city, undefined, today)[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// Rounds published in the team area (Supabase)
// ─────────────────────────────────────────────────────────────────────────────
//
// Loaded when a page is opened (pages with `prerender = false` call liveRounds()),
// so publishing, editing or a round opening/closing shows up without a new build.
// Needs PUBLIC_APPLY_URL (where "Apply" leads) and the two Supabase settings,
// see docs/deployment.md. Without them no rounds are shown.

// Read at build time, or (pages created on request) from the server's environment
const env = (name: string): string | undefined =>
  (import.meta.env[name] as string | undefined)
  || (typeof process !== "undefined" ? process.env?.[name] : undefined)
  || undefined;
const APPLY_URL = env("PUBLIC_APPLY_URL")?.trim().replace(/\/$/, "");
const SUPABASE_URL = env("PUBLIC_SUPABASE_URL")?.trim().replace(/\/$/, "");
const SUPABASE_KEY = env("PUBLIC_SUPABASE_ANON_KEY")?.trim();

/* eslint-disable @typescript-eslint/no-explicit-any */
function fromDatabase(r: any): Application | undefined {
  const term = /^(WS|SS)\s*(\d{2})/.exec(r.semester_label ?? "");
  if (!term || !r.location_id || !getProgram(r.program_id)) return undefined;
  // Locations without a city page yet are shown with their name from the database
  if (!hasCityPage(r.location_id)) extraCityNames.set(r.location_id, r.location_name || r.location_id);
  return {
    id: `db-${r.slug}`,
    city: r.location_id as CitySlug,
    program: r.program_id,
    semester: term[1] as Semester,
    year: 2000 + Number(term[2]),
    opensAt: r.opens_at,
    deadline: r.deadline ?? undefined,
    deadlineTime: r.deadline_time ? String(r.deadline_time).slice(0, 5) : undefined,
    interviewsFrom: r.interviews_from ?? undefined,
    interviewsTo: r.interviews_to ?? undefined,
    interviewsLabel: r.interviews_label ?? undefined,
    decisionBy: r.decision_by ?? undefined,
    startsAt: r.starts_at ?? undefined,
    schedule: r.schedule ?? [],
    spots: r.spots ?? undefined,
    intro: r.intro || undefined,
    fee: r.fee || undefined,
    feeIncludes: r.fee_includes || undefined,
    applyUrl: `${APPLY_URL}/form?a=${encodeURIComponent(r.slug)}`,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Calls one of the database's public read functions (Supabase) */
export async function callDatabase<T>(name: string): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_ANON_KEY missing");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
  return (await res.json()) as T;
}

let cache: { at: number; rounds: Application[] } | undefined;

/**
 * Loads the published rounds into `applications`, so all helpers above (and every
 * component using them) see them. Call it at the top of a page
 * with `export const prerender = false`, passing Astro: the page is then kept
 * by Netlify's CDN for 5 minutes and refreshed in the background.
 * Without PUBLIC_APPLY_URL / Supabase settings no rounds are shown.
 */
export async function liveRounds(astro?: { response: { headers: Headers } }): Promise<void> {
  if (astro) {
    astro.response.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
    astro.response.headers.set("Netlify-CDN-Cache-Control", "public, durable, s-maxage=300, stale-while-revalidate=86400");
  }
  // Diagnostic header (no secrets): which settings are present and how many rounds came back
  const note = (v: string) => astro?.response.headers.set("X-OneAIM-Rounds", v);
  if (!APPLY_URL || !SUPABASE_URL || !SUPABASE_KEY) {
    note(`off; missing ${[!APPLY_URL && "PUBLIC_APPLY_URL", !SUPABASE_URL && "PUBLIC_SUPABASE_URL", !SUPABASE_KEY && "PUBLIC_SUPABASE_ANON_KEY"].filter(Boolean).join(",")}`);
    return;
  }
  if (!cache || Date.now() - cache.at > 60_000) {
    try {
      const rows = await callDatabase<unknown[]>("published_applications");
      cache = { at: Date.now(), rounds: rows.map(fromDatabase).filter((a): a is Application => !!a) };
    } catch (e) {
      // Database not reachable: keep the last known rounds (or none)
      console.error("Could not load application rounds:", e);
      note(`error; ${String((e as Error)?.message ?? e).slice(0, 80)}`);
      if (!cache) return;
    }
  }
  const live = cache.rounds;
  if (!astro?.response.headers.has("X-OneAIM-Rounds")) note(`ok; ${live.length} published`);
  applications.splice(0, applications.length, ...live);
}
