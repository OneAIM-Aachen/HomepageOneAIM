// CRM: one email to everyone matching the filters; each person gets their own copy.
import { useEffect, useState } from "preact/hooks";
import type { Account, Person } from "../../lib/types";
import { actorLabel, loadEmailSettings, personalize, sendGroupEmail, type EmailSettings } from "../../lib/store";
import { isDemoId } from "../../lib/demoMode";
import { plural } from "../../lib/fields";
import { act, confirmDialog, Field, Modal } from "../ui/Ui";
import { EmailPreview } from "./EmailPreview";

/** How many people match the filters but get no email, by reason */
export interface LeftOut {
  noEmail: number;
  unsubscribed: number;
  /** They only agreed to emails about their city, and no city is chosen in the filters */
  needsCity: number;
}

function greeting(acc: Account): string {
  const sender = acc.legacy ? `Your OneAIM ${acc.city} team` : `${acc.name.split(" ")[0]}\nOneAIM ${acc.city}`;
  return `Hi {first_name},\n\n\n\nBest,\n${sender}`;
}

export function GroupEmailModal({ people, leftOut, acc, onClose }: {
  people: (Person & { unsubscribeUrl?: string })[]; leftOut: LeftOut; acc: Account; onClose: () => void;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState(greeting(acc));
  const [settings, setSettings] = useState<EmailSettings | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadEmailSettings().then(setSettings).catch(() => undefined); }, []);

  const recipients = people.filter(p => !isDemoId(p.id));
  const count = plural(recipients.length, "person", "people");
  const sample = recipients[0] ?? people[0];
  const days = settings ? Math.ceil(recipients.length / settings.daily_limit) : 1;

  const askBeforeSending = () => {
    let message = "Everyone gets their own email (they don't see each other).";
    if (days > 1) message += ` Because of the daily limit (${settings!.daily_limit}), sending takes about ${days} days.`;
    if (settings?.test_mode) message += `\n\nTest mode is on: all emails go to ${settings.test_recipient ?? "nobody"}.`;
    return confirmDialog({ title: `Send to ${count}?`, message, confirmLabel: "Send emails" });
  };
  const send = async () => {
    if (!(await askBeforeSending())) return;
    setBusy(true);
    const sent = await act(
      () => sendGroupEmail(recipients, subject, body, actorLabel(acc), acc.city),
      r => `${r.queued} emails queued. You'll find them under Emails.`,
    );
    setBusy(false);
    if (sent) onClose();
  };

  return (
    <Modal title="Email everyone in this selection" onClose={onClose} wide>
      <div class="stack">
        <div class="stack-s">
          <p class="small">
            <strong>{plural(recipients.length, "recipient")}</strong>, everyone matching the current filters. Each person
            gets their own email.
          </p>
          <LeftOutNotes leftOut={leftOut} demoCount={people.length - recipients.length} />
          <details>
            <summary class="small" style="cursor:pointer">Show recipients</summary>
            <p class="muted small" style="margin-top:6px;max-height:120px;overflow:auto">
              {recipients.map(p => `${p.name} <${p.email}>`).join(", ") || "–"}
            </p>
          </details>
          {settings?.test_mode && (
            <div class="demo-banner" role="status">
              <span>
                <strong>Test mode is on:</strong> all emails go to {settings.test_recipient ?? "nobody"} instead of the
                recipients.
              </span>
            </div>
          )}
          {days > 1 && (
            <p class="muted small">
              Brevo sends up to {settings!.daily_limit} emails per day; the rest go out automatically over the next
              {" "}{plural(days - 1, "day")}.
            </p>
          )}
        </div>
        <Field label="Subject" required>
          <input class="input" value={subject} onInput={e => setSubject(e.currentTarget.value)} />
        </Field>
        <Field label="Message" required help="{first_name} and {full_name} are filled in for each person.">
          <textarea class="input" rows={9} value={body} onInput={e => setBody(e.currentTarget.value)} />
        </Field>
        {sample && subject.trim() && (
          <EmailPreview who={sample.name} subject={personalize(subject, sample)} body={personalize(body, sample)}
            location={acc.city} layout="newsletter"
            header={{ city: acc.city, kicker: "News", title: personalize(subject.trim(), sample) }} />
        )}
        <div class="row" style="justify-content:flex-end">
          <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button class="btn btn--primary" onClick={send}
            disabled={busy || !recipients.length || !subject.trim() || !body.trim()}>
            {busy ? "Sending…" : `Send to ${count}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function LeftOutNotes({ leftOut, demoCount }: { leftOut: LeftOut; demoCount: number }) {
  const { noEmail, needsCity, unsubscribed } = leftOut;
  return (
    <>
      {noEmail > 0 && (
        <p class="muted small">{plural(noEmail, "team member is", "team members are")} left out: no email yet.</p>
      )}
      {needsCity > 0 && (
        <p class="muted small">
          {plural(needsCity, "person is", "people are")} left out: they only signed up for updates from their city. Choose
          a location in the filters to write to them.
        </p>
      )}
      {unsubscribed > 0 && (
        <p class="muted small">
          {plural(unsubscribed, "person has unsubscribed and is", "people have unsubscribed and are")} left out.
        </p>
      )}
      {demoCount > 0 && (
        <p class="muted small">{demoCount} demo people are left out (made up, they have no real address).</p>
      )}
    </>
  );
}
