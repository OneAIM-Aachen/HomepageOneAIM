// The table of the Applicants tab.
import type { ComponentChildren } from "preact";
import { isDemoId } from "../../../lib/demoMode";
import { fmtShort, fmtSlot } from "../../../lib/fields";
import { applicantScore, useStore } from "../../../lib/store";
import type { Application, Person, ReviewStage, Slot, Submission } from "../../../lib/types";
import { Avatar, StatusChip, type useSelection } from "../../ui/Ui";
import { fmtScore } from "../Review";
import type { Sort, SortKey } from "./applicantSort";
import { DECISION, PLAN_CHIP } from "./decisions";
import { OtherApps } from "./OtherApps";
import { StudyCell } from "./StudyCell";

export function ApplicantsTable({ app, rows, people, sort, onSort, selection, onOpen }: {
  app: Application; rows: Submission[]; people: Map<string, Person>;
  sort: Sort; onSort: (key: SortKey) => void;
  selection: ReturnType<typeof useSelection>; onOpen: (subId: string) => void;
}) {
  const column = (key: SortKey, label: string, title?: string) =>
    <SortHeader column={key} label={label} title={title} sort={sort} onSort={onSort} />;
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
              {column("name", "Applicant")}
              {column("study", "Study")}
              {column("status", "Status")}
              {app.pipeline !== "instant" && (
                <>
                  {column("screening", "Screening score", "Average of the screening scorecards")}
                  {column("reviewers", "Reviewers")}
                </>
              )}
              {app.pipeline === "interview" && (
                <>
                  {column("interview", "Interview")}
                  {column("interviewers", "Interviewers")}
                  {column("interviewScore", "Interview score", "Average of the interview scorecards")}
                </>
              )}
              {column("submitted", "Submitted")}
            </tr>
          </thead>
          <tbody>
            {rows.map(x => (
              <ApplicantRow app={app} sub={x} person={people.get(x.personId)!} selected={selection.selected.has(x.id)}
                onToggle={() => selection.toggle(x.id)} onOpen={() => onOpen(x.id)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const SORT_STATE = {
  none: { aria: "none", arrow: "↕" },
  up: { aria: "ascending", arrow: "▲" },
  down: { aria: "descending", arrow: "▼" },
} as const;

function SortHeader({ column, label, title, sort, onSort }: {
  column: SortKey; label: string; title?: string; sort: Sort; onSort: (key: SortKey) => void;
}) {
  const active = sort.key === column;
  const direction = sort.dir === 1 ? "up" : "down";
  const state = SORT_STATE[active ? direction : "none"];
  return (
    <th aria-sort={state.aria} title={title}>
      <button type="button" class={`th-sort ${active ? "is-active" : ""}`} onClick={() => onSort(column)}>
        {label}<span class="th-sort__arrow" aria-hidden="true">{state.arrow}</span>
      </button>
    </th>
  );
}

function ApplicantRow({ app, sub, person, selected, onToggle, onOpen }: {
  app: Application; sub: Submission; person: Person; selected: boolean; onToggle: () => void; onOpen: () => void;
}) {
  return (
    <tr class={`is-clickable ${selected ? "is-selected" : ""}`} onClick={onOpen}>
      <td onClick={e => e.stopPropagation()}>
        <input type="checkbox" aria-label={`Select ${person.name}`} disabled={isDemoId(sub.id)} checked={selected}
          onChange={onToggle} />
      </td>
      <td>
        <div class="cell-person">
          <Avatar name={person.name} />
          <div><strong>{person.name}</strong><OtherApps sub={sub} compact /></div>
        </div>
      </td>
      <td class="cell-study"><StudyCell person={person} details /></td>
      <td><StatusChip status={sub.status} /><PlannedChip sub={sub} /></td>
      {app.pipeline !== "instant" && (
        <>
          <td><StageScore app={app} sub={sub} stage="screening" /></td>
          <td><ReviewerAvatars ids={sub.reviewerIds} /></td>
        </>
      )}
      {app.pipeline === "interview" && <InterviewCells app={app} sub={sub} />}
      <td class="muted small">{fmtShort(sub.submittedAt)}</td>
    </tr>
  );
}

function PlannedChip({ sub }: { sub: Submission }) {
  if (!sub.plannedDecision) return null;
  return (
    <div style="margin-top:4px">
      <span class={`chip ${PLAN_CHIP[sub.plannedDecision]}`} title={`Planned by ${sub.plannedBy ?? "?"}, not sent yet`}>
        Planned: {DECISION[sub.plannedDecision].verb}
      </span>
    </div>
  );
}

const Dash = () => <span class="muted small">–</span>;

function InterviewCells({ app, sub }: { app: Application; sub: Submission }) {
  const slot = app.slots.find(s => s.id === sub.slotId);
  const rated = sub.scoreSheets.some(x => x.stage === "interview");
  return (
    <>
      <td class="small" style="white-space:nowrap">{interviewTime(slot, sub)}</td>
      <td>{slot ? <ReviewerAvatars ids={slot.interviewerIds} /> : <Dash />}</td>
      <td>{slot || rated ? <StageScore app={app} sub={sub} stage="interview" /> : <Dash />}</td>
    </>
  );
}

function interviewTime(slot: Slot | undefined, sub: Submission): ComponentChildren {
  if (slot) return fmtSlot(slot.start);
  if (sub.status === "invited") return <span class="chip chip--amber">No slot yet</span>;
  return <span class="muted">–</span>;
}

/** Average of one stage's scorecards, with the number of sheets */
function StageScore({ app, sub, stage }: { app: Application; sub: Submission; stage: ReviewStage }) {
  const score = applicantScore(app, sub)[stage];
  const sheets = sub.scoreSheets.filter(x => x.stage === stage).length;
  if (score === undefined) return <span class="muted small">Not rated</span>;
  return (
    <span class="score-pill" title={`${sheets} scorecard${sheets > 1 ? "s" : ""}`}>
      {fmtScore(score)}<small>/ 5 · {sheets}</small>
    </span>
  );
}

function ReviewerAvatars({ ids }: { ids: string[] }) {
  const team = useStore(s => s.team);
  if (!ids.length) return <Dash />;
  const members = ids.map(id => team.find(m => m.id === id));
  return (
    <span class="row" style="gap:2px;flex-wrap:nowrap" title={members.map(m => m?.name ?? "?").join(", ")}>
      {members.slice(0, 3).map(m => <Avatar name={m?.name ?? "?"} src={m?.photo} />)}
      {ids.length > 3 && <span class="muted small">+{ids.length - 3}</span>}
    </span>
  );
}
