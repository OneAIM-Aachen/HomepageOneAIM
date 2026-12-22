// Team portal: start page. What waits for the team (or for you), the next
// interviews and the latest applicants.
import type { ComponentChildren } from "preact";
import type { Account, Application, Person, Slot, State, Submission } from "../../lib/types";
import { usePeopleById, useStore } from "../../lib/store";
import {
  appPhase, appTitle, fmtDate, fmtShort, fmtSlot, nowLocal, PIPELINES, plural, today,
} from "../../lib/fields";
import { TeamShell, PageHead } from "./TeamShell";
import { Avatar, PersonCell, PhaseChip, Stat, StatusChip } from "../ui/Ui";

export default function OverviewPage() {
  return <TeamShell active="overview">{acc => <Overview acc={acc} />}</TeamShell>;
}

const isNew = (x: Submission) => x.status === "new";
const waitsForSlot = (x: Submission) => x.status === "invited" && !x.slotId;

function Overview({ acc }: { acc: Account }) {
  const s = useStore(x => x);
  const people = usePeopleById();
  const interviews = upcomingInterviews(s, people);
  const open = s.applications.filter(a => appPhase(a) === "open");
  return (
    <div class="stack" style="gap:24px">
      <PageHead overline="Overview" title={acc.legacy ? `Hi, ${acc.city} team` : `Hi, ${acc.name.split(" ")[0]}`}
        sub="Everything that needs your attention." />

      <div class="stats">
        <Stat value={open.length} label="Open applications" note="accepting applicants right now" />
        <Stat value={s.submissions.filter(isNew).length} label="Waiting for screening" note="new, not yet decided" />
        <Stat value={interviews.length} label="Upcoming interviews"
          note={`${s.submissions.filter(waitsForSlot).length} invited without a slot yet`} />
        <Stat value={s.people.length} label="People in CRM" note="every applicant, one profile each" />
      </div>

      <div class="grid-2" style="align-items:start">
        {acc.memberId ? <MyTasks memberId={acc.memberId} /> : <AllOpenWork />}
        <NextInterviews interviews={interviews.slice(0, 6)} memberId={acc.memberId} />
      </div>
      <LatestApplicants />
    </div>
  );
}

// ── Needs attention ──────────────────────────────────────────────────────

/** Line that leads to the work, with chips on the right */
function WorkLink({ href, title, sub, oneLine, children }: {
  href: string; title: string; sub: string; oneLine?: boolean; children: ComponentChildren;
}) {
  const style = "padding:10px 12px;border-radius:12px;background:#F8FAFF;text-decoration:none;color:inherit";
  return (
    <a class="row" href={href} style={oneLine ? `${style};flex-wrap:nowrap` : style}>
      <div style="flex:1;min-width:0">
        <strong style="color:var(--color-text-heading)">{title}</strong>
        <div class="muted small">{sub}</div>
      </div>
      {children}
    </a>
  );
}

function MyTasks({ memberId }: { memberId: string }) {
  const s = useStore(x => x);
  const people = usePeopleById();
  const tasks = myTasks(s, people, memberId);
  return (
    <section class="card">
      <div class="card__head"><h2>Needs attention</h2><span class="muted small">your to-dos</span></div>
      {tasks.length === 0
        ? <p class="muted">Nothing on your list. Reviews and interviews assigned to you show up here.</p>
        : <div class="stack-s">
            {tasks.map(t => (
              <WorkLink href={t.href} title={t.title} sub={t.sub} oneLine><DueChip due={t.due} isTime={t.dueIsTime} /></WorkLink>
            ))}
          </div>}
    </section>
  );
}

/** Shared city login: there is no "me", so everything that waits */
function AllOpenWork() {
  const s = useStore(x => x);
  const rounds = s.applications
    .map(app => {
      const subs = s.submissions.filter(x => x.applicationId === app.id);
      return { app, toScreen: subs.filter(isNew).length, noSlot: subs.filter(waitsForSlot).length };
    })
    .filter(x => x.toScreen || x.noSlot);
  return (
    <section class="card">
      <div class="card__head"><h2>Needs attention</h2></div>
      <p class="muted small" style="margin-bottom:10px">
        Shared city login: showing all open work. With your personal account you see your own to-dos here.
      </p>
      {rounds.length === 0
        ? <p class="muted">Nothing to do right now.</p>
        : <div class="stack-s">
            {rounds.map(({ app, toScreen, noSlot }) => (
              <WorkLink href={`/application?id=${app.id}`} title={appTitle(app)} sub={PIPELINES[app.pipeline].label}>
                {toScreen > 0 && <span class="chip chip--blue">{toScreen} to screen</span>}
                {noSlot > 0 && <span class="chip chip--purple">{noSlot} no slot</span>}
              </WorkLink>
            ))}
          </div>}
    </section>
  );
}

// ── My to-dos ────────────────────────────────────────────────────────────

interface Task {
  title: string;
  sub: string;
  href: string;
  /** Day, or date and time for interviews (`dueIsTime`) */
  due?: string;
  dueIsTime?: boolean;
}

function myTasks(s: State, people: Map<string, Person>, memberId: string): Task[] {
  const now = nowLocal();
  const nameOf = (sub: Submission) => people.get(sub.personId)?.name;
  const tasks = s.applications.flatMap(app => {
    const subs = s.submissions.filter(x => x.applicationId === app.id);
    const mySlots = app.slots.filter(slot => slot.interviewerIds.includes(memberId));
    return [
      ...reviewTasks(app, subs, memberId),
      ...mySlots.flatMap(slot => {
        const booked = subs.filter(x => x.slotId === slot.id);
        return slot.start >= now
          ? [interviewTask(app, slot, booked, nameOf)]
          : scorecardTasks(app, slot, booked, memberId, nameOf);
      }),
    ];
  });
  return tasks.sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
}

const hasRated = (sub: Submission, memberId: string, stage: "screening" | "interview") =>
  sub.scoreSheets.some(sheet => sheet.memberId === memberId && sheet.stage === stage);

/** Assigned to me, still in screening, my scorecard missing (if there is one) */
function reviewTasks(app: Application, subs: Submission[], memberId: string): Task[] {
  const toReview = subs.filter(x => isNew(x) && x.reviewerIds.includes(memberId)
    && !(app.scorecards.screening && hasRated(x, memberId, "screening")));
  if (!toReview.length) return [];
  const onlyOne = toReview.length === 1 ? `&s=${toReview[0]!.id}` : "";
  return [{
    title: `Review ${plural(toReview.length, "applicant")}`,
    sub: `${appTitle(app)}${app.scorecards.screening ? " · fill in the screening scorecard" : ""}`,
    href: `/application?id=${app.id}${onlyOne}`,
    due: screeningDue(app),
  }];
}

/** Screening has to be done before the interviews start (interview pipeline) or by the decision date */
function screeningDue({ pipeline, dates }: Application): string | undefined {
  const interviewsFrom = pipeline === "interview" ? dates.interviewsFrom : undefined;
  return interviewsFrom ?? dates.decisionBy ?? dates.deadline;
}

/** An interview I lead */
function interviewTask(
  app: Application, slot: Slot, booked: Submission[], nameOf: (sub: Submission) => string | undefined,
): Task {
  const place = slot.mode === "online" ? "Online" : slot.location;
  return {
    title: booked.length ? `Interview ${booked.map(nameOf).join(", ")}` : "Interview slot (not booked yet)",
    sub: `${appTitle(app)} · ${place}`,
    href: `/application?id=${app.id}${booked.length === 1 ? `&s=${booked[0]!.id}` : "&tab=slots"}`,
    due: slot.start,
    dueIsTime: true,
  };
}

/** After an interview I led: my interview scorecard */
function scorecardTasks(
  app: Application, slot: Slot, booked: Submission[], memberId: string, nameOf: (sub: Submission) => string | undefined,
): Task[] {
  if (!app.scorecards.interview) return [];
  return booked.filter(x => x.status === "invited" && !hasRated(x, memberId, "interview")).map(x => ({
    title: `Interview scorecard: ${nameOf(x)}`,
    sub: `${appTitle(app)} · interviewed ${fmtSlot(slot.start)}`,
    href: `/application?id=${app.id}&s=${x.id}`,
    due: app.dates.decisionBy,
  }));
}

function DueChip({ due, isTime }: { due?: string; isTime?: boolean }) {
  if (!due) return <span class="chip chip--gray">No deadline</span>;
  if (isTime) return <span class="chip chip--purple">{fmtSlot(due)}</span>;
  const days = Math.round((Date.parse(due) - Date.parse(today())) / 864e5);
  if (days < 0) return <span class="chip chip--red">Overdue since {fmtDate(due)}</span>;
  if (days === 0) return <span class="chip chip--amber">Due today</span>;
  return <span class={`chip ${days <= 3 ? "chip--amber" : "chip--blue"}`}>Due {fmtDate(due)}</span>;
}

// ── Interviews and applicants ────────────────────────────────────────────

interface Interview { sub: Submission; app: Application; slot: Slot; person: Person }

function upcomingInterviews(s: State, people: Map<string, Person>): Interview[] {
  const now = nowLocal();
  const apps = new Map(s.applications.map(a => [a.id, a]));
  return s.submissions
    .filter(sub => sub.status === "invited" && sub.slotId)
    .flatMap(sub => {
      const app = apps.get(sub.applicationId);
      const slot = app?.slots.find(x => x.id === sub.slotId);
      const person = people.get(sub.personId);
      return app && slot && person && slot.start >= now ? [{ sub, app, slot, person }] : [];
    })
    .sort((a, b) => a.slot.start.localeCompare(b.slot.start));
}

function NextInterviews({ interviews, memberId }: { interviews: Interview[]; memberId?: string }) {
  return (
    <section class="card">
      <div class="card__head"><h2>Upcoming interviews</h2></div>
      {interviews.length === 0
        ? <p class="muted">No interviews booked.</p>
        : <div class="stack-s">
            {interviews.map(({ sub, app, slot, person }) => (
              <a class="row" href={`/application?id=${app.id}&s=${sub.id}`} style="text-decoration:none;color:inherit">
                <Avatar name={person.name} />
                <div style="flex:1;min-width:0">
                  <strong style="color:var(--color-text-heading)">{person.name}</strong>
                  <div class="muted small">{appTitle(app)} · {slot.location}</div>
                </div>
                {memberId && slot.interviewerIds.includes(memberId) && <span class="chip chip--blue">You</span>}
                <span class="chip chip--purple">{fmtSlot(slot.start)}</span>
              </a>
            ))}
          </div>}
    </section>
  );
}

function LatestApplicants() {
  const s = useStore(x => x);
  const people = usePeopleById();
  const latest = [...s.submissions].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).slice(0, 6);
  return (
    <section class="card card--flush">
      <div class="card__head" style="padding:20px 24px 0">
        <h2>Latest applicants</h2>
        <a href="/crm" class="small">Open CRM →</a>
      </div>
      {latest.length === 0 && <div class="empty" style="margin:16px 24px 24px">No applicants yet.</div>}
      {latest.length > 0 && (
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Person</th><th>Application</th><th>Status</th><th>Submitted</th></tr></thead>
            <tbody>
              {latest.map(sub => {
                const person = people.get(sub.personId)!;
                const app = s.applications.find(a => a.id === sub.applicationId)!;
                return (
                  <tr class="is-clickable" onClick={() => { location.href = `/application?id=${app.id}&s=${sub.id}`; }}>
                    <td><PersonCell name={person.name} sub={person.universities[0] ?? person.email} /></td>
                    <td>{appTitle(app)} <PhaseChip phase={appPhase(app)} /></td>
                    <td><StatusChip status={sub.status} /></td>
                    <td class="muted">{fmtShort(sub.submittedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
