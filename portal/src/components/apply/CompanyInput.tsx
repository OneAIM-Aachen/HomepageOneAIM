// Lists of what someone has done, one box per entry: companies, research groups, publications.
// Company and university come from the lists (or "Other"), each with start / end month (no end = today).
import type { ComponentChildren } from "preact";
import { MONTHS } from "../../lib/affiliations";
import { NO_COMPANY } from "../../lib/fields";
import type { CompanyEntry, FormOptions, Publication, ResearchGroupEntry } from "../../lib/types";
import { IconPlus, IconTrash } from "../ui/Icons";
import { ListPicker } from "./ListPicker";

// ── Pieces all three share ───────────────────────────────────────────────

/** This year back to 1990 */
const YEARS = (() => {
  const thisYear = new Date().getFullYear();
  return Array.from({ length: thisYear - 1989 }, (_, i) => String(thisYear - i));
})();

/** The list with one entry changed */
const withChange = <T,>(list: T[], at: number, patch: Partial<T>): T[] => (
  list.map((entry, i) => (i === at ? { ...entry, ...patch } : entry))
);
const withoutEntry = <T,>(list: T[], at: number): T[] => list.filter((_, i) => i !== at);

/** "2025-03" in two fields. Clearing either one clears the date. */
function MonthYear({ value, onChange, label, emptyLabel }: {
  value?: string; onChange: (v: string | undefined) => void; label: string;
  /** What no month means, e.g. "Today" */
  emptyLabel?: string;
}) {
  const year = value?.slice(0, 4) ?? "";
  const month = value?.slice(5, 7) ?? "";
  // With only one of the two chosen, the other starts at this year / January
  const setMonth = (m: string) => onChange(m ? `${year || YEARS[0]}-${m}` : undefined);
  const setYear = (y: string) => onChange(y ? `${y}-${month || "01"}` : undefined);
  return (
    <div class="row" style="gap:6px;flex-wrap:nowrap" role="group" aria-label={label}>
      <select class="input input--sm" value={month} aria-label={`${label} month`} onChange={e => setMonth(e.currentTarget.value)}>
        <option value="">{emptyLabel ?? "Month"}</option>
        {MONTHS.map((name, i) => <option value={String(i + 1).padStart(2, "0")}>{name}</option>)}
      </select>
      <select class="input input--sm" value={year} aria-label={`${label} year`} onChange={e => setYear(e.currentTarget.value)}>
        <option value="">{emptyLabel ? "" : "Year"}</option>
        {YEARS.map(y => <option>{y}</option>)}
      </select>
    </div>
  );
}

function Period({ from, to, onChange }: {
  from: string; to?: string; onChange: (patch: { from?: string; to?: string }) => void;
}) {
  return (
    <>
      <div class="stack-s">
        <span class="field__help">Start</span>
        <MonthYear label="Start" value={from || undefined} onChange={month => onChange({ from: month ?? "" })} />
      </div>
      <div class="stack-s">
        <span class="field__help">End</span>
        <MonthYear label="End" emptyLabel="Today" value={to} onChange={month => onChange({ to: month })} />
      </div>
    </>
  );
}

function RemoveEntry({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" class="icon-btn" title="Remove" aria-label={label} onClick={onClick}>
      <IconTrash width={17} />
    </button>
  );
}

function AddEntry({ onClick, children }: { onClick: () => void; children: ComponentChildren }) {
  return (
    <button type="button" class="btn btn--secondary btn--sm" onClick={onClick}><IconPlus width={16} />{children}</button>
  );
}

const editorClass = (invalid?: boolean) => `stack-s company-input ${invalid ? "company-input--invalid" : ""}`;

// ── Companies ────────────────────────────────────────────────────────────

export function CompanyInput({ options, value, onChange, allowNone, invalid }: {
  options: FormOptions["companies"];
  value: CompanyEntry[] | string | undefined;
  onChange: (v: CompanyEntry[] | string) => void;
  /** Application forms: "I haven't worked at a company yet" is an answer too */
  allowNone?: boolean;
  invalid?: boolean;
}) {
  const none = value === NO_COMPANY;
  const list = Array.isArray(value) ? value : [];
  const change = (i: number, patch: Partial<CompanyEntry>) => onChange(withChange(list, i, patch));
  const add = () => onChange([...list, { company: "", position: "", from: "" }]);
  const pickerOptions = options.map(c => ({ name: c.name, group: c.category, terms: c.aliases }));

  return (
    <div class={editorClass(invalid)}>
      {list.map((entry, i) => (
        <div class="company-entry">
          <div class="company-entry__grid">
            <div class="stack-s">
              <span class="field__help">Company</span>
              <ListPicker single label={`Company ${i + 1}`} placeholder="Start typing the company…"
                options={pickerOptions} value={entry.company ? [entry.company] : []}
                onChange={picked => change(i, { company: picked[picked.length - 1] ?? "" })} />
            </div>
            <label class="stack-s">
              <span class="field__help">Position</span>
              <input class="input" placeholder="e.g. Working student AI imaging" maxLength={120} value={entry.position}
                onInput={e => change(i, { position: e.currentTarget.value })} />
            </label>
            <Period from={entry.from} to={entry.to} onChange={patch => change(i, patch)} />
          </div>
          <RemoveEntry label={`Remove company ${i + 1}`} onClick={() => onChange(withoutEntry(list, i))} />
        </div>
      ))}
      <div class="row">
        {!none && <AddEntry onClick={add}>{list.length ? "Add another company" : "Add company"}</AddEntry>}
        {allowNone && (
          <label class="row small" style="gap:6px">
            <input type="checkbox" checked={none} onChange={e => onChange(e.currentTarget.checked ? NO_COMPANY : [])} />
            I haven't worked at a company yet
          </label>
        )}
      </div>
    </div>
  );
}

// ── Research groups: group and professor as free text ────────────────────

export function ResearchGroupInput({ universities, value, onChange, invalid }: {
  universities: FormOptions["universities"];
  value: ResearchGroupEntry[] | undefined;
  onChange: (v: ResearchGroupEntry[]) => void;
  invalid?: boolean;
}) {
  const list = Array.isArray(value) ? value : [];
  const change = (i: number, patch: Partial<ResearchGroupEntry>) => onChange(withChange(list, i, patch));
  const add = () => onChange([...list, { university: "", group: "", role: "", from: "" }]);
  const pickerOptions = universities.map(u => ({ name: u.name, hint: u.country, terms: u.aliases }));

  return (
    <div class={editorClass(invalid)}>
      {list.map((entry, i) => (
        <div class="company-entry">
          <div class="company-entry__grid">
            <div class="stack-s" style="grid-column:1/-1">
              <span class="field__help">University</span>
              <ListPicker single label={`University of research group ${i + 1}`} placeholder="Start typing the university…"
                minChars={2} options={pickerOptions} value={entry.university ? [entry.university] : []}
                onChange={picked => change(i, { university: picked[picked.length - 1] ?? "" })} />
            </div>
            <label class="stack-s">
              <span class="field__help">Research group / institute</span>
              <input class="input" placeholder="e.g. Chair of Medical Engineering" maxLength={200} value={entry.group}
                onInput={e => change(i, { group: e.currentTarget.value })} />
            </label>
            <label class="stack-s">
              <span class="field__help">Professor (optional)</span>
              <input class="input" placeholder="e.g. Prof. Dr. Jane Doe" maxLength={120} value={entry.professor ?? ""}
                onInput={e => change(i, { professor: e.currentTarget.value || undefined })} />
            </label>
            <label class="stack-s" style="grid-column:1/-1">
              <span class="field__help">Role</span>
              <input class="input" placeholder="e.g. Student assistant (HiWi), Master thesis, PhD" maxLength={120}
                value={entry.role} onInput={e => change(i, { role: e.currentTarget.value })} />
            </label>
            <Period from={entry.from} to={entry.to} onChange={patch => change(i, patch)} />
          </div>
          <RemoveEntry label={`Remove research group ${i + 1}`} onClick={() => onChange(withoutEntry(list, i))} />
        </div>
      ))}
      <div class="row">
        <AddEntry onClick={add}>{list.length ? "Add another research group" : "Add research group"}</AddEntry>
      </div>
    </div>
  );
}

// ── Publications ─────────────────────────────────────────────────────────

export function PublicationsInput({ value, onChange, invalid }: {
  value: Publication[] | undefined; onChange: (v: Publication[]) => void; invalid?: boolean;
}) {
  const list = Array.isArray(value) ? value : [];
  const change = (i: number, patch: Partial<Publication>) => onChange(withChange(list, i, patch));
  const add = () => onChange([...list, { title: "", year: "" }]);

  return (
    <div class={editorClass(invalid)}>
      {list.map((entry, i) => (
        <div class="company-entry">
          <div class="publication-entry__grid">
            <label class="stack-s">
              <span class="field__help">Title</span>
              <input class="input" maxLength={300} value={entry.title}
                onInput={e => change(i, { title: e.currentTarget.value })} />
            </label>
            <label class="stack-s">
              <span class="field__help">Year</span>
              <select class="input" value={String(entry.year ?? "")} onChange={e => change(i, { year: e.currentTarget.value })}>
                <option value="">Year</option>
                {YEARS.map(y => <option>{y}</option>)}
              </select>
            </label>
            <label class="stack-s">
              <span class="field__help">Link (DOI or URL, optional)</span>
              <input class="input" type="url" placeholder="https://doi.org/…" value={entry.url ?? ""}
                onInput={e => change(i, { url: e.currentTarget.value || undefined })} />
            </label>
          </div>
          <RemoveEntry label={`Remove publication ${i + 1}`} onClick={() => onChange(withoutEntry(list, i))} />
        </div>
      ))}
      <div class="row">
        <AddEntry onClick={add}>{list.length ? "Add another publication" : "Add publication"}</AddEntry>
      </div>
    </div>
  );
}
