import { useState } from "preact/hooks";
import { plural } from "../../../lib/fields";
import { addSlots } from "../../../lib/store";
import type { Application, Slot } from "../../../lib/types";
import { DateInput } from "../../ui/DateInput";
import { IconPlus } from "../../ui/Icons";
import { act, Field, toast } from "../../ui/Ui";
import { isMeetingLink } from "./SlotEdit";

const MODES: { mode: Slot["mode"]; label: string; location: string }[] = [
  { mode: "online", label: "Online", location: "Online" },
  { mode: "in_person", label: "In person", location: "" },
];
const MAX_PARALLEL = 30;

/** "9:30" on 2026-11-12 → "2026-11-12T09:30" */
const startOf = (day: string, time: string) => `${day}T${time.padStart(5, "0")}`;

/** Why these times can't be added, or undefined */
function timesProblem(day: string, times: string[]): string | undefined {
  const wrong = times.filter(time => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(time));
  if (wrong.length) return `Please finish these times, e.g. 17:00: ${wrong.join(", ")}`;
  if (!day || !times.length) return "Pick a date and at least one time like 17:00";
  const past = times.filter(time => new Date(startOf(day, time)) <= new Date());
  if (past.length) return `These times are in the past: ${past.join(", ")}. Please pick a future date or time.`;
  return undefined;
}

/** Form for new interview slots: one day, several start times */
export function AddSlots({ app }: { app: Application }) {
  const [day, setDay] = useState(app.dates.interviewsFrom ?? "");
  const [timesText, setTimesText] = useState("17:00, 17:20, 17:40");
  const [mode, setMode] = useState<Slot["mode"]>("online");
  const [location, setLocation] = useState("Online");
  const [meetingLink, setMeetingLink] = useState("");
  const [parallel, setParallel] = useState(1);
  const online = mode === "online";
  const linkOk = isMeetingLink(meetingLink);
  const complete = online ? linkOk : location.trim().length > 0;

  const add = () => {
    const times = timesText.split(/[,\s]+/).filter(Boolean);
    const problem = timesProblem(day, times);
    if (problem) {
      toast(problem);
      return;
    }
    const slotAt = (time: string) => ({
      start: startOf(day, time),
      durationMin: 15,
      mode,
      capacity: 1,
      location: location.trim() || "Online",
      meetingLink: online ? meetingLink.trim() : undefined,
    });
    // Parallel interviews = separate slots at the same time, one applicant each, each with its own interviewers
    const slots = times.flatMap(time => Array.from({ length: Math.max(1, parallel) }, () => slotAt(time)));
    act(() => addSlots(app.id, slots), `${plural(slots.length, "slot")} added`);
  };

  return (
    <section class="card stack">
      <div class="stack-s">
        <h3>Add slots</h3>
        <p class="muted small">Invited applicants pick one of these via the link in their invitation email.</p>
      </div>
      <div class="row">
        {MODES.map(m => (
          <button type="button" class={`chip-btn ${mode === m.mode ? "is-active" : ""}`}
            onClick={() => { setMode(m.mode); setLocation(m.location); }}>{m.label}</button>
        ))}
      </div>
      <div class="grid-2">
        <Field label="Date">
          <DateInput min={new Date().toISOString().slice(0, 10)} value={day} onChange={setDay} />
        </Field>
        <Field label="Start times" help="Comma separated, e.g. 17:00, 17:20, 17:40" helpBelow>
          <input class="input" value={timesText} onInput={e => setTimesText(e.currentTarget.value)} />
        </Field>
        {online ? (
          <Field label="Meeting link" required help="Zoom, Teams or Meet. Only sent by email after booking." helpBelow
            error={meetingLink && !linkOk ? "Paste the full link starting with https://" : undefined}>
            <input class="input" type="url" placeholder="https://zoom.us/j/…" value={meetingLink}
              onInput={e => setMeetingLink(e.currentTarget.value)} />
          </Field>
        ) : (
          <Field label="Place" required help="Shown on the booking page and in the confirmation email." helpBelow>
            <input class="input" placeholder="e.g. RWTH Collective Incubator, Room 2" value={location}
              onInput={e => setLocation(e.currentTarget.value)} />
          </Field>
        )}
        <Field label="Parallel interviews" helpBelow
          help="Interviews at the same time. Each becomes its own slot with its own interviewers.">
          <input class="input" type="number" min={1} max={MAX_PARALLEL} value={parallel || ""}
            onInput={e => setParallel(Math.min(MAX_PARALLEL, Math.max(0, Number(e.currentTarget.value) || 0)))} />
        </Field>
      </div>
      <button class="btn btn--primary" style="align-self:flex-start" disabled={!complete} onClick={add}>
        <IconPlus width={16} />Add slots
      </button>
    </section>
  );
}
