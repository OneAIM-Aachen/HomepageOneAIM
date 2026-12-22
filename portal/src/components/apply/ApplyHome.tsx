// Start page of the apply site: open applications with filters, and what opens soon.
import { useEffect, useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import { ALL_CITIES, appTitle, fmtDate } from "../../lib/fields";
import type { PublicApplication } from "../../lib/public";
import { Frame, Loading } from "./ApplyFrame";
import { CityUpdatesForm } from "./CityUpdatesForm";
import { usePublished } from "./usePublished";

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const sortedNames = (names: string[]) => [...new Set(names)].sort();

/** Filter value from the address (?location=Aachen&program=AIM%20Connect) */
const filterFromUrl = (name: string) => new URLSearchParams(location.search).get(name) ?? "";

/** Keeps the filters in the address, so the filtered page can be linked and shared */
function filtersToUrl(filters: Record<string, string>) {
  const url = new URL(location.href);
  for (const [name, value] of Object.entries(filters)) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  history.replaceState(null, "", url);
}

export function ApplyHome() {
  const { apps, failed } = usePublished();
  const [city, setCity] = useState(() => filterFromUrl("location"));
  const [program, setProgram] = useState(() => filterFromUrl("program"));
  useEffect(() => filtersToUrl({ location: city, program }), [city, program]);

  // The form is usually the next page: its scripts load while the visitor is still choosing
  const canApply = !!apps?.some(app => app.phase === "open");
  useEffect(() => {
    if (canApply) import("./ApplyForm").catch(() => undefined);
  }, [canApply]);

  if (failed) return <Frame><div class="empty">Could not load applications. Please try again later.</div></Frame>;
  if (!apps) return <Frame><Loading /></Frame>;

  // Filters only offer what can be applied for now or soon. Joint rounds ("All cities")
  // count for every city instead of being a city of their own.
  const current = apps.filter(a => a.phase === "open" || a.phase === "upcoming");
  const cities = sortedNames(current.map(a => a.tags.location).filter(name => name !== ALL_CITIES));
  const programs = sortedNames(current.map(a => a.tags.program));

  const inCity = (a: PublicApplication) => !city || sameText(a.tags.location, city) || a.tags.location === ALL_CITIES;
  const inProgram = (a: PublicApplication) => !program || sameText(a.tags.program, program);
  const shown = current.filter(a => inCity(a) && inProgram(a));
  const open = shown.filter(a => a.phase === "open")
    .sort((a, b) => a.dates.deadline.localeCompare(b.dates.deadline));
  const soon = shown.filter(a => a.phase === "upcoming")
    .sort((a, b) => a.dates.opensAt.localeCompare(b.dates.opensAt));

  const filtered = !!(city || program);
  const showAll = () => {
    setCity("");
    setProgram("");
  };

  return (
    <Frame>
      <div class="stack" style="gap:28px">
        <div class="stack-s">
          <p class="overline">Join OneAIM</p>
          <h1>Open applications</h1>
          <p class="muted" style="max-width:620px">
            Europe's biggest student-led initiative in MedTech. Pick a program in your city and apply in a few minutes.
          </p>
        </div>
        {(cities.length > 1 || programs.length > 1) && (
          <div class="card filters">
            {cities.length > 1 && <FilterChips label="Location" options={cities} value={city} onChange={setCity} />}
            {programs.length > 1 && <FilterChips label="Program" options={programs} value={program} onChange={setProgram} />}
          </div>
        )}
        {open.length === 0 && filtered && (
          <div class="empty">
            No open applications for this selection.{" "}
            <button class="btn btn--ghost btn--sm" onClick={showAll}>Show all</button>
          </div>
        )}
        {open.length === 0 && !filtered && (
          <>
            <div class="empty">No applications are open right now.</div>
            <CityUpdatesForm />
          </>
        )}
        <div class="app-grid">{open.map(app => <ApplicationCard app={app} />)}</div>
        {soon.length > 0 && (
          <section class="stack-s">
            <h2>Opening soon</h2>
            {soon.map(app => (
              <div class="card row row--between">
                <strong style="color:var(--color-text-heading)">{appTitle(app)}</strong>
                <span class="muted small">Opens {fmtDate(app.dates.opensAt)}</span>
              </div>
            ))}
          </section>
        )}
      </div>
    </Frame>
  );
}

/** One row of filter buttons; a second click on the active one takes the filter away */
function FilterChips({ label, options, value, onChange }: {
  label: string; options: string[]; value: string; onChange: (v: string) => void;
}) {
  const chip = (text: string, active: boolean, onClick: () => void) => (
    <button class={`chip-btn ${active ? "is-active" : ""}`} onClick={onClick} aria-pressed={active}>{text}</button>
  );
  return (
    <div class="filter-row" role="group" aria-label={label}>
      <span class="filter-row__label">{label}</span>
      <div class="filter-row__chips">
        {chip("All", !value, () => onChange(""))}
        {options.map(option => {
          const active = sameText(value, option);
          return chip(option, active, () => onChange(active ? "" : option));
        })}
      </div>
    </div>
  );
}

function ApplicationCard({ app }: { app: PublicApplication }) {
  return (
    <a class="app-card" href={areaHref("apply", `/form?a=${app.slug}`)}>
      <div class="app-card__img" style={app.image ? `background-image:url(${app.image})` : ""}>
        <span class="chip chip--green chip--dot">Open</span>
      </div>
      <div class="app-card__body">
        <span class="app-card__title">{appTitle(app)}</span>
        {app.intro && (
          <p class="small muted"
            style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">{app.intro}</p>
        )}
        <div class="app-card__foot">
          <span>{app.tags.location}</span>
          <span>Apply by <strong>{fmtDate(app.dates.deadline)}</strong></span>
        </div>
      </div>
    </a>
  );
}
