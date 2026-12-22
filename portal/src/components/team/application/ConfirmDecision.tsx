// Dialog before a decision is applied to one or several applicants, with a
// preview of the email each of them gets.
import { useState } from "preact/hooks";
import { plural, TEMPLATE_LABEL } from "../../../lib/fields";
import { decide, inviteBlocker, usePeopleById, type DecideResult, type Decision } from "../../../lib/store";
import type { Application, Submission } from "../../../lib/types";
import { act, Modal } from "../../ui/Ui";
import { TemplatePreview } from "../EmailPreview";
import { DECISION, emailsOnTheWay } from "./decisions";

function dialogTitle(decision: Decision, count: number, firstPerson: string): string {
  if (decision === "withdraw") {
    const who = count === 1 ? firstPerson : `${count} participants`;
    return `Mark ${who} as “could not attend”?`;
  }
  return `${DECISION[decision].verb} ${count === 1 ? firstPerson : `${count} applicants`}?`;
}

function resultText(result: DecideResult, verb: string, withEmail: boolean): string {
  const text = `${verb}: ${plural(result.changed, "applicant")}`;
  if (!withEmail || result.changed === 0) return text;
  if (result.skipped) return `${text}. Emails not sent yet: ${result.skipped} (Settings → Emails)`;
  return `${text}, ${emailsOnTheWay(result.changed, result.failed)}`;
}

function confirmButtonColor(decision: Decision): string {
  if (decision === "reject") return "btn--danger";
  if (decision === "accept") return "btn--success";
  return "btn--primary";
}

export function ConfirmDecision({ app, subs, decision, onClose, onDone }: {
  app: Application; subs: Submission[]; decision: Decision; onClose: () => void; onDone: () => void;
}) {
  const people = usePeopleById();
  const [send, setSend] = useState(true);
  const [busy, setBusy] = useState(false);
  // Email preview: one recipient at a time
  const [shown, setShown] = useState(0);
  const { verb, mail } = DECISION[decision];
  const template = mail && app.templates[mail];
  const blocker = decision === "invite" ? inviteBlocker(app) : null;
  const first = people.get(subs[0]!.personId)!;
  const sub = subs[shown] ?? subs[0]!;
  const person = people.get(sub.personId) ?? first;

  const run = async () => {
    setBusy(true);
    const result = await act(() => decide(subs.map(x => x.id), decision, send), r => resultText(r, verb, send && !!mail));
    if (result) onDone();
    else setBusy(false);
  };

  return (
    <Modal title={dialogTitle(decision, subs.length, first.name)} onClose={onClose} wide>
      {decision === "withdraw" && (
        <p class="small">
          For accepted participants who dropped out. Their spot becomes free again (e.g. for someone you move up from the
          rejected), and they no longer count as participants. You can accept them again later.
        </p>
      )}
      {blocker && (
        <div class="card small" style="background:var(--p-amber-tint);border-color:#F3D19C">
          <strong>Can't invite yet.</strong> {blocker}
        </div>
      )}
      {template && (
        <>
          <label class="check">
            <input type="checkbox" checked={send} onChange={e => setSend(e.currentTarget.checked)} />
            <span>
              <strong>Send the “{TEMPLATE_LABEL[mail]}” email</strong> {subs.length > 1 ? `to all ${subs.length}` : ""}
              <span class="muted small"> · edit the text under the Emails tab</span>
            </span>
          </label>
          {send && (
            <TemplatePreview app={app} template={template} person={person} sub={sub}
              to={`${person.name} <${person.email}>`} nav={{ index: shown, count: subs.length, go: setShown }} />
          )}
        </>
      )}
      {!template && <p class="muted">No email is sent for this step.</p>}
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class={`btn ${confirmButtonColor(decision)}`} disabled={busy || !!blocker} onClick={run}>
          {verb}{send && template ? " & send" : ""}
        </button>
      </div>
    </Modal>
  );
}
