import { useState } from "preact/hooks";
import { updateSlot } from "../../../lib/store";
import type { Slot } from "../../../lib/types";
import { act } from "../../ui/Ui";

/** The full address of a video call: "https://…" without spaces */
export const isMeetingLink = (text: string) => /^https:\/\/\S+$/.test(text.trim());

/** Changes place or meeting link of one slot, right in the table */
export function SlotEdit({ slot, onDone }: { slot: Slot; onDone: () => void }) {
  const [mode, setMode] = useState(slot.mode);
  const [location, setLocation] = useState(slot.location);
  const [link, setLink] = useState(slot.meetingLink ?? "");
  const online = mode === "online";
  const complete = online ? isMeetingLink(link) : location.trim().length > 0;

  const save = async () => {
    const patch = online
      ? { mode, meetingLink: link, location: slot.location || "Online" }
      : { mode, location, meetingLink: "" };
    await act(() => updateSlot(slot.id, patch), "Slot updated");
    onDone();
  };

  return (
    <div class="stack-s">
      <select class="input input--sm" value={mode} aria-label="Mode"
        onChange={e => setMode(e.currentTarget.value as Slot["mode"])}>
        <option value="online">Online</option>
        <option value="in_person">In person</option>
      </select>
      {online
        ? <input class="input input--sm" type="url" placeholder="https://zoom.us/j/…" value={link} aria-label="Meeting link"
            onInput={e => setLink(e.currentTarget.value)} />
        : <input class="input input--sm" placeholder="Place" value={location} aria-label="Place"
            onInput={e => setLocation(e.currentTarget.value)} />}
      <div class="row" style="gap:6px">
        <button class="btn btn--primary btn--sm" disabled={!complete} onClick={save}>Save</button>
        <button class="btn btn--ghost btn--sm" onClick={onDone}>Cancel</button>
      </div>
      <span class="muted small">Already booked? Use “Send interview details” on the applicant to send the new link.</span>
    </div>
  );
}
