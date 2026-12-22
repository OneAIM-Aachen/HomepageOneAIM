// All application rounds with filters, and the dialog to create a new one.
import { useState } from "preact/hooks";
import { isDemoId } from "../../lib/demoMode";
import { ALL_CITIES, appInCity, appPhase, appTitle, fmtShort, PIPELINES, type AppPhase } from "../../lib/fields";
import { actorLabel, createApplication, useStore } from "../../lib/store";
import type { Account, Application, Pipeline, Submission, SubmissionStatus } from "../../lib/types";
import { IconPlus } from "../ui/Icons";
import { act, Field, Modal, PhaseChip, useParam } from "../ui/Ui";
import { PageHead, TeamShell } from "./TeamShell";

export default function ApplicationsPage() {
  const startNew = useParam("new") === "1";
  return (
    <TeamShell active="applications">
      {acc => <Applications acc={acc} startNew={startNew} />}
    </TeamShell>
  );
}

const PHASE_FILTERS: { key: AppPhase | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "upcoming", label: "Upcoming" },
  { key: "draft", label: "Draft" },
  { key: "closed", label: "Closed" },
];

function Applications({ acc, startNew }: { acc: Account; startNew: boolean }) {
  const s = useStore(x => x);
  const [creating, setCreating] = useState(startNew);
  const [phase, setPhase] = useState<AppPhase | "all">("all");
  const [location, setLocation] = useState("");
  const [program, setProgram] = useState("");
  const [semester, setSemester] = useState("");

  const inPhase = (key: AppPhase | "all") => s.applications.filter(a => key === "all" || appPhase(a) === key);
  // Latest application deadline first (demo and real mixed)
  const list = inPhase(phase)
    .filter(a => appInCity(a, location))
    .filter(a => !program || a.tags.program === program)
    .filter(a => !semester || a.tags.semester === semester)
    .sort((a, b) => b.dates.deadline.localeCompare(a.dates.deadline) || b.dates.opensAt.localeCompare(a.dates.opensAt));

  return (
    <div class="stack" style="gap:22px">
      <PageHead overline="Applications" title="Application rounds"
        sub={"Each application is one round for a program, city and semester. Create it from a blueprint, then manage "
          + "applicants through its pipeline."}
        actions={(
          <button class="btn btn--primary" onClick={() => setCreating(true)}><IconPlus width={18} />New application</button>
        )} />

      <div class="row">
        {PHASE_FILTERS.map(({ key, label }) => (
          <button class={`chip-btn ${phase === key ? "is-active" : ""}`} onClick={() => setPhase(key)}>
            {label}<span style="opacity:.7;margin-left:6px">{inPhase(key).length}</span>
          </button>
        ))}
        <span class="spacer" />
        <TagFilter label="Location" all="All locations" options={s.tagLists.locations} value={location}
          onChange={setLocation} />
        <TagFilter label="Program" all="All programs" options={s.tagLists.programs} value={program} onChange={setProgram} />
        <TagFilter label="Semester" all="All semesters" options={s.tagLists.semesters} value={semester}
          onChange={setSemester} />
      </div>

      {list.length === 0 ? (
        <div class="empty">No applications match these filters.</div>
      ) : (
        <div class="app-grid">
          {list.map(a => <Card app={a} subs={s.submissions.filter(x => x.applicationId === a.id)} />)}
        </div>
      )}

      {creating && <NewApplication acc={acc} onClose={() => setCreating(false)} />}
    </div>
  );
}

function TagFilter({ label, all, options, value, onChange }: {
  label: string; all: string; options: string[]; value: string; onChange: (value: string) => void;
}) {
  return (
    <select class="input input--sm" style="width:auto" value={value} aria-label={label}
      onChange={e => onChange(e.currentTarget.value)}>
      <option value="">{all}</option>
      {options.map(name => <option>{name}</option>)}
    </select>
  );
}

/** Coloured parts of the bar on each card */
const FUNNEL: { statuses: SubmissionStatus[]; color: string }[] = [
  { statuses: ["new"], color: "var(--color-brand-blue)" },
  { statuses: ["invited"], color: "var(--color-accent-purple)" },
  { statuses: ["accepted", "confirmed"], color: "var(--p-green)" },
  { statuses: ["rejected"], color: "#E8A0AA" },
];

function Card({ app, subs }: { app: Application; subs: Submission[] }) {
  const { program, location, semester } = app.tags;
  const share = (statuses: SubmissionStatus[]) =>
    (subs.filter(x => statuses.includes(x.status)).length / (subs.length || 1)) * 100;
  return (
    <a class="app-card" href={`/application?id=${app.id}`}>
      <div class={`app-card__img ${app.image ? "" : "app-card__img--none"}`}
        style={app.image ? `background-image:url(${app.image})` : ""}>
        <PhaseChip phase={appPhase(app)} />
        {isDemoId(app.id) && <span class="chip chip--amber" title="Made up, view only">Demo</span>}
      </div>
      <div class="app-card__body">
        <span class="app-card__title">{appTitle(app)}</span>
        <div class="app-card__meta">
          <span class="chip chip--outline">{program}</span>
          <span class="chip chip--outline">{location}</span>
          <span class="chip chip--outline">{semester}</span>
          <span class="chip chip--purple">{PIPELINES[app.pipeline].short}</span>
        </div>
        <div class="funnel" title="New · Interview · Accepted/Confirmed · Rejected">
          {FUNNEL.map(({ statuses, color }) => <span style={`width:${share(statuses)}%;background:${color}`} />)}
        </div>
        <div class="app-card__foot">
          <span><strong>{subs.length}</strong> applicants{app.spots ? ` · ${app.spots} spots` : ""}</span>
          <span>Deadline <strong>{fmtShort(app.dates.deadline)}</strong></span>
        </div>
      </div>
    </a>
  );
}

/** Program a blueprint is named after: "AIM Code" or "AIM Code – short form" → "AIM Code" */
function programInName(name: string, programs: string[]): string | undefined {
  const longestFirst = [...programs].sort((a, b) => b.length - a.length);
  return longestFirst.find(program => name.toLowerCase().includes(program.toLowerCase()));
}

function NewApplication({ acc, onClose }: { acc: Account; onClose: () => void }) {
  const { applications, blueprints, tagLists } = useStore(x => x);
  const { semesters, programs, locations } = tagLists;
  const forms = blueprints.filter(b => b.kind === "application");
  const first = forms[0];
  const [blueprintId, setBlueprintId] = useState(first?.id ?? "");
  const [semester, setSemester] = useState(semesters.find(x => x.startsWith("SS 27")) ?? semesters[0] ?? "");
  const [program, setProgram] = useState(programInName(first?.name ?? "", programs) ?? programs[0] ?? "");
  const [location, setLocation] = useState(locations.includes(acc.city) ? acc.city : locations[0] ?? "");
  const [pipeline, setPipeline] = useState<Pipeline>("interview");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  // Only one application per program, city and semester
  const existing = applications.find(({ tags }) =>
    tags.program === program && tags.location === location && tags.semester === semester);
  const complete = blueprintId && semester && program && location;

  const chooseBlueprint = (id: string, name: string) => {
    setBlueprintId(id);
    const named = programInName(name, programs);
    if (named) setProgram(named);
  };
  const create = async () => {
    setBusy(true);
    const tags = { semester, program, location };
    const id = await act(() => createApplication({ blueprintId, tags, pipeline, title, createdBy: actorLabel(acc) }));
    if (id) window.location.href = `/application?id=${id}&tab=setup&created=1`;
    else setBusy(false);
  };

  return (
    <Modal title="New application" onClose={onClose} wide>
      <div class="stack-s">
        <span class="field__label">1. Start from a blueprint</span>
        <span class="field__help">
          The blueprint's form is copied. Later changes to the blueprint don't affect this application.
        </span>
        <div class="grid-2">
          {forms.map(b => (
            <button type="button" class={`slot ${blueprintId === b.id ? "is-active" : ""}`}
              onClick={() => chooseBlueprint(b.id, b.name)}>
              <strong>{b.name}</strong>
              <span class="muted small">{b.fields.length} fields · {b.description || "No description"}</span>
            </button>
          ))}
        </div>
        <a class="small" href="/blueprints?new=1">+ Create a new blueprint first</a>
      </div>

      <div class="stack-s">
        <span class="field__label">2. Tags</span>
        <div class="grid-3">
          <Field label="Semester" required>
            <select class="input" value={semester} onChange={e => setSemester(e.currentTarget.value)}>
              {semesters.map(name => <option>{name}</option>)}
            </select>
          </Field>
          <Field label="Program" required>
            <select class="input" value={program} onChange={e => setProgram(e.currentTarget.value)}>
              {programs.map(name => <option>{name}</option>)}
            </select>
          </Field>
          <Field label="Location" required>
            <select class="input" value={location} onChange={e => setLocation(e.currentTarget.value)}>
              {locations.map(name => <option>{name}</option>)}
              <option value={ALL_CITIES}>All cities (joint round)</option>
            </select>
          </Field>
        </div>
        {location === ALL_CITIES && (
          <span class="field__help">
            A joint round counts for every city. The form asks applicants which city they're closest to, and emails are
            signed by "OneAIM".
          </span>
        )}
        <span class="field__help">Missing an option? Add it under <a href="/settings">Settings → Tags</a>.</span>
      </div>

      <div class="stack-s">
        <span class="field__label">3. Pipeline</span>
        <div class="grid-3">
          {(Object.keys(PIPELINES) as Pipeline[]).map(key => (
            <button type="button" class={`slot ${pipeline === key ? "is-active" : ""}`} onClick={() => setPipeline(key)}>
              <strong>{PIPELINES[key].label}</strong>
              <span class="muted small">{PIPELINES[key].description}</span>
            </button>
          ))}
        </div>
      </div>

      <Field label="Custom title (optional)"
        help={`Default: "${program} ${location} – ${semester}". Useful for events.`}>
        <input class="input" value={title} placeholder="e.g. Health AI Summit Frankfurt"
          onInput={e => setTitle(e.currentTarget.value)} />
      </Field>

      {existing && (
        <p class="field__error" role="alert">
          {program} {location} – {semester} already exists. <a href={`/application?id=${existing.id}`}>Open it</a> or
          choose another semester or location.
        </p>
      )}
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={busy || !!existing || !complete} onClick={create}>
          {busy ? "Creating…" : "Create application"}
        </button>
      </div>
    </Modal>
  );
}
