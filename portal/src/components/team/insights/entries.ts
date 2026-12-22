// What the statistics count: one entry per application someone sent, and the rules
// for "accepted", "interviewed" and so on.
import type { Application, Person, Submission } from "../../../lib/types";
import { percent } from "../../../lib/lists";

export interface Entry {
  sub: Submission;
  app: Application;
  person: Person;
  /** City of the round, or the applicant's pick in a joint round for all cities */
  city: string;
}

/** "" = everyone */
export type Status = "" | "accepted" | "pending" | "rejected";

export const isAccepted = (e: Entry) => e.sub.status === "accepted" || e.sub.status === "confirmed";
export const isRejected = (e: Entry) => e.sub.status === "rejected";
export const isDecided = (e: Entry) => isAccepted(e) || isRejected(e);
export const reachedInterview = (e: Entry) =>
  e.sub.status === "invited" || e.sub.history.some(h => h.status === "invited");

export function matchesStatus(e: Entry, status: Status): boolean {
  switch (status) {
    case "accepted": return isAccepted(e);
    case "rejected": return isRejected(e);
    case "pending": return e.sub.status === "new" || e.sub.status === "invited";
    default: return true;
  }
}

/** "42%", or "–" when there is nothing to take a share of */
export const percentText = (part: number, whole: number) => (whole ? `${percent(part, whole)}%` : "–");
