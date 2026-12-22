// Review workflow pieces: picking team members (interviewers, reviewers),
// editing scorecards (templates and an application's copies) and filling
// in a scorecard (1–5 per criterion).
import { useState } from "preact/hooks";
import { uid } from "../../lib/fields";
import { sheetScore, useStore } from "../../lib/store";
import type { Criterion, ReviewStage, Scorecard, ScoreSheet, SubmissionStatus, TeamMember } from "../../lib/types";
import { ListPicker } from "../apply/ListPicker";
import { IconDown, IconPlus, IconTrash, IconUp, IconX } from "../ui/Icons";
import { Avatar, Field } from "../ui/Ui";

/** Stage of the process, from the applicant's status at that time */
export const STAGE_LABEL: Record<SubmissionStatus, string> = {
  new: "Screening", invited: "Interview", accepted: "Decision: accepted", rejected: "Decision: rejected",
  confirmed: "Registered", withdrawn: "Accepted, could not attend",
};

export const REVIEW_STAGE_LABEL: Record<ReviewStage, string> = { screening: "Screening", interview: "Interview" };

export const fmtScore = (n?: number) => (n === undefined ? "–" : n.toFixed(1));

// ── Team members ─────────────────────────────────────────────────────────

/** Active team members, own city first */
function useActiveMembers(city?: string): TeamMember[] {
  const otherCity = (m: TeamMember) => (m.city === city ? 0 : 1);
  return useStore(s => s.team.filter(m => m.status === "active")).sort((a, b) =>
    otherCity(a) - otherCity(b) || a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
}

export function MemberChips({ ids, onRemove, empty }: {
  ids: string[]; onRemove?: (id: string) => void;
  /** Text if there is nobody */
  empty?: string;
}) {
  const team = useStore(s => s.team);
  if (!ids.length) return empty ? <span class="muted small">{empty}</span> : null;
  return (
    <span class="row" style="gap:6px">
      {ids.map(id => {
        const m = team.find(x => x.id === id);
        return (
          <span class="chip chip--outline member-chip">
            <Avatar name={m?.name ?? "?"} src={m?.photo} />{m?.name ?? "Former member"}
            {onRemove && (
              <button type="button" class="picker__remove" aria-label={`Remove ${m?.name}`} onClick={() => onRemove(id)}>
                <IconX />
              </button>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** Type a name, pick a team member (own city first in the suggestions) */
export function AddMember({ exclude, onAdd, label, city, dropUp }: {
  exclude: string[]; onAdd: (id: string) => void; label: string; city?: string; dropUp?: boolean;
}) {
  const members = useActiveMembers(city).filter(m => !exclude.includes(m.id));
  // Names are the picker's keys; the city tells apart people with the same name
  const optionName = (m: TeamMember) => `${m.name} · ${m.city}`;
  const options = members.map(m => ({
    name: optionName(m), hint: m.email ? undefined : "no login yet", terms: [m.name],
  }));
  const add = (picked: string[]) => {
    const member = members.find(m => optionName(m) === picked[picked.length - 1]);
    if (member) onAdd(member.id);
  };
  return (
    <div class="member-search">
      <ListPicker small allowOther={false} dropUp={dropUp} label={label} placeholder={label} options={options} value={[]}
        onChange={add} />
    </div>
  );
}

// ── Scorecard editor ─────────────────────────────────────────────────────

export const scorecardValid = (c: Scorecard) =>
  c.name.trim().length > 0 && c.criteria.length > 0 && c.criteria.every(x => x.label.trim() && x.weight > 0);

export function ScorecardEditor({ value, onChange }: { value: Scorecard; onChange: (c: Scorecard) => void }) {
  const { criteria } = value;
  const setCriteria = (next: Criterion[]) => onChange({ ...value, criteria: next });
  const change = (i: number, patch: Partial<Criterion>) =>
    setCriteria(criteria.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...criteria];
    const [c] = next.splice(i, 1);
    next.splice(i + by, 0, c!);
    setCriteria(next);
  };
  return (
    <div class="stack-s">
      <div class="grid-2">
        <Field label="Name" required>
          <input class="input" value={value.name} onInput={e => onChange({ ...value, name: e.currentTarget.value })} />
        </Field>
        <Field label="Description">
          <input class="input" value={value.description ?? ""}
            onInput={e => onChange({ ...value, description: e.currentTarget.value })} />
        </Field>
      </div>
      <span class="field__help">
        Each category is rated from 1 (weak) to 5 (excellent). The weight (any number, e.g. 1, 1.5, 4) sets how much it
        counts in the total.
      </span>
      {criteria.map((c, i) => (
        <CriterionRow criterion={c} number={i + 1} last={i === criteria.length - 1} onChange={patch => change(i, patch)}
          onMove={by => move(i, by)} onRemove={() => setCriteria(criteria.filter((_, k) => k !== i))} />
      ))}
      <button type="button" class="btn btn--secondary btn--sm" style="align-self:flex-start"
        onClick={() => setCriteria([...criteria, { id: uid("c_"), label: "", weight: 1 }])}>
        <IconPlus width={16} />Add category
      </button>
    </div>
  );
}

function CriterionRow({ criterion, number, last, onChange, onMove, onRemove }: {
  criterion: Criterion; number: number; last: boolean;
  onChange: (patch: Partial<Criterion>) => void; onMove: (by: -1 | 1) => void; onRemove: () => void;
}) {
  const setWeight = (text: string) => {
    const weight = Number(text.replace(",", "."));
    if (weight > 0) onChange({ weight });
  };
  return (
    <div class="criterion-row">
      <input class="input input--sm" placeholder="Category, e.g. Motivation" value={criterion.label}
        onInput={e => onChange({ label: e.currentTarget.value })} aria-label={`Category ${number}`} />
      <input class="input input--sm" placeholder="What to look for (optional)" value={criterion.help ?? ""}
        onInput={e => onChange({ help: e.currentTarget.value })} aria-label={`Guidance ${number}`} />
      <label class="weight-input" title="Weight: how much this category counts in the total">
        <span aria-hidden="true">×</span>
        <input class="input input--sm" type="number" min={0.1} step="any" inputMode="decimal" value={criterion.weight}
          onInput={e => setWeight(e.currentTarget.value)} aria-label={`Weight ${number}`} />
      </label>
      <span class="row" style="gap:0;flex-wrap:nowrap">
        <button type="button" class="icon-btn" disabled={number === 1} aria-label="Move up" onClick={() => onMove(-1)}>
          <IconUp width={16} />
        </button>
        <button type="button" class="icon-btn" disabled={last} aria-label="Move down" onClick={() => onMove(1)}>
          <IconDown width={16} />
        </button>
        <button type="button" class="icon-btn" aria-label="Remove category" onClick={onRemove}>
          <IconTrash width={16} />
        </button>
      </span>
    </div>
  );
}

// ── Filling in a scorecard ───────────────────────────────────────────────

const SCALE = [1, 2, 3, 4, 5];

export function ScoreSheetForm({ card, sheet, onSave, onCancel }: {
  card: Scorecard; sheet?: ScoreSheet;
  onSave: (scores: Record<string, number>, note: string) => Promise<unknown>; onCancel?: () => void;
}) {
  const [scores, setScores] = useState<Record<string, number>>(sheet?.scores ?? {});
  const [note, setNote] = useState(sheet?.note ?? "");
  const [busy, setBusy] = useState(false);
  const missing = card.criteria.filter(c => !scores[c.id]).length;
  const complete = missing === 0;
  const save = async () => {
    setBusy(true);
    await onSave(scores, note);
    setBusy(false);
  };
  return (
    <div class="stack-s scoresheet">
      {card.criteria.map(c => (
        <div class="scoresheet__row">
          <div style="min-width:0">
            <strong style="color:var(--color-text-heading)">{c.label}</strong>
            {c.weight > 1 && <span class="muted small"> ×{c.weight}</span>}
            {c.help && <div class="muted small">{c.help}</div>}
          </div>
          <div class="scale" role="radiogroup" aria-label={c.label}>
            {SCALE.map(n => (
              <button type="button" role="radio" aria-checked={scores[c.id] === n} class={scores[c.id] === n ? "is-on" : ""}
                onClick={() => setScores({ ...scores, [c.id]: n })}>{n}</button>
            ))}
          </div>
        </div>
      ))}
      <textarea class="input" style="min-height:60px" placeholder="Short justification (optional)" value={note}
        onInput={e => setNote(e.currentTarget.value)} />
      <div class="row">
        <span class="small">
          <strong>Total {fmtScore(sheetScore(card, { scores }))}</strong> <span class="muted">/ 5</span>
          {!complete && <span class="muted"> · rate all categories to save ({missing} missing)</span>}
        </span>
        <span class="spacer" />
        {onCancel && <button type="button" class="btn btn--ghost btn--sm" onClick={onCancel}>Cancel</button>}
        <button type="button" class="btn btn--primary btn--sm" disabled={busy || !complete} onClick={save}
          title={complete ? undefined : "Rate every category to save"}>Save scorecard</button>
      </div>
    </div>
  );
}
