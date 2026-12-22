// Feedback form for participants (/apply/feedback?t=…&f=…), opened with the personal link from the email.
import { useEffect, useState } from "preact/hooks";
import { getFeedback, submitFeedback, type PublicFeedback } from "../../lib/public";
import type { Answer } from "../../lib/types";
import { useParam } from "../ui/Ui";
import { Frame, InvalidLink, Loading } from "./ApplyFrame";
import { FormRenderer } from "./FormRenderer";

export function FeedbackPage() {
  const token = useParam("t");
  const feedbackId = useParam("f");
  const [feedback, setFeedback] = useState<PublicFeedback | null | undefined>(undefined);
  const [sent, setSent] = useState(false);
  const load = async () => setFeedback(token && feedbackId ? await getFeedback(token, feedbackId) : null);
  useEffect(() => { load(); }, []);

  if (feedback === undefined) return <Frame><Loading /></Frame>;
  if (!feedback || !token || !feedbackId) return <InvalidLink>This feedback link is not valid.</InvalidLink>;

  const submit = async (answers: Record<string, Answer>) => {
    const problem = await submitFeedback(token, feedbackId, answers);
    if (problem) return problem;
    setSent(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const state = sent ? "done" : feedback.state;
  return (
    <Frame>
      <div class="apply-narrow stack" style="gap:20px">
        <div class="stack-s">
          <p class="overline">{feedback.name || "Feedback"} · {feedback.application}</p>
          <h1>Hi {feedback.first_name}, how was it?</h1>
          {feedback.intro && state === "open" && <p class="muted" style="white-space:pre-line">{feedback.intro}</p>}
        </div>
        {state === "done" && (
          <div class="card card--tint stack-s">
            <strong>Thank you for your feedback!</strong>
            <span class="small">It helps us make the next round even better.</span>
          </div>
        )}
        {state === "closed" && <div class="empty">This feedback form is not open.</div>}
        {state === "open" && (
          <div class="card">
            <FormRenderer fields={feedback.fields} consent={false} submitLabel="Send feedback" onSubmit={submit} />
          </div>
        )}
      </div>
    </Frame>
  );
}
