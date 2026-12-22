// Participant feedback of an application: a list of feedbacks, each with a
// name, a send time, its own form (copy of a feedback blueprint), its email
// and the answers. The database sends the link at the set time (pg_cron,
// every 5 minutes) to every accepted participant who hasn't got it yet;
// "Send now" does the same right away.
import { useState } from "preact/hooks";
import { isDemoId } from "../../../lib/demoMode";
import { fmtShort, fmtSlot, nowLocal, plural, SENDER_EMAIL, senderName } from "../../../lib/fields";
import { same } from "../../../lib/same";
import { deleteFeedback, renderTemplate, saveFeedback, sendFeedbackNow, useStore } from "../../../lib/store";
import type { Application, FeedbackForm, Submission } from "../../../lib/types";
import { DateInput, useUnfinished } from "../../ui/DateInput";
import { IconPlus } from "../../ui/Icons";
import { act, actOk, confirmDialog, Field, SaveBar, toast } from "../../ui/Ui";
import { FormBuilder } from "../FormBuilder";
import { FeedbackAnswers } from "./FeedbackAnswers";
import { isParticipant, useReach } from "./feedbackReach";
import { EMPTY_FORM, FeedbackPreview, NewFeedback } from "./NewFeedback";
import { PlaceholderChips } from "./PlaceholderChips";

export function FeedbackTab({ app, subs }: { app: Application; subs: Submission[] }) {
  const feedbacks = useStore(s => s.feedbacks.filter(f => f.applicationId === app.id));
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const demo = isDemoId(app.id);
  const participants = subs.filter(isParticipant).length;
  const opened = feedbacks.find(f => f.id === openId);

  if (opened) return <Detail app={app} fb={opened} subs={subs} demo={demo} onBack={() => setOpenId(null)} />;

  return (
    <div class="stack">
      <div class="row" style="align-items:flex-start">
        <p class="muted small" style="flex:1;margin:0">
          Feedback is only sent to the <strong>accepted participants</strong> of this application ({participants} right now).
          Each one gets a personal link by email and can answer once.
        </p>
        <button class="btn btn--primary" disabled={demo} onClick={() => setCreating(true)}>
          <IconPlus width={18} />Set up new feedback
        </button>
      </div>

      {feedbacks.length === 0 ? (
        <div class="empty">No feedback set up yet. Use “Set up new feedback” to pick a form and a time.</div>
      ) : (
        <div class="card card--flush">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Feedback</th><th>Form</th><th>Sending</th><th>Answers</th><th></th></tr></thead>
              <tbody>
                {feedbacks.map(fb => <Row fb={fb} subs={subs} demo={demo} onOpen={() => setOpenId(fb.id)} />)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {creating && (
        <NewFeedback app={app} participants={participants} onClose={() => setCreating(false)}
          onCreated={id => { setCreating(false); if (id) setOpenId(id); }} />
      )}
    </div>
  );
}

function Row({ fb, subs, demo, onOpen }: { fb: FeedbackForm; subs: Submission[]; demo: boolean; onOpen: () => void }) {
  const reach = useReach(fb, subs);
  const waiting = reach.waiting.length;
  return (
    <tr class="is-clickable" onClick={onOpen}>
      <td>
        <strong style="color:var(--color-text-heading)">{fb.name}</strong><br />
        <span class="muted small">created {fmtShort(fb.createdAt)}</span>
      </td>
      <td>{fb.blueprintName || "–"}<br /><span class="muted small">{plural(fb.fields.length, "question")}</span></td>
      <td>
        <SendState fb={fb} />
        {!!fb.sentAt && waiting > 0 && <div class="muted small">{waiting} not sent yet</div>}
      </td>
      <td>{reach.answered.size} / {reach.participants.length}</td>
      <td style="text-align:right;white-space:nowrap">
        <button class="btn btn--secondary btn--sm" disabled={demo || !waiting || !fb.fields.length}
          title={waiting ? "" : "All accepted participants have the link"}
          onClick={e => { e.stopPropagation(); confirmSendNow(fb, waiting); }}>Send now</button>
        <button class="btn btn--ghost btn--sm" onClick={e => { e.stopPropagation(); onOpen(); }}>Open</button>
      </td>
    </tr>
  );
}

function SendState({ fb }: { fb: FeedbackForm }) {
  if (fb.sentAt) return <span class="chip chip--green">Sent {fmtShort(fb.sentAt)}</span>;
  if (fb.sendAt) return <span class="chip chip--blue">Scheduled {fmtSlot(fb.sendAt)}</span>;
  return <span class="chip chip--gray">Not scheduled</span>;
}

async function confirmSendNow(fb: FeedbackForm, count: number) {
  const ok = await confirmDialog({
    title: `Send “${fb.name}” now?`, confirmLabel: `Send to ${count}`,
    message: `${plural(count, "accepted participant")} get the email with their personal link right away.`,
  });
  if (!ok) return;
  const sent = await act(() => sendFeedbackNow(fb.id));
  if (sent !== undefined) toast(sent ? `Feedback link sent to ${sent}` : "Everyone has the link already");
}

// ── One feedback ─────────────────────────────────────────────────────────

type View = "settings" | "form" | "email" | "answers";

function Detail({ app, fb, subs, demo, onBack }: {
  app: Application; fb: FeedbackForm; subs: Submission[]; demo: boolean; onBack: () => void;
}) {
  const [view, setView] = useState<View>("settings");
  const answerCount = useStore(s => s.feedbackResponses.filter(r => r.feedbackId === fb.id).length);
  const views: { key: View; label: string }[] = [
    { key: "settings", label: "Name & sending" },
    { key: "form", label: `Form (${fb.fields.length})` },
    { key: "email", label: "Email" },
    { key: "answers", label: `Answers (${answerCount})` },
  ];
  return (
    <div class="stack">
      <div class="row">
        <button class="link-btn small" onClick={onBack}>← All feedback</button>
      </div>
      <div class="row">
        <h2 style="margin:0">{fb.name}</h2>
        <SendState fb={fb} />
      </div>
      <div class="row">
        {views.map(({ key, label }) => (
          <button class={`chip-btn ${view === key ? "is-active" : ""}`} onClick={() => setView(key)}>{label}</button>
        ))}
      </div>
      {view === "settings" && <Settings fb={fb} subs={subs} demo={demo} onDeleted={onBack} />}
      {view === "form" && <FormEditor fb={fb} answered={answerCount} demo={demo} />}
      {view === "email" && <EmailEditor app={app} fb={fb} demo={demo} />}
      {view === "answers" && <FeedbackAnswers fb={fb} subs={subs} />}
    </div>
  );
}

/** What deleting removes besides the feedback itself */
function deleteMessage(fb: FeedbackForm, answerCount: number): string {
  const question = `Delete “${fb.name}”?`;
  if (answerCount) return `${question} The ${plural(answerCount, "answer")} are deleted too.`;
  return fb.sendAt && !fb.sentAt ? `${question} The scheduled sending is cancelled.` : question;
}

function linkText(participants: number, waiting: number): string {
  if (waiting) return `${waiting} participant${waiting === 1 ? " hasn't" : "s haven't"} got the link yet.`;
  return participants ? "All participants have the link." : "No accepted participants yet.";
}

function Settings({ fb, subs, demo, onDeleted }: {
  fb: FeedbackForm; subs: Submission[]; demo: boolean; onDeleted: () => void;
}) {
  const reach = useReach(fb, subs);
  const waiting = reach.waiting.length;
  const [name, setName] = useState(fb.name);
  const [sendAt, setSendAt] = useState(fb.sendAt ?? "");
  const unfinished = useUnfinished();
  const changed = name.trim() !== fb.name || sendAt !== (fb.sendAt ?? "");
  const past = !!sendAt && sendAt !== fb.sendAt && sendAt <= nowLocal();

  // Once it was sent, the send time stays as it is
  const save = () =>
    act(() => saveFeedback({ ...fb, name, sendAt: fb.sentAt ? fb.sendAt : sendAt || undefined }), "Saved");
  const remove = async () => {
    const ok = await confirmDialog({
      title: "Delete feedback?", danger: true, confirmLabel: "Delete", message: deleteMessage(fb, reach.answered.size),
    });
    if (ok && await actOk(() => deleteFeedback(fb.id), "Feedback deleted")) onDeleted();
  };

  return (
    <div class="grid-2" style="align-items:start">
      <section class="card stack">
        <Field label="Name" required>
          <input class="input" value={name} disabled={demo} onInput={e => setName(e.currentTarget.value)} />
        </Field>
        {fb.sentAt ? (
          <p class="muted small">
            Sent on {fmtSlot(fb.sentAt)}. Participants accepted later can get it with “Send now”.
          </p>
        ) : (
          <Field label="Send on"
            help={"German time. Goes out within 5 minutes after this time, to everyone accepted by then. "
              + "Leave empty to send by hand."}>
            <DateInput kind="datetime" value={sendAt} disabled={demo} onChange={setSendAt}
              onUnfinished={unfinished.report} />
          </Field>
        )}
        {past && <p class="field__error">This time is in the past. Pick a later time, or use “Send now”.</p>}
        <div class="row">
          <button class="btn btn--ghost btn--sm" disabled={demo} onClick={remove}>Delete feedback</button>
          <span class="spacer" />
          <button class="btn btn--primary btn--sm" onClick={save}
            disabled={demo || !changed || !name.trim() || past || unfinished.any}>Save</button>
        </div>
      </section>

      <section class="card stack">
        <div class="card__head"><h2>Accepted participants</h2></div>
        <div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">
          <Count value={reach.participants.length} label="Participants" />
          <Count value={reach.gotLink.size} label="Got the link" />
          <Count value={reach.answered.size} label="Answered" />
        </div>
        <p class="muted small">
          Only accepted participants get this feedback. Rejected or withdrawn applicants never do.
        </p>
        <div class="row">
          <span class="muted small" style="flex:1">{linkText(reach.participants.length, waiting)}</span>
          <button class="btn btn--secondary btn--sm" disabled={demo || !waiting || !fb.fields.length}
            onClick={() => confirmSendNow(fb, waiting)}>Send now</button>
        </div>
      </section>
    </div>
  );
}

/** Number inside a card (the tiles with their own card are Stat in Ui.tsx) */
const Count = ({ value, label }: { value: number; label: string }) =>
  <div class="stat"><span class="stat__num">{value}</span><span class="stat__label">{label}</span></div>;

function formNote(fb: FeedbackForm, answered: number): string {
  if (answered) {
    return `${answered} participant${answered === 1 ? " has" : "s have"} already answered. You can still fix typos or add `
      + "optional questions, but avoid removing questions: their answers are hidden then.";
  }
  if (fb.blueprintName === EMPTY_FORM.name) return "Started from an empty form.";
  return `Copied from the feedback form “${fb.blueprintName}”. Changes here only affect this feedback.`;
}

function FormEditor({ fb, answered, demo }: { fb: FeedbackForm; answered: number; demo: boolean }) {
  const [intro, setIntro] = useState(fb.intro);
  const [fields, setFields] = useState(structuredClone(fb.fields));
  const [preview, setPreview] = useState(false);
  const dirty = intro !== fb.intro || !same(fields, fb.fields);
  const discard = () => {
    setIntro(fb.intro);
    setFields(structuredClone(fb.fields));
  };

  return (
    <div class="stack">
      <div class="card stack-s">
        <Field label="Intro text" help="Shown above the questions.">
          <textarea class="input" style="min-height:70px" value={intro} disabled={demo}
            onInput={e => setIntro(e.currentTarget.value)} />
        </Field>
      </div>
      <FormBuilder fields={fields} onChange={setFields} readOnly={demo} feedback note={formNote(fb, answered)} />
      <div class="row">
        <button class="btn btn--secondary btn--sm" onClick={() => setPreview(true)}>Preview form</button>
      </div>
      <SaveBar dirty={dirty && !demo} label="Unsaved form changes" saveLabel="Save form" disabled={!fields.length}
        onSave={() => actOk(() => saveFeedback({ ...fb, intro, fields }), "Form saved")} onDiscard={discard} />
      {preview && <FeedbackPreview intro={intro} fields={fields} onClose={() => setPreview(false)} />}
    </div>
  );
}

function EmailEditor({ app, fb, demo }: { app: Application; fb: FeedbackForm; demo: boolean }) {
  const [email, setEmail] = useState({ subject: fb.subject, body: fb.body });
  const dirty = email.subject !== fb.subject || email.body !== fb.body;
  const example = { name: "Alex Example" };
  const missingLink = !email.body.includes("{feedback_link}");
  return (
    <div class="stack">
      <div class="grid-2" style="align-items:start">
        <div class="card stack">
          <Field label="Subject">
            <input class="input" value={email.subject} disabled={demo}
              onInput={e => setEmail({ ...email, subject: e.currentTarget.value })} />
          </Field>
          <Field label="Message"
            error={missingLink ? "The message needs {feedback_link}, otherwise participants can't open the form." : undefined}>
            <textarea class="input" style="min-height:240px" value={email.body} disabled={demo}
              onInput={e => setEmail({ ...email, body: e.currentTarget.value })} />
          </Field>
          <div class="stack-s">
            <span class="field__help">Placeholders, click to insert:</span>
            <PlaceholderChips template="feedback" disabled={demo}
              onInsert={p => setEmail({ ...email, body: email.body + p })} />
          </div>
        </div>
        <div class="stack-s">
          <span class="overline">Preview</span>
          <div class="mail">
            <div class="mail__head">
              <span><span class="muted">From:</span> {senderName(app)} &lt;{SENDER_EMAIL}&gt;</span>
              <span><span class="muted">To:</span> {example.name} &lt;alex@example.com&gt;</span>
              <span><span class="muted">Subject:</span> <strong>{renderTemplate(email.subject, app, example)}</strong></span>
            </div>
            <div class="mail__body">{renderTemplate(email.body, app, example)}</div>
          </div>
          <p class="muted small">Sent to every accepted participant, each with a personal link, so they can answer only once.</p>
        </div>
      </div>
      <SaveBar dirty={dirty && !demo} label="Unsaved email changes" saveLabel="Save email"
        disabled={missingLink || !email.subject.trim()}
        onSave={() => actOk(() => saveFeedback({ ...fb, ...email }), "Email saved")}
        onDiscard={() => setEmail({ subject: fb.subject, body: fb.body })} />
    </div>
  );
}
