// Write or edit an event: when and where, how people sign up, the confirmation
// email they get, and who signed up.
import { useState } from "preact/hooks";
import { plural, realToday } from "../../../lib/fields";
import { cityListCount, type Draft, type EventRow } from "../../../lib/website";
import { confirmDialog, Field } from "../../ui/Ui";
import { DateInput, useUnfinished } from "../../ui/DateInput";
import { ConfirmationEmail } from "./ConfirmationEmail";
import { EntryFrame, listMissing, useEntry, type FormProps } from "./entry";
import { ChipButton, ChipField, ImageField, linkProblem } from "./inputs";
import { Signups } from "./Signups";

type EventDraft = Draft<"website_events">;

const FORMATS = [
  { id: "in_person", label: "In person" },
  { id: "online", label: "Online" },
  { id: "hybrid", label: "Hybrid" },
] as const;

/** How people sign up: on our website, through a link (e.g. a partner's event), or not at all */
const SIGNUP_WAYS = [
  {
    id: "site", label: "On our website",
    help: "Name and email on our website, with an automatic confirmation email. Open until the event is over; the list "
      + "appears here.",
  },
  { id: "link", label: "External link", help: "The button opens this link, e.g. for a partner's event." },
  { id: "none", label: "No sign-up", help: "No button: people just come along." },
] as const;
type SignupWay = (typeof SIGNUP_WAYS)[number]["id"];

function signupWayOf(draft: EventDraft): SignupWay {
  if (draft.signup) return "site";
  return draft.register_url ? "link" : "none";
}

function endTimeProblem({ date, end_date, start_time, end_time }: EventDraft): string | undefined {
  if (!end_time) return undefined;
  if (!start_time) return "Enter the start too";
  const sameDay = !end_date || end_date === date;
  return sameDay && end_time <= start_time ? "Before the start" : undefined;
}

function meetingLinkProblem({ format, meeting_url }: EventDraft): string | undefined {
  const link = meeting_url?.trim();
  if (format === "in_person" || !link || /^https:\/\/\S+$/.test(link)) return undefined;
  return "Please enter a full link starting with https://";
}

export function EventForm(form: FormProps<EventRow>) {
  const { data, row, reload } = form;

  /** On its first publication, an upcoming event is emailed to the city's subscribers (send_city_updates, every 5 minutes) */
  const confirmNotifying = async (d: EventDraft): Promise<boolean> => {
    const isOver = (d.end_date ?? d.date) < realToday();
    if (row?.published || row?.announced_at || isOver) return true;
    const count = await cityListCount(d.city).catch(() => null);   // null: count unknown, still ask
    if (count === 0) return true;
    const city = d.city && d.city !== "all" ? data.locations.find(l => l.id === d.city)?.name ?? d.city : "any city";
    const howMany = count === null ? "" : `: ${plural(count, "person", "people")}`;
    return confirmDialog({
      title: "Publish this event?",
      message: `It appears on the website, and everyone who asked to be kept posted about ${city} gets an email about it `
        + `within about 5 minutes${howMany} (once per event).`,
      confirmLabel: "Publish and notify",
    });
  };
  const entry = useEntry("website_events", form, {
    title: "", date: "", end_date: null, date_label: null, start_time: null, end_time: null, city: null, format: "in_person",
    venue: null, text: null, image_url: null, image_alt: null, register_url: null, signup: true, meeting_url: null,
    confirm_subject: null, confirm_body: null,
  }, {
    image: "image_url",
    folder: d => `events/${d.date.slice(0, 4)}`,
    name: d => d.title,
    beforePublish: confirmNotifying,
  });
  const { draft, set } = entry;

  const [signupWay, setSignupWay] = useState(() => signupWayOf(draft));
  const chooseSignupWay = (way: SignupWay) => {
    setSignupWay(way);
    set({ signup: way === "site" });
    if (way !== "link") set({ register_url: null });
  };
  const signups = row ? data.signups.filter(x => x.event_id === row.id) : [];

  // No city (null) = all cities; a new event has no choice made yet
  const [cityChosen, setCityChosen] = useState(!!row);
  const chooseCity = (id: string) => {
    setCityChosen(true);
    set({ city: id === "all" ? null : id });
  };

  const unfinished = useUnfinished();
  const endDateError = draft.end_date && draft.end_date < draft.date ? "Before the first day" : undefined;
  const endTimeError = endTimeProblem(draft);
  const meetingLinkError = meetingLinkProblem(draft);
  const linkMissing = signupWay === "link" && !draft.register_url?.trim();
  const signupLinkError = linkMissing ? "Please enter the link." : linkProblem(draft.register_url);
  const missing = listMissing(
    draft.title.trim().length < 3 && "title",
    !draft.date && "date",
    !cityChosen && "city",
    endDateError && "a valid end date",
    endTimeError && "a valid time",
    unfinished.any && "a complete date or time",
    signupLinkError && "a valid link",
    meetingLinkError && "a valid meeting link",
  );
  return (
    <EntryFrame entry={entry} row={row} table="website_events" missing={missing}>
      <section class="card stack">
        <Field label="Title" required>
          <input class="input" maxLength={160} value={draft.title} onInput={e => set({ title: e.currentTarget.value })} />
        </Field>
        <div class="grid-3">
          <Field label="Date" required><DateInput value={draft.date} onChange={date => set({ date })} /></Field>
          <Field label="Last day" error={endDateError}>
            <DateInput value={draft.end_date} min={draft.date} onChange={v => set({ end_date: v || null })}
              onUnfinished={unfinished.report} />
          </Field>
          <Field label="City" required>
            <select class="input" value={cityChosen ? draft.city || "all" : ""} onChange={e => chooseCity(e.currentTarget.value)}>
              {!cityChosen && <option value="" disabled>Choose…</option>}
              {data.locations.filter(l => l.id !== "all").map(l => <option value={l.id}>{l.name}</option>)}
              <option value="all">All cities</option>
            </select>
          </Field>
        </div>
        <div class="grid-3">
          <Field label="Starts at">
            <DateInput kind="time" value={draft.start_time?.slice(0, 5)} onChange={v => set({ start_time: v || null })}
              onUnfinished={unfinished.report} />
          </Field>
          <Field label="Ends at" error={endTimeError}>
            <DateInput kind="time" value={draft.end_time?.slice(0, 5)} onChange={v => set({ end_time: v || null })}
              onUnfinished={unfinished.report} />
          </Field>
          <ChipField label="Format">
            {FORMATS.map(f => (
              <ChipButton active={draft.format === f.id} onClick={() => set({ format: f.id })}>{f.label}</ChipButton>
            ))}
          </ChipField>
        </div>
        {draft.format !== "in_person" && (
          <Field label="Meeting link" error={meetingLinkError} helpBelow
            help={"Zoom, Google Meet, Teams… Only sent in the confirmation email to people who sign up on our website, never "
              + "shown on the website."}>
            <input class="input" type="url" placeholder="https://zoom.us/j/…" value={draft.meeting_url ?? ""}
              onInput={e => set({ meeting_url: e.currentTarget.value })} />
          </Field>
        )}
        <div class="grid-2">
          <Field label={draft.format === "hybrid" ? "Place (on site)" : "Place"}>
            <input class="input" maxLength={160} value={draft.venue ?? ""}
              placeholder={draft.format === "online" ? "e.g. Zoom" : "e.g. LMU Klinikum, Großhadern"}
              onInput={e => set({ venue: e.currentTarget.value })} />
          </Field>
          <Field label="Show this text instead of the date" help="Optional, for events without one fixed day." helpBelow>
            <input class="input" maxLength={60} placeholder="e.g. Oct 2026 to Feb 2027" value={draft.date_label ?? ""}
              onInput={e => set({ date_label: e.currentTarget.value })} />
          </Field>
        </div>
        <Field label="Description" help="One or two sentences: what it is about, who speaks.">
          <textarea class="input" rows={3} maxLength={600} value={draft.text ?? ""}
            onInput={e => set({ text: e.currentTarget.value })} />
        </Field>
      </section>
      <section class="card stack">
        <ChipField label="Sign-up" help={SIGNUP_WAYS.find(way => way.id === signupWay)!.help}>
          {SIGNUP_WAYS.map(way => (
            <ChipButton active={signupWay === way.id} onClick={() => chooseSignupWay(way.id)}>{way.label}</ChipButton>
          ))}
        </ChipField>
        {signupWay === "link" && (
          <Field label="Link" required error={signupLinkError}>
            <input class="input" type="url" placeholder="https://…" value={draft.register_url ?? ""}
              onInput={e => set({ register_url: e.currentTarget.value })} />
          </Field>
        )}
      </section>
      {signupWay === "site" && <ConfirmationEmail event={draft} onChange={set} />}
      {row && (signupWay === "site" || signups.length > 0) && <Signups list={signups} slug={row.slug} reload={reload} />}
      <section class="card stack">
        <ImageField label="Photo" help="Shown on the event, and afterwards under “Past events”. Landscape works best."
          url={draft.image_url} file={entry.file} onFile={entry.setFile} onRemove={() => set({ image_url: null })} />
        <Field label="What is on the photo?" help="Read aloud to people who can't see it.">
          <input class="input" maxLength={300} value={draft.image_alt ?? ""}
            onInput={e => set({ image_alt: e.currentTarget.value })} />
        </Field>
      </section>
    </EntryFrame>
  );
}
