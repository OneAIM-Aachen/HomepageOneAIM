// Interview booking (/apply/book?t=…), opened with the personal link from the invitation.
import { useEffect, useState } from "preact/hooks";
import { fmtSlot } from "../../lib/fields";
import { bookSlot, getBooking, type Booking } from "../../lib/public";
import { IconCalendar } from "../ui/Icons";
import { useParam } from "../ui/Ui";
import { Frame, InvalidLink, Loading } from "./ApplyFrame";

/** Parallel interviews (several slots at the same time and place) show as one time to pick */
interface InterviewTime {
  key: string;
  starts_at: string;
  location: string;
  /** All its slots */
  ids: string[];
  /** The slots nobody has booked */
  free: string[];
}

function groupByTime(slots: Booking["slots"]): InterviewTime[] {
  const times = new Map<string, InterviewTime>();
  for (const slot of slots) {
    const key = `${slot.starts_at}|${slot.location}`;
    const time = times.get(key) ?? { key, starts_at: slot.starts_at, location: slot.location, ids: [], free: [] };
    time.ids.push(slot.id);
    if (slot.available) time.free.push(slot.id);
    times.set(key, time);
  }
  return [...times.values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export function BookSlot() {
  const token = useParam("t");
  const [booking, setBooking] = useState<Booking | null | undefined>(undefined);
  const load = async () => setBooking(token ? await getBooking(token) : null);
  useEffect(() => { load(); }, []);

  if (booking === undefined) return <Frame><Loading /></Frame>;
  if (!booking || !token) return <InvalidLink>This booking link is not valid.</InvalidLink>;

  const invited = booking.status === "invited";
  const booked = booking.slots.find(slot => slot.id === booking.slot_id);
  return (
    <Frame>
      <div class="apply-narrow stack" style="gap:20px">
        <div class="stack-s">
          <p class="overline">Interview · {booking.application}</p>
          <h1>{greeting(booking, !!booked)}</h1>
          {invited && <p class="muted">{booked ? BOOKED_TEXT : PICK_TEXT}</p>}
        </div>
        {invited
          ? <SlotPicker token={token} booking={booking} reload={load} />
          : <div class="empty">{notInvitedText(booking.status)}</div>}
      </div>
    </Frame>
  );
}

const BOOKED_TEXT = "About 15 minutes. All details and the calendar entry (for online interviews incl. the meeting link) are in "
  + "your confirmation email. You can change your slot here until the interview.";
const PICK_TEXT = "About 15 minutes. After booking you get a confirmation email with all details and a calendar entry (for "
  + "online interviews incl. the meeting link). You can change your slot here until the interview.";

function greeting(booking: Booking, booked: boolean): string {
  const hi = `Hi ${booking.first_name}`;
  if (booking.status !== "invited") return hi;
  return booked ? `${hi}, your interview` : `${hi}, pick your interview slot`;
}

function notInvitedText(status: Booking["status"]): string {
  const decided = status === "accepted" || status === "rejected";
  if (decided) return "The interviews for this application are finished. You'll find our decision in your emails.";
  return "You haven't been invited to an interview for this application.";
}

function SlotPicker({ token, booking, reload }: { token: string; booking: Booking; reload: () => Promise<void> }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const times = groupByTime(booking.slots);
  const booked = booking.slots.find(slot => slot.id === booking.slot_id);
  const bookedKey = times.find(time => time.ids.includes(booking.slot_id ?? ""))?.key ?? null;
  // Not booked and every time is taken: nothing to pick here
  const allTaken = !bookedKey && times.length > 0 && times.every(time => !time.free.length);

  const bookLabel = booked ? "Change slot" : "Book this slot";
  const book = async () => {
    const time = times.find(t => t.key === picked);
    if (!time) return;
    setBusy(true);
    const problem = await bookFirstFree(token, time.free);
    setBusy(false);
    if (problem) setError(problem);
    else setPicked(null);
    await reload();
  };

  return (
    <div class="card stack">
      {booked && (
        <div class="card card--tint row">
          <IconCalendar width={22} />
          <span style="flex:1">
            <strong>Booked: {fmtSlot(booked.starts_at)}</strong><br />
            <span class="small">{booked.location} · Details are in your confirmation email.</span>
          </span>
        </div>
      )}
      <div class="slot-grid">
        {times.map(time => {
          const active = (picked ?? bookedKey) === time.key;
          const taken = !time.free.length && time.key !== bookedKey;
          const pick = () => {
            setPicked(time.key);
            setError("");
          };
          return (
            <button type="button" class={`slot ${active ? "is-active" : ""}`} disabled={taken} onClick={pick}>
              <strong>{fmtSlot(time.starts_at)}</strong>
              <span class="muted small">{time.location}{taken ? " · taken" : ""}</span>
            </button>
          );
        })}
      </div>
      <SlotNote noSlots={booking.slots.length === 0} allTaken={allTaken} />
      {error && !allTaken && <p class="field__error">{error}</p>}
      {!allTaken && (
        <button class="btn btn--gradient btn--lg" style="align-self:flex-start"
          disabled={busy || !picked || picked === bookedKey} onClick={book}>
          {busy ? "Booking…" : bookLabel}
        </button>
      )}
    </div>
  );
}

function SlotNote({ noSlots, allTaken }: { noSlots: boolean; allTaken: boolean }) {
  if (noSlots) return <p class="muted">No slots available yet. We'll email you when there are.</p>;
  if (allTaken) {
    return (
      <p>
        <strong>All slots are booked right now.</strong> Please reply to your invitation email and we'll find a time with you.
      </p>
    );
  }
  return <p class="muted small">None of these times work for you? Just reply to your invitation email.</p>;
}

/** Books a free slot of the picked time; if someone was faster, the next one. Returns an error text or null. */
async function bookFirstFree(token: string, slotIds: string[]): Promise<string | null> {
  let problem: string | null = "This slot was just taken. Please pick another one.";
  for (const id of slotIds) {
    problem = await bookSlot(token, id);
    if (!problem || !/just taken/.test(problem)) break;
  }
  return problem;
}
