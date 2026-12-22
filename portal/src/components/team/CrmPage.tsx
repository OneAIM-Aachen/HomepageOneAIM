// CRM: everyone who ever applied, one profile per email address, plus event
// contacts: people who signed up for an event and asked to be kept posted
// about programs and events in that city (confirmed by email).
// (The curated network is its own site: /network.)
import { useMemo, useState } from "preact/hooks";
import type { Account, EventContact, FileRef, Person, State, SubmissionStatus, TeamMember } from "../../lib/types";
import { useStore } from "../../lib/store";
import { ROLE_LABEL } from "../../lib/teamRoles";
import { downloadFile, toCsv } from "../../lib/download";
import {
  ALL_CITIES, applicantCity, appTitle, DEGREE_OPTIONS, fmtDate, plural, SEMESTER_OPTIONS, STATUS_LABEL,
} from "../../lib/fields";
import { TeamShell, PageHead } from "./TeamShell";
import { PersonCell, SearchInput, Stat, useParam } from "../ui/Ui";
import { IconDownload, IconFile, IconMail } from "../ui/Icons";
import { companyPeriod, researchGroupText } from "../../lib/affiliations";
import { sortedUnique } from "../../lib/lists";
import { FilterSearch, matchesFilter } from "../apply/ListPicker";
import { publicationText } from "./Answers";
import { contactCities, cvsOf, PersonDrawer, type Entry } from "./PersonDrawer";
import { GroupEmailModal } from "./GroupEmailModal";

export default function CrmPage() {
  return <TeamShell active="crm">{acc => <Crm acc={acc} />}</TeamShell>;
}

// ── People ───────────────────────────────────────────────────────────────

/** One line of the list: a person and everything we know about them */
interface Row {
  person: Person;
  subs: Entry[];
  /** Asked to be kept posted about a city */
  contact?: EventContact;
  member?: TeamMember;
  latestCv?: FileRef;
}

function buildRows(s: State): Row[] {
  const apps = new Map(s.applications.map(a => [a.id, a]));
  const contacts = new Map(s.eventContacts.map(c => [c.email, c]));
  const members = new Map(s.team.map(m => [m.personId, m]));
  const subsOf = new Map<string, Entry[]>(s.people.map(p => [p.id, []]));
  for (const sub of s.submissions) {
    const app = apps.get(sub.applicationId);
    if (app) subsOf.get(sub.personId)?.push({ sub, app });
  }
  return s.people.map(person => {
    const subs = subsOf.get(person.id)!;
    return {
      person, subs,
      contact: contacts.get(person.email.toLowerCase()),
      member: members.get(person.id),
      latestCv: cvsOf(subs)[0]?.file,
    };
  });
}

/** Only on the city updates (never applied, not in the team): they agreed to emails about their city only */
const onlyCityUpdates = ({ contact, subs, member }: Row) => !!contact && !subs.length && !member;

const ACCEPTED: SubmissionStatus[] = ["accepted", "confirmed"];
const wasAccepted = (entry: Entry) => ACCEPTED.includes(entry.sub.status);

// ── Filters ──────────────────────────────────────────────────────────────

/** What the list is narrowed down to ("" = everything) */
interface Filters {
  kind: "" | "applied" | "team" | "event";
  outcome: "" | "accepted" | "pending" | "rejected";
  program: string;
  city: string;
  /** Semester of the round ("WS 26/27") */
  semester: string;
  appId: string;
  studyProgram: string;
  field: string;
  /** Semester of study ("3") */
  studySemester: string;
  degree: string;
  university: string;
  company: string;
}

/** Filters can come from the address (links from the Insights page) */
function filtersFromAddress(): Filters {
  const params = new URLSearchParams(window.location.search);
  const param = (name: string) => params.get(name) ?? "";
  return {
    kind: param("team") === "1" ? "team" : "",
    outcome: param("status") as Filters["outcome"],
    program: param("program"),
    city: param("city"),
    semester: param("round"),
    appId: param("app"),
    studyProgram: param("study"),
    field: param("field"),
    studySemester: param("sem"),
    degree: param("degree"),
    university: param("uni"),
    company: param("company"),
  };
}

const OUTCOME_STATUSES: Record<string, SubmissionStatus[]> = {
  accepted: ACCEPTED, pending: ["new", "invited"], rejected: ["rejected"],
};

/** Field of a study program */
const fieldOf = (studyProgram: string, s: State) => s.studyPrograms.find(p => p.name === studyProgram)?.category ?? "Other";

/** Lower case without accents, for the search */
const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const wordsOf = (search: string) => plain(search).split(/\s+/).filter(Boolean);

/** Every word has to match (any order), accents and capitals ignored: "müller anna" finds "Anna Muller" */
function matchesSearch(person: Person, words: string[]): boolean {
  if (!words.length) return true;
  const text = plain(`${person.name} ${person.email}`);
  return words.every(word => text.includes(word));
}

function matchesFilters(row: Row, f: Filters, s: State): boolean {
  const { person, subs, contact, member } = row;
  if (f.kind === "applied" && !subs.length) return false;
  if (f.kind === "event" && !contact) return false;
  if (f.kind === "team" && !member) return false;
  if (!matchesFilter(person.companies.map(c => c.company), f.company, s.companies)) return false;
  if (!matchesFilter(person.universities, f.university, s.universities)) return false;
  if (!matchesFilter(person.studyPrograms, f.studyProgram, s.studyPrograms)) return false;
  if (f.field && !person.studyPrograms.some(name => fieldOf(name, s) === f.field)) return false;
  if (f.studySemester && person.semester !== f.studySemester) return false;
  if (f.degree && person.degree !== f.degree) return false;
  return matchesRoundAndOutcome(row, f);
}

/** Both apply to the same application, e.g. "accepted in AIM Connect Aachen" */
function matchesRoundAndOutcome(row: Row, f: Filters): boolean {
  const byRound = !!(f.program || f.city || f.semester || f.appId);
  const inRound = byRound ? row.subs.filter(entry => matchesRound(entry, f)) : row.subs;
  if (byRound && !inRound.length && !belongsToCity(row, f)) return false;
  const statuses = OUTCOME_STATUSES[f.outcome];
  return !statuses || inRound.some(entry => statuses.includes(entry.sub.status));
}

function matchesRound({ sub, app }: Entry, f: Filters): boolean {
  // City of a joint round: the applicant's pick, or "All cities" if they didn't pick one (as in Insights)
  const city = applicantCity(app, sub.answers) || ALL_CITIES;
  return (!f.appId || app.id === f.appId)
    && (!f.program || app.tags.program === f.program)
    && (!f.city || city === f.city)
    && (!f.semester || app.tags.semester === f.semester);
}

/** City updates and team members have a city, but no program or round */
function belongsToCity({ contact, member }: Row, f: Filters): boolean {
  if (!f.city || f.program || f.semester || f.appId) return false;
  return !!contact?.anyCity || !!contact?.cities.includes(f.city) || member?.city === f.city;
}

// ── Export ───────────────────────────────────────────────────────────────

const CSV_COLUMNS: [string, (row: Row) => string][] = [
  ["Name", r => r.person.name],
  ["Email", r => r.person.email],
  ["Phone", r => r.person.phone ?? ""],
  ["LinkedIn", r => r.person.linkedin ?? ""],
  ["University affiliations", r => r.person.universities.join("; ")],
  ["Study programs", r => r.person.studyPrograms.join("; ")],
  ["Company affiliations", r => r.person.companies.map(c => `${c.company} (${c.position}, ${companyPeriod(c)})`).join("; ")],
  ["Research groups", r => r.person.researchGroups.map(researchGroupText).join("; ")],
  ["Publications", r => r.person.publications.map(publicationText).join("; ")],
  ["Semester", r => r.person.semester ?? ""],
  ["Degree", r => r.person.degree ?? ""],
  ["Applications", r => r.subs.map(x => `${appTitle(x.app)} (${STATUS_LABEL[x.sub.status]})`).join("; ")],
  ["Events", r => r.contact?.events.join("; ") ?? ""],
  ["Wants news from", r => (r.contact ? contactCities(r.contact) : "")],
];

function exportCsv(rows: Row[]) {
  const head = CSV_COLUMNS.map(([title]) => title);
  const lines = rows.map(row => CSV_COLUMNS.map(([, value]) => value(row)));
  downloadFile("oneaim-crm.csv", toCsv([head, ...lines], { newline: "\n", bom: false }), "text/csv");
}

// ── Page ─────────────────────────────────────────────────────────────────

function Crm({ acc }: { acc: Account }) {
  const s = useStore(x => x);
  const [filters, setFilters] = useState(filtersFromAddress);
  const [search, setSearch] = useState("");
  const [mailing, setMailing] = useState(false);
  const [open, setOpen] = useState(useParam("p"));

  const rows = useMemo(() => buildRows(s), [s]);
  const words = wordsOf(search);
  const shown = rows
    .filter(row => matchesSearch(row.person, words) && matchesFilters(row, filters, s))
    .sort((a, b) => a.person.name.localeCompare(b.person.name));
  const openRow = rows.find(r => r.person.id === open);
  const changeFilters = (patch: Partial<Filters>) => setFilters(old => ({ ...old, ...patch }));

  const needsCity = (r: Row) => onlyCityUpdates(r) && !filters.city && !r.contact!.anyCity;
  const mailable = shown.filter(r => !!r.person.email && !r.person.noGroupEmails && !needsCity(r));
  const leftOut = {
    noEmail: shown.filter(r => !r.person.email).length,
    unsubscribed: shown.filter(r => r.person.noGroupEmails).length,
    needsCity: shown.filter(needsCity).length,
  };

  return (
    <div class="stack" style="gap:20px">
      <PageHead overline="CRM" title="People"
        sub={"Everyone who ever applied, the team, and people from events who asked to be kept posted. One profile per person, "
          + "with the full application history. The curated network is on the network site."}
        actions={<>
          <button class="btn btn--secondary" onClick={() => exportCsv(shown)}><IconDownload width={16} />Export CSV</button>
          <button class="btn btn--primary" disabled={!mailable.length} onClick={() => setMailing(true)}
            title="Write one email to everyone matching the current filters">
            <IconMail width={16} />Email {plural(mailable.length, "person", "people")}
          </button>
        </>} />
      {mailing && (
        <GroupEmailModal people={mailable.map(r => ({ ...r.person, unsubscribeUrl: r.contact?.unsubscribeUrl }))}
          leftOut={leftOut} acc={acc} onClose={() => setMailing(false)} />
      )}

      {filters.appId && <ApplicationFilterNote appId={filters.appId} onClear={() => changeFilters({ appId: "" })} />}
      <CrmStats rows={rows} contacts={s.eventContacts.length} />
      <FilterBar s={s} search={search} onSearch={setSearch} filters={filters} onChange={changeFilters} />

      <div class="card card--flush">
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Person</th><th>Study</th><th>CV</th><th>Applications</th><th>Since</th></tr></thead>
            <tbody>{shown.map(row => <PersonRow row={row} onOpen={() => setOpen(row.person.id)} />)}</tbody>
          </table>
        </div>
        {shown.length === 0 && <div class="empty" style="border:none">Nobody matches these filters.</div>}
      </div>
      <p class="muted small">
        {shown.length} of {rows.length} people. Green = accepted/confirmed, blue = in progress, gray = rejected, purple = city
        updates.
      </p>

      {openRow && <PersonDrawer {...openRow} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ApplicationFilterNote({ appId, onClear }: { appId: string; onClear: () => void }) {
  const app = useStore(x => x.applications.find(a => a.id === appId));
  return (
    <div class="row" style="margin-bottom:-6px">
      <span class="chip chip--blue">Application: {app ? appTitle(app) : "unknown"}</span>
      <button class="btn btn--ghost btn--sm" onClick={onClear}>Show all applications</button>
    </div>
  );
}

function CrmStats({ rows, contacts }: { rows: Row[]; contacts: number }) {
  const universities = new Set(rows.flatMap(r => r.person.universities));
  return (
    <div class="stats">
      <Stat value={rows.length} label="People" />
      <Stat value={rows.filter(r => r.subs.some(wasAccepted)).length} label="Participants" note="accepted at least once" />
      <Stat value={rows.filter(r => r.subs.length > 1).length} label="Applied more than once" />
      <Stat value={contacts} label="City updates" note="asked to be kept posted" />
      <Stat value={universities.size} label="Universities" />
    </div>
  );
}

// ── Filter bar ───────────────────────────────────────────────────────────


function FilterBar({ s, search, onSearch, filters: f, onChange }: {
  s: State; search: string; onSearch: (text: string) => void; filters: Filters; onChange: (patch: Partial<Filters>) => void;
}) {
  // Offered: only what someone in the list really has
  const studyPrograms = sortedUnique(s.people.flatMap(p => p.studyPrograms));
  const universities = sortedUnique(s.people.flatMap(p => p.universities));
  const companies = sortedUnique(s.people.flatMap(p => p.companies.map(c => c.company)));
  const fields = sortedUnique(s.studyPrograms.map(p => p.category));
  const aliasesOf = (list: { name: string; aliases: string[] }[], name: string) => list.find(x => x.name === name)?.aliases;
  return (
    <>
      <div class="row">
        <div style="position:relative;flex:1;min-width:220px">
          <SearchInput value={search} onInput={onSearch} placeholder="Search name or email…" label="Search people" />
        </div>
        <select class="input input--sm" style="width:auto" aria-label="Who" value={f.kind}
          onChange={e => onChange({ kind: e.currentTarget.value as Filters["kind"] })}>
          <option value="">Everyone</option>
          <option value="applied">Applicants</option>
          <option value="team">Team members</option>
          <option value="event">City updates</option>
        </select>
        <FilterSelect all="All programs" value={f.program} options={s.tagLists.programs}
          onChange={program => onChange({ program })} />
        <FilterSelect all="All locations" value={f.city} options={[...s.tagLists.locations, ALL_CITIES]}
          onChange={city => onChange({ city })} />
        <FilterSelect all="All semesters" value={f.semester} options={s.tagLists.semesters}
          onChange={semester => onChange({ semester })} />
        <FilterSelect all="All fields" value={f.field} options={fields} onChange={field => onChange({ field })} />
        <FilterSelect all="Any semester" value={f.studySemester} options={SEMESTER_OPTIONS}
          onChange={studySemester => onChange({ studySemester })} />
        <FilterSelect all="Any degree" value={f.degree} options={DEGREE_OPTIONS} onChange={degree => onChange({ degree })} />
        <select class="input input--sm" style="width:auto" aria-label="Outcome" value={f.outcome}
          onChange={e => onChange({ outcome: e.currentTarget.value as Filters["outcome"] })}>
          <option value="">Any outcome</option>
          <option value="accepted">Accepted / confirmed</option>
          <option value="pending">In progress</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>
      <div class="row">
        <FilterSearch label="Study program" value={f.studyProgram} onChange={studyProgram => onChange({ studyProgram })}
          options={studyPrograms.map(name => ({ name, group: fieldOf(name, s) }))} />
        <FilterSearch label="University" value={f.university} onChange={university => onChange({ university })}
          options={universities.map(name => ({ name, terms: aliasesOf(s.universities, name) }))} />
        <FilterSearch label="Company" value={f.company} onChange={company => onChange({ company })}
          options={companies.map(name => ({ name, terms: aliasesOf(s.companies, name) }))} />
      </div>
    </>
  );
}

/** `all`: text of the first choice, which switches the filter off */
function FilterSelect({ all, value, options, onChange }: {
  all: string; value: string; options: string[]; onChange: (value: string) => void;
}) {
  return (
    <select class="input input--sm" style="width:auto" aria-label={all} value={value}
      onChange={e => onChange(e.currentTarget.value)}>
      <option value="">{all}</option>
      {options.map(o => <option>{o}</option>)}
    </select>
  );
}

// ── Table ────────────────────────────────────────────────────────────────

function PersonRow({ row, onOpen }: { row: Row; onOpen: () => void }) {
  const { person: p, subs, contact, member, latestCv } = row;
  return (
    <tr class="is-clickable" onClick={onOpen}>
      <td>
        <PersonCell name={p.name} photo={member?.photo} sub={p.email || "No email yet"}
          badge={member ? <TeamChip member={member} /> : null} />
      </td>
      <td>
        <span style="color:var(--color-text-heading)">{p.studyPrograms.join(", ") || "–"}</span><br />
        <span class="muted small">{p.universities.join(", ")}</span>
      </td>
      <td>
        {latestCv
          ? <span class="chip chip--blue" title={latestCv.fileName}><IconFile width={14} />CV</span>
          : <span class="muted small">–</span>}
      </td>
      <td>
        <div class="row" style="gap:6px">
          {subs.map(entry => <ApplicationChip entry={entry} />)}
          {contact && <CityUpdatesChip contact={contact} />}
        </div>
      </td>
      <td class="muted small">{fmtDate(p.firstSeen)}</td>
    </tr>
  );
}

function TeamChip({ member: m }: { member: TeamMember }) {
  return (
    <span class="chip chip--purple" title={`${ROLE_LABEL[m.role]}, OneAIM ${m.city}`}>
      {m.status === "alumni" ? "Alumni" : "Team"} · {m.city}
    </span>
  );
}

function chipColor(entry: Entry): string {
  if (wasAccepted(entry)) return "chip--green";
  return entry.sub.status === "rejected" ? "chip--gray" : "chip--blue";
}

function ApplicationChip({ entry }: { entry: Entry }) {
  const { sub, app } = entry;
  const { program, location, semester } = app.tags;
  return (
    <span class={`chip ${chipColor(entry)}`} title={`${appTitle(app)}: ${STATUS_LABEL[sub.status]}`}>
      {program.replace("AIM ", "")} · {location} · {semester}
    </span>
  );
}

function CityUpdatesChip({ contact }: { contact: EventContact }) {
  const cities = contactCities(contact);
  const events = contact.events.length ? `. Events: ${contact.events.join(", ")}` : "";
  return <span class="chip chip--purple" title={`Keep me posted: ${cities}${events}`}>Updates · {cities}</span>;
}
