// Tab "Scorecards": the application's own scorecards, copied from templates
// and editable here.
import { useState } from "preact/hooks";
import { same } from "../../../lib/same";
import { saveApplication, useStore } from "../../../lib/store";
import type { Application, ReviewStage, Scorecard, Submission } from "../../../lib/types";
import { actOk, useLeaveGuard } from "../../ui/Ui";
import { REVIEW_STAGE_LABEL, ScorecardEditor, scorecardValid } from "../Review";

type Cards = Application["scorecards"];

export function ScorecardsTab({ app, subs }: { app: Application; subs: Submission[] }) {
  const stages: ReviewStage[] = app.pipeline === "interview" ? ["screening", "interview"] : ["screening"];
  const [drafts, setDrafts] = useState<Cards>(structuredClone(app.scorecards));
  const dirty = !same(drafts, app.scorecards);
  const valid = stages.every(stage => !drafts[stage] || scorecardValid(drafts[stage]!));
  const save = async () => valid && actOk(() => saveApplication({ ...app, scorecards: drafts }), "Scorecards saved");
  const discard = () => setDrafts(structuredClone(app.scorecards));
  useLeaveGuard(dirty, save, discard);

  const change = (stage: ReviewStage, card: Scorecard | undefined) => {
    const next = { ...drafts, [stage]: card };
    if (!card) delete next[stage];
    setDrafts(next);
  };
  const sheetCount = (stage: ReviewStage) => subs.flatMap(x => x.scoreSheets).filter(x => x.stage === stage).length;

  return (
    <div class="stack">
      <p class="muted small">
        Every team member rates applicants with these scorecards: one sheet per person and stage. Templates are managed
        under Blueprints → Scorecards; changes here only affect this application.
      </p>
      {stages.map(stage => (
        <StageCard stage={stage} card={drafts[stage]} sheetCount={sheetCount(stage)}
          onChange={card => change(stage, card)} />
      ))}
      <div class="row">
        <button class="btn btn--primary" disabled={!dirty || !valid} onClick={save}>Save scorecards</button>
        {dirty && <button class="btn btn--ghost" onClick={discard}>Discard changes</button>}
        {!valid && <span class="small field__error">Every category needs a name.</span>}
      </div>
    </div>
  );
}

function StageCard({ stage, card, sheetCount, onChange }: {
  stage: ReviewStage; card?: Scorecard;
  /** Scorecards already filled in for this stage */
  sheetCount: number;
  onChange: (card: Scorecard | undefined) => void;
}) {
  const templates = useStore(s => s.scorecards);
  const applyTemplate = (id: string) => {
    const template = templates.find(x => x.id === id);
    if (template) onChange({ name: template.name, criteria: structuredClone(template.criteria) });
  };
  return (
    <section class="card stack">
      <div class="row row--between">
        <h3>{REVIEW_STAGE_LABEL[stage]} scorecard</h3>
        <div class="row" style="gap:6px">
          <select class="input input--sm" style="width:auto" value="" aria-label="Use template"
            onChange={e => applyTemplate(e.currentTarget.value)}>
            <option value="">{card ? "Replace with template…" : "Use template…"}</option>
            {templates.map(t => <option value={t.id}>{t.name}</option>)}
          </select>
          {card && <button class="btn btn--ghost btn--sm" onClick={() => onChange(undefined)}>Remove</button>}
        </div>
      </div>
      {sheetCount > 0 && (
        <p class="small" style="color:var(--p-amber)">
          {sheetCount} scorecard{sheetCount > 1 ? "s were" : " was"} already filled in. Removing categories drops their
          ratings from the totals.
        </p>
      )}
      {card
        ? <ScorecardEditor value={card} onChange={onChange} />
        : <p class="muted small">No scorecard for this stage. Pick a template to start.</p>}
    </section>
  );
}
