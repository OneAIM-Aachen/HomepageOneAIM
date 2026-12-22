// The two tables of the Decisions tab: who is still to decide, and who was
// already decided in this stage.
import { fmtShort } from "../../../lib/fields";
import type { Application, CompanyEntry, Person, PlannedDecision, Submission } from "../../../lib/types";
import { Avatar, StatusChip, type useSelection } from "../../ui/Ui";
import { fmtScore } from "../Review";
import { PLAN_LABEL } from "./decisions";
import { pastDecision, type Stage } from "./decisionStage";
import { semesterText, StudyCell } from "./StudyCell";

interface TableProps {
  rows: Submission[];
  person: (x: Submission) => Person;
  score: (x: Submission) => number | undefined;
  scoreLabel: string;
  onOpen: (subId: string) => void;
}

export function OpenTable({ rows, person, score, scoreLabel, sheetCount, options, selection, onOpen, onPlan }: TableProps & {
  /** Scorecards filled in for this stage */
  sheetCount: (x: Submission) => number;
  options: PlannedDecision[];
  selection: ReturnType<typeof useSelection>;
  onPlan: (ids: string[], decision: PlannedDecision | null) => void;
}) {
  return (
    <div class="card card--flush">
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th style="width:36px">
                <input type="checkbox" aria-label="Select all" checked={selection.allSelected}
                  onChange={selection.toggleAll} />
              </th>
              <th>#</th><th>Applicant</th><th>Study</th><th>Companies</th><th>{scoreLabel}</th><th>Planned decision</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x, i) => {
              const p = person(x);
              const semester = semesterText(p);
              return (
                <tr class={selection.selected.has(x.id) ? "is-selected" : ""}>
                  <td>
                    <input type="checkbox" aria-label={`Select ${p.name}`} checked={selection.selected.has(x.id)}
                      onChange={() => selection.toggle(x.id)} />
                  </td>
                  <td class="muted small">{i + 1}</td>
                  <td>
                    <button class="link-btn cell-person" onClick={() => onOpen(x.id)}>
                      <Avatar name={p.name} />
                      <div>
                        <strong>{p.name}</strong>
                        <span class="muted small">{semester && `${semester} · `}{p.degree ?? ""}</span>
                      </div>
                    </button>
                  </td>
                  <td><StudyCell person={p} /></td>
                  <td class="small"><Companies list={p.companies} /></td>
                  <td><Score value={score(x)} sheets={sheetCount(x)} /></td>
                  <td>
                    <div class="seg" role="group" aria-label={`Decision for ${p.name}`}>
                      {options.map(d => (
                        <button type="button" class={`seg__btn seg__btn--${d} ${x.plannedDecision === d ? "is-on" : ""}`}
                          onClick={() => onPlan([x.id], x.plannedDecision === d ? null : d)}>{PLAN_LABEL[d]}</button>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DecidedTable({ app, stage, rows, person, score, scoreLabel, onOpen }: TableProps & {
  app: Application; stage: Stage;
}) {
  return (
    <section class="card card--flush">
      <div class="card__head" style="padding:20px 24px 0">
        <h2>Already decided <span class="muted small">({rows.length})</span></h2>
        <span class="muted small">earlier decisions in this stage</span>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr><th>Applicant</th><th>Study</th><th>{scoreLabel}</th><th>Decision</th><th>Now</th></tr>
          </thead>
          <tbody>
            {rows.map(x => {
              const p = person(x);
              const decision = pastDecision(app, stage, x)!;
              return (
                <tr>
                  <td>
                    <button class="link-btn cell-person" onClick={() => onOpen(x.id)}>
                      <Avatar name={p.name} /><strong>{p.name}</strong>
                    </button>
                  </td>
                  <td><StudyCell person={p} /></td>
                  <td><Score value={score(x)} /></td>
                  <td style="white-space:nowrap">
                    <span class={`chip ${decision.chip}`}>{decision.label}</span>
                    {decision.at && <span class="muted small"> {fmtShort(decision.at)}</span>}
                  </td>
                  <td><StatusChip status={x.status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Companies({ list }: { list: CompanyEntry[] }) {
  const [first, ...more] = list;
  if (!first) return <span class="muted">–</span>;
  return <>{first.company}{more.length > 0 && <span class="muted"> +{more.length}</span>}</>;
}

function Score({ value, sheets }: { value?: number; sheets?: number }) {
  if (value === undefined) return <span class="muted small">not rated</span>;
  return <span class="score-pill">{fmtScore(value)}{sheets !== undefined && <small>({sheets})</small>}</span>;
}
