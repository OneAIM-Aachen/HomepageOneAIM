// Sorting the applicants table by a column.
import { applicantScore } from "../../../lib/store";
import type { Application, Person, Submission, SubmissionStatus, TeamMember } from "../../../lib/types";

export type SortKey =
  | "name" | "study" | "status" | "screening" | "reviewers"
  | "interview" | "interviewers" | "interviewScore" | "submitted";
type Direction = 1 | -1;
export interface Sort { key: SortKey; dir: Direction }

/** First click: scores and dates newest/highest first, text A–Z */
const FIRST_DIRECTION: Record<SortKey, Direction> = {
  name: 1, study: 1, status: 1, screening: -1, reviewers: 1, interview: 1, interviewers: 1, interviewScore: -1,
  submitted: -1,
};
const STATUS_ORDER: SubmissionStatus[] = ["new", "invited", "accepted", "confirmed", "rejected"];

/** Clicking the same column again reverses the order */
export function nextSort(current: Sort, key: SortKey): Sort {
  if (current.key !== key) return { key, dir: FIRST_DIRECTION[key] };
  return { key, dir: current.dir === 1 ? -1 : 1 };
}

type SortValue = string | number | undefined;

/** First name in the alphabet among these team members */
function firstMember(ids: string[] | undefined, team: TeamMember[]): SortValue {
  const names = ids?.map(id => team.find(m => m.id === id)?.name ?? "").sort();
  return names?.[0]?.toLowerCase() || undefined;
}

/** What a column sorts by; undefined = nothing there (not rated, no slot …) */
function sortValue(key: SortKey, sub: Submission, person: Person, app: Application, team: TeamMember[]): SortValue {
  const slot = app.slots.find(s => s.id === sub.slotId);
  switch (key) {
    case "name": return person.name.toLowerCase();
    case "study": return person.studyPrograms[0]?.toLowerCase() || undefined;
    case "status": return STATUS_ORDER.indexOf(sub.status);
    case "screening": return applicantScore(app, sub).screening;
    case "reviewers": return firstMember(sub.reviewerIds, team);
    case "interview": return slot?.start;
    case "interviewers": return firstMember(slot?.interviewerIds, team);
    case "interviewScore": return applicantScore(app, sub).interview;
    case "submitted": return sub.submittedAt;
  }
}

export function sortApplicants(
  subs: Submission[], sort: Sort, app: Application, people: Map<string, Person>, team: TeamMember[],
): Submission[] {
  const values = new Map(subs.map(x => [x, sortValue(sort.key, x, people.get(x.personId)!, app, team)]));
  return [...subs].sort((a, b) => {
    const left = values.get(a), right = values.get(b);
    // Empty values always go last, whatever the direction
    if (left === undefined && right === undefined) return 0;
    if (left === undefined) return 1;
    if (right === undefined) return -1;
    const order = typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left).localeCompare(String(right));
    return order * sort.dir || a.submittedAt.localeCompare(b.submittedAt);
  });
}
