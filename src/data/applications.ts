// src/data/applications.ts
//
// Application rounds on the main website. They come ONLY from the database:
// created and published in the team area (Applications), loaded by liveRounds()
// when a page with rounds is opened. There is no list to maintain here.
//
// This file holds the round type and the helpers the pages use to show rounds:
// status (upcoming / open / closed, computed from the dates), labels, deadlines.

import { day, shortDate, shortDateRange, todayBerlin } from "../lib/dates";
import { cityData, type CitySlug } from "./cityData";
import { callDatabase, env, SUPABASE_KEY, SUPABASE_URL } from "./database";
import { getProgram } from "./programs";

export type ApplicationStatus = "upcoming" | "open" | "closed";

/** Where the program itself stands, see getProgramPhase() */
export type ProgramPhase = "upcoming" | "current" | "past";

/** A date of the program (team area → application → Program dates). Without `from` and `when`: TBA. */
export interface ProgramDate { title: string; from?: string; to?: string; when?: string; text?: string }

/** All dates are written as YYYY-MM-DD. */
export interface Application {
  /** One round: "db-munich-aim-connect-ws26" */
  id: string;
  /** City slug. Joint rounds have "all", cities without their own page the slug from the database. */
  city: CitySlug;
  /** Slug from programs.ts, e.g. "aim-connect" */
  program: string;

  /** WS = winter semester, SS = summer semester */
  semester: "WS" | "SS";
  /** Year the semester starts in, four digits: 2026 → "WS 26/27" or "SS 26" */
  year: number;

  /** Applications open from this day */
  opensAt: string;
  /** Last day to apply. Missing while it isn't fixed: the round counts as open, the pages say "to be announced". */
  deadline?: string;
  /**
   * Time of day of the deadline, "12:00" (German time). With it, the cards write the deadline
   * out ("6 November 12:00" instead of "6 Nov"). The round counts as open for the whole day.
   */
  deadlineTime?: string;
  interviewsFrom?: string;
  interviewsTo?: string;
  /** Shown instead of from/to while only the month is fixed, e.g. "Oct" */
  interviewsLabel?: string;
  /** Offers are sent by this day */
  decisionBy?: string;

  /** Program start (first of the program dates) */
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

  /** Address of the application form */
  applyUrl: string;
}

/** The rounds currently shown; filled by liveRounds() from the database. */
export const applications: Application[] = [];

// ─────────────────────────────────────────────────────────────────────────────
// Labels
// ─────────────────────────────────────────────────────────────────────────────

type Term = Pick<Application, "semester" | "year">;

/** Two-digit year, e.g. 2026 → "26". */
function yy(year: number): string {
  return String(year % 100).padStart(2, "0");
}

/** "WS 26/27" (spans the turn of the year) or "SS 26" */
export function getTermLabel({ semester, year }: Term): string {
  return semester === "WS" ? `WS ${yy(year)}/${yy(year + 1)}` : `SS ${yy(year)}`;
}

/** The semester after it: WS 26/27 → "SS 27", SS 27 → "WS 27/28" */
export function getNextTermLabel({ semester, year }: Term): string {
  return semester === "WS"
    ? getTermLabel({ semester: "SS", year: year + 1 })
    : getTermLabel({ semester: "WS", year });
}

/** "ws26", "ss27": the semester's id in the database */
export const getTermId = ({ semester, year }: Term): string => `${semester}${yy(year)}`.toLowerCase();

/** Last day of the semester */
export function getSemesterEnd({ semester, year }: Term): string {
  return semester === "WS" ? `${year + 1}-03-31` : `${year}-09-30`;
}

/** Names of locations that have no city page on the website yet (added in the
 *  team portal's settings), as the database delivers them with their rounds. */
const extraCityNames = new Map<string, string>();

/** Joint round (team portal: "All cities"): counts for every city, applicants pick their city on the form */
export const isJointRound = (round: Application): boolean => (round.city as string) === "all";

/** Does this location have its own page on the website? */
export const hasCityPage = (city: string): boolean => city in cityData;

/** Display name of the location. */
export function getCityName(city: CitySlug): string {
  return cityData[city]?.displayName ?? extraCityNames.get(city) ?? city;
}

/** Display name of the program, from programs.ts */
export function getProgramName(round: Application): string {
  return getProgram(round.program)?.name ?? round.program;
}

const dayAndLongMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });

/** Deadline on the cards: "6 Nov", or with a time of day "6 November 12:00" */
export function getDeadlineLabel(round: Application): string {
  if (!round.deadline) return "To be announced";
  if (!round.deadlineTime) return shortDate(round.deadline);
  return `${dayAndLongMonth.format(day(round.deadline))} ${round.deadlineTime}`;
}

/** The deadline as part of a line about an open round: "until 6 Nov" */
export function getUntilLabel(round: Application): string {
  return round.deadline ? `until ${getDeadlineLabel(round)}` : "deadline to be announced";
}

/** Days of a program date: "23 Oct" or "23–25 Oct". Undefined while no day is fixed. */
export function getProgramDays({ from, to }: ProgramDate): string | undefined {
  if (!from) return undefined;
  return to && to !== from ? shortDateRange(from, to) : shortDate(from);
}

/** What people should know about a round, one line per fact */
export function getRoundFacts(round: Application): string[] {
  const facts: string[] = [];
  if (getStatus(round) !== "open") facts.push(`Applications open: ${shortDate(round.opensAt)}`);
  if (round.deadline) facts.push(`Application deadline: ${getDeadlineLabel(round)}`);
  for (const date of round.schedule ?? []) {
    const when = [getProgramDays(date), date.when].filter(Boolean).join(", ") || "TBA";
    facts.push(`${date.title}: ${when}`);
  }
  if (round.spots) facts.push(`Spots: ${round.spots}`);
  return facts;
}

// ─────────────────────────────────────────────────────────────────────────────
// Which rounds to show
// ─────────────────────────────────────────────────────────────────────────────

export function getStatus(round: Application): ApplicationStatus {
  const today = todayBerlin();
  if (today < day(round.opensAt)) return "upcoming";
  if (!round.deadline || today <= day(round.deadline)) return "open";
  return "closed";
}

/**
 * Where the program of a round stands: "upcoming" until its first date,
 * then "current", and "past" once the last date is over. If the last date isn't
 * fixed to a day (e.g. "January"), it runs until the end of the semester.
 */
export function getProgramPhase(round: Application): ProgramPhase {
  const today = todayBerlin();
  const last = round.schedule?.at(-1);
  const end = last?.to ?? last?.from ?? getSemesterEnd(round);
  if (today > day(end)) return "past";
  return round.startsAt && today >= day(round.startsAt) ? "current" : "upcoming";
}

/** Rounds of a city and program. Without arguments: all. */
function getRounds(city?: CitySlug, program?: string): Application[] {
  // A city's rounds include the joint rounds for all cities
  const inCity = (round: Application) => !city || round.city === city || isJointRound(round);
  return applications.filter(round => inCity(round) && (!program || round.program === program));
}

/** Open rounds, nearest deadline first. Without arguments: all locations. */
export function getOpenApplications(city?: CitySlug, program?: string): Application[] {
  const deadlineDay = (round: Application) => (round.deadline ? day(round.deadline) : Infinity);
  return getRounds(city, program)
    .filter(round => getStatus(round) === "open")
    .sort((a, b) => deadlineDay(a) - deadlineDay(b));
}

/** Upcoming rounds, earliest opening first. */
export function getUpcomingApplications(city?: CitySlug, program?: string): Application[] {
  return getRounds(city, program)
    .filter(round => getStatus(round) === "upcoming")
    .sort((a, b) => day(a.opensAt) - day(b.opensAt));
}

/** The round that matters now: the open one with the nearest deadline, otherwise the next upcoming one. */
export function getApplicationFor(city: CitySlug, program: string): Application | undefined {
  return getOpenApplications(city, program)[0] ?? getUpcomingApplications(city, program)[0];
}

/**
 * Like getApplicationFor, but falls back to a round that is already closed and
 * whose program hasn't started yet. Feeds "Upcoming batch" on the city pages.
 */
export function getNextRoundFor(city: CitySlug, program: string): Application | undefined {
  const closedBeforeStart = getRounds(city, program)
    .filter(round => getStatus(round) === "closed" && getProgramPhase(round) === "upcoming")
    .sort((a, b) => day(b.opensAt) - day(a.opensAt));
  return getApplicationFor(city, program) ?? closedBeforeStart[0];
}

/** All rounds of a program in a city whose program is in this phase, latest first */
export function getRoundsInPhase(city: CitySlug, program: string, phase: ProgramPhase): Application[] {
  const start = (round: Application) => day(round.startsAt ?? round.opensAt);
  return getRounds(city, program)
    .filter(round => getProgramPhase(round) === phase)
    .sort((a, b) => start(b) - start(a));
}

// ─────────────────────────────────────────────────────────────────────────────
// Links
// ─────────────────────────────────────────────────────────────────────────────

/** Where "Apply" leads (PUBLIC_APPLY_URL, see docs/deployment.md) */
const APPLY_URL = env("PUBLIC_APPLY_URL")?.trim().replace(/\/$/, "");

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

/** What the program looks like in this city: dates, visits, partners (CityProgramsPanel). */
export const getProgramInfoHref = (city: CitySlug, program: string): string =>
  // A new location without its own page: the program page instead
  hasCityPage(city) ? `/${city}#${program}-timeline` : `/programs/${program}`;

// ─────────────────────────────────────────────────────────────────────────────
// Rounds published in the team area (Supabase)
// ─────────────────────────────────────────────────────────────────────────────
//
// Loaded when a page is opened (pages with `prerender = false` call liveRounds()),
// so publishing, editing or a round opening/closing shows up without a new build.
// Needs PUBLIC_APPLY_URL and the two Supabase settings, see docs/deployment.md.
// Without them no rounds are shown.

/* eslint-disable @typescript-eslint/no-explicit-any */
function fromDatabase(row: any): Application | undefined {
  const term = /^(WS|SS)\s*(\d{2})/.exec(row.semester_label ?? "");
  if (!term || !row.location_id || !getProgram(row.program_id)) return undefined;
  if (!hasCityPage(row.location_id)) extraCityNames.set(row.location_id, row.location_name || row.location_id);
  return {
    id: `db-${row.slug}`,
    city: row.location_id as CitySlug,
    program: row.program_id,
    semester: term[1] as Application["semester"],
    year: 2000 + Number(term[2]),
    opensAt: row.opens_at,
    deadline: row.deadline ?? undefined,
    deadlineTime: row.deadline_time ? String(row.deadline_time).slice(0, 5) : undefined,
    interviewsFrom: row.interviews_from ?? undefined,
    interviewsTo: row.interviews_to ?? undefined,
    interviewsLabel: row.interviews_label ?? undefined,
    decisionBy: row.decision_by ?? undefined,
    startsAt: row.starts_at ?? undefined,
    schedule: row.schedule ?? [],
    spots: row.spots ?? undefined,
    intro: row.intro || undefined,
    fee: row.fee || undefined,
    feeIncludes: row.fee_includes || undefined,
    applyUrl: `${APPLY_URL}/form?a=${encodeURIComponent(row.slug)}`,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const settings = {
  PUBLIC_APPLY_URL: APPLY_URL,
  PUBLIC_SUPABASE_URL: SUPABASE_URL,
  PUBLIC_SUPABASE_ANON_KEY: SUPABASE_KEY,
};

let loadedAt = 0;

/** Fills `applications`, at most once a minute. Returns a short note on how it went. */
async function refreshRounds(): Promise<string> {
  const missing = Object.entries(settings).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length > 0) return `off; missing ${missing.join(",")}`;
  try {
    if (Date.now() - loadedAt > 60_000) {
      const rows = await callDatabase<unknown[]>("published_applications");
      const rounds = rows.map(fromDatabase).filter(round => round !== undefined);
      applications.splice(0, applications.length, ...rounds);
      loadedAt = Date.now();
    }
    return `ok; ${applications.length} published`;
  } catch (e) {
    console.error("Could not load application rounds:", e);   // the last known rounds stay
    return `error; ${String((e as Error)?.message ?? e).slice(0, 80)}`;
  }
}

/**
 * Loads the published rounds into `applications`, so all helpers above (and every
 * component using them) see them. Call it at the top of a page
 * with `export const prerender = false`, passing Astro: the page is then kept
 * by Netlify's CDN for 5 minutes and refreshed in the background.
 */
export async function liveRounds(astro?: { response: { headers: Headers } }): Promise<void> {
  const headers = astro?.response.headers;
  headers?.set("Cache-Control", "public, max-age=0, must-revalidate");
  headers?.set("Netlify-CDN-Cache-Control", "public, durable, s-maxage=300, stale-while-revalidate=86400");
  // For finding problems (no secrets): which settings are missing and how many rounds came back
  headers?.set("X-OneAIM-Rounds", await refreshRounds());
}
