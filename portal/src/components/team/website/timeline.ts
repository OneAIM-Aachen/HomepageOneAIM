// The timeline of an AIM Connect batch as on its city page, for the live preview.
// Same rules as withPartners() in src/components/sections/CityProgramsPanel.astro.
import type { ProgramDate } from "../../../lib/types";
import type { BatchPartnerRow, WebsiteData } from "../../../lib/website";

/** A partner as typed right now (also before it is saved) */
export type LiveRow = Pick<BatchPartnerRow, "category" | "name" | "text" | "logo_url" | "wide" | "program_date">
  & { label: string; session: string; subtitle: string };

/** The application: dates and fee */
export type Round = WebsiteData["batches"][number] & { fee?: string | null; fee_includes?: string | null };

export interface TimelinePartner {
  label?: string;
  session?: string;
  name: string;
  detail: string;
  logo: string | null;
  wide: boolean;
}
export interface TimelineRow {
  date: string;
  title: string;
  text: string;
  /** Highlighted date */
  accent: boolean;
  /** Steps of the application have an empty dot */
  hollow?: boolean;
  partners: TimelinePartner[];
}

const KICKOFF = /kick/i;
const VISITS = /visit|workshop|session/i;
const FINALE = /makeathon|summit|final/i;

const USUAL_VISITS: ProgramDate = {
  title: "Partner visits & workshops",
  when: "Weekly",
  text: "One visit or workshop per week with our partners: hospitals, labs, companies and startups.",
};
/** Shown while an application has no program dates */
export const USUAL_DATES: ProgramDate[] = [
  { title: "Kickoff Weekend", text: "Get to know your cohort: team building and intro talks." },
  USUAL_VISITS,
  { title: "Makeathon", text: "An intensive build weekend. Your team turns its project into a prototype." },
  { title: "Summit", text: "The closing event: final pitches in front of partners and guests." },
];

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }).replace("Sept", "Sep");

/** "14–16 Oct", "30 Oct–2 Nov"; "TBA" without a date */
export function dateRange(from?: string | null, to?: string | null): string {
  if (!from) return "TBA";
  if (!to || to === from) return shortDate(from);
  const start = new Date(from);
  const sameMonth = start.getMonth() === new Date(to).getMonth();
  return `${sameMonth ? start.getDate() : shortDate(from)}–${shortDate(to)}`;
}

function programRow(p: ProgramDate): TimelineRow {
  return {
    date: p.from ? dateRange(p.from, p.to) : p.when || "TBA",
    title: p.title,
    text: [p.from && p.when && `${p.when}.`, p.text].filter(Boolean).join(" "),
    accent: FINALE.test(p.title),
    partners: [],
  };
}

function partnerIn(row: { title: string }, p: LiveRow): TimelinePartner {
  return {
    label: p.label || undefined,
    session: p.session && p.session !== row.title ? p.session : undefined,
    name: p.name,
    detail: [p.subtitle, p.text].filter(Boolean).join(" · "),
    logo: p.logo_url,
    wide: p.wide,
  };
}

/** The row for the general "Partner visits & workshops"; added after the first one if there is none */
function visitsRow(rows: TimelineRow[]): TimelineRow {
  const existing = rows.find(r => VISITS.test(r.title));
  if (existing) return existing;
  const added = programRow(USUAL_VISITS);
  rows.splice(1, 0, added);
  return added;
}

/** Where a partner belongs when neither its program date nor its week says so */
function rowForCategory(p: LiveRow, rows: TimelineRow[]): TimelineRow | undefined {
  if (p.category === "kickoff") return rows.find(r => KICKOFF.test(r.title)) ?? rows[0];
  const finale = p.category === "finale" ? rows.filter(r => FINALE.test(r.title)).pop() : undefined;
  return finale ?? visitsRow(rows);
}

/** All partners of one week as a row of their own */
function weekRow(week: string, partners: LiveRow[]): TimelineRow {
  const sessions = [...new Set(partners.map(p => p.session).filter(Boolean))];
  const title = sessions.join(" · ") || "Partner visit";
  return {
    date: week,
    title,
    text: "",
    accent: false,
    partners: partners.map(p => ({ ...partnerIn({ title }, p), label: undefined })),
  };
}

/** The program dates with the partners in them; partners with a week ("Week 3") get rows of their own */
export function timelineRows(dates: ProgramDate[], partners: LiveRow[]): TimelineRow[] {
  const rows = dates.map(programRow);
  const weeks = new Map<string, LiveRow[]>();
  for (const p of partners) {
    if (!p.name.trim() && !p.session.trim()) continue;   // nothing to show yet
    const named = rows.find(r => r.title === p.program_date || r.title === p.session);
    if (!named && p.category === "visit" && p.label) {
      weeks.set(p.label, [...(weeks.get(p.label) ?? []), p]);
      continue;
    }
    const row = named ?? rowForCategory(p, rows);
    row?.partners.push(partnerIn(row, p));
  }
  if (!weeks.size) return rows;

  // The weeks follow the general entry for visits, or else the kickoff
  const visits = rows.findIndex(r => VISITS.test(r.title));
  const kickoff = rows.findIndex(r => KICKOFF.test(r.title));
  const before = visits >= 0 ? visits : Math.max(kickoff, 0);
  rows.splice(before + 1, 0, ...[...weeks].map(([week, list]) => weekRow(week, list)));
  return rows;
}

/** The general entry for visits without partners: the recap leaves it out, the weeks and partners say it already */
export const isEmptyVisits = (row: TimelineRow) =>
  VISITS.test(row.title) && !row.partners.length && !/^week\b/i.test(row.date);

/** What applicants see before the program: the steps of the application */
export function applicationSteps(round?: Round): TimelineRow[] {
  const step = (date: string, title: string, text: string): TimelineRow =>
    ({ date, title, text, accent: false, hollow: true, partners: [] });
  const interviews = round?.interviews_to ? dateRange(round.interviews_from, round.interviews_to) : "TBA";
  return [
    step(dateRange(round?.opens_at), "Applications open", "Apply online. Open to students of all disciplines."),
    step(dateRange(round?.deadline), "Application deadline", "Last day to submit your application."),
    step(interviews, "Interviews", "Short personal conversations. We want to get to know you, not grill you."),
    step(dateRange(round?.decision_by), "Final decision", "You hear back from us and the cohort is complete."),
  ];
}

/** WS 26/27 → SS 27, SS 27 → WS 27/28 */
export function nextTerm(term: string): string {
  const match = /^(WS|SS)\s*(\d{2})/.exec(term);
  if (!match) return "next semester";
  const year = Number(match[2]);
  const short = (y: number) => String(y % 100).padStart(2, "0");
  return match[1] === "WS" ? `SS ${short(year + 1)}` : `WS ${short(year)}/${short(year + 1)}`;
}
