// CRM profile, section "Manage profile": correct the name, merge with a second
// profile (other email), delete completely.
import { useEffect, useState } from "preact/hooks";
import type { Person } from "../../lib/types";
import { deletePerson, mergePeople, updatePersonName, useStore } from "../../lib/store";
import { isDemoId } from "../../lib/demoMode";
import { friendlyError } from "../../lib/supabase";
import { actOk, Field, Modal, toast } from "../ui/Ui";

/** `inTeam`: team members can't be deleted here. `onGone`: the profile doesn't exist any more. */
export function ManagePerson({ person, inTeam, onGone }: { person: Person; inTeam: boolean; onGone: () => void }) {
  const [dialog, setDialog] = useState<"" | "name" | "merge" | "delete">("");
  if (isDemoId(person.id)) return null;
  const close = () => setDialog("");
  return (
    <section class="stack-s">
      <h3>Manage profile</h3>
      <div class="row" style="gap:8px">
        <button class="btn btn--secondary btn--sm" onClick={() => setDialog("name")}>Change name</button>
        <button class="btn btn--secondary btn--sm" onClick={() => setDialog("merge")}>Merge with another profile</button>
        <span class="spacer" />
        <button class="btn btn--danger btn--sm" disabled={inTeam} onClick={() => setDialog("delete")}
          title={inTeam ? "Remove them from the team first (Team overview)" : undefined}>Delete person</button>
      </div>
      {dialog === "name" && <NameDialog person={person} onClose={close} />}
      {dialog === "merge" && <MergeDialog person={person} onClose={close} onMerged={onGone} />}
      {dialog === "delete" && <DeleteDialog person={person} onClose={close} onDeleted={onGone} />}
    </section>
  );
}

function NameDialog({ person, onClose }: { person: Person; onClose: () => void }) {
  const [first, setFirst] = useState(person.firstName || person.name);
  const [last, setLast] = useState(person.lastName);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    if (await actOk(() => updatePersonName(person.id, first, last), "Name changed")) onClose();
    setBusy(false);
  };
  return (
    <Modal title="Change name" onClose={onClose}>
      <p class="muted small">
        For typos or a new name. Applications, newsletter and team profile use the new name from now on.
      </p>
      <div class="grid-2">
        <Field label="First name(s)" required>
          <input class="input" value={first} onInput={e => setFirst(e.currentTarget.value)} />
        </Field>
        <Field label="Last name">
          <input class="input" value={last} onInput={e => setLast(e.currentTarget.value)} />
        </Field>
      </div>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={busy || !first.trim()} onClick={save}>Save</button>
      </div>
    </Modal>
  );
}

function MergeDialog({ person, onClose, onMerged }: { person: Person; onClose: () => void; onMerged: () => void }) {
  const [query, setQuery] = useState("");
  const [other, setOther] = useState<Person | null>(null);
  const [keepThis, setKeepThis] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const merge = async () => {
    if (!other) return;
    const [keep, drop] = keepThis ? [person, other] : [other, person];
    setBusy(true);
    setError("");
    try {
      await mergePeople(keep.id, drop.id);
      toast(`Merged into ${keep.name} (${keep.email})`);
      onClose();
      onMerged();
    } catch (e) {
      setError(friendlyError(e));   // stays in the dialog (a toast would vanish while the dialog stays open)
    }
    setBusy(false);
  };
  return (
    <Modal title="Merge with another profile" onClose={onClose}>
      <p class="muted small">
        For one person with two profiles, e.g. because they applied with two email addresses. Applications, events,
        newsletter and emails move to the profile you keep; the other profile is deleted.
      </p>
      {!other ? <OtherProfileSearch person={person} query={query} onQuery={setQuery} onPick={setOther} /> : (
        <div class="stack-s">
          <span class="field__label">Which name and email should stay?</span>
          {[person, other].map((p, i) => {
            const isThis = i === 0;
            return (
              <label class="check">
                <input type="radio" name="keep" checked={keepThis === isThis} onChange={() => setKeepThis(isThis)} />
                <span><strong>{p.name}</strong> · {p.email}</span>
              </label>
            );
          })}
          <p class="muted small">Missing details (phone, studies …) are taken from the other profile. This can't be undone.</p>
          {error && <p class="field__error" role="alert">{error}</p>}
        </div>
      )}
      <div class="row" style="justify-content:flex-end">
        {other
          ? <button class="btn btn--ghost" onClick={() => setOther(null)}>Back</button>
          : <button class="btn btn--ghost" onClick={onClose}>Cancel</button>}
        <button class="btn btn--primary" disabled={!other || busy} onClick={merge}>{busy ? "Merging…" : "Merge"}</button>
      </div>
    </Modal>
  );
}

function OtherProfileSearch({ person, query, onQuery, onPick }: {
  person: Person; query: string; onQuery: (query: string) => void; onPick: (p: Person) => void;
}) {
  const people = useStore(x => x.people);
  const text = query.trim().toLowerCase();
  const matches = (p: Person) => p.id !== person.id && `${p.name} ${p.email}`.toLowerCase().includes(text);
  const hits = text.length < 2 ? [] : people.filter(matches).slice(0, 8);
  return (
    <>
      <Field label="Other profile">
        <input class="input" placeholder="Search name or email…" value={query} autoFocus
          onInput={e => onQuery(e.currentTarget.value)} />
      </Field>
      {hits.map(p => (
        <button type="button" class="btn btn--ghost btn--sm" style="justify-content:flex-start" onClick={() => onPick(p)}>
          <strong>{p.name}</strong>&nbsp;<span class="muted">{p.email}</span>
        </button>
      ))}
    </>
  );
}

/** Second check: the button only works after 3 seconds */
function DeleteDialog({ person, onClose, onDeleted }: { person: Person; onClose: () => void; onDeleted: () => void }) {
  const [wait, setWait] = useState(3);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  const remove = async () => {
    setBusy(true);
    if (await actOk(() => deletePerson(person.id), `${person.name} deleted`)) {
      onClose();
      onDeleted();
    }
    setBusy(false);
  };
  const label = wait > 0 ? `Delete permanently (${wait})` : "Delete permanently";
  return (
    <Modal title={`Delete ${person.name}?`} onClose={onClose}>
      <p>
        This deletes <strong>{person.name}</strong> ({person.email}) completely: profile, all applications with answers and
        CVs, event sign-ups, city updates, their network login and their email conversation (received and sent emails).
      </p>
      <p><strong>This can't be undone.</strong></p>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--danger-solid" disabled={wait > 0 || busy} onClick={remove}>
          {busy ? "Deleting…" : label}
        </button>
      </div>
    </Modal>
  );
}
