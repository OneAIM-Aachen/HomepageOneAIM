// Scorecards of one stage for one applicant: everyone's ratings side by side,
// and your own to fill in.
import { useState } from "preact/hooks";
import { isDemoId } from "../../../lib/demoMode";
import { fmtSlot, nowLocal } from "../../../lib/fields";
import { applicantScore, deleteScoreSheet, saveScoreSheet, sheetScore, useStore } from "../../../lib/store";
import type { Account, Application, ReviewStage, Scorecard, ScoreSheet, Submission } from "../../../lib/types";
import { act, confirmDialog } from "../../ui/Ui";
import { fmtScore, REVIEW_STAGE_LABEL, ScoreSheetForm } from "../Review";

/** Stages with a scorecard for this applicant: screening always, the interview once they're past screening */
export function reviewStages(app: Application, sub: Submission): ReviewStage[] {
  const stages: ReviewStage[] = [];
  if (app.scorecards.screening) stages.push("screening");
  const pastScreening = sub.status !== "new" || sub.scoreSheets.some(x => x.stage === "interview");
  if (app.scorecards.interview && pastScreening) stages.push("interview");
  return stages;
}

/** Only a notice: the interview scorecard can still be filled in early */
function interviewNotice(app: Application, sub: Submission, name: string): string | undefined {
  const slot = app.slots.find(s => s.id === sub.slotId);
  if (!slot) return sub.status === "invited" ? `${name} hasn't booked an interview yet.` : undefined;
  if (slot.start <= nowLocal()) return undefined;
  return `The interview with ${name} is on ${fmtSlot(slot.start)}. Filling this in before then?`;
}

export function StageScores({ app, sub, stage, acc }: {
  app: Application; sub: Submission; stage: ReviewStage; acc: Account;
}) {
  const card = app.scorecards[stage]!;
  const sheets = sub.scoreSheets.filter(x => x.stage === stage);
  const mine = sheets.find(x => x.memberId === acc.memberId);
  const [editing, setEditing] = useState(false);
  const name = useStore(s => s.people.find(p => p.id === sub.personId)?.name ?? "The applicant");
  const notice = stage === "interview" ? interviewNotice(app, sub, name) : undefined;
  const canRate = !isDemoId(sub.id) && !!acc.memberId;
  const showForm = canRate && (editing || !mine);

  const saveMine = async (scores: Record<string, number>, note: string) => {
    await act(() => saveScoreSheet(sub.id, stage, scores, note, acc), "Scorecard saved");
    setEditing(false);
  };
  const deleteMine = async () => {
    const ok = await confirmDialog({
      title: "Delete your scorecard?", message: "Your ratings for this stage are removed.",
      danger: true, confirmLabel: "Delete",
    });
    if (ok) act(() => deleteScoreSheet(mine!.id), "Deleted");
  };

  return (
    <section class="stack-s">
      <div class="row row--between">
        <h3>{REVIEW_STAGE_LABEL[stage]} scorecard</h3>
        <span class="small">
          {sheets.length
            ? <>Average <strong>{fmtScore(applicantScore(app, sub)[stage])}</strong> / 5 from {sheets.length}</>
            : <span class="muted">Not rated yet</span>}
        </span>
      </div>
      {notice && <p class="card card--tint small" role="note" style="padding:10px 14px">{notice}</p>}
      {sheets.length > 0 && <SheetTable card={card} sheets={sheets} />}
      {showForm && (
        <div class="card" style="padding:14px 16px;box-shadow:none">
          <ScoreSheetForm card={card} sheet={mine} onSave={saveMine}
            onCancel={editing ? () => setEditing(false) : undefined} />
        </div>
      )}
      {canRate && mine && !editing && (
        <div class="row">
          <span class="muted small">Your total: <strong>{fmtScore(sheetScore(card, mine))}</strong></span>
          <button class="btn btn--ghost btn--sm" onClick={() => setEditing(true)}>Edit my scorecard</button>
          <button class="btn btn--ghost btn--sm" onClick={deleteMine}>Delete</button>
        </div>
      )}
      {!acc.memberId && <p class="muted small">Scorecards need your personal team account.</p>}
    </section>
  );
}

/** One column per team member who rated, then their justifications */
function SheetTable({ card, sheets }: { card: Scorecard; sheets: ScoreSheet[] }) {
  const team = useStore(s => s.team);
  const nameOf = (sheet: ScoreSheet) => team.find(m => m.id === sheet.memberId)?.name;
  return (
    <>
      <div class="table-wrap">
        <table class="table table--compact">
          <thead>
            <tr><th>Category</th>{sheets.map(x => <th class="num">{nameOf(x)?.split(" ")[0] ?? "Former"}</th>)}</tr>
          </thead>
          <tbody>
            {card.criteria.map(c => (
              <tr>
                <td title={c.help}>{c.label}{c.weight > 1 && <span class="muted small"> ×{c.weight}</span>}</td>
                {sheets.map(x => <td class="num">{x.scores[c.id] ?? "–"}</td>)}
              </tr>
            ))}
            <tr>
              <td><strong>Total</strong></td>
              {sheets.map(x => <td class="num"><strong>{fmtScore(sheetScore(card, x))}</strong></td>)}
            </tr>
          </tbody>
        </table>
      </div>
      {sheets.filter(x => x.note).map(x => (
        <p class="small"><strong>{nameOf(x) ?? "Former member"}:</strong> {x.note}</p>
      ))}
    </>
  );
}
