// AIM Connect batches on the city pages (CityProgramsPanel): which rounds are the
// upcoming, current and past batches of a city, and the rows of their timelines.
// Program dates and partners come from the team area (application → Program dates,
// Website → AIM Connect partners).

import { day, noBreak, shortDate, shortDateRange, todayBerlin } from "../lib/dates";
import {
  applications,
  getNextRoundFor,
  getNextTermLabel,
  getProgramDays,
  getProgramPhase,
  getRoundsInPhase,
  getSemesterEnd,
  getStatus,
  getTermLabel,
  isJointRound,
  type Application,
  type ProgramDate,
} from "./applications";
import type { CitySlug } from "./cityData";
import type { BatchPartner } from "./partners";

const PROGRAM = "aim-connect";

/** One row of a timeline (BatchRow.astro) */
export interface TimelineRow {
  date: string;
  title: string;
  text: string;
  /** "hollow" = application step, "filled" = date, "accent" = highlight */
  dot: "hollow" | "filled" | "accent";
  partners: RowPartner[];
}

export interface RowPartner {
  name: string;
  label?: string;
  session?: string;
  detail?: string;
  logo?: string;
  /** Rectangular tile for logos that are a word */
  wide?: boolean;
}

// ── Which batches a city has ─────────────────────────────────────────────────

export interface ConnectBatches {
  /** The next batch: its program hasn't started. Stays after the deadline, so the timeline keeps its dates. */
  upcoming?: Application;
  current?: Application;
  /** Latest first */
  past: Application[];
  /** For a city without a past batch: one of another city, to show what a program looks like */
  example?: Application;
}

export function getConnectBatches(city: CitySlug): ConnectBatches {
  const current = getRoundsInPhase(city, PROGRAM, "current")[0];
  const next = getNextRoundFor(city, PROGRAM);
  const past = getRoundsInPhase(city, PROGRAM, "past").filter(hasDates);
  return {
    // While people can still apply to the running batch, it is not the upcoming one as well
    upcoming: next?.id === current?.id ? undefined : next,
    current,
    past,
    example: past.length > 0 ? undefined : getExampleBatch(city),
  };
}

const hasDates = (round: Application) => numberOfDates(round) > 0;
const numberOfDates = (round: Application) => round.schedule?.length ?? 0;

/** The past batch of another city with the most program dates */
function getExampleBatch(city: CitySlug): Application | undefined {
  return applications
    .filter(round => round.program === PROGRAM && round.city !== city && !isJointRound(round))
    .filter(round => hasDates(round) && getProgramPhase(round) === "past")
    .sort((a, b) => numberOfDates(b) - numberOfDates(a))[0];
}

/**
 * Where the program stands, shown with the "Keep me posted" button. Undefined while
 * applications are open or announced: then the upcoming batch below says it.
 */
export function getConnectStatus(cityName: string, { upcoming, current, past }: ConnectBatches): string | undefined {
  if (upcoming && getStatus(upcoming) === "open") return undefined;
  if (current && upcoming) {
    const term = noBreak(getTermLabel(upcoming));
    return `The program is running right now. Applications for the next batch (${term}): see “Upcoming batch”.`;
  }
  if (upcoming) return undefined;

  const nextOneAfter = (round: Application) =>
    `Applications for the next batch (${noBreak(getNextTermLabel(round))}) will open later.`;
  if (current) return `The program is running right now. ${nextOneAfter(current)}`;
  // Until the end of the semester: the last date can be long before, e.g. the Summit in December
  if (past[0] && todayBerlin() <= day(getSemesterEnd(past[0]))) {
    return `The program just finished. ${nextOneAfter(past[0])}`;
  }
  return `Applications for the next batch in ${cityName} aren't open yet.`;
}

// ── Timelines ────────────────────────────────────────────────────────────────

const GENERAL_VISITS: ProgramDate = {
  title: "Partner visits & workshops",
  when: "Weekly",
  text: "One visit or workshop per week with our partners: hospitals, labs, companies and startups.",
};

/** Shown while the round has no program dates yet */
const USUAL_DATES: ProgramDate[] = [
  { title: "Kickoff Weekend", text: "Get to know your cohort: team building and intro talks." },
  GENERAL_VISITS,
  { title: "Makeathon", text: "An intensive build weekend. Your team turns its project into a prototype." },
  { title: "Summit", text: "The closing event: final pitches in front of partners and guests." },
];

// What a row is about shows in its title, which people write in the team area
const isKickoff = (row: TimelineRow) => /kick/i.test(row.title);
const isVisit = (row: TimelineRow) => /visit|workshop|session/i.test(row.title);
const isFinale = (row: { title: string }) => /makeathon|summit|final/i.test(row.title);
const isWeek = (row: TimelineRow) => /^week\b/i.test(row.date);

function programRow(date: ProgramDate): TimelineRow {
  const time = date.from && date.when && `${date.when}.`;
  return {
    date: getProgramDays(date) ?? (date.when || "TBA"),
    title: date.title,
    text: [time, date.text].filter(Boolean).join(" "),
    dot: isFinale(date) ? "accent" : "filled",
    partners: [],
  };
}

/**
 * Every batch has weekly partner visits during the semester. If no row shows them, this adds
 * the general entry after the kickoff, so a batch doesn't look like three events.
 */
function addGeneralVisits(rows: TimelineRow[]) {
  if (rows.some(isVisit)) return;
  const afterKickoff = rows.findIndex(isKickoff) + 1;
  rows.splice(afterKickoff, 0, programRow(GENERAL_VISITS));
}

/** The program without partners: the upcoming and the current batch show them in a box below the timeline. */
export function programRows(schedule: ProgramDate[] = []): TimelineRow[] {
  const rows = schedule.map(programRow);
  addGeneralVisits(rows);
  return rows;
}

/** Timeline of the upcoming batch: the steps of the application, then the program */
export function upcomingBatchRows(round: Application): TimelineRow[] {
  const schedule = hasDates(round) ? round.schedule : USUAL_DATES;
  return [...applicationRows(round), ...programRows(schedule)];
}

function applicationRows(round: Application): TimelineRow[] {
  const { interviewsFrom, interviewsTo } = round;
  const interviewDays = interviewsFrom && interviewsTo ? shortDateRange(interviewsFrom, interviewsTo) : "TBA";
  const steps = [
    {
      date: shortDate(round.opensAt),
      title: "Applications open",
      text: "Apply online. Open to students of all disciplines.",
    },
    {
      date: round.deadline ? shortDate(round.deadline) : "TBA",
      title: "Application deadline",
      text: "Last day to submit your application.",
    },
    {
      date: round.interviewsLabel ?? interviewDays,
      title: "Interviews",
      text: "Short personal conversations. We want to get to know you, not grill you.",
    },
    {
      date: round.decisionBy ? shortDate(round.decisionBy) : "TBA",
      title: "Final decision",
      text: "You hear back from us and the cohort is complete.",
    },
  ];
  return steps.map(step => ({ ...step, dot: "hollow", partners: [] }));
}

/**
 * Timeline of a past batch, with the partners in its rows:
 *   • at the program date they are entered for,
 *   • visits with a week or date ("Week 3") in a row of their own per week,
 *   • otherwise by part of the semester (kickoff, visits, Makeathon/Summit).
 */
export function pastBatchRows(schedule: ProgramDate[], partners: BatchPartner[]): TimelineRow[] {
  const rows = schedule.map(programRow);
  const weekly: BatchPartner[] = [];

  for (const partner of partners) {
    const sameTitle = rows.find(row => row.title === partner.date || row.title === partner.session);
    if (!sameTitle && partner.category === "visit" && partner.label) {
      weekly.push(partner);
      continue;
    }
    const row = sameTitle ?? rowByCategory(rows, partner.category);
    row?.partners.push(rowPartner(partner, row.title));
  }

  addWeeks(rows, weekly);
  addGeneralVisits(rows);

  if (partners.length === 0) {
    const visits = rows.find(isVisit)!;
    visits.text = `${visits.text} The partners of this batch will be added here soon.`.trim();
  }
  // Weeks show the visits one by one: then no general entry without partners
  if (!rows.some(isWeek)) return rows;
  return rows.filter(row => isWeek(row) || !isVisit(row) || row.partners.length > 0);
}

/** The row of a part of the semester. Undefined for a kickoff in a program without dates. */
function rowByCategory(rows: TimelineRow[], category: BatchPartner["category"]): TimelineRow | undefined {
  if (category === "kickoff") return rows.find(isKickoff) ?? rows[0];
  const finale = category === "finale" ? rows.findLast(isFinale) : undefined;
  const found = finale ?? rows.find(isVisit);
  if (found) return found;

  const visits = programRow(GENERAL_VISITS);
  rows.splice(1, 0, visits);   // second row: the first one is the kickoff
  return visits;
}

/** One row per week, in the order of the partner list, after the general visits entry or the kickoff */
function addWeeks(rows: TimelineRow[], partners: BatchPartner[]) {
  const labels = [...new Set(partners.map(partner => partner.label!))];
  const weeks = labels.map(label => weekRow(label, partners.filter(partner => partner.label === label)));

  let rowBefore = rows.findIndex(isVisit);
  if (rowBefore < 0) rowBefore = rows.findIndex(isKickoff);
  if (rowBefore < 0) rowBefore = 0;
  rows.splice(rowBefore + 1, 0, ...weeks);
}

function weekRow(label: string, partners: BatchPartner[]): TimelineRow {
  const sessions = new Set(partners.map(partner => partner.session).filter(Boolean));
  const title = [...sessions].join(" · ") || "Partner visit";
  return {
    date: label,
    title,
    text: "",
    dot: "filled",
    // Without the label: it already is the date of the row
    partners: partners.map(partner => ({ ...rowPartner(partner, title), label: undefined })),
  };
}

function rowPartner(partner: BatchPartner, rowTitle: string): RowPartner {
  return {
    name: partner.name,
    label: partner.label,
    // Only when it says more than the row
    session: partner.session === rowTitle ? undefined : partner.session,
    detail: [partner.subtitle, partner.text].filter(Boolean).join(" · "),
    logo: partner.logo,
    wide: partner.wide,
  };
}

/** Two columns. With an odd number the right one is longer, because the kickoff on the left is a tall row. */
export function intoColumns(rows: TimelineRow[]): TimelineRow[][] {
  const half = Math.floor(rows.length / 2);
  return [rows.slice(0, half), rows.slice(half)];
}

// ── Fee ──────────────────────────────────────────────────────────────────────

/** "50 EUR" → "€50". Undefined for a round without a fee. */
export function feeLabel(fee = ""): string | undefined {
  const amount = Number(fee.match(/\d+(?:[.,]\d{1,2})?/)?.[0].replace(",", ".") ?? 0);
  if (amount === 0) return undefined;
  const currency = fee.match(/\b[A-Z]{3}\b/)?.[0];
  if (!currency) return fee;
  const money = new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return money.format(amount);
}
