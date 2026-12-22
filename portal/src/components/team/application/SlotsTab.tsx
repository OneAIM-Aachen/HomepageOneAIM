// Tab "Interview slots": numbers, adding slots, and the table with places,
// interviewers and bookings.
import { useState } from "preact/hooks";
import { fmtSlot, plural } from "../../../lib/fields";
import {
  addInterviewerToSlots, clearInterviewers, inviteBlocker, removeSlots, setInterviewers, slotComplete, slotIsPast,
  usePeopleById,
} from "../../../lib/store";
import type { Application, Slot, Submission } from "../../../lib/types";
import { act, confirmDialog, Stat, useSelection } from "../../ui/Ui";
import { IconCalendar, IconTrash } from "../../ui/Icons";
import { AddMember, MemberChips } from "../Review";
import { AddSlots } from "./AddSlots";
import { SlotEdit } from "./SlotEdit";

export function SlotsTab({ app, subs }: { app: Application; subs: Submission[] }) {
  const selection = useSelection(app.slots.map(slot => slot.id));
  const [editingId, setEditingId] = useState<string | null>(null);
  const bookingsOf = (slotId: string) => subs.filter(x => x.slotId === slotId);

  return (
    <div class="stack" style="gap:20px">
      <SlotNumbers app={app} subs={subs} />
      <InvitationState blocker={inviteBlocker(app)} />
      <AddSlots app={app} />

      {app.slots.length === 0
        ? <div class="empty">No slots yet.</div>
        : (
          <div class="card card--flush">
            <table class="table table--slots">
              <thead>
                <tr>
                  <th style="width:36px">
                    <input type="checkbox" aria-label="Select all slots" checked={selection.allSelected}
                      onChange={selection.toggleAll} />
                  </th>
                  <th>Time</th><th>Place / meeting link</th><th>Interviewers</th><th>Booked</th><th />
                </tr>
              </thead>
              <tbody>
                {app.slots.map(slot => (
                  <SlotRow app={app} slot={slot} bookings={bookingsOf(slot.id)}
                    selected={selection.selected.has(slot.id)} onToggle={() => selection.toggle(slot.id)}
                    editing={editingId === slot.id} onEdit={on => setEditingId(on ? slot.id : null)} />
                ))}
              </tbody>
            </table>
          </div>
        )}

      {selection.selected.size > 0 && (
        <SelectionBar app={app} ids={[...selection.selected]} onClear={selection.clear}
          bookings={subs.filter(x => x.slotId && selection.selected.has(x.slotId)).length} />
      )}
    </div>
  );
}

/** Slots, places (a slot can hold several people) and bookings at a glance */
function SlotNumbers({ app, subs }: { app: Application; subs: Submission[] }) {
  const { slots } = app;
  const bookedIn = (slot: Slot) => subs.filter(x => x.slotId === slot.id).length;
  const sum = (list: Slot[], value: (slot: Slot) => number) => list.reduce((total, slot) => total + value(slot), 0);
  const upcoming = slots.filter(slot => !slotIsPast(slot));
  const places = sum(slots, slot => slot.capacity);
  const booked = sum(slots, bookedIn);
  const free = sum(upcoming, slot => Math.max(0, slot.capacity - bookedIn(slot)));
  const waiting = subs.filter(x => x.status === "invited" && !x.slotId).length;
  const withoutInterviewer = upcoming.filter(slot => !slot.interviewerIds.length).length;

  const slotNote = `${upcoming.length} upcoming · ${slots.length - upcoming.length} past`;
  return (
    <>
      <div class="stats">
        <Stat value={slots.length} label="Interview slots"
          note={places === slots.length ? slotNote : `${slotNote} · ${places} places`} />
        <Stat value={`${booked} / ${places}`} label="Booked"
          note={places ? `${Math.round((booked / places) * 100)}% of all places` : "no slots yet"} />
        <Stat value={free} label="Free places"
          note={waiting ? `${waiting} invited, not booked yet` : "in upcoming slots"} />
        <Stat value={withoutInterviewer} label="Without interviewer" note="upcoming slots nobody is assigned to" />
      </div>
      {waiting > free && (
        <p class="small field__error">
          {waiting} invited applicants haven't booked yet, but only {free} free
          place{free === 1 ? " is" : "s are"} left. Add more slots.
        </p>
      )}
    </>
  );
}

function InvitationState({ blocker }: { blocker: string | null }) {
  if (blocker) {
    return (
      <div class="card row" style="border-color:#F3D19C;background:var(--p-amber-tint)">
        <span style="flex:1"><strong>Invitations are blocked.</strong> {blocker}</span>
      </div>
    );
  }
  return (
    <div class="card row card--tint">
      <span style="flex:1">
        <strong>Ready for invitations.</strong> Applicants book a slot via the link in their invitation; the meeting link is
        only sent by email after booking, never shown on the booking page.
      </span>
    </div>
  );
}

function SlotRow({ app, slot, bookings, selected, onToggle, editing, onEdit }: {
  app: Application; slot: Slot; bookings: Submission[];
  selected: boolean; onToggle: () => void; editing: boolean; onEdit: (on: boolean) => void;
}) {
  const people = usePeopleById();
  const past = slotIsPast(slot);
  const parallel = app.slots.filter(x => x.start === slot.start);
  const free = slot.capacity - bookings.length;

  const remove = async () => {
    const who = bookings.length === 1 ? "Someone has" : `${bookings.length} people have`;
    const ok = await confirmDialog({
      title: "Remove interview slot?", danger: true, confirmLabel: "Remove slot",
      message: bookings.length
        ? `Do you really want to remove this slot? ${who} booked it and will need to book again.`
        : "Do you really want to remove this slot?",
    });
    if (ok) act(() => removeSlots([slot.id]), "Slot removed");
  };

  return (
    <tr style={past ? "opacity:.55" : ""} class={selected ? "is-selected" : ""}>
      <td>
        <input type="checkbox" aria-label={`Select slot ${fmtSlot(slot.start)}`} checked={selected} onChange={onToggle} />
      </td>
      <td>
        <span class="row" style="gap:8px">
          <IconCalendar width={17} /><strong>{fmtSlot(slot.start)}</strong>
          {parallel.length > 1 && (
            <span class="chip chip--outline" title="Parallel interviews at the same time">
              {parallel.indexOf(slot) + 1} of {parallel.length}
            </span>
          )}
          {past && <span class="chip chip--gray">Past</span>}
        </span>
      </td>
      <td class="small">
        {editing
          ? <SlotEdit slot={slot} onDone={() => onEdit(false)} />
          : <SlotPlace slot={slot} past={past} onEdit={() => onEdit(true)} />}
      </td>
      <td>
        <div class="slot-interviewers">
          <MemberChips ids={slot.interviewerIds} onRemove={past ? undefined : id =>
            act(() => setInterviewers(slot.id, slot.interviewerIds.filter(x => x !== id)))} />
          {!past && (
            <AddMember label="Add interviewer…" exclude={slot.interviewerIds} city={app.tags.location}
              onAdd={id => act(() => setInterviewers(slot.id, [...slot.interviewerIds, id]), "Interviewer assigned")} />
          )}
        </div>
      </td>
      <td>
        {bookings.length === 0 && <span class="muted small">{past ? "Not booked" : `Free (${slot.capacity})`}</span>}
        {bookings.map(x => (
          <span class="chip chip--purple" style="margin:2px">{people.get(x.personId)?.name}</span>
        ))}
        {bookings.length > 0 && free > 0 && <span class="muted small"> +{free} free</span>}
      </td>
      <td class="num">
        <button class="icon-btn" aria-label="Remove slot" onClick={remove}><IconTrash /></button>
      </td>
    </tr>
  );
}

/** Where it takes place; warns while the link or the place is missing */
function SlotPlace({ slot, past, onEdit }: { slot: Slot; past: boolean; onEdit: () => void }) {
  const online = slot.mode === "online";
  const place = slot.location && slot.location !== "Online" ? ` · ${slot.location}` : "";
  return (
    <div class="stack-s" style="gap:2px">
      <span>{online ? "Online" : "In person"}{place}</span>
      {past && slot.meetingLink && <span class="muted small" style="word-break:break-all">{slot.meetingLink}</span>}
      {!past && online && slot.meetingLink && (
        <a href={slot.meetingLink} target="_blank" rel="noopener" style="word-break:break-all">{slot.meetingLink}</a>
      )}
      {!past && !slotComplete(slot) && (
        <span class="chip chip--red">{online ? "Meeting link missing" : "Place missing"}</span>
      )}
      {!past && <button class="link-btn small slot-edit" onClick={onEdit}>Edit</button>}
    </div>
  );
}

/** What can be done with the ticked slots */
function SelectionBar({ app, ids, bookings, onClear }: {
  app: Application; ids: string[]; bookings: number; onClear: () => void;
}) {
  const count = plural(ids.length, "slot");
  const removeAll = async () => {
    const affected = `${bookings} applicant${bookings > 1 ? "s have" : " has"}`;
    const ok = await confirmDialog({
      title: `Delete ${count}?`, danger: true, confirmLabel: "Delete",
      message: bookings
        ? `${affected} booked one of them and will need to book again.`
        : "Nobody has booked them yet.",
    });
    if (ok) act(() => removeSlots(ids), "Slots deleted").then(onClear);
  };
  return (
    <div class="bulkbar" role="toolbar" aria-label="Selected slots">
      <strong>{count} selected</strong>
      <AddMember dropUp label="Add interviewer…" exclude={[]} city={app.tags.location}
        onAdd={id => act(() => addInterviewerToSlots(ids, id), n => `Interviewer added to ${plural(n, "slot")}`)} />
      <button class="btn btn--ghost btn--sm"
        onClick={() => act(() => clearInterviewers(ids), "Interviewers removed")}>Clear interviewers</button>
      <button class="btn btn--ghost btn--sm" onClick={removeAll}>Delete</button>
      <button class="btn btn--ghost btn--sm" onClick={onClear}>Cancel</button>
    </div>
  );
}
