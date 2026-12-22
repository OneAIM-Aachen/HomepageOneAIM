// Insights: statistics on the network and the selection process.
// Everything is computed in the browser from the data the team area already
// loads (people, submissions, applications); no extra database queries.
// The charts are in insights/.
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Application, Person } from "../../lib/types";
import { usePeopleById, useStore } from "../../lib/store";
import { ALL_CITIES, appInCity, applicantCity, appTitle, DEGREE_OPTIONS, fmtDate, SEMESTER_OPTIONS } from "../../lib/fields";
import { downloadFile, toCsv } from "../../lib/download";
import { countValues, groupBy, percent } from "../../lib/lists";
import { TeamShell, PageHead } from "./TeamShell";
import { Stat } from "../ui/Ui";
import { IconDownload } from "../ui/Icons";
import { AcceptanceByUniversity, BarList, ChartHead, type BarRow } from "./insights/bars";
import { CrossTable } from "./insights/CrossTable";
import { isAccepted, isDecided, matchesStatus, percentText, type Entry, type Status } from "./insights/entries";
import { Funnel } from "./insights/Funnel";
import { RepeatApplicants } from "./insights/RepeatApplicants";
import { Trends } from "./insights/Trends";

export default function InsightsPage() {
  return <TeamShell active="insights">{() => <Insights />}</TeamShell>;
}

/** Everything someone sent, with the application and the person */
function useEntries(): Entry[] {
  const submissions = useStore(s => s.submissions);
  const applications = useStore(s => s.applications);
  const people = usePeopleById();
  return useMemo(() => {
    const appById = new Map(applications.map(a => [a.id, a]));
    return submissions.flatMap(sub => {
      const app = appById.get(sub.applicationId);
      const person = people.get(sub.personId);
      if (!app || !person) return [];
      return [{ sub, app, person, city: applicantCity(app, sub.answers) || ALL_CITIES }];
    });
  }, [submissions, applications, people]);
}

/** Empty = no filter. The names are those of the CRM's address, so a click on a bar opens the same people there. */
interface Filters { city: string; program: string; round: string; status: Status; app: string }
const NO_FILTERS: Filters = { city: "", program: "", round: "", status: "", app: "" };

const STATUS_OPTIONS: { id: Status; label: string; short: string }[] = [
  { id: "", label: "All applicants", short: "all statuses" },
  { id: "accepted", label: "Accepted / confirmed", short: "accepted/confirmed" },
  { id: "pending", label: "In progress", short: "in progress" },
  { id: "rejected", label: "Rejected", short: "rejected" },
];

/** People per value, most frequent first or in the given order; several values per person count in each of them */
function countPeople(people: Person[], valuesOf: (p: Person) => string[], order?: string[]): BarRow[] {
  const counts = countValues(people.flatMap(p => [...new Set(valuesOf(p))]));
  if (order) return order.filter(label => counts.has(label)).map(label => ({ label, value: counts.get(label)! }));
  return [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

function distributionsOf(people: Person[], fieldOf: (studyProgram: string) => string) {
  return {
    university: countPeople(people, p => p.universities),
    field: countPeople(people, p => p.studyPrograms.map(fieldOf)),
    program: countPeople(people, p => p.studyPrograms),
    degree: countPeople(people, p => (p.degree ? [p.degree] : []), DEGREE_OPTIONS),
    semester: countPeople(people, p => (p.semester ? [p.semester] : []), SEMESTER_OPTIONS),
  };
}
type Distributions = ReturnType<typeof distributionsOf>;

function downloadCsv(by: Distributions, peopleCount: number, { city, program, round }: Filters) {
  const blocks: [name: string, rows: BarRow[]][] = [
    ["University affiliations", by.university], ["Field", by.field], ["Study program", by.program],
    ["Degree level", by.degree], ["Semester", by.semester],
  ];
  const rows = blocks.flatMap(([name, list]) =>
    list.map(r => [name, r.label, r.value, `${percent(r.value, peopleCount)}%`]));
  const csv = toCsv([["Dimension", "Value", "People", "Share of people"], ...rows], { newline: "\n", bom: false });
  const name = ["oneaim-insights", city, program, round.replace(/\W+/g, "")].filter(Boolean).join("-");
  downloadFile(`${name}.csv`, csv, "text/csv");
}

/** The filters in words, for the printed page */
function describe({ city, program, round, status }: Filters, app?: Application): string {
  return [
    app && appTitle(app),
    city || "All cities",
    program || "all programs",
    round || "all rounds",
    STATUS_OPTIONS.find(o => o.id === status)!.short,
  ].filter(Boolean).join(" · ");
}

const semesterLabel = (semester: string) => (/^\d/.test(semester) ? `${semester}. semester` : semester);

function Insights() {
  const applications = useStore(s => s.applications);
  const studyPrograms = useStore(s => s.studyPrograms);
  const all = useEntries();
  const [filters, setFilters] = useState(NO_FILTERS);
  const { city, program, round, status, app } = filters;
  const set = (change: Partial<Filters>) => setFilters(old => ({ ...old, ...change }));

  const fieldByProgram = useMemo(() => new Map(studyPrograms.map(p => [p.name, p.category])), [studyPrograms]);
  const fieldOf = (studyProgram: string) => fieldByProgram.get(studyProgram) ?? "Other";

  const entries = all.filter(e =>
    (!city || e.city === city)
    && (!program || e.app.tags.program === program)
    && (!round || e.app.tags.semester === round)
    && (!app || e.app.id === app)
    && matchesStatus(e, status));

  // Applications to choose from: those with applicants that match city / program / round, newest first
  const withApplicants = new Set(all.map(e => e.app.id));
  const appOptions = applications
    .filter(a => withApplicants.has(a.id) && appInCity(a, city))
    .filter(a => (!program || a.tags.program === program) && (!round || a.tags.semester === round))
    .sort((a, b) => b.dates.opensAt.localeCompare(a.dates.opensAt));
  // A chosen application that no longer fits the other filters is dropped
  const appStillFits = !app || appOptions.some(a => a.id === app);
  useEffect(() => { if (!appStillFits) set({ app: "" }); }, [appStillFits]);

  const people = [...new Map(entries.map(e => [e.person.id, e.person])).values()];
  const by = distributionsOf(people, fieldOf);
  const decided = entries.filter(e => e.app.pipeline !== "instant" && isDecided(e));
  const entriesByPerson = groupBy(all, e => e.person.id);
  const histories = people.map(p => entriesByPerson.get(p.id)!);
  const repeated = histories.filter(list => list.length > 1).length;

  /** Address of the CRM with the current filters and one more */
  const crmLink = (name: string) => (value: string) => {
    const chosen = Object.entries(filters).filter(([, v]) => v);
    return `/crm?${new URLSearchParams([...chosen, [name, value]])}`;
  };

  const shareOfPeople = `Share of ${people.length} people`;

  return (
    <div class="stack insights" style="gap:22px">
      <PageHead overline="Insights" title="Numbers & trends"
        sub="Who applies, who gets in, and how it develops. Counts are people, unless a chart says applications."
        actions={<>
          <button class="btn btn--secondary" onClick={() => downloadCsv(by, people.length, filters)}>
            <IconDownload width={16} />Export CSV
          </button>
          <button class="btn btn--secondary" onClick={() => window.print()}>Print / PDF</button>
        </>} />

      <FilterRow filters={filters} onChange={set} appOptions={appOptions} />
      <p class="print-only muted">{describe(filters, applications.find(a => a.id === app))}</p>

      {entries.length === 0 && (
        <div class="empty">
          {all.length ? "No applicants match these filters." : "No applicants yet. The numbers fill in as soon as people apply."}
        </div>
      )}
      {entries.length > 0 && (
        <>
          <div class="stats">
            <Stat value={entries.length} label="Applications" note={`${people.length} people`} />
            <Stat value={percentText(decided.filter(isAccepted).length, decided.length)} label="Acceptance rate"
              note={`of ${decided.length} decided applications`} />
            <Stat value={by.university.length} label="Universities" note={`${by.field.length} fields of study`} />
            <Stat value={percentText(repeated, people.length)} label="Applied more than once"
              note={`${repeated} of ${people.length} people`} />
          </div>

          <section class="card stack">
            <ChartHead title="Selection funnel"
              sub={"Applications that reached each stage. Events with direct registration have no interview stage; a confirmed "
                + "registration counts as accepted."} />
            <Funnel entries={entries} />
          </section>

          <div class="grid-2" style="align-items:start">
            <section class="card stack">
              <ChartHead title="University affiliations"
                sub={`${shareOfPeople}. Several per person, so shares add up to more than 100%.`} />
              <BarList rows={by.university} total={people.length} limit={12} href={crmLink("uni")} />
            </section>
            <section class="card stack">
              <ChartHead title="Fields of study"
                sub={`${shareOfPeople}, grouped by field. Double degrees count in each field.`} />
              <BarList rows={by.field} total={people.length} href={crmLink("field")} />
              <ChartHead title="Study programs" />
              <BarList rows={by.program} total={people.length} limit={10} href={crmLink("study")} />
            </section>
            <section class="card stack">
              <ChartHead title="Degree level" sub={`${shareOfPeople}.`} />
              <BarList rows={by.degree} total={people.length} href={crmLink("degree")} />
            </section>
            <section class="card stack">
              <ChartHead title="Current semester" sub={`${shareOfPeople}.`} />
              <BarList rows={by.semester} total={people.length} display={semesterLabel} href={crmLink("sem")} />
            </section>
          </div>

          <section class="card stack">
            <ChartHead title="Acceptance by university"
              sub="Decided applications per university affiliation (at least 3). Shows which universities make it through." />
            <AcceptanceByUniversity decided={decided} />
          </section>

          <section class="card stack">
            <ChartHead title="Applications per round"
              sub="Number of applications per semester and city (ignores the round and city filters)." />
            <Trends entries={all.filter(e => (!program || e.app.tags.program === program) && matchesStatus(e, status))} />
          </section>

          <CrossTable entries={entries} fieldOf={fieldOf} />

          <section class="card stack">
            <ChartHead title="Repeat applicants"
              sub="People in the current selection who applied more than once (across all rounds)." />
            <RepeatApplicants histories={histories} />
          </section>
        </>
      )}
    </div>
  );
}

function FilterRow({ filters, onChange, appOptions }: {
  filters: Filters; onChange: (change: Partial<Filters>) => void; appOptions: Application[];
}) {
  const { locations, programs, semesters } = useStore(s => s.tagLists);
  const named = (labels: string[]) => labels.map(label => ({ id: label, label }));
  // Two rounds with the same title (e.g. two AIM Connect Munich rounds in one semester)
  // are told apart by their opening date.
  const titles = countValues(appOptions.map(appTitle));
  const apps = appOptions.map(a => {
    const title = appTitle(a);
    return { id: a.id, label: titles.get(title)! > 1 ? `${title} · opens ${fmtDate(a.dates.opensAt)}` : title };
  });
  const anyApp = appOptions.length ? `All applications (${appOptions.length})` : "All applications";
  return (
    <div class="row no-print">
      <FilterSelect label="City" value={filters.city} onChange={city => onChange({ city })}
        options={[{ id: "", label: "All cities" }, ...named(locations)]} />
      <FilterSelect label="Program" value={filters.program} onChange={program => onChange({ program })}
        options={[{ id: "", label: "All programs" }, ...named(programs)]} />
      <FilterSelect label="Round" value={filters.round} onChange={round => onChange({ round })}
        options={[{ id: "", label: "All rounds" }, ...named(semesters)]} />
      <FilterSelect label="Application" value={filters.app} onChange={app => onChange({ app })}
        options={[{ id: "", label: anyApp }, ...apps]} />
      <FilterSelect label="Status" value={filters.status} onChange={status => onChange({ status: status as Status })}
        options={STATUS_OPTIONS} />
      {Object.values(filters).some(Boolean) && (
        <button class="btn btn--ghost btn--sm" onClick={() => onChange(NO_FILTERS)}>Reset filters</button>
      )}
    </div>
  );
}

function FilterSelect({ label, value, options, onChange }: {
  label: string; value: string; options: { id: string; label: string }[]; onChange: (id: string) => void;
}) {
  return (
    <select class="input input--sm" style="width:auto" value={value} aria-label={label}
      onChange={e => onChange(e.currentTarget.value)}>
      {options.map(o => <option value={o.id}>{o.label}</option>)}
    </select>
  );
}
