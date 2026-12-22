// portal/src/lib/fields.ts
//
// Field catalogue for the form builder and small helpers shared by the team
// and the apply side. The default emails are in supabase/functions/_shared.

import type {
  Application, Field, FieldKind, Pipeline, ProgramDate, Scorecard, SubmissionStatus, TemplateKey,
} from "./types";
import { demoAvailable } from "./demoMode";

export interface KindInfo {
  label: string;
  /** Profile fields can be added once per form and fill the network profile */
  profile: boolean;
  defaultLabel: string;
  hasOptions?: boolean;
}

export const KINDS: Record<FieldKind, KindInfo> = {
  firstName:    { label: "First name(s)",    profile: true,  defaultLabel: "First name(s)" },
  lastName:     { label: "Last name",        profile: true,  defaultLabel: "Last name" },
  // forms from before first + last name; no longer added to new forms
  name:         { label: "Full name",        profile: true,  defaultLabel: "Full name" },
  email:        { label: "Email",            profile: true,  defaultLabel: "Email address" },
  cv:           { label: "CV upload",        profile: true,  defaultLabel: "CV (PDF)" },
  phone:        { label: "Phone",            profile: true,  defaultLabel: "Phone number" },
  linkedin:     { label: "LinkedIn",         profile: true,  defaultLabel: "LinkedIn profile" },
  university:   { label: "University affiliations", profile: true, defaultLabel: "University affiliations" },
  studyProgram: { label: "Study programs",   profile: true,  defaultLabel: "Study program(s)" },
  company:      { label: "Company affiliations", profile: true, defaultLabel: "Company affiliations" },
  researchGroup: { label: "Research groups",  profile: true,  defaultLabel: "Research groups" },
  publications:       { label: "Publications",     profile: true,  defaultLabel: "Publications" },
  semester:     { label: "Semester",         profile: true,  defaultLabel: "Current semester" },
  degree:       { label: "Degree level",     profile: true,  defaultLabel: "Degree level", hasOptions: true },
  shortText:    { label: "Short text",       profile: false, defaultLabel: "Short answer" },
  longText:     { label: "Long text",        profile: false, defaultLabel: "Long answer" },
  single:       { label: "Single choice",    profile: false, defaultLabel: "Pick one", hasOptions: true },
  multi:        { label: "Multiple choice",  profile: false, defaultLabel: "Pick all that apply", hasOptions: true },
  dropdown:     { label: "Dropdown",         profile: false, defaultLabel: "Select", hasOptions: true },
  file:         { label: "File upload",      profile: false, defaultLabel: "Upload a file" },
  url:          { label: "Link / URL",       profile: false, defaultLabel: "Link" },
  number:       { label: "Number",           profile: false, defaultLabel: "Number" },
  date:         { label: "Date",             profile: false, defaultLabel: "Date" },
  yesno:        { label: "Yes / no",         profile: false, defaultLabel: "Yes or no?" },
};

/** Optional profile fields (the core ones are in every form anyway) */
export const PROFILE_KINDS: FieldKind[] = ["cv", "linkedin", "researchGroup", "publications"];
export const CUSTOM_KINDS: FieldKind[] =
  ["shortText", "longText", "single", "multi", "dropdown", "file", "url", "number", "date", "yesno"];
/** Feedback forms: questions only (participants are known, no file uploads) */
export const FEEDBACK_KINDS: FieldKind[] = CUSTOM_KINDS.filter(k => k !== "file");

// Same lists as the database (degree_options() / semester_options())
export const DEGREE_OPTIONS = [
  "Bachelor", "Master", "State exam (Staatsexamen)", "Diploma", "PhD / Doctorate", "Graduated / working", "Not studying",
];
export const SEMESTER_OPTIONS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "12+", "Not applicable"];
export const UNIVERSITY_HELP =
  "List every university you are or were affiliated with: your degree program(s), exchange semesters, research "
  + "internships, theses abroad, etc.";
export const COMPANY_HELP =
  "Add every company you work or worked at, with your position and when: internships, working student jobs, work "
  + "experience, etc.";
/** Answer of the company field when someone hasn't worked at a company yet */
export const NO_COMPANY = "none";

// ── Participation fee: stored as "<amount> <currency code>", e.g. "50 EUR" ──

export const CURRENCIES: [string, string][] = [
  ["EUR", "Euro (€)"], ["CHF", "Swiss franc (CHF)"], ["GBP", "British pound (£)"], ["USD", "US dollar ($)"],
  ["SEK", "Swedish krona (SEK)"], ["DKK", "Danish krone (DKK)"], ["NOK", "Norwegian krone (NOK)"],
  ["PLN", "Polish złoty (PLN)"], ["CZK", "Czech koruna (CZK)"],
];
const SYMBOLS: [RegExp, string][] = [
  [/€|\beur\b|euro/i, "EUR"],
  [/£|\bgbp\b/i, "GBP"],
  [/\$|\busd\b/i, "USD"],
  [/\bchf\b|\bfr\./i, "CHF"],
];

/** Splits a stored fee into amount and currency (also understands older free text like "50 €") */
export function parseFee(fee?: string): { amount: string; currency: string } {
  if (!fee) return { amount: "", currency: "" };
  const amount = fee.match(/\d+(?:[.,]\d{1,2})?/)?.[0]?.replace(",", ".") ?? "";
  const code = fee.match(/\b[A-Z]{3}\b/)?.[0];
  const currency = code && CURRENCIES.some(([c]) => c === code) ? code : SYMBOLS.find(([re]) => re.test(fee))?.[1] ?? "";
  return { amount, currency };
}

export const feeValue = (amount: string, currency: string) => (amount.trim() ? `${amount.trim()} ${currency}`.trim() : undefined);

/** "€50", "CHF 80", "£12.50" – or the stored text if it can't be read */
export function formatFee(fee?: string): string | undefined {
  if (!fee) return undefined;
  const { amount, currency } = parseFee(fee);
  const n = Number(amount);
  if (!amount || !currency || Number.isNaN(n)) return fee;
  if (n === 0) return "Free";
  const decimals = n % 1 ? 2 : 0;
  return new Intl.NumberFormat("en-GB", {
    style: "currency", currency, minimumFractionDigits: decimals, maximumFractionDigits: 2,
  }).format(n);
}

export function uid(prefix = ""): string {
  return prefix + Math.random().toString(36).slice(2, 10);
}

export function newField(kind: FieldKind): Field {
  const info = KINDS[kind];
  return {
    id: uid("f_"),
    kind,
    label: info.defaultLabel,
    required: kind === "firstName" || kind === "lastName" || kind === "email",
    ...(info.hasOptions && kind !== "degree" ? { options: ["Option 1", "Option 2"] } : {}),
    ...(kind === "longText" ? { maxWords: 200 } : {}),
  };
}

/** Core fields: part of every form, always mandatory (enforced by the database too). */
export const LOCKED_KINDS: FieldKind[] = [
  "firstName", "lastName", "email", "phone", "university", "studyProgram", "company", "semester", "degree",
];

export function baseFields(): Field[] {
  return [
    {
      id: "firstName", kind: "firstName", label: "First name(s)", required: true,
      help: "Including middle names, e.g. Anna Lena",
    },
    { id: "lastName", kind: "lastName", label: "Last name", help: "Including prefixes, e.g. van der Berg", required: true },
    { id: "email", kind: "email", label: "Email address", required: true },
    {
      id: "phone", kind: "phone", label: "Phone number", required: true,
      help: "We add everyone who takes part to the WhatsApp group of the program.",
    },
    { id: "university", kind: "university", label: "University affiliations", help: UNIVERSITY_HELP, required: true },
    { id: "studyProgram", kind: "studyProgram", label: "Study program(s)", required: true },
    { id: "company", kind: "company", label: "Company affiliations", help: COMPANY_HELP, required: true },
    { id: "semester", kind: "semester", label: "Current semester", required: true },
    { id: "degree", kind: "degree", label: "Degree level", required: true },
  ];
}

// ── Pipelines ────────────────────────────────────────────────────────────

export const PIPELINES: Record<Pipeline, { label: string; short: string; steps: string[]; description: string }> = {
  instant: {
    label: "Instant confirmation",
    short: "Instant",
    steps: ["Submitted", "Confirmed"],
    description: "Everyone who applies is confirmed right away. For open events and lectures.",
  },
  screening: {
    label: "Screening",
    short: "Screening",
    steps: ["Submitted", "Screening", "Accepted / Rejected"],
    description: "The team screens the CV and answers, then accepts or rejects.",
  },
  interview: {
    label: "Screening + interview",
    short: "Interview",
    steps: ["Submitted", "Screening", "Interview", "Accepted / Rejected"],
    description: "Screening first, then invite to an interview or reject. Final decision after the interview.",
  },
};

export const STATUS_LABEL: Record<SubmissionStatus, string> = {
  new: "New",
  invited: "Interview",
  accepted: "Accepted",
  rejected: "Rejected",
  confirmed: "Confirmed",
  withdrawn: "Could not attend",
};

// ── Email templates ──────────────────────────────────────────────────────

const PLACEHOLDERS = [
  "{first_name}", "{full_name}", "{application}", "{program}", "{location}",
  "{semester}", "{deadline}", "{start_date}", "{interview_dates}", "{book_by}", "{booking_link}",
  "{interview_time}", "{interview_place}", "{meeting_link}", "{feedback_link}",
];

/** Placeholders that only make sense in some templates */
const PLACEHOLDER_ONLY: Record<string, TemplateKey[]> = {
  "{interview_dates}": ["invite", "interview_booked"],
  "{book_by}": ["invite"],
  "{booking_link}": ["invite", "interview_booked"],
  "{interview_time}": ["interview_booked"],
  "{interview_place}": ["interview_booked"],
  "{meeting_link}": ["interview_booked"],
  "{feedback_link}": ["feedback"],
};

/** The placeholders that can be used in this email */
export const placeholdersFor = (key: TemplateKey): string[] =>
  PLACEHOLDERS.filter(p => PLACEHOLDER_ONLY[p]?.includes(key) ?? true);

export { defaultTemplates } from "../../../supabase/functions/_shared/email-templates";

export const TEMPLATE_LABEL: Record<TemplateKey, string> = {
  confirmation: "Confirmation (after submitting)",
  invite: "Interview invitation",
  interview_booked: "Interview confirmed (after booking)",
  rejection: "Rejection",
  acceptance: "Acceptance",
  feedback: "Participant feedback",
};

export function templatesFor(pipeline: Pipeline): TemplateKey[] {
  if (pipeline === "instant") return ["confirmation"];
  if (pipeline === "screening") return ["confirmation", "acceptance", "rejection"];
  return ["confirmation", "invite", "interview_booked", "acceptance", "rejection"];
}

// ── Formatting ───────────────────────────────────────────────────────────

const dFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const dShort = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const tFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const wdFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });

export const fmtDate = (iso?: string) => (iso ? dFmt.format(new Date(iso)).replace("Sept", "Sep") : "–");
export const fmtShort = (iso?: string) => (iso ? dShort.format(new Date(iso)).replace("Sept", "Sep") : "–");
const fmtTime = (iso: string) => tFmt.format(new Date(iso));
export const fmtSlot = (iso: string) => `${wdFmt.format(new Date(iso)).replace("Sept", "Sep")}, ${fmtTime(iso)}`;

/** Usual dates of a program: what a new application starts with */
export function defaultSchedule(programId: string): ProgramDate[] {
  switch (programId) {
    case "aim-connect": return [
      { title: "Kickoff Weekend", text: "Get to know your cohort: team building and intro talks." },
      {
        title: "Partner visits & workshops", when: "Weekly",
        text: "One visit or workshop per week with our partners: hospitals, labs, companies and startups.",
      },
      { title: "Makeathon", text: "An intensive build weekend. Your team turns its project into a prototype." },
      { title: "Summit", text: "The closing event: final pitches in front of partners and guests." },
    ];
    case "aim-code": return [{ title: "Course" }];
    case "aim-innovate": return [{ title: "Kickoff" }, { title: "Final pitches" }];
    default: return [{ title: "Program start" }];
  }
}

/** Standard scorecards for a new application: screening (and interview, if the pipeline has one) */
export function defaultScorecards(templates: Scorecard[], pipeline: Pipeline): Application["scorecards"] {
  const copyOf = (name: string) => {
    const card = templates.find(c => c.name === name);
    return card && { name: card.name, criteria: structuredClone(card.criteria) };
  };
  if (pipeline === "instant") return {};
  const screening = copyOf("Screening – standard");
  const interview = pipeline === "interview" ? copyOf("Interview – standard") : undefined;
  return { ...(screening && { screening }), ...(interview && { interview }) };
}

export const firstDate = (schedule: ProgramDate[]) => schedule.map(d => d.from).filter((x): x is string => !!x).sort()[0];
export const isTba = (d: ProgramDate) => !d.from && !d.when?.trim();

/** "12–16 Jan 2027", "28 Jan – 3 Feb 2027", "12 Jan 2027" (same in send-emails) */
export function dateRange(from?: string, to?: string): string {
  if (!from) return "";
  if (!to || to === from) return fmtDate(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8, 10))}–${fmtDate(to)}`;
  return `${from.slice(0, 4) === to.slice(0, 4) ? fmtShort(from) : fmtDate(from)} – ${fmtDate(to)}`;
}

/** {book_by}: the day before the first interview day (YYYY-MM-DD), or "as soon as possible"
 *  if that day has passed. Information only: booking stays open until each slot starts. */
export function bookByLabel(firstDay: string | undefined, todayIso: string): string {
  if (!firstDay) return "as soon as possible";
  const d = new Date(`${firstDay.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  const day = d.toISOString().slice(0, 10);
  return day < todayIso ? "as soon as possible" : fmtDate(day);
}

export function appTitle(app: Pick<Application, "title" | "tags">): string {
  if (app.title) return app.title;
  const { program, location, semester } = app.tags;
  return isAllCities(app) ? `${program} – ${semester} (all cities)` : `${program} ${location} – ${semester}`;
}

// ── Joint rounds for all cities ──────────────────────────────────────────
// Location "All cities": the round counts for every city. Applicants pick their city
// on the form (question HOME_CITY_FIELD, kept up to date when the round is saved).

export const ALL_CITIES = "All cities";
export const HOME_CITY_FIELD = "home_city";
export const isAllCities = (app: Pick<Application, "tags">) => app.tags.location === ALL_CITIES;
/** Shown when filtering by `city` (empty = all): its own rounds plus the joint ones */
export const appInCity = (app: Pick<Application, "tags">, city: string | undefined) =>
  !city || app.tags.location === city || isAllCities(app);
/** City of one applicant: the round's city, or what they picked in a joint round */
export function applicantCity(app: Pick<Application, "tags">, answers: Record<string, unknown> | undefined): string {
  if (!isAllCities(app)) return app.tags.location;
  const a = answers?.[HOME_CITY_FIELD];
  return typeof a === "string" ? a : "";
}
/** Sender name of the round's emails: "OneAIM Munich", or "OneAIM" for joint rounds */
export const senderName = (app: Pick<Application, "tags">) => isAllCities(app) ? "OneAIM" : `OneAIM ${app.tags.location}`;
/** Address all emails come from, as shown in the previews */
export const SENDER_EMAIL = "applications@one-aim.org";

/** Joint round: the required city question (the profile fields stay first); other rounds: none */
export function withHomeCity(fields: Field[], allCities: boolean, cities: string[]): Field[] {
  const rest = fields.filter(f => f.id !== HOME_CITY_FIELD);
  if (!allCities) return rest;
  const q: Field = {
    id: HOME_CITY_FIELD, kind: "dropdown", label: "Which city are you closest to?", required: true, options: cities,
    help: "This program runs across all OneAIM cities. We use your answer to connect you with the team near you.",
  };
  const at = rest.reduce((last, f, i) => (LOCKED_KINDS.includes(f.kind) ? i + 1 : last), 0);
  return [...rest.slice(0, at), q, ...rest.slice(at)];
}

export type AppPhase = "draft" | "upcoming" | "open" | "closed";

// ── Clock (with a simulated date for testing) ────────────────────────────
// On the test site (where demo data is available) a date can be simulated
// in this browser: the portal then behaves as if it were that day (12:00),
// e.g. to see the process after the interviews. Nothing is saved; writes
// to the database always use the real time.

const SIM_KEY = "oneaim-sim-date";

/** A complete, realistic date (date fields report e.g. "0026-11-10" while the year is being typed) */
function validSimDate(v: string): boolean {
  const year = Number(v.slice(0, 4));
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && year >= 2020 && year <= 2100;
}

export function simDate(): string | null {
  if (typeof window === "undefined" || !demoAvailable()) return null;
  try {
    const day = localStorage.getItem(SIM_KEY);
    return day && validSimDate(day) ? day : null;
  } catch {
    return null;
  }
}

export function setSimDate(day: string | null) {
  if (day && !validSimDate(day)) return;   // half-typed: wait for the full date
  try {
    if (day) localStorage.setItem(SIM_KEY, day);
    else localStorage.removeItem(SIM_KEY);
  } catch { /* storage blocked */ }
  location.reload();
}

/** Now – real, or noon of the simulated day */
export function now(): Date {
  const s = simDate();
  return s ? new Date(`${s}T12:00:00`) : new Date();
}

/** Now as local "YYYY-MM-DDTHH:mm" (same format as slot times) */
export function nowLocal(): string {
  const d = now(), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const berlinDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" });
/** The real day in Germany ("YYYY-MM-DD"), also while a date is simulated */
export const realToday = (): string => berlinDay.format(new Date());
/** The day in Germany ("YYYY-MM-DD"), or the simulated one */
export const today = (): string => berlinDay.format(now());

export function appPhase(app: Application, now = today()): AppPhase {
  if (!app.published) return "draft";
  if (now < app.dates.opensAt) return "upcoming";
  if (now <= app.dates.deadline) return "open";
  return "closed";
}

export const PHASE_LABEL: Record<AppPhase, string> = {
  draft: "Draft",
  upcoming: "Upcoming",
  open: "Open",
  closed: "Closed",
};

/** plural(1, "slot") = "1 slot", plural(3, "slot") = "3 slots", plural(2, "person", "people") = "2 people" */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Format only: whether the address exists is checked in lib/contact.ts */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]!.toUpperCase()).join("");
}

/** First name(s) for greetings: the stored first name, else the first word of the full name */
export function firstName(name: string, first?: string | null): string {
  return first?.trim() || (name.trim().split(/\s+/)[0] ?? name);
}

/** Link to another website as entered by people ("www.linkedin.com/in/x", "linkedin.com/in/x"):
 *  adds https:// when missing; anything that isn't a web address gives undefined. */
export function webUrl(v: string | undefined | null): string | undefined {
  const t = String(v ?? "").trim();
  if (!t) return undefined;
  const url = /^https?:\/\//i.test(t) ? t : `https://${t.replace(/^\/+/, "")}`;
  try { const u = new URL(url); return /\./.test(u.hostname) ? u.href : undefined; } catch { return undefined; }
}
