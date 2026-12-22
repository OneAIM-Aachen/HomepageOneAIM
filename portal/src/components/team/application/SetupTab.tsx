// Tab "Setup & dates": title and tags, dates, spots and fee, partners on the
// city page, and deleting the application.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  ALL_CITIES, appTitle, CURRENCIES, feeValue, firstDate, isAllCities, parseFee, PIPELINES,
} from "../../../lib/fields";
import { same } from "../../../lib/same";
import { deleteApplication, saveApplication, useStore } from "../../../lib/store";
import type { Application, Pipeline, Tags } from "../../../lib/types";
import { DateInput, useUnfinished } from "../../ui/DateInput";
import { IconTrash } from "../../ui/Icons";
import { actOk, confirmDialog, Field, SaveBar } from "../../ui/Ui";
import { CityProgramPartners } from "../BatchPartners";
import { dateProblems, programDateProblems } from "./dateProblems";
import { ProgramDates } from "./ProgramDates";

export function SetupTab({ app, subCount, onDraft }: {
  app: Application; subCount: number;
  /** Unsaved changes, for the form preview (null = none) */
  onDraft: (draft: Partial<Application> | null) => void;
}) {
  const [draft, setDraft] = useState<Application>(structuredClone(app));
  const [busy, setBusy] = useState(false);
  const unfinished = useUnfinished();
  const root = useRef<HTMLDivElement>(null);
  const change = (patch: Partial<Application>) => setDraft(d => ({ ...d, ...patch }));
  const changeDate = (key: keyof Application["dates"], value: string) =>
    setDraft(d => ({ ...d, dates: { ...d.dates, [key]: value || undefined } }));

  // "Published" is switched in the header; Setup never overwrites it
  const toSave = { ...draft, published: app.published };
  const dirty = !same(toSave, app);
  useEffect(() => { onDraft(dirty ? draft : null); }, [draft, dirty]);
  useEffect(() => () => onDraft(null), []);

  const { dates } = draft;
  const dateErrors = dateProblems(draft);
  const deadlineTooEarly = !!dates.deadline && !!dates.opensAt && dates.deadline < dates.opensAt;
  // No currency needed for an empty fee or 0 ("Free")
  const fee = parseFee(draft.fee);
  const currencyMissing = Number(fee.amount) > 0 && !fee.currency;
  const generalProblems = [unfinished.any, !dates.opensAt, !dates.deadline, deadlineTooEarly, currencyMissing];
  const problems = generalProblems.filter(Boolean).length + Object.keys(dateErrors).length
    + draft.schedule.flatMap(date => Object.keys(programDateProblems(date))).length;

  /** Scrolls to the first highlighted field when saving is blocked */
  const showProblem = () => {
    const el = root.current?.querySelector<HTMLElement>(".field__error, .input--invalid, [role=alert]");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.closest(".field")?.querySelector<HTMLElement>("input, select, textarea")?.focus({ preventScroll: true });
  };
  const save = async () => {
    if (problems > 0) {
      showProblem();
      return false;
    }
    setBusy(true);
    const saved = await actOk(() => saveApplication(toSave), "Application saved");
    setBusy(false);
    return saved;
  };

  let deadlineError: string | undefined;
  if (!dates.deadline) deadlineError = "Required.";
  else if (deadlineTooEarly) deadlineError = "Deadline is before the opening date.";
  const dateInput = (key: keyof Application["dates"]) =>
    <DateInput value={dates[key]} onChange={v => changeDate(key, v)} onUnfinished={unfinished.report} />;

  return (
    <div class="stack" style="gap:20px" ref={root}>
      <TitleAndTags draft={draft} locked={subCount > 0} onChange={change} />

      <section class="card stack">
        <div class="stack-s">
          <h3>Application dates</h3>
          <p class="muted small">Shown on one-aim.org and at the top of the form.</p>
        </div>
        <div class="grid-3">
          <Field label="Applications open" required error={dates.opensAt ? undefined : "Required."}>
            {dateInput("opensAt")}
          </Field>
          <Field label="Deadline" required error={deadlineError} helpBelow
            help="Applications close at 23:59 (German time) on this day.">{dateInput("deadline")}</Field>
          {draft.pipeline !== "instant" && (
            <Field label="Final decision by" required error={dateErrors.decisionBy}>{dateInput("decisionBy")}</Field>
          )}
          {draft.pipeline === "interview" && (
            <Field label="Interviews from" required error={dateErrors.interviewsFrom}>{dateInput("interviewsFrom")}</Field>
          )}
          {draft.pipeline === "interview" && (
            <Field label="Interviews to" required error={dateErrors.interviewsTo}>{dateInput("interviewsTo")}</Field>
          )}
        </div>
      </section>

      <ProgramDates dates={draft.schedule} error={dateErrors.startsAt} onUnfinished={unfinished.report}
        onChange={schedule => change({ schedule, dates: { ...dates, startsAt: firstDate(schedule) } })} />

      <SpotsAndFee draft={draft} currencyMissing={currencyMissing} onChange={change} />

      {draft.tags.program === "AIM Connect" && !isAllCities(app) && <Partners app={app} draft={draft} />}

      <SaveBar dirty={dirty} label="Unsaved changes" disabled={problems > 0} busy={busy}
        onSave={save} onDiscard={() => setDraft(structuredClone(app))}>
        {problems > 0 && (
          <button class="btn btn--ghost btn--sm" onClick={showProblem}>
            {problems === 1 ? "1 field needs attention" : `${problems} fields need attention`}
          </button>
        )}
      </SaveBar>

      <DeleteSection app={app} subCount={subCount} />
    </div>
  );
}

interface SectionProps { draft: Application; onChange: (patch: Partial<Application>) => void }

function TitleAndTags({ draft, locked, onChange }: SectionProps & {
  /** Someone has applied: the pipeline can't change any more */
  locked: boolean;
}) {
  const tagLists = useStore(s => s.tagLists);
  const tagSelect = (label: string, tag: keyof Tags, options: string[], extra?: ComponentChildren) => (
    <Field label={label} required>
      <select class="input" value={draft.tags[tag]}
        onChange={e => onChange({ tags: { ...draft.tags, [tag]: e.currentTarget.value } })}>
        {options.map(t => <option>{t}</option>)}
        {extra}
      </select>
    </Field>
  );
  return (
    <section class="card stack">
      <h3>Title & tags</h3>
      <div class="grid-2">
        <Field label="Custom title" help="Leave empty for the default title.">
          <input class="input" value={draft.title ?? ""} placeholder={appTitle({ tags: draft.tags })}
            onInput={e => onChange({ title: e.currentTarget.value || undefined })} />
        </Field>
        <Field label="Pipeline"
          help={locked ? "Locked: applicants have already submitted." : PIPELINES[draft.pipeline].description}>
          <select class="input" disabled={locked} value={draft.pipeline}
            onChange={e => onChange({ pipeline: e.currentTarget.value as Pipeline })}>
            {Object.entries(PIPELINES).map(([key, info]) => <option value={key}>{info.label}</option>)}
          </select>
        </Field>
      </div>
      <div class="grid-3">
        {tagSelect("Semester", "semester", tagLists.semesters)}
        {tagSelect("Program", "program", tagLists.programs)}
        {tagSelect("Location", "location", tagLists.locations,
          <option value={ALL_CITIES}>All cities (joint round)</option>)}
      </div>
      {isAllCities(draft) && (
        <p class="field__help">
          Joint round: it counts for every city and shows on every city page. The form asks applicants which city they're
          closest to (added automatically when you save), and emails are signed by “OneAIM”.
        </p>
      )}
    </section>
  );
}

function SpotsAndFee({ draft, currencyMissing, onChange }: SectionProps & { currencyMissing: boolean }) {
  const fee = parseFee(draft.fee);
  const paid = Number(fee.amount) > 0;
  return (
    <section class="card stack">
      <h3>Spots & fee</h3>
      <div class="grid-3">
        <Field label="Spots">
          <input class="input" type="number" min={0} value={draft.spots ?? ""}
            onInput={e => onChange({ spots: Number(e.currentTarget.value) || undefined })} />
        </Field>
        <Field label="Participation fee" help="Shown on the form. Leave empty if there's no fee; 0 shows “Free”." helpBelow>
          <input class="input" type="number" min={0} step="0.01" placeholder="e.g. 50" value={fee.amount}
            onInput={e => onChange({ fee: feeValue(e.currentTarget.value, fee.currency) })} />
        </Field>
        <Field label="Currency" required={paid} error={currencyMissing ? "Please select the currency." : undefined}>
          <select class={`input ${currencyMissing ? "input--invalid" : ""}`} value={fee.currency} disabled={!paid}
            onChange={e => onChange({ fee: feeValue(fee.amount, e.currentTarget.value) })}>
            <option value="">Select currency…</option>
            {CURRENCIES.map(([code, label]) => <option value={code}>{label}</option>)}
          </select>
        </Field>
      </div>
      {paid && (
        <Field label="What's included" helpBelow
          help={"One item per line, e.g. “Accommodation for 2 nights in Berlin”. "
            + "Shown in the fee box on the city page while applications are open."}>
          <textarea class="input" rows={4} value={draft.feeIncludes ?? ""}
            placeholder={"Accommodation for 2 nights in Berlin\nAll partner visits\nAll other material costs"}
            onInput={e => onChange({ feeIncludes: e.currentTarget.value || undefined })} />
        </Field>
      )}
    </section>
  );
}

/** AIM Connect only: who is part of this batch, with a preview that already uses the unsaved dates */
function Partners({ app, draft }: { app: Application; draft: Application }) {
  const { dates } = draft;
  const round = {
    schedule: draft.schedule,
    opens_at: dates.opensAt || null,
    deadline: dates.deadline || null,
    interviews_from: dates.interviewsFrom ?? null,
    interviews_to: dates.interviewsTo ?? null,
    decision_by: dates.decisionBy ?? null,
    fee: draft.fee ?? null,
    fee_includes: draft.feeIncludes ?? null,
  };
  return (
    <section class="card stack" id="partners">
      <div class="stack-s">
        <h3>Partners on the city page</h3>
        <p class="muted small">
          Who is part of this batch: at the kickoff, the semester visits and the Makeathon / Summit. Partners are saved as
          soon as you leave a field (separately from the Save button below); the preview already uses the dates above.
        </p>
      </div>
      <CityProgramPartners location={app.tags.location} semester={app.tags.semester} round={round} />
    </section>
  );
}

function DeleteSection({ app, subCount }: { app: Application; subCount: number }) {
  const remove = async () => {
    const submissions = subCount === 1 ? "its 1 submission" : `all ${subCount} submissions`;
    const ok = await confirmDialog({
      title: "Delete application?", danger: true, confirmLabel: "Delete application",
      message: [
        `Do you really want to delete "${appTitle(app)}"?`,
        subCount > 0 && `This also deletes ${submissions} with answers, interview bookings and comments. `
          + "The applicants stay in the network database.",
        "This can't be undone.",
      ].filter(Boolean).join("\n\n"),
    });
    if (ok && await actOk(() => deleteApplication(app.id), "Application deleted")) window.location.href = "/applications";
  };
  return (
    <section class="card row row--between">
      <div>
        <h3>Delete application</h3>
        <p class="muted small">Removes the round and its submissions. People stay in the network database.</p>
      </div>
      <button class="btn btn--danger" onClick={remove}><IconTrash width={16} />Delete</button>
    </section>
  );
}
