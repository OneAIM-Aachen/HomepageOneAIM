// Batch planner of the Decisions tab: put people into the batch (= planned
// invite / accept) or take them out, and see live how the batch is composed
// compared with all applicants of the stage.
import { useState } from "preact/hooks";
import { plural } from "../../../lib/fields";
import type { Person, PlannedDecision, Submission } from "../../../lib/types";
import { fmtScore } from "../Review";
import { Composition } from "./Composition";
import { average } from "./decisionStage";

/** Semester ranges for the composition */
function semesterGroup(semester?: string): string {
  if (!semester || !/^\d/.test(semester)) return "Not applicable / not given";
  const n = parseInt(semester, 10);   // "12+" counts as 12
  if (n <= 3) return "1st–3rd semester";
  if (n <= 6) return "4th–6th semester";
  if (n <= 9) return "7th–9th semester";
  return "10th semester or later";
}

export function BatchPlanner({
  rows, fixed, decided, positive, person, score, scoreLabel, fieldsOf, onOpen, onPlan, spots, note,
}: {
  rows: Submission[];
  /** Already invited / accepted in this stage: part of the batch, can't be planned any more */
  fixed: Submission[];
  /** Everyone already decided in this stage (part of the pool) */
  decided: Submission[];
  /** The decision that takes someone into the batch */
  positive: PlannedDecision;
  person: (x: Submission) => Person;
  score: (x: Submission) => number | undefined;
  scoreLabel: string;
  /** Fields of study, e.g. "Medicine" */
  fieldsOf: (x: Submission) => string[];
  onOpen: (id: string) => void;
  onPlan: (ids: string[], decision: PlannedDecision | null) => Promise<unknown>;
  /** Free spots, if the application has a limit */
  spots?: number;
  /** Short hint per candidate, e.g. "No interview slot booked" */
  note?: (x: Submission) => string | undefined;
}) {
  const [query, setQuery] = useState("");
  const [topN, setTopN] = useState("");
  const byScore = (a: Submission, b: Submission) => (score(b) ?? -1) - (score(a) ?? -1);
  const planned = rows.filter(x => x.plannedDecision === positive).sort(byScore);
  const candidates = rows.filter(x => x.plannedDecision !== positive).sort(byScore);
  // Whole batch = already decided + planned now; pool = everyone of this stage, decided or not
  const batch = [...fixed, ...planned];
  const pool = [...rows, ...decided];
  const spotsLeft = positive === "accept" && spots !== undefined ? spots - planned.length : undefined;

  const wanted = query.trim().toLowerCase();
  const matches = (x: Submission) => {
    const p = person(x);
    return `${p.name} ${p.studyPrograms.join(" ")} ${p.universities.join(" ")}`.toLowerCase().includes(wanted);
  };
  // Rated candidates, best first (unrated ones are never added automatically)
  const rated = candidates.filter(x => score(x) !== undefined);
  const addTop = (count: number) => {
    const best = rated.slice(0, Math.max(0, count));
    if (best.length) onPlan(best.map(x => x.id), positive);
  };
  const notRejected = candidates.filter(x => x.plannedDecision !== "reject");

  // Values per person for each dimension (a person can count in several, e.g. two study programs)
  const dimensions: { title: string; of: (x: Submission) => string[] }[] = [
    { title: "Field of study", of: fieldsOf },
    { title: "Study program", of: x => person(x).studyPrograms },
    { title: "University", of: x => person(x).universities },
    { title: "Degree level", of: x => [person(x).degree ?? "Not given"] },
    { title: "Semester", of: x => [semesterGroup(person(x).semester)] },
    { title: "Work experience", of: x => [person(x).companies.length ? "Worked at a company" : "No company yet"] },
  ];

  const item = (x: Submission, kind: "candidate" | "planned" | "decided") => {
    const p = person(x);
    const sc = score(x);
    const hint = kind === "decided" ? undefined : note?.(x);
    return (
      <div class={`planner__item ${kind === "decided" ? "planner__item--fixed" : ""}`}>
        <button class="link-btn planner__who" onClick={() => onOpen(x.id)} title="Open profile">
          <strong>{p.name}</strong>
          <span class="muted small">{[p.studyPrograms[0], p.universities[0], p.degree].filter(Boolean).join(" · ")}</span>
          {hint && <span class="small" style="color:var(--p-amber)">{hint}</span>}
        </button>
        <span class="score-pill" title={scoreLabel}>{sc !== undefined ? fmtScore(sc) : <small>–</small>}</span>
        {kind === "candidate" && (
          <button class="icon-btn planner__move planner__move--add" aria-label={`Add ${p.name} to the batch`}
            title="Add to the batch" onClick={() => onPlan([x.id], positive)}>+</button>
        )}
        {kind === "planned" && (
          <button class="icon-btn planner__move" aria-label={`Take ${p.name} out of the batch`}
            title="Take out" onClick={() => onPlan([x.id], null)}>×</button>
        )}
        {kind === "decided" && <span class="chip chip--outline" title="Decision already applied">Decided</span>}
      </div>
    );
  };

  return (
    <div class="stack">
      <section class="card stack">
        <div class="row row--between">
          <h3>Batch composition</h3>
          <span class="small">
            <strong>{batch.length}</strong> in the batch
            {fixed.length > 0 && <span class="muted"> ({fixed.length} decided + {planned.length} planned)</span>}
            {spotsLeft !== undefined && ` · ${Math.max(0, spotsLeft)} of ${plural(spots!, "free spot")} left`}
            {" · "}avg. {scoreLabel.toLowerCase()} <strong>{fmtScore(average(batch.map(score)))}</strong>
            {" "}<span class="muted">(all: {fmtScore(average(pool.map(score)))})</span>
          </span>
        </div>
        {spotsLeft !== undefined && spotsLeft < 0 && (
          <p class="small field__error">{-spotsLeft} more than the free spots.</p>
        )}
        <div class="row" style="gap:8px">
          {spotsLeft !== undefined && spotsLeft > 0 && (
            <button class="btn btn--primary btn--sm" disabled={!rated.length}
              title="Adds the highest-scored candidates until all free spots are taken (unrated ones are skipped)"
              onClick={() => addTop(spotsLeft)}>
              Fill {plural(spotsLeft, "free spot")} with the top scores
            </button>
          )}
          <span class="row small" style="gap:6px">
            Add top
            <input class="input input--sm" style="width:64px" type="number" min={1} value={topN}
              onInput={e => setTopN(e.currentTarget.value)} aria-label="Number of top candidates to add" />
            by score
            <button class="btn btn--secondary btn--sm" disabled={!Number(topN) || !rated.length}
              onClick={() => addTop(Math.floor(Number(topN)))}>Add</button>
          </span>
        </div>
        <p class="muted small composition__legend">
          Bars: share in the whole batch
          {fixed.length > 0 && (
            <>
              {" "}· <span class="composition__key composition__key--fixed" /> already decided
              {" "}· <span class="composition__key composition__key--planned" /> planned now
            </>
          )}
          . The line marks the share among all {pool.length} applicants of this stage.
        </p>
        <div class="grid-3" style="gap:22px">
          {dimensions.map(({ title, of }) => (
            <Composition title={title} fixed={fixed.flatMap(of)} planned={planned.flatMap(of)} pool={pool.flatMap(of)}
              batchSize={batch.length} poolSize={pool.length} />
          ))}
        </div>
      </section>

      <div class="planner">
        <section class="card stack-s planner__col">
          <div class="row row--between">
            <h3>In the batch ({planned.length})</h3>
            {planned.length > 0 && (
              <button class="btn btn--ghost btn--sm" onClick={() => onPlan(planned.map(x => x.id), null)}>Empty</button>
            )}
          </div>
          <p class="muted small">Planned to {positive}.</p>
          <div class="planner__list">
            {planned.map(x => item(x, "planned"))}
            {planned.length === 0 && <p class="muted small">Nobody planned yet. Add candidates with +.</p>}
            {fixed.length > 0 && (
              <>
                <p class="overline" style="margin-top:10px">
                  Already {positive === "invite" ? "invited" : "accepted"} ({fixed.length})
                </p>
                {[...fixed].sort(byScore).map(x => item(x, "decided"))}
              </>
            )}
          </div>
        </section>
        <section class="card stack-s planner__col">
          <div class="row row--between">
            <h3>Candidates ({candidates.length})</h3>
            {notRejected.length > 0 && (
              <button class="btn btn--ghost btn--sm" title="Plans a rejection for everyone not in the batch"
                onClick={() => onPlan(notRejected.map(x => x.id), "reject")}>Rest → Reject</button>
            )}
          </div>
          <input class="input input--sm" placeholder="Search name, study program, university…" value={query}
            onInput={e => setQuery(e.currentTarget.value)} aria-label="Search candidates" />
          <div class="planner__list">
            {candidates.filter(matches).map(x => item(x, "candidate"))}
            {candidates.length === 0 && <p class="muted small">Everyone of this stage is in the batch.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
