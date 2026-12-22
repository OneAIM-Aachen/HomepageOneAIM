// Answers to a feedback: summary per question, and per participant.
import { useState } from "preact/hooks";
import { fmtShort, plural } from "../../../lib/fields";
import { feedbackLink, usePeopleById } from "../../../lib/store";
import type { Answer, FeedbackForm, Field, Submission } from "../../../lib/types";
import { Avatar, Modal, toast } from "../../ui/Ui";
import { FieldAnswers } from "../Answers";
import { isParticipant, useReach } from "./feedbackReach";

export function FeedbackAnswers({ fb, subs }: { fb: FeedbackForm; subs: Submission[] }) {
  const { responses, participants, gotLink, answered } = useReach(fb, subs);
  const people = usePeopleById();
  const [openId, setOpenId] = useState<string | null>(null);
  const listed = subs.filter(x => isParticipant(x) || answered.has(x.id));
  const nameOf = (sub: Submission) => people.get(sub.personId)?.name ?? "Unknown";
  const opened = responses.find(r => r.id === openId);
  const openedSub = opened && subs.find(x => x.id === opened.submissionId);

  const copyLink = (sub: Submission) => {
    navigator.clipboard?.writeText(feedbackLink(sub, fb.id));
    toast("Personal feedback link copied");
  };

  return (
    <div class="stack">
      {responses.length === 0 && (
        <div class="empty">
          No answers yet.{fb.sentAt ? "" : " Answers show up here once the link has been sent."}
        </div>
      )}
      {responses.length > 0 && (
        <section class="card stack">
          <div class="card__head">
            <h2>Summary</h2>
            <span class="muted small">{responses.length} of {participants.length} answered</span>
          </div>
          {fb.fields.map(f => <QuestionSummary field={f} answers={responses.map(r => r.answers[f.id])} />)}
        </section>
      )}

      <section class="card card--flush">
        <div class="card__head" style="padding:20px 24px 0"><h2>Participants</h2></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Participant</th><th>Link</th><th>Answered</th><th></th></tr></thead>
            <tbody>
              {listed.map(x => {
                const response = responses.find(r => r.submissionId === x.id);
                return (
                  <tr class={response ? "is-clickable" : ""} onClick={() => response && setOpenId(response.id)}>
                    <td><div class="cell-person"><Avatar name={nameOf(x)} /><strong>{nameOf(x)}</strong></div></td>
                    <td class="muted">{gotLink.has(x.id) || response ? "sent" : "not sent yet"}</td>
                    <td>
                      {response
                        ? <span class="chip chip--green">{fmtShort(response.submittedAt)}</span>
                        : <span class="muted">–</span>}
                    </td>
                    <td style="text-align:right">
                      <button class="btn btn--ghost btn--sm"
                        onClick={e => { e.stopPropagation(); copyLink(x); }}>Copy link</button>
                    </td>
                  </tr>
                );
              })}
              {listed.length === 0 && <tr><td colSpan={4} class="muted">No accepted participants yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {opened && openedSub && (
        <Modal title={`Feedback from ${nameOf(openedSub)}`} onClose={() => setOpenId(null)} wide>
          <p class="muted small">Answered {fmtShort(opened.submittedAt)}</p>
          <FieldAnswers fields={fb.fields} answers={opened.answers} at={opened.submittedAt} />
        </Modal>
      )}
    </div>
  );
}

const isGiven = (answer: Answer) =>
  answer !== undefined && answer !== "" && !(Array.isArray(answer) && !answer.length);

function QuestionSummary({ field, answers }: { field: Field; answers: Answer[] }) {
  const given = answers.filter(isGiven);
  return (
    <div class="stack-s" style="padding-top:12px;border-top:1px solid var(--color-border-subtle, #E5E9F2)">
      <strong style="color:var(--color-text-heading)">{field.label}</strong>
      <span class="muted small">{plural(given.length, "answer")}</span>
      <AnswerSummary field={field} given={given} />
    </div>
  );
}

/** Bars for questions with options, the average for numbers, otherwise all texts */
function AnswerSummary({ field, given }: { field: Field; given: Answer[] }) {
  switch (field.kind) {
    case "yesno": {
      const chosen = given.map(answer => (answer ? "Yes" : "No"));
      return <OptionBars options={["Yes", "No"]} chosen={chosen} total={given.length} />;
    }
    case "single":
    case "dropdown":
    case "multi": {
      const chosen = given.flatMap(answer => (Array.isArray(answer) ? answer.map(String) : [String(answer)]));
      // Options that were renamed or removed later still count
      const options = new Set([...(field.options ?? []), ...chosen]);
      return <OptionBars options={[...options]} chosen={chosen} total={given.length} />;
    }
    case "number": {
      const numbers = given.map(Number).filter(n => !Number.isNaN(n));
      const average = numbers.reduce((a, b) => a + b, 0) / numbers.length;
      return <p class="small">Average <strong>{numbers.length ? average.toFixed(1) : "–"}</strong></p>;
    }
  }
  if (!given.length) return <p class="muted small">No answers.</p>;
  return (
    <ul class="stack-s" style="margin:0;padding-left:18px">
      {given.map(answer => <li class="small" style="white-space:pre-line">{String(answer)}</li>)}
    </ul>
  );
}

/** `total`: how many people answered (one can choose several options) */
function OptionBars({ options, chosen, total }: { options: string[]; chosen: string[]; total: number }) {
  return (
    <div class="stack-s">
      {options.map(option => {
        const count = chosen.filter(x => x === option).length;
        const percent = total ? Math.round((count / total) * 100) : 0;
        return (
          <div class="row" style="gap:10px;flex-wrap:nowrap">
            <span class="small" style="width:38%;min-width:0">{option}</span>
            <span style="flex:1;height:10px;border-radius:6px;background:var(--color-border-subtle, #E5E9F2);overflow:hidden">
              <span style={`display:block;height:100%;width:${percent}%;background:var(--color-brand-blue)`} />
            </span>
            <span class="small muted" style="width:70px;text-align:right">{count} · {percent}%</span>
          </div>
        );
      })}
    </div>
  );
}
