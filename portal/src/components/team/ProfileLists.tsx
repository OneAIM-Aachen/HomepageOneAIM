// Settings: the lists of universities, study programs and companies people pick
// from in forms, and the values they typed in themselves ("Other").
import type { ComponentChildren } from "preact";
import { useMemo, useState } from "preact/hooks";
import type { ListCompany, ListStudyProgram, ListUniversity, Person } from "../../lib/types";
import {
  addCompany, addStudyProgram, addUniversity, mergeProfileValue, removeListEntry, removeProfileValue, useStore,
  type ListKind,
} from "../../lib/store";
import { plural } from "../../lib/fields";
import { countValues, sortedUnique } from "../../lib/lists";
import { act, confirmDialog } from "../ui/Ui";
import { IconX } from "../ui/Icons";
import { ListPicker, type PickerOption } from "../apply/ListPicker";

export function ProfileLists() {
  return (
    <>
      <div class="stack-s">
        <h2>Universities, study programs & companies</h2>
        <p class="muted small">
          The choices for “University affiliations”, “Study program(s)”, and “Company affiliations” in forms (research groups
          are free text with a university from this list). Applicants can pick several, or “Other (please specify)”; those
          entries appear below: make a new list entry from them, merge them into an existing one, or deny them.
        </p>
      </div>
      <div class="grid-2" style="align-items:start">
        <UniversityCard />
        <StudyProgramCard />
      </div>
      <CompanyCard />
    </>
  );
}

/** What differs between the lists. `groupLabel`: what an entry needs besides its name */
const KINDS: Record<ListKind, {
  groupLabel: string;
  valuesOf: (p: Person) => string[];
  add: (name: string, group: string, city: string) => Promise<unknown>;
}> = {
  university: {
    groupLabel: "Country",
    valuesOf: p => p.universities,
    add: (name, country, city) => addUniversity(name, city, country),
  },
  studyProgram: { groupLabel: "Field", valuesOf: p => p.studyPrograms, add: addStudyProgram },
  company: { groupLabel: "Sector", valuesOf: p => [...new Set(p.companies.map(c => c.company))], add: addCompany },
};

/** How many people have each value in their profile */
function useCounts(kind: ListKind): Map<string, number> {
  const people = useStore(x => x.people);
  return useMemo(() => countValues(people.flatMap(KINDS[kind].valuesOf)), [people, kind]);
}


// ── The three lists ──────────────────────────────────────────────────────

/** Most universities shown at once (the list has about 5,000) */
const MAX_UNIVERSITIES = 200;

function UniversityCard() {
  const universities = useStore(x => x.universities);
  const counts = useCounts("university");
  const countries = useMemo(() => sortedUnique(universities.map(u => u.country ?? "").filter(Boolean)), [universities]);
  const options = useMemo(
    () => universities.map(u => ({ name: u.name, hint: u.country ?? u.city, terms: u.aliases })), [universities],
  );
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");

  const text = search.trim().toLowerCase();
  const shown = useMemo(() => {
    const matches = (u: ListUniversity) =>
      [u.name, ...u.aliases, u.country ?? ""].some(t => t.toLowerCase().includes(text));
    return universities.filter(u => (text ? matches(u) : counts.has(u.name))).slice(0, MAX_UNIVERSITIES);
  }, [text, universities, counts]);

  const add = async (e: Event) => {
    e.preventDefault();
    await act(() => addUniversity(name, city, country), `Added ${name}`);
    setName("");
    setCity("");
  };
  return (
    <ListCard title="Universities" count={universities.length} search={search} onSearch={setSearch}
      placeholder="Search name, local name, abbreviation or country…">
      <div class="list-box">
        {!text && (
          <p class="muted small" style="padding:6px 8px">
            {shown.length ? "Universities people chose so far. Search to see all." : "Search to see the list."}
          </p>
        )}
        {shown.map(u => <ListRow kind="university" entry={u} hint={u.country ?? u.city} people={counts.get(u.name) ?? 0} />)}
      </div>
      <form class="row" style="flex-wrap:nowrap" onSubmit={add}>
        <input class="input input--sm" placeholder="New university" aria-label="New university" value={name}
          onInput={e => setName(e.currentTarget.value)} />
        <input class="input input--sm" style="max-width:110px" placeholder="City" aria-label="City" value={city}
          onInput={e => setCity(e.currentTarget.value)} />
        <GroupSelect label="Country" groups={countries} value={country} onChange={setCountry} />
        <button class="btn btn--secondary btn--sm" disabled={!name.trim() || !city.trim() || !country.trim()}
          title={city.trim() && country.trim() ? "" : "City and country are required"}>Add</button>
      </form>
      <UnlistedValues kind="university" counts={counts} options={options} groups={countries} />
    </ListCard>
  );
}

function StudyProgramCard() {
  const programs = useStore(x => x.studyPrograms);
  const counts = useCounts("studyProgram");
  const fields = useMemo(() => sortedUnique(programs.map(p => p.category)), [programs]);
  const options = useMemo(() => programs.map(p => ({ name: p.name, hint: p.category })), [programs]);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [field, setField] = useState("");

  const matches = (p: ListStudyProgram) => p.name.toLowerCase().includes(search.toLowerCase());
  const add = async (e: Event) => {
    e.preventDefault();
    await act(() => addStudyProgram(name, field), `Added ${name}`);
    setName("");
  };
  return (
    <ListCard title="Study programs" count={programs.length} search={search} onSearch={setSearch} placeholder="Search…">
      <GroupedList groups={fields} entries={programs.filter(matches)} row={p => (
        <ListRow kind="studyProgram" entry={p} people={counts.get(p.name) ?? 0} />
      )} />
      <form class="row" style="flex-wrap:nowrap" onSubmit={add}>
        <input class="input input--sm" placeholder="New study program" aria-label="New study program" value={name}
          onInput={e => setName(e.currentTarget.value)} />
        <GroupSelect label="Field" groups={fields} value={field} onChange={setField} />
        <button class="btn btn--secondary btn--sm" disabled={!name.trim() || !field.trim()}
          title={field.trim() ? "" : "Choose a field first"}>Add</button>
      </form>
      <UnlistedValues kind="studyProgram" counts={counts} options={options} groups={fields} />
    </ListCard>
  );
}

function CompanyCard() {
  const companies = useStore(x => x.companies);
  const counts = useCounts("company");
  const sectors = useMemo(() => sortedUnique(companies.map(c => c.category)), [companies]);
  const options = useMemo(
    () => companies.map(c => ({ name: c.name, hint: c.category, terms: c.aliases })), [companies],
  );
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [sector, setSector] = useState("");

  const text = search.trim().toLowerCase();
  const matches = (c: ListCompany) => [c.name, ...c.aliases, c.category].some(t => t.toLowerCase().includes(text));
  const add = async (e: Event) => {
    e.preventDefault();
    await act(() => addCompany(name, sector), `Added ${name}`);
    setName("");
  };
  return (
    <ListCard title="Companies" count={companies.length} search={search} onSearch={setSearch}
      placeholder="Search name, abbreviation or sector…">
      <GroupedList groups={sectors} entries={companies.filter(matches)} row={c => (
        <ListRow kind="company" entry={c} hint={c.aliases.join(", ")} people={counts.get(c.name) ?? 0} />
      )} />
      <form class="row" style="flex-wrap:nowrap" onSubmit={add}>
        <input class="input input--sm" placeholder="New company" aria-label="New company" value={name}
          onInput={e => setName(e.currentTarget.value)} />
        <GroupSelect label="Sector" groups={sectors} value={sector} onChange={setSector} />
        <button class="btn btn--secondary btn--sm" disabled={!name.trim() || !sector.trim()}
          title={sector.trim() ? "" : "Choose a sector first"}>Add</button>
      </form>
      <UnlistedValues kind="company" counts={counts} options={options} groups={sectors} />
    </ListCard>
  );
}

// ── Parts of a list ──────────────────────────────────────────────────────

function ListCard({ title, count, search, onSearch, placeholder, children }: {
  title: string; count: number; search: string; onSearch: (text: string) => void; placeholder: string;
  children: ComponentChildren;
}) {
  return (
    <div class="card stack-s">
      <div class="row row--between"><h3>{title}</h3><span class="chip">{count}</span></div>
      <input class="input input--sm" placeholder={placeholder} aria-label={`Search ${title.toLowerCase()}`} value={search}
        onInput={e => onSearch(e.currentTarget.value)} />
      {children}
    </div>
  );
}

/** Entries below the heading of their field or sector */
function GroupedList<T extends { category: string }>({ groups, entries, row }: {
  groups: string[]; entries: T[]; row: (entry: T) => ComponentChildren;
}) {
  return (
    <div class="list-box">
      {groups.map(group => {
        const inGroup = entries.filter(e => e.category === group);
        if (!inGroup.length) return null;
        return <><div class="picker__group">{group}</div>{inGroup.map(row)}</>;
      })}
    </div>
  );
}

/** `people`: how many have it in their profile */
function ListRow({ kind, entry, hint, people }: {
  kind: ListKind; entry: { id: string; name: string }; hint?: string; people: number;
}) {
  const remove = async () => {
    const note = `${plural(people, "person keeps", "people keep")} it in their profile; `
      + "it then shows up under “Entered via Other”.";
    const sure = await confirmDialog({
      title: "Remove from list?", danger: true, confirmLabel: "Remove",
      message: `Remove “${entry.name}” from the list?${people ? `\n\n${note}` : ""}`,
    });
    if (sure) act(() => removeListEntry(kind, entry.id), `Removed ${entry.name}`);
  };
  return (
    <div class="list-row">
      <span>
        {entry.name}
        {hint && <span class="muted small"> · {hint}</span>}
        <span class="muted small"> · {kind === "studyProgram" ? people : plural(people, "person", "people")}</span>
      </span>
      <button class="icon-btn" aria-label={`Remove ${entry.name}`} onClick={remove}><IconX /></button>
    </div>
  );
}

/** Country, field or sector of a new entry: pick an existing one, or type a new one */
function GroupSelect({ label, groups, value, onChange }: {
  label: string; groups: string[]; value: string; onChange: (group: string) => void;
}) {
  const [typing, setTyping] = useState(false);
  const name = label.toLowerCase();
  const switchTo = (toTyping: boolean) => {
    setTyping(toTyping);
    onChange("");
  };
  if (typing) {
    return (
      <span class="row" style="gap:4px;flex-wrap:nowrap;max-width:210px">
        <input class="input input--sm" placeholder={`New ${name}`} aria-label={`New ${name}`} value={value} autoFocus
          onInput={e => onChange(e.currentTarget.value)} />
        <button type="button" class="icon-btn" aria-label={`Choose an existing ${name}`} title={`Choose an existing ${name}`}
          onClick={() => switchTo(false)}><IconX /></button>
      </span>
    );
  }
  return (
    <select class="input input--sm" style="max-width:190px" aria-label={label} value={value}
      onChange={e => (e.currentTarget.value === "__new" ? switchTo(true) : onChange(e.currentTarget.value))}>
      <option value="">{label}…</option>
      {groups.map(g => <option value={g}>{g}</option>)}
      <option value="__new">+ New {name}…</option>
    </select>
  );
}

// ── Entered via "Other" ──────────────────────────────────────────────────

/** Values people typed in that aren't in the list yet, the most frequent first */
function UnlistedValues({ kind, counts, options, groups }: {
  kind: ListKind; counts: Map<string, number>; options: PickerOption[]; groups: string[];
}) {
  const unlisted = useMemo(() => {
    const listed = new Set(options.map(o => o.name));
    return [...counts].filter(([value]) => !listed.has(value)).sort((a, b) => b[1] - a[1]);
  }, [counts, options]);
  return (
    <>
      <h3 style="margin-top:10px">Entered via “Other”</h3>
      {!unlisted.length && <p class="muted small">Nothing entered via “Other” yet.</p>}
      {unlisted.length > 0 && (
        <div class="stack-s">
          {unlisted.map(([value, people]) => (
            <UnlistedRow key={value} kind={kind} value={value} people={people} options={options} groups={groups} />
          ))}
        </div>
      )}
    </>
  );
}

/**
 * One value entered via "Other": create a list entry from it (see NewEntryForm),
 * merge it into an existing entry, or deny it (removed from the profiles, the
 * entry is then empty there).
 */
function UnlistedRow({ kind, value, people, options, groups }: {
  kind: ListKind; value: string; people: number; options: PickerOption[]; groups: string[];
}) {
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<NewEntry>({ name: value, group: "", city: "" });
  const peopleText = plural(people, "person", "people");

  const toggleForm = () => {
    setCreating(!creating);
    setDraft({ ...draft, name: value });
  };
  const mergeInto = async (entry: string) => {
    const sure = await confirmDialog({
      title: "Merge entry?", message: `Replace “${value}” with “${entry}” for ${peopleText}?`, confirmLabel: "Merge",
    });
    if (sure) act(() => mergeProfileValue(kind, value, entry), n => `Merged for ${plural(n, "person", "people")}`);
  };
  const deny = async () => {
    const sure = await confirmDialog({
      title: "Deny entry?", danger: true, confirmLabel: "Deny",
      message: `Remove “${value}” from the profile of ${peopleText}? Their other entries stay; the original application answers `
        + "aren't changed.",
    });
    if (sure) act(() => removeProfileValue(kind, value), n => `Removed “${value}” from ${plural(n, "profile")}`);
  };
  return (
    <div class="stack-s" style="padding:8px 10px;border-radius:12px;background:#FAFBFE">
      <div class="row" style="justify-content:space-between;gap:8px">
        <span>
          <strong style="color:var(--color-text-heading)">{value}</strong> <span class="muted small">· {peopleText}</span>
        </span>
        <span class="row" style="gap:6px">
          <button class="btn btn--secondary btn--sm" aria-expanded={creating} onClick={toggleForm}>New entry…</button>
          <div style="width:230px">
            <ListPicker small allowOther={false} label={`Merge ${value} into`} placeholder="Merge into… (type to search)"
              options={options} value={[]} onChange={([entry]) => { if (entry) mergeInto(entry); }} />
          </div>
          <button class="btn btn--ghost btn--sm" onClick={deny}>Deny</button>
        </span>
      </div>
      {creating && (
        <NewEntryForm kind={kind} value={value} peopleText={peopleText} options={options} groups={groups}
          draft={draft} onChange={patch => setDraft(old => ({ ...old, ...patch }))} onDone={() => setCreating(false)} />
      )}
    </div>
  );
}

/** `group`: country, field or sector; `city` only for universities */
interface NewEntry { name: string; group: string; city: string }

/**
 * Makes a list entry from a typed-in value. The name can be cleaned up first, e.g.
 * "Information Systems is close to CS" → "Information Systems"; country, field or
 * sector is required. If the entry exists already, the value is merged into it.
 */
function NewEntryForm({ kind, value, peopleText, options, groups, draft, onChange, onDone }: {
  kind: ListKind; value: string; peopleText: string; options: PickerOption[]; groups: string[];
  draft: NewEntry; onChange: (patch: Partial<NewEntry>) => void; onDone: () => void;
}) {
  const { name, group, city } = draft;
  const { groupLabel, add } = KINDS[kind];
  const needsCity = kind === "university";

  const entry = name.trim();
  const existing = options.find(o => o.name.toLowerCase() === entry.toLowerCase())?.name;
  const missing = !group.trim() || (needsCity && !city.trim());
  const buttonHint = () => {
    if (existing) return "This entry exists already: the value is merged into it";
    if (!missing) return "";
    return needsCity ? "City and country are required" : `Choose a ${groupLabel.toLowerCase()} first`;
  };

  const create = async (e: Event) => {
    e.preventDefault();
    if (!entry) return;
    const usedFor = entry === value ? "" : ` and used it for ${peopleText}`;
    const merged = await act(async () => {
      if (!existing) await add(entry, group, city);
      return entry === value ? 0 : mergeProfileValue(kind, value, existing ?? entry);
    }, n => (existing ? `Merged into ${existing} for ${plural(n, "person", "people")}` : `Created “${entry}”${usedFor}`));
    if (merged !== undefined) onDone();
  };
  return (
    <>
      <form class="row" style="flex-wrap:nowrap;gap:6px" onSubmit={create}>
        <input class="input input--sm" aria-label="Name of the new entry" value={name} autoFocus
          onInput={e => onChange({ name: e.currentTarget.value })} />
        {needsCity && (
          <input class="input input--sm" style="max-width:120px" placeholder="City" aria-label="City" value={city}
            onInput={e => onChange({ city: e.currentTarget.value })} />
        )}
        <GroupSelect label={groupLabel} groups={groups} value={group} onChange={g => onChange({ group: g })} />
        <button class="btn btn--primary btn--sm" disabled={!entry || (!existing && missing)}
          title={buttonHint()}>
          {existing ? "Use existing" : "Create & use"}
        </button>
      </form>
      {entry && entry !== value && (
        <span class="muted small">{peopleText} will have “{existing ?? entry}” instead of “{value}”.</span>
      )}
    </>
  );
}
