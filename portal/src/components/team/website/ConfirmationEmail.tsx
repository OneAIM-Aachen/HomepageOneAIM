// The email people get right after signing up for an event on the website; its text can be changed per event.
import { useEffect, useRef, useState } from "preact/hooks";
import { SENDER_EMAIL } from "../../../lib/fields";
import { previewEventConfirmation, type Draft } from "../../../lib/website";
import { Field } from "../../ui/Ui";
import { EmailPreview } from "../EmailPreview";

const PLACEHOLDERS = ["{first_name}", "{event}", "{when}", "{where}", "{meeting_link}", "{cancel_link}"];
const START_TEXT = `Hi {first_name},

you're signed up for "{event}".

When: {when}
Where: {where}

Join online here:
{meeting_link}

Can't make it? Please cancel here:
{cancel_link}

See you there!
Your OneAIM team`;

export function ConfirmationEmail({ event, onChange }: {
  event: Draft<"website_events">; onChange: (change: Partial<Draft<"website_events">>) => void;
}) {
  const [preview, setPreview] = useState<{ subject: string; body: string } | null>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  const isInPerson = event.format === "in_person";
  const placeholders = PLACEHOLDERS.filter(p => p !== "{meeting_link}" || !isInPerson);

  // Preview from the database (same function as the real email), shortly after typing stops
  useEffect(() => {
    const load = () => {
      previewEventConfirmation(event as unknown as Record<string, unknown>).then(setPreview).catch(() => setPreview(null));
    };
    const timer = setTimeout(load, 400);
    return () => clearTimeout(timer);
  }, [
    event.title, event.date, event.end_date, event.date_label, event.start_time, event.end_time, event.city, event.venue,
    event.text, event.format, event.meeting_url, event.confirm_subject, event.confirm_body,
  ]);

  /** Puts a placeholder where the cursor is (instead of the selected text) */
  const insert = (placeholder: string) => {
    const text = event.confirm_body ?? "";
    const start = messageField.current?.selectionStart ?? text.length;
    const end = messageField.current?.selectionEnd ?? text.length;
    onChange({ confirm_body: text.slice(0, start) + placeholder + text.slice(end) });
  };
  return (
    <section class="card stack">
      <div class="stack-s">
        <h3>Confirmation email</h3>
        <p class="muted small">
          Sent right after someone signs up on the website, with a calendar file. Leave the message empty for the standard email.
          The cancel link{isInPerson ? " is" : " and the meeting link are"} always added if your text leaves{" "}
          {isInPerson ? "it" : "them"} out.
        </p>
      </div>
      <div class="grid-2" style="align-items:start">
        <div class="stack-s">
          <Field label="Subject">
            <input class="input" maxLength={200} placeholder="You're in: {event}" value={event.confirm_subject ?? ""}
              onInput={e => onChange({ confirm_subject: e.currentTarget.value || null })} />
          </Field>
          <Field label="Message">
            <textarea ref={messageField} class="input" style="min-height:260px" maxLength={5000}
              placeholder="Standard email (see the preview)" value={event.confirm_body ?? ""}
              onInput={e => onChange({ confirm_body: e.currentTarget.value || null })} />
          </Field>
          <div class="row" style="gap:6px">
            {!event.confirm_body && (
              <button type="button" class="btn btn--ghost btn--sm" onClick={() => onChange({ confirm_body: START_TEXT })}>
                Start from the standard text
              </button>
            )}
            {placeholders.map(p => (
              <button type="button" class="chip chip--outline mono" style="cursor:pointer" onClick={() => insert(p)}>{p}</button>
            ))}
          </div>
        </div>
        <div class="stack-s">
          {preview
            ? <EmailPreview from={`OneAIM <${SENDER_EMAIL}>`} to="Alex Example" subject={preview.subject} body={preview.body} />
            : <p class="muted small">The preview appears once the event has a title and date.</p>}
        </div>
      </div>
    </section>
  );
}
