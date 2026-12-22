import { useEffect, useRef } from "preact/hooks";
import { appTitle } from "../../../lib/fields";
import { useStore } from "../../../lib/store";
import type { Account, Application, Person } from "../../../lib/types";
import { Avatar, StatusChip } from "../../ui/Ui";
import { IconX } from "../../ui/Icons";
import { Answers } from "../Answers";
import { NotesSection } from "./NotesSection";
import { reviewStages, StageScores } from "./StageScores";
import { semesterText } from "./StudyCell";

/** "Medicine, Physics · RWTH Aachen · 3. semester · Master" */
function profileLine(person: Person): string {
  const programs = person.studyPrograms.join(", ");
  const details = [person.universities.join(", "), semesterText(person, "semester"), person.degree].filter(Boolean);
  return [programs, ...details].join(" · ");
}

/**
 * Full-screen review: the application on the left, scorecards and notes on the
 * right; both sides scroll on their own. Previous / next follow the list order.
 */
export function ReviewSplit({ acc, app, subId, order, onNavigate, onClose }: {
  acc: Account; app: Application; subId: string; order: string[]; onNavigate: (id: string) => void; onClose: () => void;
}) {
  const sub = useStore(s => s.submissions.find(x => x.id === subId));
  const person = useStore(s => s.people.find(p => p.id === sub?.personId));
  const left = useRef<HTMLDivElement>(null);
  const position = order.indexOf(subId);
  const listed = position >= 0;   // a filter can hide the open applicant from the list
  const previous = listed ? order[position - 1] : undefined;
  const next = listed ? order[position + 1] : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      // Alt + arrows: previous / next applicant (plain arrows stay for text fields)
      if (e.altKey && e.key === "ArrowLeft" && previous) onNavigate(previous);
      if (e.altKey && e.key === "ArrowRight" && next) onNavigate(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previous, next]);
  // The next applicant starts at the top again
  useEffect(() => { left.current?.scrollTo(0, 0); }, [subId]);

  if (!sub || !person) return null;
  const stages = reviewStages(app, sub);

  return (
    <div class="review-split" role="dialog" aria-modal="true" aria-label={`Review ${person.name}`}>
      <header class="review-split__head">
        <Avatar name={person.name} />
        <div style="min-width:0">
          <strong style="color:var(--color-text-heading)">{person.name}</strong>
          <div class="row small" style="gap:6px">
            <StatusChip status={sub.status} />
            <span class="muted">{appTitle(app)}</span>
          </div>
        </div>
        <span class="spacer" />
        {listed && <span class="muted small">{position + 1} of {order.length}</span>}
        <button class="btn btn--secondary btn--sm" disabled={!previous} title="Previous applicant (Alt + ←)"
          onClick={() => previous && onNavigate(previous)}>← Previous</button>
        <button class="btn btn--secondary btn--sm" disabled={!next} title="Next applicant (Alt + →)"
          onClick={() => next && onNavigate(next)}>Next →</button>
        <button class="icon-btn" aria-label="Close" onClick={onClose}><IconX /></button>
      </header>
      <div class="review-split__body">
        <div class="review-split__pane" ref={left}>
          <section class="stack-s">
            <span class="overline">Application</span>
            <p class="muted small">{profileLine(person)}</p>
            <Answers app={app} sub={sub} />
          </section>
        </div>
        <div class="review-split__pane review-split__pane--side">
          {stages.length === 0 && (
            <p class="muted small">No scorecard for this application yet (tab “Scorecards”).</p>
          )}
          {stages.map(stage => (
            <StageScores key={`${sub.id}-${stage}`} app={app} sub={sub} stage={stage} acc={acc} />
          ))}
          <NotesSection key={sub.id} sub={sub} />
        </div>
      </div>
    </div>
  );
}
