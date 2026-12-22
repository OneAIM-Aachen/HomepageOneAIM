// Applications by two dimensions, e.g. field of study × city; darker = more.
import { useState } from "preact/hooks";
import { DEGREE_OPTIONS, SEMESTER_OPTIONS } from "../../../lib/fields";
import { countValues } from "../../../lib/lists";
import { ChartHead } from "./bars";
import { isAccepted, isRejected, type Entry } from "./entries";

const MAX_ROWS = 15;
const MAX_COLUMNS = 8;

interface Dimension {
  label: string;
  /** Several values (two universities) count in each of them */
  valuesOf: (e: Entry, fieldOf: (studyProgram: string) => string) => string[];
  /** Fixed order; otherwise the most frequent value comes first */
  order?: string[];
}
function statusOf(e: Entry): string {
  if (isAccepted(e)) return "Accepted";
  return isRejected(e) ? "Rejected" : "In progress";
}
const DIMENSIONS: Dimension[] = [
  { label: "City", valuesOf: e => [e.city] },
  { label: "Program", valuesOf: e => [e.app.tags.program] },
  { label: "Round", valuesOf: e => [e.app.tags.semester] },
  { label: "University", valuesOf: e => e.person.universities },
  { label: "Field of study", valuesOf: (e, fieldOf) => [...new Set(e.person.studyPrograms.map(fieldOf))] },
  { label: "Degree level", valuesOf: e => (e.person.degree ? [e.person.degree] : []), order: DEGREE_OPTIONS },
  { label: "Semester", valuesOf: e => (e.person.semester ? [e.person.semester] : []), order: SEMESTER_OPTIONS },
  { label: "Status", valuesOf: e => [statusOf(e)] },
];
const byLabel = (label: string) => DIMENSIONS.find(d => d.label === label)!;

/** Values of a dimension that come up, in the order they are shown */
function inOrder(counts: Map<string, number>, { order }: Dimension): string[] {
  if (order) return order.filter(value => counts.has(value));
  return [...counts].sort((a, b) => b[1] - a[1]).map(([value]) => value);
}

export function CrossTable({ entries, fieldOf }: { entries: Entry[]; fieldOf: (studyProgram: string) => string }) {
  const [rowDimension, setRowDimension] = useState(byLabel("Field of study"));
  const [columnDimension, setColumnDimension] = useState(byLabel("City"));

  const pairs = entries.flatMap(e => {
    const columnValues = columnDimension.valuesOf(e, fieldOf);
    return rowDimension.valuesOf(e, fieldOf).flatMap(row => columnValues.map(column => ({ row, column })));
  });
  const cellKey = (row: string, column: string) => `${row}\u0000${column}`;
  const cells = countValues(pairs.map(p => cellKey(p.row, p.column)));
  const allRows = countValues(pairs.map(p => p.row));
  const allColumns = countValues(pairs.map(p => p.column));
  const rows = inOrder(allRows, rowDimension).slice(0, MAX_ROWS);
  const columns = inOrder(allColumns, columnDimension).slice(0, MAX_COLUMNS);
  const highest = Math.max(1, ...cells.values());
  const empty = !rows.length || !columns.length;

  return (
    <section class="card stack">
      <div class="row row--between">
        <ChartHead title="Cross table" sub="Applications by two dimensions. Darker = more." />
        <div class="row no-print">
          <DimensionSelect label="Rows" value={rowDimension} onChange={setRowDimension} />
          <span class="muted small">×</span>
          <DimensionSelect label="Columns" value={columnDimension} onChange={setColumnDimension} />
        </div>
      </div>
      {empty && <p class="muted small">No data.</p>}
      {!empty && (
        <div class="table-wrap">
          <table class="table heat">
            <thead>
              <tr><th>{rowDimension.label}</th>{columns.map(c => <th class="num">{c}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr>
                  <td>{row}</td>
                  {columns.map(column => {
                    const count = cells.get(cellKey(row, column)) ?? 0;
                    return (
                      <td class="num" style={cellStyle(count, highest)} title={`${row} × ${column}: ${count}`}>{count || ""}</td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(allRows.size > MAX_ROWS || allColumns.size > MAX_COLUMNS) && (
        <p class="muted small">
          Showing the largest {Math.min(MAX_ROWS, allRows.size)} rows and {Math.min(MAX_COLUMNS, allColumns.size)} columns.
        </p>
      )}
    </section>
  );
}

function DimensionSelect({ label, value, onChange }: { label: string; value: Dimension; onChange: (d: Dimension) => void }) {
  return (
    <select class="input input--sm" style="width:auto" aria-label={label} value={value.label}
      onChange={e => onChange(byLabel(e.currentTarget.value))}>
      {DIMENSIONS.map(d => <option>{d.label}</option>)}
    </select>
  );
}

/** Blue from light (few) to dark (many), with text that stays readable */
function cellStyle(count: number, highest: number): string {
  const share = count / highest;
  const background = count ? `rgba(0, 82, 233, ${0.1 + 0.75 * share})` : "transparent";
  return `background:${background};color:${share > 0.55 ? "#fff" : "var(--color-text-heading)"}`;
}
