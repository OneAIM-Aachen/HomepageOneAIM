import { appTitle, STATUS_LABEL } from "../../../lib/fields";
import { isDemoId } from "../../../lib/demoMode";
import { useStore } from "../../../lib/store";
import type { Submission, SubmissionStatus } from "../../../lib/types";

function statusColor(status: SubmissionStatus): string {
  if (status === "accepted") return "chip--green";
  if (status === "rejected") return "chip--red";
  return "chip--gray";
}

/** Someone's other applications (earlier or in parallel), e.g. "Rejected · AIM Innovate WS 26/27" */
export function OtherApps({ sub, compact }: { sub: Submission; compact?: boolean }) {
  const subs = useStore(s => s.submissions);
  const apps = useStore(s => s.applications);
  const others = subs.filter(x => x.personId === sub.personId && x.id !== sub.id && !isDemoId(x.id));
  if (!others.length) return null;
  const shown = compact ? others.slice(0, 2) : others;

  return (
    <div class="row" style={`gap:4px;margin-top:${compact ? 3 : 6}px;flex-wrap:wrap`} aria-label="Other applications">
      {!compact && <span class="muted small">Other applications:</span>}
      {shown.map(x => {
        const app = apps.find(a => a.id === x.applicationId);
        return (
          <span class={`chip ${statusColor(x.status)}`} style="font-size:11.5px" title={app && appTitle(app)}>
            {STATUS_LABEL[x.status]} · {app ? `${app.tags.program} ${app.tags.semester}` : "other round"}
          </span>
        );
      })}
      {others.length > shown.length && <span class="muted small">+{others.length - shown.length}</span>}
    </div>
  );
}
