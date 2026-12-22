// Profile of a team member, section "Positions in the team": what they did when.
import { useState } from "preact/hooks";
import type { RoleEntry, TeamMember, TeamRole } from "../../lib/types";
import { removeRoleEntry, saveRoleEntry, useStore } from "../../lib/store";
import { fmtMonth, roleLabel } from "../../lib/teamRoles";
import { act, actOk, confirmDialog, Field } from "../ui/Ui";
import { DateInput, useUnfinished } from "../ui/DateInput";
import { IconPlus, IconTrash } from "../ui/Icons";
import { RoleOptions } from "./RoleFields";

/** A position in the form; without id it's a new one */
type Draft = Omit<RoleEntry, "id"> & { id?: string };

function dayBefore(day?: string): string | undefined {
  if (!day) return undefined;
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** "Apr 2026 – today" */
const period = (e: RoleEntry) => `${fmtMonth(e.from)} – ${e.to ? fmtMonth(e.to) : "today"}`;

export function MemberHistory({ member: m, readOnly }: { member: TeamMember; readOnly: boolean }) {
  const [editing, setEditing] = useState<Draft | null>(null);
  const addEarlier = () => setEditing({ city: m.city, role: "member", from: "", to: dayBefore(m.history[0]?.from) });
  const form = editing && <PositionForm memberId={m.id} initial={editing} onClose={() => setEditing(null)} />;
  const newestFirst = [...m.history].reverse();
  return (
    <section class="stack-s">
      <div class="row row--between">
        <h3>Positions in the team</h3>
        {!readOnly && !editing && (
          <button class="btn btn--ghost btn--sm" onClick={addEarlier}><IconPlus width={15} />Add earlier position</button>
        )}
      </div>
      <p class="muted small">Recorded automatically when role, department or position change. Dates can be corrected.</p>
      {editing && !editing.id && form}
      <ol class="history">
        {newestFirst.map(entry => (
          <li key={entry.id} class="history__item">
            <span class="history__dot" />
            {editing?.id === entry.id
              ? <div style="flex:1">{form}</div>
              : <Position entry={entry} readOnly={readOnly} onEdit={() => setEditing({ ...entry })} />}
          </li>
        ))}
        {newestFirst.length === 0 && <li class="muted small">No positions recorded yet.</li>}
      </ol>
    </section>
  );
}

function Position({ entry, readOnly, onEdit }: { entry: RoleEntry; readOnly: boolean; onEdit: () => void }) {
  const remove = async () => {
    const sure = await confirmDialog({
      title: "Delete this entry?", message: `${roleLabel(entry)}, ${period(entry)}`, danger: true, confirmLabel: "Delete",
    });
    if (sure) act(() => removeRoleEntry(entry.id), "Deleted");
  };
  const showDepartment = entry.department && entry.role !== "lead";   // a lead's label already names it
  return (
    <>
      <div style="flex:1;min-width:0">
        <strong style="color:var(--color-text-heading)">{roleLabel(entry)}</strong>
        <span class="muted"> · {entry.city}{showDepartment ? ` · ${entry.department}` : ""}</span>
        <div class="muted small">{period(entry)}</div>
      </div>
      {!readOnly && (
        <span class="row" style="gap:2px;flex-wrap:nowrap">
          <button class="btn btn--ghost btn--sm" onClick={onEdit}>Edit</button>
          <button class="icon-btn" title="Delete entry" aria-label="Delete entry" onClick={remove}>
            <IconTrash width={15} />
          </button>
        </span>
      )}
    </>
  );
}

function PositionForm({ memberId, initial, onClose }: { memberId: string; initial: Draft; onClose: () => void }) {
  const cities = useStore(x => x.tagLists.locations);
  const allDepartments = useStore(x => x.departments);
  const [d, setD] = useState(initial);
  const set = (patch: Partial<Draft>) => setD(old => ({ ...old, ...patch }));
  const unfinished = useUnfinished();
  const endsBeforeStart = !!d.from && !!d.to && d.to < d.from;
  const departments = allDepartments.filter(x => x.city === d.city);

  const save = async (e: Event) => {
    e.preventDefault();
    if (await actOk(() => saveRoleEntry(memberId, d), "Saved")) onClose();
  };
  return (
    <form class="card stack-s" style="padding:14px" onSubmit={save}>
      <div class="grid-2">
        <Field label="From" required>
          <DateInput small value={d.from} onChange={from => set({ from })} onUnfinished={unfinished.report} />
        </Field>
        <Field label="Until" help="Empty = current position" error={endsBeforeStart ? "Before the first day." : undefined}>
          <DateInput small value={d.to} min={d.from} onChange={to => set({ to: to || undefined })}
            onUnfinished={unfinished.report} />
        </Field>
        <Field label="City">
          <select class="input input--sm" value={d.city} onChange={e => set({ city: e.currentTarget.value })}>
            {cities.map(c => <option>{c}</option>)}
          </select>
        </Field>
        <Field label="Role">
          <select class="input input--sm" value={d.role} onChange={e => set({ role: e.currentTarget.value as TeamRole })}>
            <RoleOptions />
          </select>
        </Field>
        {/* Free text with suggestions: the department may not exist any more */}
        <Field label="Department">
          <input class="input input--sm" list={`depts-${memberId}`} value={d.department ?? ""}
            onInput={e => {
              const name = e.currentTarget.value;
              set({ department: name, departmentId: departments.find(x => x.name === name)?.id });
            }} />
          <datalist id={`depts-${memberId}`}>{departments.map(x => <option value={x.name} />)}</datalist>
        </Field>
        <Field label="Position" help="Optional, replaces the role label">
          <input class="input input--sm" value={d.position ?? ""} onInput={e => set({ position: e.currentTarget.value })} />
        </Field>
      </div>
      <div class="row" style="justify-content:flex-end">
        <button type="button" class="btn btn--ghost btn--sm" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary btn--sm" disabled={!d.from || endsBeforeStart || unfinished.any}>Save</button>
      </div>
    </form>
  );
}
