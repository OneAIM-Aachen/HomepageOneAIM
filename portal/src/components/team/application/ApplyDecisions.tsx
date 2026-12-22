// Dialog "Apply & send": applies all planned decisions together, after a look
// at the emails and at what might have been overlooked.
import { useState } from "preact/hooks";
import { isDemoId } from "../../../lib/demoMode";
import { fmtShort, nowLocal, plural, STATUS_LABEL, today } from "../../../lib/fields";
import { applyPlannedDecisions, usePeopleById, type BatchResult } from "../../../lib/store";
import type { Application, PlannedDecision, Submission, SubmissionStatus } from "../../../lib/types";
import { act, Modal } from "../../ui/Ui";
import { TemplatePreview } from "../EmailPreview";
import { DECISION, emailsOnTheWay } from "./decisions";

/** What each planned decision turns into */
const OUTCOME: Record<PlannedDecision, { status: SubmissionStatus; email: string }> = {
  invite: { status: "invited", email: "interview invitation" },
  accept: { status: "accepted", email: "acceptance email" },
  reject: { status: "rejected", email: "rejection email" },
};

function resultText(result: BatchResult, withEmails: boolean): string {
  const text = `${plural(result.applied, "decision")} applied`;
  if (!withEmails || !result.applied) return text;
  if (result.skipped) return `${text} · emails not sent yet: ${result.skipped}`;
  return `${text} · ${emailsOnTheWay(result.applied, result.failed)}`;
}

function spotsWarning(app: Application, subs: Submission[], accepting: number): string | undefined {
  if (!app.spots) return undefined;
  const free = Math.max(0, app.spots - subs.filter(x => x.status === "accepted").length);
  if (accepting <= free) return undefined;
  return `You're accepting ${accepting} people, but only ${free} of ${app.spots} spots are free.`;
}

function slotsWarning(app: Application, subs: Submission[], inviting: number): string | undefined {
  if (!inviting) return undefined;
  const now = nowLocal();
  const future = app.slots.filter(slot => slot.start > now);
  const places = future.reduce((total, slot) => total + slot.capacity, 0);
  const invited = subs.filter(x => x.status === "invited");
  const booked = invited.filter(x => future.some(slot => slot.id === x.slotId)).length;
  const waiting = invited.filter(x => !x.slotId).length;
  const free = Math.max(0, places - booked - waiting);
  if (inviting <= free) return undefined;
  const stillToBook = waiting ? ` (${waiting} already invited still have to book)` : "";
  return `${inviting} invitations, but only ${plural(free, "free interview slot")}${stillToBook}. `
    + "Add slots under “Interview slots” first, otherwise some people won't find a time.";
}

function openRoundWarning(app: Application): string | undefined {
  const { deadline } = app.dates;
  if (!app.published || !deadline || today() > deadline.slice(0, 10)) return undefined;
  return `Applications are still open until ${fmtShort(deadline)}. People who apply later aren't part of this decision.`;
}

export function ApplyDecisions({ app, subs, planned, options, blocker, onClose }: {
  app: Application; subs: Submission[]; planned: Submission[]; options: PlannedDecision[];
  /** Why invitations can't go out yet */
  blocker: string | null;
  onClose: () => void;
}) {
  const people = usePeopleById();
  const [send, setSend] = useState(true);
  const [busy, setBusy] = useState(false);
  // Preview: the email each recipient gets, one at a time
  const [shown, setShown] = useState(0);
  const real = planned.filter(x => !isDemoId(x.id));
  const sub = real[shown] ?? real[0];
  const person = sub && people.get(sub.personId);
  const demoCount = planned.length - real.length;
  const count = (d: PlannedDecision) => real.filter(x => x.plannedDecision === d).length;
  // Warnings only: the team can still go ahead
  const warnings = [
    spotsWarning(app, subs, count("accept")), slotsWarning(app, subs, count("invite")), openRoundWarning(app),
  ].filter(x => x !== undefined);

  const apply = async () => {
    setBusy(true);
    const result = await act(() => applyPlannedDecisions(planned, send), r => resultText(r, send));
    setBusy(false);
    if (result) onClose();
  };

  return (
    <Modal title="Apply decisions and send emails" onClose={onClose} wide>
      <div class="stack">
        <ul class="stack-s" style="margin:0;padding-left:18px">
          {options.filter(d => count(d) > 0).map(d => (
            <li>
              <strong>{count(d)}</strong> × {STATUS_LABEL[OUTCOME[d].status]}{send ? ` – ${OUTCOME[d].email}` : ""}
            </li>
          ))}
        </ul>
        {demoCount > 0 && (
          <p class="muted small">
            {demoCount} demo applicant{demoCount > 1 ? "s are" : " is"} left out (made up, only in this browser).
          </p>
        )}
        {blocker && <p class="small field__error">Invitations are blocked: {blocker}</p>}
        {warnings.length > 0 && (
          <div class="card small stack-s" style="background:var(--p-amber-tint);border-color:#F3D19C" role="alert">
            {warnings.map(text => <span><strong>Please check:</strong> {text}</span>)}
          </div>
        )}
        <label class="row small" style="gap:8px">
          <input type="checkbox" checked={send} onChange={e => setSend(e.currentTarget.checked)} />
          Send the emails (uses the texts under “Emails”)
        </label>
        {send && real.length > 0 && (
          <p class="muted small">Emails are sent right away; above the daily limit the rest goes out the next day.</p>
        )}
        {send && sub?.plannedDecision && person && (
          <TemplatePreview app={app} template={app.templates[DECISION[sub.plannedDecision].mail!]} person={person} sub={sub}
            to={`${person.name} <${person.email}> · ${OUTCOME[sub.plannedDecision].email}`}
            nav={{ index: shown, count: real.length, go: setShown }} />
        )}
        <div class="row" style="justify-content:flex-end">
          <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button class="btn btn--primary" disabled={busy || !real.length || !!blocker} onClick={apply}>
            {busy ? "Applying…" : `Apply ${plural(real.length, "decision")}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
