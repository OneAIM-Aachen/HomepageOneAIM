// Tab "Applicants": the table with its filters, the bar for ticked rows, and
// the profile, review and decision windows opened from here.
import { useEffect, useMemo, useState } from "preact/hooks";
import { areaHref } from "../../../lib/areas";
import { isDemoId } from "../../../lib/demoMode";
import { plural, STATUS_LABEL, today } from "../../../lib/fields";
import { assignReviewers, planDecision, usePeopleById, useStore, type Decision } from "../../../lib/store";
import type { Account, Application, Person, PlannedDecision, Submission, SubmissionStatus } from "../../../lib/types";
import { act, SearchInput, useSelection } from "../../ui/Ui";
import { IconDownload } from "../../ui/Icons";
import { exportContacts, exportCsv } from "../exportApplicants";
import { AddMember } from "../Review";
import { ApplicantDrawer } from "./ApplicantDrawer";
import { nextSort, sortApplicants, type Sort } from "./applicantSort";
import { ApplicantsTable } from "./ApplicantsTable";
import { ConfirmDecision } from "./ConfirmDecision";
import { decidedVerb, DECISION, decisionsFor, isDecided } from "./decisions";
import { ReviewSplit } from "./ReviewSplit";

/** Filters for the signed-in team member; each only concerns applicants with one status */
const MINE = {
  review: {
    status: "new", label: "Assigned to me", title: "Applicants in screening you're assigned to review",
  },
  interviews: { status: "invited", label: "My interviews", title: "Interviews you lead" },
} as const;
type Mine = keyof typeof MINE;

function isMine(kind: Mine, sub: Submission, app: Application, memberId: string | undefined): boolean {
  if (!memberId || sub.status !== MINE[kind].status) return false;
  if (kind === "review") return sub.reviewerIds.includes(memberId);
  return !!app.slots.find(s => s.id === sub.slotId)?.interviewerIds.includes(memberId);
}

function statusesOf(app: Application): SubmissionStatus[] {
  if (app.pipeline === "instant") return ["confirmed"];
  if (app.pipeline === "screening") return ["new", "accepted", "rejected", "withdrawn"];
  return ["new", "invited", "accepted", "rejected", "withdrawn"];
}

const searchText = (p: Person) =>
  `${p.name} ${p.email} ${p.universities.join(" ")} ${p.studyPrograms.join(" ")}`.toLowerCase();

export function ApplicantsTab({ acc, app, subs, openSub, onOpened }: {
  acc: Account; app: Application; subs: Submission[]; openSub: string | null; onOpened: () => void;
}) {
  const people = usePeopleById();
  const team = useStore(s => s.team);
  const [status, setStatus] = useState<SubmissionStatus | "all">("all");
  const [mine, setMine] = useState<Mine | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>({ key: "submitted", dir: -1 });
  const [openId, setOpenId] = useState<string | null>(openSub);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ ids: string[]; decision: Decision } | null>(null);
  // The profile from the link opens once, not again on the next visit of this tab
  useEffect(() => { if (openSub) onOpened(); }, []);

  const rows = useMemo(() => {
    const wanted = query.toLowerCase();
    const found = subs
      .filter(x => status === "all" || x.status === status)
      .filter(x => !mine || isMine(mine, x, app, acc.memberId))
      .filter(x => !wanted || searchText(people.get(x.personId)!).includes(wanted));
    return sortApplicants(found, sort, app, people, team);
  }, [subs, people, team, app, status, mine, query, sort]);
  const selection = useSelection(rows.map(x => x.id));
  const selectedIds = [...selection.selected];
  const opened = subs.find(x => x.id === openId);

  const showStatus = (st: SubmissionStatus | "all") => {
    setStatus(st);
    if (mine && st !== "all" && st !== MINE[mine].status) setMine(null);
  };
  const statusFilter = (st: SubmissionStatus | "all") => (
    <button class={`chip-btn ${status === st ? "is-active" : ""}`} onClick={() => showStatus(st)}>
      {st === "all" ? "All" : STATUS_LABEL[st]}
      <FilterCount>{st === "all" ? subs.length : subs.filter(x => x.status === st).length}</FilterCount>
    </button>
  );
  const mineFilter = (kind: Mine) => {
    const { status: concerned, label, title } = MINE[kind];
    const useful = (status === "all" || status === concerned) && subs.some(x => x.status === concerned);
    if (!acc.memberId || !useful) return null;
    return (
      <button class={`chip-btn ${mine === kind ? "is-active" : ""}`} title={title}
        onClick={() => setMine(mine === kind ? null : kind)}>
        {label} <FilterCount>{subs.filter(x => isMine(kind, x, app, acc.memberId)).length}</FilterCount>
      </button>
    );
  };
  const spotsFilled = subs.filter(x => x.status === "accepted" || x.status === "confirmed").length;

  return (
    <div class="stack">
      <div class="row">
        {statusFilter("all")}
        {statusesOf(app).map(statusFilter)}
        <span class="spacer" />
        {mineFilter("review")}
        {app.pipeline === "interview" && mineFilter("interviews")}
        {app.spots && <span class="chip chip--green">{spotsFilled} / {app.spots} spots filled</span>}
      </div>

      <div class="row">
        <div style="position:relative;flex:1;min-width:220px">
          <SearchInput value={query} onInput={setQuery} placeholder="Search name, university, study program…"
            label="Search applicants" />
        </div>
      </div>

      {subs.length === 0
        ? <NoApplicants app={app} />
        : <ApplicantsTable app={app} rows={rows} people={people} sort={sort} selection={selection}
            onSort={key => setSort(current => nextSort(current, key))} onOpen={setOpenId} />}

      {selectedIds.length > 0 && (
        <SelectionBar app={app} ids={selectedIds} selected={subs.filter(x => selection.selected.has(x.id))} people={people}
          onDecide={decision => setConfirm({ ids: selectedIds, decision })} onClear={selection.clear} />
      )}

      {opened && !reviewingId && (
        <ApplicantDrawer acc={acc} app={app} sub={opened} onClose={() => setOpenId(null)}
          onDecide={decision => setConfirm({ ids: [opened.id], decision })} onReview={() => setReviewingId(opened.id)} />
      )}
      {reviewingId && (
        <ReviewSplit acc={acc} app={app} subId={reviewingId} order={rows.map(x => x.id)}
          onNavigate={id => { setReviewingId(id); setOpenId(id); }} onClose={() => setReviewingId(null)} />
      )}
      {confirm && (
        <ConfirmDecision app={app} subs={subs.filter(x => confirm.ids.includes(x.id))} decision={confirm.decision}
          onClose={() => setConfirm(null)} onDone={() => { setConfirm(null); selection.clear(); }} />
      )}
    </div>
  );
}

const FilterCount = ({ children }: { children: number }) =>
  <span style="opacity:.7;margin-left:6px">{children}</span>;

function NoApplicants({ app }: { app: Application }) {
  if (today() > app.dates.deadline) return <div class="empty">Nobody applied to this round.</div>;
  const form = areaHref("apply", `/form?a=${app.slug}`);
  return (
    <div class="empty">
      No applicants yet. Share the <a href={form} target="_blank" rel="noopener">application form</a> to get started.
    </div>
  );
}

/** What can be done with the ticked applicants */
function SelectionBar({ app, ids, selected, people, onDecide, onClear }: {
  app: Application; ids: string[]; selected: Submission[]; people: Map<string, Person>;
  onDecide: (d: Decision) => void; onClear: () => void;
}) {
  const count = ids.length;
  // Only decisions that are possible for every ticked applicant
  const possible = (["invite", "accept", "reject", "reset"] as const)
    .filter(d => selected.length > 0 && selected.every(x => decisionsFor(app, x.status).includes(d)));
  const choices = possible.filter(d => d !== "reset");
  const allDecided = selected.every(x => isDecided(x.status));
  const exportRows = selected.map(sub => ({ sub, person: people.get(sub.personId)! }));
  const plan = (d: PlannedDecision) =>
    act(() => planDecision(ids, d), `Planned for ${count}: ${DECISION[d].verb}`).then(onClear);

  return (
    <div class="bulkbar" role="toolbar" aria-label="Bulk actions">
      <strong>{count} selected</strong>
      {possible.length === 0 && (
        <span class="small" style="opacity:.8">Selected applicants are in different stages: no common action.</span>
      )}
      {choices.map(d => (allDecided
        ? <button class="btn btn--sm btn--secondary" onClick={() => onDecide(d)}>{decidedVerb(d, selected[0]!.status)}</button>
        : <button class="btn btn--sm btn--secondary" onClick={() => plan(d)}>Plan: {DECISION[d].verb}</button>))}
      {possible.includes("reset") && (
        <button class="btn btn--sm btn--ghost" onClick={() => onDecide("reset")}>{DECISION.reset.verb}</button>
      )}
      {selected.every(x => !isDemoId(x.id)) && (
        <AddMember dropUp label="Add reviewer…" exclude={[]} city={app.tags.location}
          onAdd={id => act(() => assignReviewers(ids, [id]), `Reviewer assigned to ${plural(count, "applicant")}`)} />
      )}
      <button class="btn btn--sm btn--secondary" onClick={() => exportContacts(app, exportRows)}>
        <IconDownload width={16} />Contacts file
      </button>
      <button class="btn btn--sm btn--secondary" onClick={() => exportCsv(app, exportRows)}>
        <IconDownload width={16} />CSV
      </button>
      <button class="btn btn--ghost btn--sm" onClick={onClear}>Clear</button>
    </div>
  );
}
