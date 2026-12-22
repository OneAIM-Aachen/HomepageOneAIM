// "My applications" in My profile: your own applications to OneAIM programs and events.
import { useEffect, useState } from "preact/hooks";
import { fmtDate } from "../../lib/fields";
import { fetchMyApplications, type MyApplication } from "../../lib/members";
import { FieldAnswers } from "../team/Answers";
import { Drawer } from "../ui/Ui";

const STATUS: Record<MyApplication["status"], { label: string; color: string }> = {
  in_review: { label: "In review", color: "chip--blue" },
  interview: { label: "Invited to interview", color: "chip--purple" },
  accepted: { label: "Accepted", color: "chip--green" },
  rejected: { label: "Not accepted", color: "chip--gray" },
  withdrawn: { label: "Withdrawn", color: "chip--gray" },
};

const Status = ({ of }: { of: MyApplication }) => (
  <span class={`chip ${STATUS[of.status].color}`}>{STATUS[of.status].label}</span>
);
const appliedOn = (app: MyApplication) => `Applied ${fmtDate(app.submittedAt.slice(0, 10))}`;

export function MyApplications() {
  const [apps, setApps] = useState<MyApplication[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<MyApplication | null>(null);
  useEffect(() => { fetchMyApplications().then(setApps).catch(() => setFailed(true)); }, []);
  return (
    <section class="card stack-s">
      <div class="row row--between">
        <h2 style="font-size:1.15rem">My applications</h2>
        <span class="muted small">Only you see this</span>
      </div>
      {failed
        ? <p class="muted small">Your applications couldn't be loaded. Please reload the page.</p>
        : <ApplicationList apps={apps} onOpen={setOpen} />}
      {open && (
        <Drawer onClose={() => setOpen(null)}
          head={(
            <div class="stack-s" style="min-width:0">
              <h2 style="font-size:1.2rem">{open.title}</h2>
              <span class="muted small">{appliedOn(open)} · <Status of={open} /></span>
            </div>
          )}>
          <p class="muted small">Everything you submitted with this application.</p>
          <FieldAnswers fields={open.fields} answers={open.answers} at={open.submittedAt} />
        </Drawer>
      )}
    </section>
  );
}

function ApplicationList({ apps, onOpen }: { apps: MyApplication[] | null; onOpen: (app: MyApplication) => void }) {
  if (!apps) return <div class="loading" role="status" aria-label="Loading"><span /></div>;
  if (!apps.length) return <p class="muted small">No applications yet.</p>;
  return (
    <div class="stack-s">
      {apps.map(app => (
        <button type="button" class="row my-app" style="flex-wrap:nowrap" aria-label={`Show your application: ${app.title}`}
          onClick={() => onOpen(app)}>
          <div style="flex:1;min-width:0">
            <strong style="color:var(--color-text-heading)">{app.title}</strong>
            <div class="muted small">{appliedOn(app)}</div>
          </div>
          <Status of={app} />
          <span class="muted small" aria-hidden="true">View →</span>
        </button>
      ))}
    </div>
  );
}
