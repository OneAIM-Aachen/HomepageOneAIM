import { useStore } from "../../../lib/store";
import type { FeedbackForm, Submission } from "../../../lib/types";

export const isParticipant = (x: Submission) => x.status === "accepted" || x.status === "confirmed";

/** Participants of this feedback: who got the link, who answered, who is still waiting */
export function useReach(fb: FeedbackForm, subs: Submission[]) {
  const emails = useStore(s => s.outbox.filter(m => m.feedbackId === fb.id));
  const responses = useStore(s => s.feedbackResponses.filter(r => r.feedbackId === fb.id));
  const participants = subs.filter(isParticipant);
  const gotLink = new Set(emails.filter(m => m.status !== "failed").map(m => m.submissionId));
  const answered = new Set(responses.map(r => r.submissionId));
  const waiting = participants.filter(x => !gotLink.has(x.id) && !answered.has(x.id));
  return { participants, gotLink, answered, waiting, responses };
}
