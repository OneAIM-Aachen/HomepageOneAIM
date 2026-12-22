// How many applications reached each stage: applied, interview, accepted.
import { useState } from "preact/hooks";
import { appTitle } from "../../../lib/fields";
import { groupBy, percent } from "../../../lib/lists";
import { isAccepted, isDecided, percentText, reachedInterview, type Entry } from "./entries";

/** Three steps of the blue ramp */
const STAGES = [
  { label: "Applied", color: "#86b6ef" },
  { label: "Reached interview", color: "#3987e5" },
  { label: "Accepted", color: "#0052E9" },
];

const GROUPINGS = [
  { button: "By program", column: "Program", keyOf: (e: Entry) => e.app.tags.program },
  { button: "By city", column: "City", keyOf: (e: Entry) => e.city },
  { button: "By application", column: "Application", keyOf: (e: Entry) => appTitle(e.app) },
];

export function Funnel({ entries }: { entries: Entry[] }) {
  const [grouping, setGrouping] = useState(GROUPINGS[0]!);
  const groups = [...groupBy(entries, grouping.keyOf)].sort((a, b) => b[1].length - a[1].length);
  return (
    <div class="stack-s">
      <div class="row no-print" role="group" aria-label="Group funnel by">
        {GROUPINGS.map(g => (
          <button class={`chip-btn ${g === grouping ? "is-active" : ""}`} aria-pressed={g === grouping}
            onClick={() => setGrouping(g)}>{g.button}</button>
        ))}
      </div>
      <div class="legend" aria-hidden="true">
        {STAGES.map(s => <span><i style={`background:${s.color}`} />{s.label}</span>)}
      </div>
      <div class="table-wrap">
        <table class="table funnel-table">
          <thead>
            <tr>
              <th>{grouping.column}</th><th>Stages</th><th class="num">Applied</th><th class="num">Interview</th>
              <th class="num">Accepted</th><th class="num">Rate</th>
            </tr>
          </thead>
          <tbody>
            <FunnelRow name="All" list={entries} bold />
            {groups.map(([name, list]) => <FunnelRow name={name} list={list} />)}
          </tbody>
        </table>
      </div>
      <p class="muted small">
        Bars are shares of all applications in the row. Rate = accepted (or confirmed) of all decided applications. Interview =
        invited at some point; “x of y” means x of the y applications in rounds with an interview stage; rounds without one
        (screening only, or event registration) show “–”.
      </p>
    </div>
  );
}

function FunnelRow({ name, list, bold }: { name: string; list: Entry[]; bold?: boolean }) {
  const applied = list.length;
  // Interviews only exist in rounds with the interview pipeline
  const withInterview = list.filter(e => e.app.pipeline === "interview");
  const interviewed = withInterview.length ? withInterview.filter(reachedInterview).length : null;
  const accepted = list.filter(isAccepted).length;
  const decided = list.filter(isDecided).length;
  return (
    <tr style={bold ? "font-weight:800" : ""}>
      <td>{name}</td>
      <td style="min-width:200px">
        <div class="stages" title={`Applied ${applied} · interview ${interviewed ?? "–"} · accepted ${accepted}`}>
          {[applied, interviewed, accepted].map((count, i) => count !== null && (
            <span style={`width:${percent(count, applied)}%;background:${STAGES[i]!.color}`} />
          ))}
        </div>
      </td>
      <td class="num">{applied}</td>
      <td class="num"><InterviewCount interviewed={interviewed} possible={withInterview.length} applied={applied} /></td>
      <td class="num">{accepted}</td>
      <td class="num"><strong>{percentText(accepted, decided)}</strong></td>
    </tr>
  );
}

/** `possible`: applications in rounds with an interview stage */
function InterviewCount({ interviewed, possible, applied }: { interviewed: number | null; possible: number; applied: number }) {
  if (interviewed === null) return <span class="muted">–</span>;
  const note = possible === applied ? percentText(interviewed, applied) : `of ${possible}`;
  return <>{interviewed} <span class="muted small">{note}</span></>;
}
