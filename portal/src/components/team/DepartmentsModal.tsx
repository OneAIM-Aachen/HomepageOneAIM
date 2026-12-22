// Team overview: add, rename and remove the departments of a city.
import { useState } from "preact/hooks";
import type { Department } from "../../lib/types";
import { addDepartment, removeDepartment, renameDepartment, useStore } from "../../lib/store";
import { isDemoId } from "../../lib/demoMode";
import { plural } from "../../lib/fields";
import { act, actOk, confirmDialog, Field, Modal } from "../ui/Ui";
import { IconTrash } from "../ui/Icons";

export function DepartmentsModal({ city: initialCity, onClose }: { city: string; onClose: () => void }) {
  const cities = useStore(x => x.tagLists.locations);
  const departments = useStore(x => x.departments);
  const [city, setCity] = useState(initialCity);
  const [newName, setNewName] = useState("");
  /** Names typed in but not saved yet, by department id */
  const [names, setNames] = useState<Record<string, string>>({});
  const shown = departments.filter(d => d.city === city)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

  const add = async (e: Event) => {
    e.preventDefault();
    if (await actOk(() => addDepartment(city, newName), `Added ${newName.trim()}`)) setNewName("");
  };
  return (
    <Modal title="Departments" onClose={onClose}>
      <div class="stack">
        <Field label="City">
          <select class="input" value={city} onChange={e => setCity(e.currentTarget.value)}>
            {cities.map(c => <option>{c}</option>)}
          </select>
        </Field>
        <div class="stack-s">
          {shown.map(d => (
            <DepartmentRow department={d} name={names[d.id] ?? d.name}
              onName={name => setNames({ ...names, [d.id]: name })} />
          ))}
          {shown.length === 0 && <p class="muted small">No departments in {city} yet.</p>}
        </div>
        <form class="row" style="flex-wrap:nowrap" onSubmit={add}>
          <input class="input input--sm" placeholder="New department, e.g. Finance" aria-label="New department"
            value={newName} onInput={e => setNewName(e.currentTarget.value)} />
          <button class="btn btn--secondary btn--sm" disabled={!newName.trim()}>Add</button>
        </form>
      </div>
    </Modal>
  );
}

/** `name`: what's in the field right now */
function DepartmentRow({ department: d, name, onName }: {
  department: Department; name: string; onName: (name: string) => void;
}) {
  const people = useStore(x => x.team.filter(m => m.departmentId === d.id).length);
  const demo = isDemoId(d.id);

  const remove = async () => {
    const sure = await confirmDialog({
      title: `Remove “${d.name}”?`, danger: true, confirmLabel: "Remove department",
      message: people
        ? `${plural(people, "member")} stay in the team, listed under “Other members”.`
        : "Nobody is in this department.",
    });
    if (sure) act(() => removeDepartment(d.id), `Removed ${d.name}`);
  };
  return (
    <div class="row" style="flex-wrap:nowrap">
      <input class="input input--sm" value={name} disabled={demo} aria-label={`Name of ${d.name}`}
        onInput={e => onName(e.currentTarget.value)} />
      {name.trim() && name !== d.name && (
        <button class="btn btn--secondary btn--sm" onClick={() => act(() => renameDepartment(d.id, name), "Renamed")}>
          Save
        </button>
      )}
      <span class="muted small" style="white-space:nowrap">{people} people</span>
      {!demo && (
        <button class="icon-btn" title="Remove" aria-label={`Remove ${d.name}`} onClick={remove}><IconTrash width={17} /></button>
      )}
    </div>
  );
}
