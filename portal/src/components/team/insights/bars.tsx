// Headings and horizontal bars of the Insights page.
import { useState } from "preact/hooks";
import { groupBy, percent } from "../../../lib/lists";
import { isAccepted, type Entry } from "./entries";

const BLUE = "#0052E9";

export function ChartHead({ title, sub }: { title: string; sub?: string }) {
  return <div class="stack-s" style="gap:2px"><h3>{title}</h3>{sub && <p class="muted small">{sub}</p>}</div>;
}

export interface BarRow { label: string; value: number }

/** Bars with value and share at the end; a click opens the people behind a bar */
export function BarList({ rows, total, limit = Infinity, href, display = label => label }: {
  rows: BarRow[]; total: number;
  /** Only this many until "Show all" is pressed */
  limit?: number;
  href: (label: string) => string;
  /** Text shown for a label, e.g. "3. semester" for "3" */
  display?: (label: string) => string;
}) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p class="muted small">No data.</p>;
  const shown = all ? rows : rows.slice(0, limit);
  const highest = Math.max(...rows.map(r => r.value));
  return (
    <div class="barlist">
      {shown.map(({ label, value }) => (
        <a class="barlist__row" href={href(label)}
          title={`${display(label)}: ${value} people (${percent(value, total)}%). Click to see them.`}>
          <span class="barlist__label">{display(label)}</span>
          <Bar width={(value / highest) * 100} />
          <span class="barlist__value">{value} <span class="muted">· {percent(value, total)}%</span></span>
        </a>
      ))}
      {rows.length > limit && (
        <button class="btn btn--ghost btn--sm no-print" style="align-self:flex-start" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}

/** `width` in percent; very small ones stay visible */
function Bar({ width }: { width: number }) {
  return (
    <span class="barlist__track" aria-hidden="true">
      <span class="barlist__bar" style={`width:${Math.max(2, width)}%;background:${BLUE}`} />
    </span>
  );
}

const MIN_DECIDED = 3;

/** Share of accepted applications per university (someone at two universities counts for both) */
export function AcceptanceByUniversity({ decided }: { decided: Entry[] }) {
  const pairs = decided.flatMap(entry => entry.person.universities.map(university => ({ university, entry })));
  const rows = [...groupBy(pairs, p => p.university)]
    .map(([university, list]) => ({ university, count: list.length, accepted: list.filter(p => isAccepted(p.entry)).length }))
    .filter(row => row.count >= MIN_DECIDED)
    .sort((a, b) => b.count - a.count);
  if (!rows.length) {
    return <p class="muted small">Not enough decided applications yet (at least {MIN_DECIDED} per university).</p>;
  }
  return (
    <div class="barlist">
      {rows.map(({ university, count, accepted }) => (
        <div class="barlist__row">
          <span class="barlist__label">{university}</span>
          <Bar width={percent(accepted, count)} />
          <span class="barlist__value">
            {percent(accepted, count)}% <span class="muted">· {accepted} of {count}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
