// AIM Connect city programs: a grid of cities × semesters, one box per application.
import type { ComponentChildren } from "preact";
import { plural } from "../../../lib/fields";
import { imageUrl } from "../../../lib/images";
import { PARTNER_CATEGORIES, type WebsiteData } from "../../../lib/website";

/** The application (city + semester) whose partners are shown */
export interface Batch { city: string; semester: string }

const LOGOS_SHOWN = 5;

export function BatchBoxes({ data, onOpen }: { data: WebsiteData; onOpen: (b: Batch) => void }) {
  // Every city and semester with an application or (from earlier) with partners
  const batches: Batch[] = [
    ...data.batches.map(b => ({ city: b.location_id, semester: b.semester_id })),
    ...data.website_batch_partners.map(p => ({ city: p.city, semester: p.semester_id })),
  ];
  if (!batches.length) {
    return (
      <div class="empty">
        No AIM Connect application yet. Create one under <a href="/applications">Applications</a>, then add its partners here.
      </div>
    );
  }
  const cityName = (id: string) => data.locations.find(l => l.id === id)?.name ?? id;
  const semesterLabel = (id: string) => data.semesters.find(s => s.id === id)?.label ?? id;
  const age = (id: string) => data.semesters.findIndex(s => s.id === id);
  const cities = [...new Set(batches.map(b => b.city))].sort((a, b) => cityName(a).localeCompare(cityName(b)));
  const semesters = [...new Set(batches.map(b => b.semester))].sort((a, b) => age(b) - age(a));   // newest first
  const exists = (city: string, semester: string) => batches.some(b => b.city === city && b.semester === semester);

  const row = (city: string): ComponentChildren[] => [
    <span class="batch-grid__city">{cityName(city)}</span>,
    ...semesters.map(semester => (
      exists(city, semester)
        ? <BatchBox data={data} batch={{ city, semester }} onOpen={onOpen} />
        : <span class="batch-box batch-box--none muted small">No application</span>
    )),
  ];
  return (
    <div class="batch-grid" style={`grid-template-columns: 110px repeat(${semesters.length}, minmax(200px, 1fr))`}>
      <span />
      {semesters.map(s => <span class="batch-grid__head">{semesterLabel(s)}</span>)}
      {cities.map(row)}
    </div>
  );
}

function BatchBox({ data, batch, onOpen }: { data: WebsiteData; batch: Batch; onOpen: (b: Batch) => void }) {
  const { city, semester } = batch;
  const partners = data.website_batch_partners.filter(p => p.city === city && p.semester_id === semester);
  const hasApplication = data.batches.some(b => b.location_id === city && b.semester_id === semester);
  const perCategory = PARTNER_CATEGORIES.map(c =>
    `${partners.filter(p => p.category === c.id).length} ${c.label.toLowerCase()}`);
  const summary = [...perCategory, !hasApplication && "no application"].filter(Boolean).join(" · ");
  return (
    <button type="button" class="batch-box" onClick={() => onOpen(batch)}>
      <strong>{partners.length ? plural(partners.length, "partner") : "No partners yet"}</strong>
      <span class="muted small">{summary}</span>
      <span class="batch-box__logos">
        {partners.filter(p => p.logo_url).slice(0, LOGOS_SHOWN).map(p => (
          <img src={imageUrl(p.logo_url)} alt="" loading="lazy" />
        ))}
        {partners.length > LOGOS_SHOWN && <span class="muted small">+{partners.length - LOGOS_SHOWN}</span>}
      </span>
    </button>
  );
}
