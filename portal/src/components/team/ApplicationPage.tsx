// One application round: status, publishing, and a tab for each part of the
// work (all in the folder application/).
import { useState } from "preact/hooks";
import { areaHref, areaUrl } from "../../lib/areas";
import { isDemoId } from "../../lib/demoMode";
import { appPhase, appTitle } from "../../lib/fields";
import { asPublicApplication, formOptionsFromState, getState, useStore, type Decision } from "../../lib/store";
import type { Account, Application } from "../../lib/types";
import { ApplyPreview } from "../apply/ApplyPage";
import { IconExternal } from "../ui/Icons";
import { leaveGuarded, Modal, PhaseChip, toast, useParam } from "../ui/Ui";
import { ApplicantDrawer } from "./application/ApplicantDrawer";
import { ApplicantsTab } from "./application/ApplicantsTab";
import { ConfirmDecision } from "./application/ConfirmDecision";
import { DecisionsTab } from "./application/DecisionsTab";
import { EmailsTab } from "./application/EmailsTab";
import { FeedbackTab } from "./application/FeedbackTab";
import { FormTab } from "./application/FormTab";
import { ProcessBar } from "./application/ProcessBar";
import { PublishBar } from "./application/PublishBar";
import { ReviewSplit } from "./application/ReviewSplit";
import { ScorecardsTab } from "./application/ScorecardsTab";
import { SetupTab } from "./application/SetupTab";
import { SlotsTab } from "./application/SlotsTab";
import { PageHead, TeamShell } from "./TeamShell";

type Tab = "applicants" | "decisions" | "setup" | "form" | "scorecards" | "emails" | "slots" | "feedback";

export default function ApplicationPage() {
  const id = useParam("id");
  const tab = useParam("tab") as Tab | null;
  const openSub = useParam("s");
  const created = useParam("created") === "1";
  return (
    <TeamShell active="applications">
      {acc => (
        <Detail acc={acc} id={id ?? ""} initialTab={tab ?? (openSub ? "applicants" : "setup")} openSub={openSub}
          created={created} />
      )}
    </TeamShell>
  );
}

function Detail({ acc, id, initialTab, openSub, created }: {
  acc: Account; id: string; initialTab: Tab; openSub: string | null; created: boolean;
}) {
  const app = useStore(s => s.applications.find(a => a.id === id));
  const subs = useStore(s => s.submissions.filter(x => x.applicationId === id));
  const feedbackCount = useStore(s => s.feedbacks.filter(f => f.applicationId === id).length);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [preview, setPreview] = useState(false);
  // Unsaved changes of the open tab (Setup, Application form): the form preview shows them
  const [draft, setDraft] = useState<Partial<Application> | null>(null);
  // Profile from the link: opens once, when the Applicants tab shows
  const [pendingOpen, setPendingOpen] = useState<string | null>(openSub);
  // Decisions tab: profile opened next to the list, with its review and decision windows
  const [side, setSide] = useState<{ id: string; order: string[] } | null>(null);
  const [sideReview, setSideReview] = useState(false);
  const [sideDecision, setSideDecision] = useState<Decision | null>(null);

  if (!app) {
    return <div class="empty">This application does not exist. <a href="/applications">Back to applications</a></div>;
  }

  const phase = appPhase(app);
  const formPath = `/form?a=${app.slug}`;
  const instant = app.pipeline === "instant";
  const plannedCount = subs.filter(x => x.plannedDecision).length;
  const tabs: { key: Tab; label: string; count?: number; hidden?: boolean }[] = [
    { key: "setup", label: "Setup & dates" },
    { key: "form", label: "Application form", count: app.fields.length },
    { key: "applicants", label: "Applicants", count: subs.length },
    { key: "decisions", label: "Decisions", count: plannedCount || undefined, hidden: instant },
    { key: "scorecards", label: "Scorecards", count: Object.keys(app.scorecards).length, hidden: instant },
    { key: "emails", label: "Emails" },
    { key: "slots", label: "Interview slots", count: app.slots.length, hidden: app.pipeline !== "interview" },
    { key: "feedback", label: "Participant feedback", count: feedbackCount || undefined },
  ];
  const sideSub = side && subs.find(x => x.id === side.id);

  const copyLink = () => {
    navigator.clipboard?.writeText(areaUrl("apply", formPath));
    toast("Public link copied");
  };
  const openTab = (key: Tab) => {
    if (tab !== key) leaveGuarded(() => setTab(key));
  };

  return (
    <div class="stack" style="gap:18px">
      <PageHead crumbs={[{ label: "Applications", href: "/applications" }, { label: appTitle(app) }]} title={appTitle(app)}
        actions={(
          <>
            <button class="btn btn--secondary" onClick={() => setPreview(true)}>Preview form</button>
            <button class="btn btn--secondary" onClick={copyLink}>Copy link</button>
            {app.published && phase !== "closed" && (
              <a class="btn btn--secondary" href={areaHref("apply", formPath)} target="_blank" rel="noopener">
                <IconExternal width={16} />Open public form
              </a>
            )}
          </>
        )} />

      <div class="row" style="margin-top:-12px">
        <PhaseChip phase={phase} />
        <span class="chip chip--outline">{app.tags.program}</span>
        <span class="chip chip--outline">{app.tags.location}</span>
        <span class="chip chip--outline">{app.tags.semester}</span>
        <span class="muted small">Created by {app.createdBy} · from blueprint “{app.blueprintName}”</span>
      </div>

      {isDemoId(app.id) && (
        <div class="demo-banner" role="status">
          <strong>Demo application: made up, view only.</strong> Reviewers, scorecards, notes and decisions can't be changed
          here, since these applicants don't exist in the database. Use a real application to try the workflow.
        </div>
      )}
      <ProcessBar app={app} subs={subs} />
      <PublishBar app={app} />

      {created && !app.published && (
        <div class="card card--tint row">
          <span style="flex:1">
            <strong>Application created as a draft.</strong> Check dates, form and emails, then publish it under Setup. It
            goes live on one-aim.org on the opening date.
          </span>
        </div>
      )}

      <nav class="tabs" role="tablist">
        {tabs.filter(t => !t.hidden).map(({ key, label, count }) => (
          <button role="tab" aria-selected={tab === key} class={`tab ${tab === key ? "is-active" : ""}`}
            onClick={() => openTab(key)}>
            {label}{count !== undefined && <span class="count">{count}</span>}
          </button>
        ))}
      </nav>

      {tab === "applicants" && (
        <ApplicantsTab acc={acc} app={app} subs={subs} openSub={pendingOpen} onOpened={() => setPendingOpen(null)} />
      )}
      {tab === "decisions" && (
        <>
          <DecisionsTab app={app} subs={subs} onOpen={(subId, order) => setSide({ id: subId, order })} />
          {/* The profile opens next to the planner; the tab stays */}
          {sideSub && !sideReview && (
            <ApplicantDrawer acc={acc} app={app} sub={sideSub} onClose={() => setSide(null)}
              onDecide={setSideDecision} onReview={() => setSideReview(true)} />
          )}
          {side && sideReview && (
            <ReviewSplit acc={acc} app={app} subId={side.id} order={side.order}
              onNavigate={subId => setSide({ ...side, id: subId })} onClose={() => setSideReview(false)} />
          )}
          {sideSub && sideDecision && (
            <ConfirmDecision app={app} subs={[sideSub]} decision={sideDecision}
              onClose={() => setSideDecision(null)} onDone={() => setSideDecision(null)} />
          )}
        </>
      )}
      {tab === "setup" && <SetupTab app={app} subCount={subs.length} onDraft={setDraft} />}
      {tab === "form" && <FormTab app={app} hasSubs={subs.length > 0} onDraft={setDraft} />}
      {tab === "scorecards" && <ScorecardsTab app={app} subs={subs} />}
      {tab === "emails" && <EmailsTab app={app} />}
      {tab === "slots" && <SlotsTab app={app} subs={subs} />}
      {tab === "feedback" && <FeedbackTab app={app} subs={subs} />}

      {preview && (
        <Modal title="Preview: the page applicants see" onClose={() => setPreview(false)} page>
          {draft && (
            <div class="card small" style="background:var(--p-amber-tint);border-color:#F3D19C;margin-bottom:16px" role="status">
              <strong>Includes changes that aren't saved yet.</strong> Applicants only see them after you press “Save”.
            </div>
          )}
          <ApplyPreview app={asPublicApplication({ ...app, ...draft, published: app.published }, "open")}
            options={formOptionsFromState(getState())} />
        </Modal>
      )}
    </div>
  );
}
