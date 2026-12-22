import { useState } from "preact/hooks";
import { isDemoId } from "../../../lib/demoMode";
import { addComment } from "../../../lib/store";
import type { Submission } from "../../../lib/types";
import { act } from "../../ui/Ui";
import { STAGE_LABEL } from "../Review";

const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const fmtDateTime = (iso: string) => dateTimeFormat.format(new Date(iso)).replace("Sept", "Sep");

/** The team's notes about an applicant, newest first, and a field for a new one */
export function NotesSection({ sub }: { sub: Submission }) {
  const [comment, setComment] = useState("");
  const add = async () => {
    await act(() => addComment(sub.id, comment));
    setComment("");
  };
  return (
    <section class="stack-s">
      <h3>Notes</h3>
      <p class="muted small">
        Only visible to the team. Each note is marked with the stage of the process and the time it was written.
      </p>
      {[...sub.comments].reverse().map(c => (
        <div class="note">
          <div class="row small" style="gap:8px">
            {c.stage && <span class="chip chip--outline">{STAGE_LABEL[c.stage]}</span>}
            <strong style="color:var(--color-text-heading)">{c.author}</strong>
            <span class="spacer" />
            <span class="muted">{fmtDateTime(c.at)}</span>
          </div>
          <p style="margin-top:6px;white-space:pre-wrap">{c.text}</p>
        </div>
      ))}
      <textarea class="input" style="min-height:70px" placeholder={`Add a note (stage: ${STAGE_LABEL[sub.status]})…`}
        value={comment} disabled={isDemoId(sub.id)} onInput={e => setComment(e.currentTarget.value)} />
      <button class="btn btn--secondary btn--sm" style="align-self:flex-start" disabled={!comment.trim()} onClick={add}>
        Add note
      </button>
    </section>
  );
}
