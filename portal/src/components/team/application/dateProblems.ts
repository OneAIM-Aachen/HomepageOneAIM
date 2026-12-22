// What is missing or in the wrong order in the dates of an application.
// Used by Setup (shown at the fields) and by the publish switch.
import type { Application, ProgramDate } from "../../../lib/types";

type DateProblems = Partial<Record<"decisionBy" | "interviewsFrom" | "interviewsTo" | "startsAt", string>>;

const REQUIRED = "Required.";

/** Required dates per pipeline and their order; empty object = all fine */
export function dateProblems(app: Pick<Application, "dates" | "pipeline">): DateProblems {
  const { deadline, interviewsFrom, interviewsTo, decisionBy, startsAt } = app.dates;
  const problems: DateProblems = {};
  const interviews = app.pipeline === "interview";

  if (interviews) {
    if (!interviewsFrom) problems.interviewsFrom = REQUIRED;
    else if (deadline && interviewsFrom < deadline) problems.interviewsFrom = "Interviews start before the deadline.";

    if (!interviewsTo) problems.interviewsTo = REQUIRED;
    else if (interviewsFrom && interviewsTo < interviewsFrom) problems.interviewsTo = "Ends before the interviews start.";
  }

  // Program dates may still be open (TBA), so the first one only has to be late enough
  if (app.pipeline === "instant") {
    if (deadline && startsAt && startsAt < deadline) problems.startsAt = "Before the registration deadline.";
    return problems;
  }
  const earliest = interviews ? interviewsTo : deadline;
  if (!decisionBy) problems.decisionBy = REQUIRED;
  else if (earliest && decisionBy < earliest) {
    problems.decisionBy = interviews ? "Before the end of the interviews." : "Before the deadline.";
  }
  if (decisionBy && startsAt && startsAt < decisionBy) problems.startsAt = "Before the final decision.";
  return problems;
}

/** One line of the program dates (kickoff, visits …) */
export function programDateProblems(date: ProgramDate): { title?: string; to?: string } {
  const problems: { title?: string; to?: string } = {};
  if (!date.title.trim()) problems.title = REQUIRED;
  if (date.to && !date.from) problems.to = "Enter the first day too.";
  else if (date.to && date.from && date.to < date.from) problems.to = "Before the first day.";
  return problems;
}
