// "Change name" window of My profile.
import { useState } from "preact/hooks";
import { updateMyName } from "../../lib/members";
import { actOk, Field, Modal } from "../ui/Ui";

export function ChangeNameDialog({ name, onClose, onSaved }: { name: string; onClose: () => void; onSaved: () => void }) {
  // The last word is taken as the last name; a single word as the first name
  const words = name.trim().split(/\s+/);
  const [first, setFirst] = useState(words.length > 1 ? words.slice(0, -1).join(" ") : name);
  const [last, setLast] = useState(words.length > 1 ? words[words.length - 1]! : "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    if (await actOk(() => updateMyName(first, last), "Name changed")) {
      onClose();
      onSaved();
    }
    setBusy(false);
  };
  return (
    <Modal title="Change name" onClose={onClose}>
      <p class="muted small">
        Use the name you apply with. Future applications need to use this name with your email.
      </p>
      <div class="grid-2">
        <Field label="First name(s)" required>
          <input class="input" value={first} onInput={e => setFirst(e.currentTarget.value)} />
        </Field>
        <Field label="Last name"><input class="input" value={last} onInput={e => setLast(e.currentTarget.value)} /></Field>
      </div>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={busy || !first.trim()} onClick={save}>Save</button>
      </div>
    </Modal>
  );
}
