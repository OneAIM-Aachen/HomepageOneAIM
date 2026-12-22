// Profile of one applicant next to the list: score, interview, reviewers,
// answers, notes and what can be decided.
import { isDemoId } from "../../../lib/demoMode";
import { fmtDate, fmtSlot, STATUS_LABEL } from "../../../lib/fields";
import {
  applicantScore, assignReviewers, planDecision, sendInterviewDetails, unassignReviewer, useStore, type Decision,
} from "../../../lib/store";
import type { Account, Application, PlannedDecision, Submission } from "../../../lib/types";
import { act, Avatar, Drawer, StatusChip } from "../../ui/Ui";
import { Answers } from "../Answers";
import { AddMember, fmtScore, MemberChips } from "../Review";
import { decidedVerb, DECISION, decisionsFor, isDecided } from "./decisions";
import { NotesSection } from "./NotesSection";
import { OtherApps } from "./OtherApps";
import { reviewStages, StageScores } from "./StageScores";

export function ApplicantDrawer({ acc, app, sub, onClose, onDecide, onReview }: {
  acc: Account; app: Application; sub: Submission;
  onClose: () => void; onDecide: (d: Decision) => void; onReview: () => void;
}) {
  const person = useStore(s => s.people.find(p => p.id === sub.personId)!);
  const others = useStore(s => s.submissions.filter(x => x.personId === sub.personId && x.id !== sub.id).length);
  const demo = isDemoId(sub.id);
  const hasScorecards = Object.keys(app.scorecards).length > 0;

  const head = (
    <div class="row" style="flex-wrap:nowrap">
      <Avatar name={person.name} large />
      <div style="min-width:0">
        <h2 style="font-size:1.25rem">{person.name}</h2>
        <div class="row" style="gap:6px;margin-top:4px">
          <StatusChip status={sub.status} />
          <span class="muted small">{person.email}</span>
        </div>
        <OtherApps sub={sub} />
      </div>
    </div>
  );
  const foot = (
    <>
      {demo
        ? <span class="muted small">Demo applicant: view only.</span>
        : <DecisionButtons app={app} sub={sub} onDecide={onDecide} />}
      {sub.status === "invited" && sub.slotId && (
        <button class="btn btn--secondary btn--sm" title="Emails time, place and meeting link again"
          onClick={() => act(() => sendInterviewDetails(sub.id),
            r => (r.skipped ? `Not sent yet: ${r.skipped}` : "Interview details sent"))}>
          Send interview details
        </button>
      )}
      <span class="spacer" />
      <a class="btn btn--ghost btn--sm" href={`/outbox?p=${person.id}`}>Emails →</a>
      <a class="btn btn--ghost btn--sm" href={`/crm?p=${person.id}`}>CRM profile{others ? ` (+${others})` : ""} →</a>
    </>
  );

  return (
    <Drawer onClose={onClose} head={head} foot={foot}>
      <div class="grid-2">
        {app.pipeline !== "instant" && (
          <div class="card stack-s" style="padding:14px 16px">
            <span class="overline">Score</span>
            <ScoreSummary app={app} sub={sub} />
          </div>
        )}
        {app.pipeline === "interview" && (
          <div class="card stack-s" style="padding:14px 16px">
            <span class="overline">Interview</span>
            <InterviewInfo app={app} sub={sub} />
          </div>
        )}
      </div>

      <section class="stack-s">
        <h3>Reviewers</h3>
        <div class="row">
          <MemberChips ids={sub.reviewerIds} empty="Nobody assigned yet."
            onRemove={demo ? undefined : id => act(() => unassignReviewer(sub.id, id))} />
          {!demo && (
            <AddMember label="Add reviewer…" exclude={sub.reviewerIds} city={app.tags.location}
              onAdd={id => act(() => assignReviewers([sub.id], [id]), "Reviewer assigned")} />
          )}
        </div>
      </section>

      {hasScorecards && (
        <button class="btn btn--primary btn--sm" style="align-self:flex-start" onClick={onReview}>
          Review side by side: application + scorecard
        </button>
      )}
      {reviewStages(app, sub).map(stage => (
        <StageScores key={`${sub.id}-${stage}`} app={app} sub={sub} stage={stage} acc={acc} />
      ))}
      {app.pipeline !== "instant" && !hasScorecards && (
        <p class="muted small">No scorecard for this application yet. Add one in the tab “Scorecards”.</p>
      )}

      <section class="stack-s">
        <h3>Application</h3>
        <Answers app={app} sub={sub} />
      </section>

      <NotesSection sub={sub} />

      <section class="stack-s">
        <h3>History</h3>
        <div class="history">
          {[...sub.history].reverse().map(h => (
            <div class="history__item">
              <span class="history__dot" />
              <span>
                <strong>{STATUS_LABEL[h.status]}</strong> <span class="muted">· {fmtDate(h.at)} · {h.by}</span>
              </span>
            </div>
          ))}
        </div>
      </section>
    </Drawer>
  );
}

function DecisionButtons({ app, sub, onDecide }: {
  app: Application; sub: Submission; onDecide: (d: Decision) => void;
}) {
  const decisions = decisionsFor(app, sub.status);
  if (!decisions.length) return <span class="muted small">Confirmed automatically (instant pipeline).</span>;
  const choices = decisions.filter(d => d !== "reset");
  return (
    <>
      {isDecided(sub.status)
        ? choices.map(d => (
            <button class={`btn btn--sm ${d === "accept" ? "btn--success" : "btn--secondary"}`}
              onClick={() => onDecide(d)}>{decidedVerb(d, sub.status)}</button>
          ))
        : choices.map(d => <PlanButton sub={sub} decision={d as PlannedDecision} />)}
      {decisions.includes("reset") && (
        <button class="btn btn--sm btn--ghost" onClick={() => onDecide("reset")}>{DECISION.reset.verb}</button>
      )}
    </>
  );
}

/** Plans the decision, or takes the plan back */
function PlanButton({ sub, decision }: { sub: Submission; decision: PlannedDecision }) {
  const { verb, button } = DECISION[decision];
  const planned = sub.plannedDecision === decision;
  const toggle = () => act(
    () => planDecision([sub.id], planned ? null : decision),
    planned ? "Plan removed" : `Planned: ${verb}`,
  );
  return (
    <button class={`btn btn--sm ${planned ? button : "btn--secondary"}`}
      title="Planned only: applied and sent together under “Decisions”" onClick={toggle}>
      {planned ? `✓ Planned: ${verb}` : `Plan: ${verb}`}
    </button>
  );
}

function ScoreSummary({ app, sub }: { app: Application; sub: Submission }) {
  const score = applicantScore(app, sub);
  if (!score.sheets) return <span class="muted small">Not rated yet: fill in the scorecard below.</span>;
  const sheets = (stage: "screening" | "interview") => sub.scoreSheets.filter(x => x.stage === stage).length;
  const part = (label: string, value: number | undefined, count: number) => value !== undefined && (
    <span>{label} <strong>{fmtScore(value)}</strong><span class="muted"> ({count})</span></span>
  );
  return (
    <span class="stack-s" style="gap:2px">
      <span class="score-pill" style="font-size:1.4rem">{fmtScore(score.overall)}<small>/ 5</small></span>
      <span class="small row" style="gap:10px">
        {part("Screening", score.screening, sheets("screening"))}
        {part("Interview", score.interview, sheets("interview"))}
      </span>
    </span>
  );
}

function InterviewInfo({ app, sub }: { app: Application; sub: Submission }) {
  const slot = app.slots.find(s => s.id === sub.slotId);
  if (!slot) {
    return <span class="muted small">{sub.status === "invited" ? "Invited, no slot booked yet" : "Not invited"}</span>;
  }
  return (
    <span>
      <strong>{fmtSlot(slot.start)}</strong><br />
      <span class="muted small">{slot.mode === "online" ? "Online" : slot.location}</span>
      {slot.meetingLink && (
        <><br /><a class="small" href={slot.meetingLink} target="_blank" rel="noopener">Join meeting</a></>
      )}
      <span class="stack-s" style="margin-top:8px">
        <span class="muted small">Interviewers</span>
        <MemberChips ids={slot.interviewerIds} empty="Nobody assigned yet (tab “Interview slots”)" />
      </span>
    </span>
  );
}
