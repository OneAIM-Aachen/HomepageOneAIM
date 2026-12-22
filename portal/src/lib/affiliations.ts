// Companies, research groups and publications of a person: how they read in
// profiles and exports, and what is wrong with an unfinished entry.
import { NO_COMPANY } from "./fields";
import type { CompanyEntry, Publication, ResearchGroupEntry } from "./types";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ── Texts ────────────────────────────────────────────────────────────────

/** "Mar 2025 – today" */
export function companyPeriod(entry: Pick<CompanyEntry, "from" | "to">): string {
  const monthYear = (v: string) => `${MONTHS[Number(v.slice(5, 7)) - 1]} ${v.slice(0, 4)}`;
  return `${monthYear(entry.from)} – ${entry.to ? monthYear(entry.to) : "today"}`;
}

/** "Lab A (Prof. Doe)" */
export const researchGroupName = (e: ResearchGroupEntry) => (e.professor ? `${e.group} (${e.professor})` : e.group);

/** "Lab A (Prof. Doe) · RWTH Aachen University · HiWi · Mar 2024 – today" */
export const researchGroupText = (e: ResearchGroupEntry) => (
  [researchGroupName(e), e.university, e.role, companyPeriod(e)].filter(Boolean).join(" · ")
);

// ── Checks: the text to show, or null when everything is fine ─────────────

const isMonth = (v: string) => /^\d{4}-\d{2}$/.test(v);
const END_BEFORE_START = "The end can't be before the start.";

export function companyProblem(value: CompanyEntry[] | string | undefined, required: boolean): string | null {
  if (value === NO_COMPANY) return null;
  const list = Array.isArray(value) ? value : [];
  if (!list.length) return required ? "Add a company, or tick “I haven't worked at a company yet”." : null;
  for (const e of list) {
    const complete = e.company.trim() && e.position.trim() && isMonth(e.from);
    if (!complete) return "Please fill in company, position and start for every entry.";
    if (e.to && e.to < e.from) return END_BEFORE_START;
  }
  return null;
}

export function researchGroupProblem(value: ResearchGroupEntry[] | undefined, required: boolean): string | null {
  const list = Array.isArray(value) ? value : [];
  if (!list.length) return required ? "Add at least one research group." : null;
  for (const e of list) {
    const complete = e.university?.trim() && e.group.trim() && e.role.trim() && isMonth(e.from);
    if (!complete) return "Please fill in university, group, role and start for every research group.";
    if (e.to && e.to < e.from) return END_BEFORE_START;
  }
  return null;
}

export function publicationProblem(value: Publication[] | undefined, required: boolean): string | null {
  const list = Array.isArray(value) ? value : [];
  if (!list.length) return required ? "Add at least one publication." : null;
  for (const p of list) {
    const complete = String(p.title ?? "").trim() && /^(19|20)\d{2}$/.test(String(p.year ?? ""));
    if (!complete) return "Please fill in title and year for every publication.";
    if (p.url && !/^https?:\/\/\S+$/.test(p.url.trim())) return "Links must start with https:// (e.g. https://doi.org/…).";
  }
  return null;
}
