// Batch decisions: after reviewing, see everyone of a stage side by side
// (study programs, universities, companies, scores), plan invite / accept /
// reject per applicant, check the composition of who you'd take, and then
// apply all planned decisions at once – the emails go out together.
import { useMemo, useState } from "preact/hooks";
import { fmtSlot, nowLocal, plural } from "../../../lib/fields";
import {
  applicantScore, inviteBlocker, planDecision, planDecisions, usePeopleById, useStore,
} from "../../../lib/store";
import type { Application, PlannedDecision, ReviewStage, Submission } from "../../../lib/types";
import { act, Stat, useSelection } from "../../ui/Ui";
import { fmtScore } from "../Review";
import { ApplyDecisions } from "./ApplyDecisions";
import { BatchPlanner } from "./BatchPlanner";
import { Breakdown } from "./Composition";
import { PLAN_LABEL } from "./decisions";
import { average, decidedInStage, openStatus, pastDecision, stageOptions, type Stage } from "./decisionStage";
import { DecidedTable, OpenTable } from "./DecisionTables";

type SortBy = "score" | "name" | "plan";

export function DecisionsTab({ app, subs, onOpen }: {
  app: Application; subs: Submission[];
  /** Opens the profile next to the list; `order` = the list for previous / next */
  onOpen: (subId: string, order: string[]) => void;
}) {
  const people = usePeopleById();
  const programs = useStore(s => s.studyPrograms);
  const [stage, setStage] = useState<Stage>(() => {
    const screeningDone = app.pipeline === "interview" && !subs.some(x => x.status === "new");
    return screeningDone ? "final" : "screening";
  });
  const [sortBy, setSortBy] = useState<SortBy>("score");
  const [view, setView] = useState<"planner" | "table">("planner");
  const [topN, setTopN] = useState("");
  const [applying, setApplying] = useState(false);

  const afterInterviews = app.pipeline === "interview" && stage === "final";
  const options = stageOptions(app, stage);
  const positive = options[0]!;   // invite or accept
  // Only the score of this stage: interview score after interviews, screening score after screening
  const scoreStage: ReviewStage = afterInterviews ? "interview" : "screening";
  const scoreLabel = afterInterviews ? "Interview score" : "Screening score";
  const score = (x: Submission) => applicantScore(app, x)[scoreStage];
  const sheetCount = (x: Submission) => x.scoreSheets.filter(sheet => sheet.stage === scoreStage).length;
  const person = (x: Submission) => people.get(x.personId)!;
  const byScore = (a: Submission, b: Submission) => (score(b) ?? -1) - (score(a) ?? -1);
  const byName = (a: Submission, b: Submission) => person(a).name.localeCompare(person(b).name);

  const rows = useMemo(() => {
    const open = subs.filter(x => x.status === openStatus(app, stage));
    if (sortBy === "name") return open.sort(byName);
    // "z": not planned yet comes last
    const planOf = (x: Submission) => x.plannedDecision ?? "z";
    if (sortBy === "plan") return open.sort((a, b) => planOf(a).localeCompare(planOf(b)) || byScore(a, b));
    return open.sort((a, b) => byScore(a, b) || a.submittedAt.localeCompare(b.submittedAt));
  }, [app, subs, people, stage, sortBy]);
  const decided = useMemo(() => decidedInStage(app, stage, subs).sort(byName), [app, subs, people, stage]);
  const selection = useSelection(rows.map(x => x.id));

  const planned = rows.filter(x => x.plannedDecision && options.includes(x.plannedDecision));
  const count = (d: PlannedDecision) => rows.filter(x => x.plannedDecision === d).length;
  const notPlanned = rows.length - planned.length;
  const accepted = subs.filter(x => x.status === "accepted").length;
  const blocker = positive === "invite" && count("invite") > 0 ? inviteBlocker(app) : null;

  const categories = useMemo(() => new Map(programs.map(p => [p.name, p.category])), [programs]);
  const fieldsOf = (x: Submission) => [...new Set(person(x).studyPrograms.map(name => categories.get(name) ?? "Other"))];

  const plan = (ids: string[], decision: PlannedDecision | null) => act(() => planDecision(ids, decision));
  const openFrom = (list: Submission[]) => (id: string) => onOpen(id, list.map(x => x.id));
  const switchStage = (next: Stage) => {
    setStage(next);
    selection.clear();
  };
  // Deciding before the interview took place is possible, but shown
  const interviewNote = (x: Submission): string | undefined => {
    const slot = app.slots.find(s => s.id === x.slotId);
    if (!slot) return "No interview slot booked";
    return slot.start > nowLocal() ? `Interview ${fmtSlot(slot.start)}, not done yet` : undefined;
  };

  return (
    <div class="stack">
      {app.pipeline === "interview" && <StageSwitch app={app} subs={subs} stage={stage} onSwitch={switchStage} />}
      <p class="muted small">
        Plan a decision for everyone first: nothing changes for applicants until you press “Apply & send”. Then all
        decisions are applied and the emails go out together.
      </p>

      <div class="stats">
        {options.map(d => <Stat value={count(d)} label={`Planned: ${PLAN_LABEL[d]}`} />)}
        <Stat value={notPlanned} label="Not planned yet" note={`of ${rows.length} in this stage`} />
        {app.spots
          ? <SpotsStat spots={app.spots} accepted={accepted} planned={positive === "accept" ? count("accept") : undefined} />
          : <Stat value={fmtScore(average(rows.filter(x => x.plannedDecision === positive).map(score)))}
              label={`Avg. ${scoreLabel.toLowerCase()} of planned “${PLAN_LABEL[positive]}”`} />}
      </div>

      <div class="row" style="gap:6px" role="group" aria-label="View">
        <button class={`chip-btn ${view === "planner" ? "is-active" : ""}`} onClick={() => setView("planner")}>
          Batch planner
        </button>
        <button class={`chip-btn ${view === "table" ? "is-active" : ""}`} onClick={() => setView("table")}>Table</button>
      </div>

      {view === "planner" && (
        <BatchPlanner rows={rows} decided={decided} fixed={decided.filter(x => pastDecision(app, stage, x)!.positive)}
          positive={positive} person={person} score={score} scoreLabel={scoreLabel} fieldsOf={fieldsOf}
          onOpen={openFrom(rows)} onPlan={plan} spots={app.spots ? Math.max(0, app.spots - accepted) : undefined}
          note={afterInterviews ? interviewNote : undefined} />
      )}
      {view === "table" && (
        <>
          <TakenGroup rows={rows.filter(x => x.plannedDecision === positive)} positive={positive} person={person}
            fieldsOf={fieldsOf} />
          <div class="row">
            <select class="input input--sm" style="width:auto" value={sortBy} aria-label="Sort"
              onChange={e => setSortBy(e.currentTarget.value as SortBy)}>
              <option value="score">Highest score first</option>
              <option value="plan">By planned decision</option>
              <option value="name">Name A–Z</option>
            </select>
            <span class="spacer" />
            <PlanTop topN={topN} onTopN={setTopN} rows={rows} positive={positive} score={score} />
          </div>
          {rows.length === 0 && (
            <div class="empty">
              Nobody in this stage
              {afterInterviews ? " yet. Invited applicants appear here after the screening decisions" : ""}.
            </div>
          )}
          {rows.length > 0 && (
            <OpenTable rows={rows} person={person} score={score} scoreLabel={scoreLabel} sheetCount={sheetCount}
              options={options} selection={selection} onOpen={openFrom(rows)} onPlan={plan} />
          )}
        </>
      )}

      {decided.length > 0 && (
        <DecidedTable app={app} stage={stage} rows={decided} person={person} score={score} scoreLabel={scoreLabel}
          onOpen={openFrom(decided)} />
      )}

      {selection.selected.size > 0 && (
        <SelectionBar ids={[...selection.selected]} options={options} onPlan={plan} onClear={selection.clear} />
      )}
      {selection.selected.size === 0 && planned.length > 0 && (
        <div class="bulkbar" role="toolbar" aria-label="Apply decisions">
          <strong>{plural(planned.length, "decision")} planned</strong>
          <span class="small" style="opacity:.85">
            {options.map(d => `${count(d)} ${PLAN_LABEL[d].toLowerCase()}`).join(" · ")}
            {notPlanned > 0 && ` · ${notPlanned} still open`}
          </span>
          <button class="btn btn--primary btn--sm" onClick={() => setApplying(true)}>Apply & send…</button>
        </div>
      )}
      {applying && (
        <ApplyDecisions app={app} subs={subs} planned={planned} options={options} blocker={blocker}
          onClose={() => setApplying(false)} />
      )}
    </div>
  );
}

function StageSwitch({ app, subs, stage, onSwitch }: {
  app: Application; subs: Submission[]; stage: Stage; onSwitch: (stage: Stage) => void;
}) {
  const button = (key: Stage, label: string) => {
    const decided = decidedInStage(app, key, subs).length;
    return (
      <button class={`chip-btn ${stage === key ? "is-active" : ""}`} onClick={() => onSwitch(key)}>
        {label} <span class="chip-btn__count">{subs.filter(x => x.status === openStatus(app, key)).length}</span>
        {decided > 0 && <span class="muted small"> · {decided} decided</span>}
      </button>
    );
  };
  return (
    <div class="row" style="gap:6px" role="group" aria-label="Stage">
      {button("screening", "After screening: who to invite")}
      {button("final", "After interviews: final decision")}
    </div>
  );
}

/** `planned`: planned acceptances, only while they can be planned */
function SpotsStat({ spots, accepted, planned }: { spots: number; accepted: number; planned?: number }) {
  const note = `${accepted} accepted so far`;
  return (
    <Stat value={`${accepted + (planned ?? 0)} / ${spots}`} label="Spots"
      note={planned === undefined ? note : `${note} + ${planned} planned`} />
  );
}

/** Who'd be invited / accepted, by study field, university and degree */
function TakenGroup({ rows, positive, person, fieldsOf }: {
  rows: Submission[]; positive: PlannedDecision;
  person: (x: Submission) => { universities: string[]; degree?: string }; fieldsOf: (x: Submission) => string[];
}) {
  if (!rows.length) return null;
  return (
    <section class="card stack-s">
      <h3>Who you'd {positive} ({rows.length})</h3>
      <div class="grid-3" style="gap:20px">
        <Breakdown title="Field of study" values={rows.flatMap(fieldsOf)} total={rows.length} />
        <Breakdown title="University" values={rows.flatMap(x => person(x).universities)} total={rows.length} />
        <Breakdown title="Degree level" values={rows.map(x => person(x).degree ?? "Not given")} total={rows.length} />
      </div>
    </section>
  );
}

/** "Top 20 → Invite, rest → Reject" in one click */
function PlanTop({ topN, onTopN, rows, positive, score }: {
  /** As typed */
  topN: string; onTopN: (text: string) => void;
  rows: Submission[]; positive: PlannedDecision; score: (x: Submission) => number | undefined;
}) {
  const planTop = () => {
    const n = Math.max(0, Math.floor(Number(topN)));
    if (!n) return;
    // Ranking by score; applicants without a rating come last
    const ranked = [...rows].sort((a, b) => (score(b) ?? -1) - (score(a) ?? -1));
    const top = ranked.slice(0, n);
    const rest = ranked.slice(n);
    const unrated = top.filter(x => score(x) === undefined).length;
    const groups = [
      { ids: top.map(x => x.id), decision: positive },
      { ids: rest.map(x => x.id), decision: "reject" as const },
    ];
    const message = `Planned: top ${top.length} → ${PLAN_LABEL[positive]}, ${rest.length} → Reject`;
    const warning = unrated ? ` (${unrated} of the top ${top.length} aren't rated yet)` : "";
    act(() => planDecisions(groups), message + warning);
  };
  return (
    <span class="row small" style="gap:6px">
      Top
      <input class="input input--sm" style="width:70px" type="number" min={1} value={topN}
        onInput={e => onTopN(e.currentTarget.value)} aria-label="Number of top applicants" />
      → {PLAN_LABEL[positive]}, rest → Reject
      <button class="btn btn--secondary btn--sm" disabled={!Number(topN) || !rows.length} onClick={planTop}>Plan</button>
    </span>
  );
}

/** Plans the same decision for all ticked applicants */
function SelectionBar({ ids, options, onPlan, onClear }: {
  ids: string[]; options: PlannedDecision[];
  onPlan: (ids: string[], decision: PlannedDecision | null) => Promise<unknown>; onClear: () => void;
}) {
  const planAll = (decision: PlannedDecision | null) => onPlan(ids, decision).then(onClear);
  return (
    <div class="bulkbar" role="toolbar" aria-label="Plan for selected">
      <strong>{ids.length} selected</strong>
      {options.map(d => (
        <button class="btn btn--secondary btn--sm" onClick={() => planAll(d)}>Plan: {PLAN_LABEL[d]}</button>
      ))}
      <button class="btn btn--ghost btn--sm" onClick={() => planAll(null)}>Clear plan</button>
      <button class="btn btn--ghost btn--sm" onClick={onClear}>Cancel</button>
    </div>
  );
}
