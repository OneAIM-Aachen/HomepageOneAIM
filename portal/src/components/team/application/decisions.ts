// Decisions about applicants: what they are called, which ones are possible,
// and the messages after they went through.
import { plural } from "../../../lib/fields";
import type { Decision } from "../../../lib/store";
import type { Application, PlannedDecision, SubmissionStatus, TemplateKey } from "../../../lib/types";

interface DecisionInfo {
  verb: string;
  /** The email that goes out with it */
  mail?: TemplateKey;
  /** Colour of its button */
  button: string;
}

export const DECISION: Record<Decision, DecisionInfo> = {
  invite: { verb: "Invite to interview", mail: "invite", button: "btn--secondary" },
  accept: { verb: "Accept", mail: "acceptance", button: "btn--success" },
  reject: { verb: "Reject", mail: "rejection", button: "btn--danger" },
  reset: { verb: "Move back to New", button: "btn--ghost" },
  withdraw: { verb: "Could not attend", button: "btn--secondary" },
};

/** Short names while planning */
export const PLAN_LABEL: Record<PlannedDecision, string> = { invite: "Invite", accept: "Accept", reject: "Reject" };

/** Chip colour of a planned decision */
export const PLAN_CHIP: Record<PlannedDecision, string> = {
  invite: "chip--purple", accept: "chip--green", reject: "chip--red",
};

const FINAL_STATUS: SubmissionStatus[] = ["accepted", "rejected", "withdrawn"];

/** Already decided: further decisions are applied right away instead of being planned */
export const isDecided = (status: SubmissionStatus) => FINAL_STATUS.includes(status);

/** Button text for someone who already has a final decision */
export function decidedVerb(decision: Decision, status: SubmissionStatus): string {
  if (decision === "accept" && status === "rejected") return "Move to accepted";
  if (decision === "accept" && status === "withdrawn") return "Accepted again";
  return DECISION[decision].verb;
}

/** Which decisions are possible for an applicant with this status */
export function decisionsFor(app: Application, status: SubmissionStatus): Decision[] {
  if (app.pipeline === "instant") return [];
  // After the decision: accepted ones can drop out, rejected / dropped-out ones can still be accepted
  if (status === "accepted") return ["withdraw", "reset"];
  if (status === "rejected" || status === "withdrawn") return ["accept", "reset"];
  if (app.pipeline === "screening") return status === "new" ? ["accept", "reject"] : ["reset"];
  if (status === "new") return ["invite", "reject"];
  if (status === "invited") return ["accept", "reject"];
  return ["reset"];
}

/**
 * "3 emails on their way, 1 failed (see Emails)". Counted as queued: the
 * database starts the sender too, so the emails may already be out.
 */
export function emailsOnTheWay(count: number, failed?: number): string {
  const text = `${plural(count, "email")} on ${count === 1 ? "its" : "their"} way`;
  return failed ? `${text}, ${failed} failed (see Emails)` : text;
}
