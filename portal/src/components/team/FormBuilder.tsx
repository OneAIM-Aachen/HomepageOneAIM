// Form builder used by blueprints, by the form tab of an application and by
// participant feedback.
import { useState } from "preact/hooks";
import { CUSTOM_KINDS, FEEDBACK_KINDS, KINDS, LOCKED_KINDS, newField, PROFILE_KINDS } from "../../lib/fields";
import type { Field as FormField, FieldKind } from "../../lib/types";
import { IconDown, IconTrash, IconUp } from "../ui/Icons";
import { Field } from "../ui/Ui";

/** Sign in front of each question */
const SIGN: Record<FieldKind, string> = {
  firstName: "Fn", lastName: "Ln", name: "Aa", email: "@", phone: "☎", linkedin: "in", cv: "CV",
  university: "Uni", studyProgram: "Sp", semester: "#", degree: "Dg", company: "Co", researchGroup: "Rg", publications: "Pub",
  shortText: "T", longText: "¶", single: "◉", multi: "☑", dropdown: "▾", yesno: "Y/N",
  file: "⇪", url: "↗", number: "12", date: "📅",
};

export function FormBuilder({ fields, onChange, readOnly, note, feedback = false }: {
  fields: FormField[]; onChange: (fields: FormField[]) => void; readOnly?: boolean; note?: string;
  /** Feedback form: questions only, no profile fields, no data storage consent */
  feedback?: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  const update = (id: string, patch: Partial<FormField>) =>
    onChange(fields.map(f => (f.id === id ? { ...f, ...patch } : f)));
  const move = (from: number, by: -1 | 1) => {
    const next = [...fields];
    const [field] = next.splice(from, 1);
    next.splice(from + by, 0, field!);
    onChange(next);
  };
  const add = (kind: FieldKind) => {
    const field = newField(kind);
    onChange([...fields, field]);
    setOpenId(field.id);
  };

  return (
    <div class="fb">
      <div class="fb__list">
        {note && <div class="card card--tint small">{note}</div>}
        {fields.map((f, i) => {
          const locked = !feedback && LOCKED_KINDS.includes(f.kind);
          const isOpen = openId === f.id && !readOnly;
          return (
            <div class={`fb__item ${isOpen ? "is-open" : ""}`}>
              <div class="fb__item-head">
                <span class={`fb__icon ${iconClass(f, locked)}`} aria-hidden="true">{SIGN[f.kind]}</span>
                <button class="fb__toggle" type="button" aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : f.id)}>
                  <strong>{f.label}{f.required && <span style="color:var(--color-accent-pink)"> *</span>}</strong>
                  <span class="muted small">{describe(f, locked)}</span>
                </button>
                {!readOnly && (
                  <>
                    <button class="icon-btn" disabled={i === 0} aria-label="Move up" onClick={() => move(i, -1)}>
                      <IconUp />
                    </button>
                    <button class="icon-btn" disabled={i === fields.length - 1} aria-label="Move down"
                      onClick={() => move(i, 1)}><IconDown /></button>
                    <button class="icon-btn" disabled={locked} aria-label="Remove field"
                      title={locked ? "Part of every form (needed for the network statistics)" : "Remove"}
                      onClick={() => onChange(fields.filter(x => x.id !== f.id))}><IconTrash /></button>
                  </>
                )}
              </div>
              {isOpen && (
                <FieldEditor field={f} locked={locked} feedback={feedback} onChange={patch => update(f.id, patch)} />
              )}
            </div>
          );
        })}
        {feedback && fields.length === 0 && (
          <div class="empty">No questions yet. Add some with the question types.</div>
        )}
        {!feedback && <ConsentNote />}
      </div>

      {!readOnly && (
        <aside class="palette">
          {!feedback && (
            <div class="card stack-s">
              <h3>Optional profile fields</h3>
              <p class="muted small">
                Saved to the person's CRM profile. Phone number, university, study program, semester and degree level are
                always included.
              </p>
              <div class="palette__grid">
                {PROFILE_KINDS.map(kind => (
                  <button class="palette__btn" disabled={fields.some(f => f.kind === kind)} onClick={() => add(kind)}>
                    + {KINDS[kind].label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div class="card stack-s">
            <h3>Questions</h3>
            <div class="palette__grid">
              {(feedback ? FEEDBACK_KINDS : CUSTOM_KINDS).map(kind => (
                <button class="palette__btn" onClick={() => add(kind)}>+ {KINDS[kind].label}</button>
              ))}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}

function iconClass(field: FormField, locked: boolean): string {
  if (locked) return "fb__icon--lock";
  return KINDS[field.kind].profile ? "fb__icon--profile" : "";
}

/** Extra facts about kinds with a fixed set of answers */
const KIND_NOTE: Partial<Record<FieldKind, string>> = {
  university: "list, several allowed",
  studyProgram: "list, several allowed",
  semester: "fixed options",
  degree: "fixed options",
};

/** Line under the question, e.g. "Dropdown · 4 options" */
function describe(field: FormField, locked: boolean): string {
  const { label, profile } = KINDS[field.kind];
  const parts = [label];
  if (locked) parts.push("always included, mandatory");
  else if (profile) parts.push("fills the CRM profile");
  const note = KIND_NOTE[field.kind];
  if (note) parts.push(note);
  if (field.options) parts.push(`${field.options.length} options`);
  if (field.maxWords) parts.push(`max ${field.maxWords} words`);
  return parts.join(" · ");
}

function mandatoryNote(locked: boolean, feedback: boolean): string {
  if (locked) return "(core profile fields are always mandatory)";
  return feedback ? "participants must answer this" : "applicants must answer this";
}

/** Settings of the opened question */
function FieldEditor({ field, locked, feedback, onChange }: {
  field: FormField; locked: boolean; feedback: boolean; onChange: (patch: Partial<FormField>) => void;
}) {
  // The question about the university has the same wording in all forms
  const fixed = field.kind === "university";
  return (
    <div class="stack" style="gap:12px">
      <div class="grid-2">
        <Field label="Question / label" help={fixed ? "Fixed for all forms." : undefined}>
          <input class="input input--sm" value={field.label} disabled={fixed}
            onInput={e => onChange({ label: e.currentTarget.value })} />
        </Field>
        <Field label="Help text (optional)"
          help={fixed ? "Fixed: tells applicants to list every affiliation." : undefined}>
          <input class="input input--sm" value={field.help ?? ""} disabled={fixed}
            onInput={e => onChange({ help: e.currentTarget.value || undefined })} />
        </Field>
      </div>
      {field.kind === "longText" && (
        <Field label="Word limit">
          <input class="input input--sm" type="number" min={0} style="max-width:140px" value={field.maxWords ?? ""}
            onInput={e => onChange({ maxWords: Number(e.currentTarget.value) || undefined })} />
        </Field>
      )}
      {field.options && <OptionsEditor options={field.options} onChange={options => onChange({ options })} />}
      <label class="check">
        <input type="checkbox" checked={field.required} disabled={locked}
          onChange={e => onChange({ required: e.currentTarget.checked })} />
        <span><strong>Mandatory</strong> <span class="muted small">{mandatoryNote(locked, feedback)}</span></span>
      </label>
    </div>
  );
}

function OptionsEditor({ options, onChange }: { options: string[]; onChange: (options: string[]) => void }) {
  return (
    <div class="stack-s">
      <span class="field__label">Options</span>
      {options.map((option, i) => (
        <div class="option-row">
          <input class="input input--sm" value={option} aria-label={`Option ${i + 1}`}
            onInput={e => onChange(options.map((x, k) => (k === i ? e.currentTarget.value : x)))} />
          <button class="icon-btn" disabled={options.length <= 1} aria-label="Remove option"
            onClick={() => onChange(options.filter((_, k) => k !== i))}><IconTrash /></button>
        </div>
      ))}
      <button class="btn btn--ghost btn--sm" style="align-self:flex-start"
        onClick={() => onChange([...options, `Option ${options.length + 1}`])}>+ Add option</button>
    </div>
  );
}

function ConsentNote() {
  return (
    <div class="fb__item" style="border-style:dashed;background:#FAFBFE">
      <div class="fb__item-head">
        <span class="fb__icon fb__icon--lock" aria-hidden="true">✓</span>
        <div style="flex:1">
          <strong>Data storage consent</strong>
          <div class="muted small">
            Always at the end of every form, mandatory: "I agree that OneAIM stores my data … and keeps it in OneAIM's
            internal talent network, which the OneAIM teams in all cities can access … If I'm accepted, I get a profile in
            the OneAIM network …"
          </div>
        </div>
      </div>
    </div>
  );
}
