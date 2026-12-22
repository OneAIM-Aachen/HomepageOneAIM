import { isTba } from "../../../lib/fields";
import type { ProgramDate } from "../../../lib/types";
import { DateInput } from "../../ui/DateInput";
import { IconTrash } from "../../ui/Icons";
import { Field } from "../../ui/Ui";
import { programDateProblems } from "./dateProblems";

const MAX_DATES = 30;

/** Kickoff, visits, makeathon …: the form and the timeline on the city page show this list */
export function ProgramDates({ dates, error, onChange, onUnfinished }: {
  dates: ProgramDate[]; error?: string;
  onChange: (dates: ProgramDate[]) => void; onUnfinished: (unfinished: boolean) => void;
}) {
  const change = (i: number, patch: Partial<ProgramDate>) =>
    onChange(dates.map((date, k) => (k === i ? { ...date, ...patch } : date)));
  const moveUp = (i: number) => {
    const next = [...dates];
    const [date] = next.splice(i, 1);
    next.splice(i - 1, 0, date!);
    onChange(next);
  };
  return (
    <section class="card stack">
      <div class="stack-s">
        <h3>Program dates</h3>
        <p class="muted small">
          So people know when to be there before they apply: shown at the top of the form and in the timeline on the city
          page. Not fixed yet? Write a rough date like “mid-April”, or leave it empty: it shows as “TBA”.
        </p>
        {error && <p class="small" style="color:var(--p-red)" role="alert">First program date: {error}</p>}
      </div>
      {dates.map((date, i) => (
        <ProgramDateRow key={i} date={date} first={i === 0} onChange={patch => change(i, patch)}
          onUp={() => moveUp(i)} onRemove={() => onChange(dates.filter((_, k) => k !== i))} onUnfinished={onUnfinished} />
      ))}
      <button type="button" class="btn btn--secondary btn--sm" style="align-self:flex-start"
        disabled={dates.length >= MAX_DATES} onClick={() => onChange([...dates, { title: "" }])}>+ Add date</button>
    </section>
  );
}

function ProgramDateRow({ date, first, onChange, onUp, onRemove, onUnfinished }: {
  date: ProgramDate; first: boolean; onChange: (patch: Partial<ProgramDate>) => void;
  onUp: () => void; onRemove: () => void; onUnfinished: (unfinished: boolean) => void;
}) {
  const problems = programDateProblems(date);
  return (
    <div class="program-date">
      <div class="program-date__fields">
        <Field label="What" required error={problems.title}>
          <input class="input" maxLength={80} value={date.title} onInput={e => onChange({ title: e.currentTarget.value })} />
        </Field>
        <Field label="First day">
          <DateInput value={date.from} onChange={v => onChange({ from: v || undefined })} onUnfinished={onUnfinished} />
        </Field>
        <Field label="Last day" error={problems.to}>
          <DateInput min={date.from} value={date.to} onChange={v => onChange({ to: v || undefined })}
            onUnfinished={onUnfinished} />
        </Field>
        <Field label="Time or rough date">
          <input class="input" maxLength={60} placeholder={isTba(date) ? "TBA" : "e.g. Tuesdays, 17:00"}
            value={date.when ?? ""} onInput={e => onChange({ when: e.currentTarget.value || undefined })} />
        </Field>
      </div>
      <div class="row" style="flex-wrap:nowrap">
        <input class="input" aria-label="Description" maxLength={300} value={date.text ?? ""}
          placeholder="One sentence: what happens, where (optional)"
          onInput={e => onChange({ text: e.currentTarget.value || undefined })} />
        <button type="button" class="btn btn--ghost btn--sm" disabled={first} aria-label={`Move ${date.title} up`}
          title="Move up" onClick={onUp}>↑</button>
        <button type="button" class="btn btn--ghost btn--sm" aria-label={`Remove ${date.title}`} title="Remove"
          onClick={onRemove}><IconTrash width={16} /></button>
      </div>
    </div>
  );
}
