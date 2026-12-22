// Dialog "Set up new feedback": pick and adjust a form, choose when it goes
// out, and check the email.
import { useState } from "preact/hooks";
import { nowLocal, plural } from "../../../lib/fields";
import { same } from "../../../lib/same";
import { createFeedback, renderTemplate, sendFeedbackNow, useStore } from "../../../lib/store";
import type { Application, EmailTemplate, Field as FormField } from "../../../lib/types";
import { FormRenderer } from "../../apply/FormRenderer";
import { DateInput } from "../../ui/DateInput";
import { act, confirmDialog, Field, Modal, toast } from "../../ui/Ui";
import { FormBuilder } from "../FormBuilder";
import { PlaceholderChips } from "./PlaceholderChips";

type When = "scheduled" | "now" | "later";

/** Always offered next to the forms from Blueprints */
export const EMPTY_FORM = { id: "", name: "Empty form", description: "", fields: [] as FormField[] };

/** The form as participants see it */
export function FeedbackPreview({ intro, fields, onClose }: { intro: string; fields: FormField[]; onClose: () => void }) {
  return (
    <Modal title="Feedback form preview" onClose={onClose} wide>
      {intro && <p style="white-space:pre-line">{intro}</p>}
      <FormRenderer fields={fields} preview consent={false} submitLabel="Send feedback" />
    </Modal>
  );
}

export function NewFeedback({ app, participants, onClose, onCreated }: {
  app: Application; participants: number; onClose: () => void;
  /** With the id if the new feedback should open */
  onCreated: (openId: string | null) => void;
}) {
  const blueprints = useStore(s => s.blueprints.filter(b => b.kind === "feedback"));
  const first = useStore(s => !s.feedbacks.some(f => f.applicationId === app.id));
  const [name, setName] = useState(first ? "Feedback after the program" : "");
  const [when, setWhen] = useState<When>("scheduled");
  const [sendAt, setSendAt] = useState(app.dates.startsAt ? `${app.dates.startsAt}T18:00` : "");
  const [email, setEmail] = useState<EmailTemplate>(app.templates.feedback);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);

  const forms = [EMPTY_FORM, ...blueprints];
  const [formId, setFormId] = useState(blueprints[0]?.id ?? EMPTY_FORM.id);
  const chosen = forms.find(f => f.id === formId);
  // The copy of the chosen form, edited right here before it's set up
  const [intro, setIntro] = useState(chosen?.description ?? "");
  const [fields, setFields] = useState(structuredClone(chosen?.fields ?? []));
  const edited = !!chosen && (intro !== chosen.description || !same(fields, chosen.fields));

  const copyForm = (form: typeof EMPTY_FORM) => {
    setIntro(form.description);
    setFields(structuredClone(form.fields));
  };
  const choose = async (form: typeof EMPTY_FORM) => {
    if (form.id === formId) return;
    const ok = !edited || await confirmDialog({
      title: "Use another form?", confirmLabel: "Use other form",
      message: `Your changes to “${chosen.name}” are discarded.`,
    });
    if (!ok) return;
    setFormId(form.id);
    copyForm(form);
  };

  const past = when === "scheduled" && !!sendAt && sendAt <= nowLocal();
  const missingLink = !email.body.includes("{feedback_link}");
  const missing = [
    !name.trim() && "name",
    !chosen && "form",
    chosen && !fields.length && "at least one question",
    fields.some(f => !f.label.trim()) && "a text for every question",
    !email.subject.trim() && "email subject",
    missingLink && "{feedback_link} in the email",
    when === "scheduled" && !sendAt && "date and time to send (or “Send now”)",
    past && "a date in the future",
    when === "now" && participants === 0 && "accepted participants",
  ].filter(Boolean);

  const create = async () => {
    if (!chosen) return;
    setBusy(true);
    const id = await act(() => createFeedback({
      applicationId: app.id, name, blueprintName: chosen.name, intro, fields, ...email,
      sendAt: when === "scheduled" ? sendAt : undefined,
    }), when === "now" ? undefined : "Feedback set up");
    if (!id) {
      setBusy(false);
      return;
    }
    if (when !== "now") {
      onCreated(id);
      return;
    }
    const sent = await act(() => sendFeedbackNow(id));
    if (sent !== undefined) toast(`Feedback link sent to ${plural(sent, "participant")}`);
    onCreated(null);
  };

  return (
    <Modal title="Set up new feedback" onClose={onClose} wide>
      <Field label="Name" required help="For you and the participants, e.g. “Feedback after week 1” or “Final feedback”.">
        <input class="input" value={name} onInput={e => setName(e.currentTarget.value)} autoFocus />
      </Field>

      <div class="stack-s">
        <span class="field__label">Form<span class="req">*</span></span>
        <span class="field__help">
          Pick a feedback form from Blueprints and adjust it below. Changes only affect this feedback, not the blueprint.
        </span>
        <div class="grid-2">
          {forms.map(form => (
            <button type="button" class={`slot ${formId === form.id ? "is-active" : ""}`} onClick={() => choose(form)}>
              <strong>{form.name}</strong>
              <span class="muted small">
                {form === EMPTY_FORM
                  ? "Start without questions and add your own"
                  : `${form.fields.length} questions · ${form.description || "No intro text"}`}
              </span>
            </button>
          ))}
        </div>
      </div>
      {chosen && (
        <div class="stack-s feedback-setup__form">
          <div class="row">
            <span class="field__label" style="flex:1">
              Questions{edited && <span class="muted small" style="font-weight:400"> · changed</span>}
            </span>
            <button type="button" class="btn btn--secondary btn--sm" onClick={() => setPreview(true)}>Preview</button>
            {edited && (
              <button type="button" class="btn btn--ghost btn--sm" onClick={() => copyForm(chosen)}>
                {chosen === EMPTY_FORM ? "Clear" : `Reset to “${chosen.name}”`}
              </button>
            )}
          </div>
          <Field label="Intro text" help="Shown above the questions.">
            <textarea class="input" style="min-height:60px" value={intro} onInput={e => setIntro(e.currentTarget.value)} />
          </Field>
          <FormBuilder fields={fields} onChange={setFields} feedback />
        </div>
      )}

      <WhenToSend when={when} onWhen={setWhen} sendAt={sendAt} onSendAt={setSendAt} past={past}
        participants={participants} />
      <EmailToParticipants app={app} email={email} onChange={setEmail} open={when === "now"} missingLink={missingLink} />

      <p class="muted small">Only the accepted participants of this application get the link.</p>
      <div class="row" style="justify-content:flex-end;flex-wrap:wrap">
        {missing.length > 0 && <span class="muted small" role="status">Still needed: {missing.join(", ")}</span>}
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={missing.length > 0 || busy} onClick={create}>
          {when === "now" ? `Set up & send to ${participants}` : "Set up feedback"}
        </button>
      </div>
      {preview && <FeedbackPreview intro={intro} fields={fields} onClose={() => setPreview(false)} />}
    </Modal>
  );
}

function WhenToSend({ when, onWhen, sendAt, onSendAt, past, participants }: {
  when: When; onWhen: (when: When) => void; sendAt: string; onSendAt: (value: string) => void;
  past: boolean; participants: number;
}) {
  return (
    <div class="stack-s">
      <span class="field__label">When to send</span>
      <label class="check">
        <input type="radio" name="when" checked={when === "scheduled"} onChange={() => onWhen("scheduled")} />
        <span><strong>At a date and time</strong></span>
      </label>
      {when === "scheduled" && (
        <div style="padding-left:28px" class="stack-s">
          <div style="max-width:290px">
            <DateInput kind="datetime" label="Send on" value={sendAt} onChange={onSendAt} />
          </div>
          <span class="field__help">
            German time. Goes out within 5 minutes after this time, to everyone accepted by then.
          </span>
          {past && <span class="field__error">This time is in the past.</span>}
        </div>
      )}
      <label class="check">
        <input type="radio" name="when" checked={when === "now"} onChange={() => onWhen("now")} />
        <span>
          <strong>Send now</strong>{" "}
          <span class="muted small">
            to the {plural(participants, "accepted participant")}, with the questions above
          </span>
        </span>
      </label>
      <label class="check">
        <input type="radio" name="when" checked={when === "later"} onChange={() => onWhen("later")} />
        <span><strong>Not yet</strong> <span class="muted small">set a time or send it later</span></span>
      </label>
    </div>
  );
}

/** The application's standard text, editable for this feedback; "Send now" uses it as it is here */
function EmailToParticipants({ app, email, onChange, open, missingLink }: {
  app: Application; email: EmailTemplate; onChange: (email: EmailTemplate) => void; open: boolean; missingLink: boolean;
}) {
  const example = { name: "Alex Example" };
  return (
    <details class="stack-s feedback-setup__email" open={open}>
      <summary class="field__label" style="cursor:pointer">
        Email to the participants{" "}
        <span class="muted small" style="font-weight:400">
          · {same(email, app.templates.feedback) ? "standard text" : "changed"}
        </span>
      </summary>
      <div class="stack-s" style="margin-top:8px">
        <input class="input" value={email.subject} aria-label="Email subject" placeholder="Subject"
          onInput={e => onChange({ ...email, subject: e.currentTarget.value })} />
        <textarea class="input" style="min-height:150px" value={email.body} aria-label="Email message"
          onInput={e => onChange({ ...email, body: e.currentTarget.value })} />
        {missingLink && (
          <span class="field__error">
            The message needs {"{feedback_link}"}, otherwise participants can't open the form.
          </span>
        )}
        <PlaceholderChips template="feedback" onInsert={p => onChange({ ...email, body: email.body + p })} />
        <span class="field__help">
          Each participant gets a personal link for {"{feedback_link}"}. Preview with an example name:
        </span>
        <div class="mail">
          <div class="mail__head">
            <span><span class="muted">Subject:</span> <strong>{renderTemplate(email.subject, app, example)}</strong></span>
          </div>
          <div class="mail__body">{renderTemplate(email.body, app, example)}</div>
        </div>
      </div>
    </details>
  );
}
