// Where the process stands: the steps of the pipeline and one sentence about
// the current one, worked out from the dates and the applicants' statuses.
import { fmtDate, nowLocal, today } from "../../../lib/fields";
import type { Application, Pipeline, Submission, SubmissionStatus } from "../../../lib/types";

type StepKey = "open" | "screening" | "interviews" | "final" | "finished";
interface Progress { step: StepKey | "upcoming"; text: string }

const STEPS: Record<Pipeline, { key: StepKey; label: string }[]> = {
  instant: [
    { key: "open", label: "Registration open" },
    { key: "finished", label: "Closed" },
  ],
  screening: [
    { key: "open", label: "Applications open" },
    { key: "screening", label: "Screening" },
    { key: "finished", label: "Finished" },
  ],
  interview: [
    { key: "open", label: "Applications open" },
    { key: "screening", label: "Screening" },
    { key: "interviews", label: "Interviews" },
    { key: "final", label: "Final decisions" },
    { key: "finished", label: "Finished" },
  ],
};

function progressOf(app: Application, subs: Submission[]): Progress {
  const { opensAt, deadline } = app.dates;
  const day = today();
  const count = (status: SubmissionStatus) => subs.filter(x => x.status === status).length;
  if (!app.published && !subs.length) {
    const text = "Only the team sees it. Publish it under “Setup & dates” once dates, form and emails are ready.";
    return { step: "upcoming", text };
  }
  if (day < opensAt) return { step: "upcoming", text: `Opens on ${fmtDate(opensAt)}.` };
  if (day <= deadline) return { step: "open", text: `Until ${fmtDate(deadline)}, 23:59 · ${subs.length} so far.` };
  if (app.pipeline === "instant") {
    return { step: "finished", text: `Since ${fmtDate(deadline)} · ${count("confirmed")} registered.` };
  }
  if (count("new")) return { step: "screening", text: screeningText(app, count("new"), subs.length) };
  if (app.pipeline === "interview" && count("invited")) return interviewProgress(app, subs, day);

  const withdrawn = count("withdrawn");
  const text = `${count("accepted")} accepted, ${count("rejected")} rejected`;
  return { step: "finished", text: withdrawn ? `${text}, ${withdrawn} could not attend.` : `${text}.` };
}

function screeningText(app: Application, open: number, all: number): string {
  const { interviewsFrom, decisionBy } = app.dates;
  const text = `${open} of ${all} applicants still to screen`;
  if (app.pipeline === "interview") {
    return interviewsFrom ? `${text} · interviews start ${fmtDate(interviewsFrom)}.` : `${text}.`;
  }
  return decisionBy ? `${text} · decisions due ${fmtDate(decisionBy)}.` : `${text}.`;
}

/** Everyone is screened: interviews still to come, or waiting for the final decisions */
function interviewProgress(app: Application, subs: Submission[], day: string): Progress {
  const { interviewsTo, decisionBy } = app.dates;
  const now = nowLocal();
  const invited = subs.filter(x => x.status === "invited");
  const ahead = invited.filter(x => app.slots.some(slot => slot.id === x.slotId && slot.start >= now)).length;
  const notBooked = invited.filter(x => !x.slotId).length;
  const interviewsLeft = ahead > 0 || notBooked > 0 || (!!interviewsTo && day <= interviewsTo);
  if (!interviewsLeft) {
    const text = `Interviews done · ${invited.length} waiting for the final decision`;
    return { step: "final", text: decisionBy ? `${text} · due ${fmtDate(decisionBy)}.` : `${text}.` };
  }
  const parts = [`${invited.length} invited`, `${ahead} interviews ahead`];
  if (notBooked) parts.push(`${notBooked} not booked yet`);
  if (interviewsTo) parts.push(`until ${fmtDate(interviewsTo)}`);
  return { step: "interviews", text: `${parts.join(" · ")}.` };
}

export function ProcessBar({ app, subs }: { app: Application; subs: Submission[] }) {
  const steps = STEPS[app.pipeline];
  const { step, text } = progressOf(app, subs);
  const current = steps.findIndex(s => s.key === step);   // -1 before it opens
  const notOpenYet = app.published ? "Not open yet" : "Draft";
  return (
    <div class="process" aria-label="Process status">
      <ol class="process__steps">
        {steps.map(({ label }, i) => <Step number={i + 1} label={label} done={i < current} current={i === current} />)}
      </ol>
      <span class="small"><strong>{step === "upcoming" ? notOpenYet : steps[current]?.label}:</strong> {text}</span>
    </div>
  );
}

function Step({ number, label, done, current }: { number: number; label: string; done: boolean; current: boolean }) {
  let state = "";
  if (done) state = "is-done";
  else if (current) state = "is-current";
  return (
    <li class={`process__step ${state}`} aria-current={current ? "step" : undefined}>
      <span class="process__dot">{done ? "✓" : number}</span>{label}
    </li>
  );
}
