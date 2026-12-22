// The two moments of deciding: after screening and after the interviews.
// Who is still open in a stage, who was already decided, and how.
import { STATUS_LABEL } from "../../../lib/fields";
import type { Application, PlannedDecision, Submission, SubmissionStatus } from "../../../lib/types";
import { PLAN_CHIP } from "./decisions";

export type Stage = "screening" | "final";

/** Which decisions can be planned in this stage; the first one takes people in, the last one is "reject" */
export function stageOptions(app: Application, stage: Stage): PlannedDecision[] {
  if (app.pipeline === "interview" && stage === "screening") return ["invite", "reject"];
  return ["accept", "reject"];
}

/** Status of the applicants still to decide in this stage */
export function openStatus(app: Application, stage: Stage): SubmissionStatus {
  return app.pipeline === "interview" && stage === "final" ? "invited" : "new";
}

interface PastDecision {
  label: string;
  chip: string;
  at?: string;
  /** Invited / accepted: part of the batch */
  positive: boolean;
}

/** The decision already made for someone in this stage (null = still open or not in this stage) */
export function pastDecision(app: Application, stage: Stage, sub: Submission): PastDecision | null {
  // When they got this status the last time
  const since = (status: SubmissionStatus) => [...sub.history].reverse().find(h => h.status === status)?.at;
  const rejected = { label: "Rejected", chip: PLAN_CHIP.reject, at: since("rejected"), positive: false };

  const finalDecision = (): PastDecision | null => {
    switch (sub.status) {
      case "accepted":
        return { label: "Accepted", chip: PLAN_CHIP.accept, at: since("accepted"), positive: true };
      case "withdrawn":
        return { label: STATUS_LABEL.withdrawn, chip: "chip--gray", at: since("withdrawn"), positive: false };
      case "rejected":
        return rejected;
      default:
        return null;
    }
  };
  if (app.pipeline !== "interview") return finalDecision();

  const wasInvited = sub.status === "invited" || !!sub.slotId || sub.history.some(h => h.status === "invited")
    || (sub.status !== "rejected" && sub.status !== "new");
  if (stage === "final") return wasInvited ? finalDecision() : null;
  if (wasInvited) return { label: "Invited to interview", chip: PLAN_CHIP.invite, at: since("invited"), positive: true };
  return sub.status === "rejected" ? rejected : null;
}

export const decidedInStage = (app: Application, stage: Stage, subs: Submission[]): Submission[] =>
  subs.filter(x => x.status !== openStatus(app, stage) && pastDecision(app, stage, x));

/** Average of the scores that exist; undefined if nobody is rated */
export function average(scores: (number | undefined)[]): number | undefined {
  const given = scores.filter(x => x !== undefined);
  if (!given.length) return undefined;
  return given.reduce((sum, x) => sum + x, 0) / given.length;
}
