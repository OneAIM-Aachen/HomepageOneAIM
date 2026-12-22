// Team overview: organigram of every city team (president(s) → departments
// with leads and members), member profiles, invitations and departments.
// Every member has the same rights, so everyone can edit everything here.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Account, Department, TeamMember, TeamRole } from "../../lib/types";
import { useStore } from "../../lib/store";
import { fmtDate, plural } from "../../lib/fields";
import { fmtMonth, roleLabel, subtitle } from "../../lib/teamRoles";
import { TeamShell, PageHead } from "./TeamShell";
import { MemberDrawer } from "./MemberDrawer";
import { InviteModal } from "./InviteModal";
import { DepartmentsModal } from "./DepartmentsModal";
import { Avatar, PersonCell, SearchInput, Stat, useParam } from "../ui/Ui";
import { IconPlus } from "../ui/Icons";

export default function TeamPage() {
  return <TeamShell active="team">{acc => <Team acc={acc} />}</TeamShell>;
}

type View = "list" | "org" | "alumni";

const ROLE_ORDER: Record<TeamRole, number> = { president: 0, co_president: 1, lead: 2, member: 3 };
const byName = (a: TeamMember, b: TeamMember) => a.name.localeCompare(b.name);
const byRole = (a: TeamMember, b: TeamMember) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role];
const byRoleThenCity = (a: TeamMember, b: TeamMember) => byRole(a, b) || a.city.localeCompare(b.city) || byName(a, b);
const byLastLeft = (a: TeamMember, b: TeamMember) =>
  (b.alumniSince ?? "").localeCompare(a.alumniSince ?? "") || byName(a, b);

const departmentName = (m: TeamMember, departments: Department[]) => departments.find(d => d.id === m.departmentId)?.name;

function Team({ acc }: { acc: Account }) {
  const s = useStore(x => x);
  const viewParam = useParam("view");
  const [view, setView] = useState<View>(viewParam === "org" || viewParam === "alumni" ? viewParam : "list");
  const [city, setCity] = useState(useParam("city") ?? "");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(useParam("member"));
  const [inviting, setInviting] = useState(useParam("invite") === "1");
  const [editingDepartments, setEditingDepartments] = useState(false);

  const team = s.team.filter(m => m.status === "active");
  const alumni = s.team.filter(m => m.status === "alumni");
  const openMember = s.team.find(m => m.id === open);
  const checksOpen = team.filter(m => m.checkSentAt).length;

  const text = search.trim().toLowerCase();
  const isListed = (m: TeamMember) => {
    if (city && m.city !== city) return false;
    const about = `${m.name} ${m.email ?? ""} ${m.position ?? ""} ${departmentName(m, s.departments) ?? ""}`;
    return about.toLowerCase().includes(text);
  };

  return (
    <div class="stack">
      <PageHead overline="Team overview" title="Our team"
        sub="Who is who in every city. Click a person for their profile; everyone can edit, invite and remove."
        actions={<>
          <button class="btn btn--secondary" onClick={() => setEditingDepartments(true)}>Departments</button>
          <button class="btn btn--primary" onClick={() => setInviting(true)}><IconPlus width={18} />Invite member</button>
        </>} />

      {acc.legacy && (
        <div class="demo-banner" role="status">
          <strong>You're signed in with the shared {acc.city} login.</strong> Invite yourself and the team here; everyone then
          signs in with their own account.
        </div>
      )}

      <div class="stats">
        <Stat value={team.length} label="Team members" note={`${s.departments.length} departments`} />
        <Stat value={alumni.length} label="Alumni" />
        <Stat value={team.filter(m => !m.email).length} label="Without login" note="no email added yet" />
        <Stat value={team.filter(m => m.email && !m.active).length} label="Invitations open" note="no password set yet" />
      </div>

      {checksOpen > 0 && (
        <p class="muted small">
          {plural(checksOpen, "member")} haven't answered the yearly “still active?” email yet (marked “Check open” in the
          list). Without an answer within a month they move to the alumni.
        </p>
      )}

      <div class="row">
        <div class="row" style="gap:6px" role="group" aria-label="City">
          <Choice active={!city} onClick={() => setCity("")}>All cities</Choice>
          {s.tagLists.locations.map(c => <Choice active={city === c} onClick={() => setCity(c)}>{c}</Choice>)}
        </div>
        <span class="spacer" />
        <div class="row" style="gap:6px" role="group" aria-label="View">
          <Choice active={view === "list"} onClick={() => setView("list")}>List</Choice>
          <Choice active={view === "org"} onClick={() => setView("org")}>Organigram</Choice>
          <Choice active={view === "alumni"} onClick={() => setView("alumni")}>
            Alumni{alumni.length ? ` (${alumni.length})` : ""}
          </Choice>
        </div>
      </div>

      {view === "org" && <Organigrams city={city} team={team} onOpen={setOpen} />}
      {view === "alumni" && <AlumniList city={city} members={alumni.filter(isListed).sort(byLastLeft)} onOpen={setOpen} />}
      {view === "list" && (
        <div class="stack-s">
          <div style="position:relative;max-width:380px">
            <SearchInput value={search} onInput={setSearch} placeholder="Search name, email, department…" label="Search team" />
          </div>
          <TeamList members={team.filter(isListed).sort(byRoleThenCity)} onOpen={setOpen} />
        </div>
      )}

      {openMember && <MemberDrawer key={openMember.id} member={openMember} acc={acc} onClose={() => setOpen(null)} />}
      {inviting && (
        <InviteModal acc={acc} city={city} onClose={() => setInviting(false)}
          onDone={id => {
            setInviting(false);
            setOpen(id);
          }} />
      )}
      {editingDepartments && (
        <DepartmentsModal city={city || acc.city} onClose={() => setEditingDepartments(false)} />
      )}
    </div>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: ComponentChildren }) {
  return <button class={`chip-btn ${active ? "is-active" : ""}`} onClick={onClick}>{children}</button>;
}

// ── Lists ────────────────────────────────────────────────────────────────

function TeamList({ members, onOpen }: { members: TeamMember[]; onOpen: (id: string) => void }) {
  const departments = useStore(x => x.departments);
  return (
    <div class="card card--flush">
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr><th>Person</th><th>City</th><th>Role</th><th>Department</th><th>Member since</th><th>Account</th></tr>
          </thead>
          <tbody>
            {members.map(m => (
              <tr class="is-clickable" onClick={() => onOpen(m.id)}>
                <td><PersonCell name={m.name} photo={m.photo} sub={m.email ?? "No email yet"} /></td>
                <td>{m.city}</td>
                <td>{subtitle(m, departments)}</td>
                <td>{departmentName(m, departments) ?? "–"}</td>
                <td class="muted small">{m.memberSince ?? "–"}</td>
                <td>
                  <LoginChip member={m} />
                  {m.checkSentAt && (
                    <span class="chip chip--purple" style="margin-left:4px"
                      title={`Asked ${fmtDate(m.checkSentAt)} whether they're still active`}>Check open</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {members.length === 0 && <div class="empty" style="border:none">Nobody matches.</div>}
    </div>
  );
}

function LoginChip({ member: m }: { member: TeamMember }) {
  if (!m.email) return <span class="chip chip--gray">No login</span>;
  if (m.active) return <span class="chip chip--green">Active</span>;
  return (
    <span class="chip chip--amber" title={m.invitedAt ? `Invited ${fmtDate(m.invitedAt)}` : undefined}>Invited</span>
  );
}

function AlumniList({ city, members, onOpen }: { city: string; members: TeamMember[]; onOpen: (id: string) => void }) {
  const departments = useStore(x => x.departments);
  return (
    <div class="stack-s">
      <p class="muted small">
        Former team members, with the positions they held. They stay in the network; open a profile to see their history or
        bring them back to the team.
      </p>
      <div class="card card--flush">
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Person</th><th>City</th><th>Last position</th><th>In the team</th></tr></thead>
            <tbody>
              {members.map(m => {
                const lastPosition = m.history.at(-1);
                return (
                  <tr class="is-clickable" onClick={() => onOpen(m.id)}>
                    <td><PersonCell name={m.name} photo={m.photo} sub={m.email ?? "No email"} /></td>
                    <td>{m.city}</td>
                    <td>{lastPosition ? roleLabel(lastPosition) : subtitle(m, departments)}</td>
                    <td class="small"><TimeInTeam member={m} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {members.length === 0 && (
          <div class="empty" style="border:none">
            No alumni{city ? ` in ${city}` : ""} yet. Members who answer “No” to the yearly check, or are moved to the alumni in
            their profile, show up here.
          </div>
        )}
      </div>
    </div>
  );
}

/** "Oct 2024 – Sep 2026", with "?" for a date nobody knows */
function TimeInTeam({ member: m }: { member: TeamMember }) {
  const from = m.history[0]?.from;
  const to = m.alumniSince;
  if (!from && !to) return <span class="muted">Dates unknown</span>;
  return <>{from ? fmtMonth(from) : "?"} – {to ? fmtMonth(to) : "?"}</>;
}

// ── Organigram ───────────────────────────────────────────────────────────

/** One organigram per city; without a chosen city all that have a team or departments */
function Organigrams({ city, team, onOpen }: { city: string; team: TeamMember[]; onOpen: (id: string) => void }) {
  const departments = useStore(x => x.departments);
  const cities = useStore(x => x.tagLists.locations);
  const inUse = (c: string) => team.some(m => m.city === c) || departments.some(d => d.city === c);
  const shown = city ? [city] : cities.filter(inUse);
  if (!shown.length) return <div class="empty">No team members yet. Start with “Invite member”.</div>;
  return (
    <>
      {shown.map(c => (
        <CityOrg city={c} members={team.filter(m => m.city === c)} departments={departments.filter(d => d.city === c)}
          onOpen={onOpen} />
      ))}
    </>
  );
}

function CityOrg({ city, members, departments, onOpen }: {
  city: string; members: TeamMember[]; departments: Department[]; onOpen: (id: string) => void;
}) {
  const sorted = [...members].sort((a, b) => byRole(a, b) || byName(a, b));
  const presidents = sorted.filter(m => m.role === "president" || m.role === "co_president");
  const others = sorted.filter(m => !presidents.includes(m) && !m.departmentId);
  const columns = [...departments].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  return (
    <section class="card org-city">
      <div class="org-city__head">
        <h2>OneAIM {city}</h2>
        <span class="muted small">{plural(members.length, "member")} · {plural(departments.length, "department")}</span>
      </div>
      <div class="org">
        <div class="org__inner">
          <div class="org__top">
            {presidents.map(m => <PersonCard m={m} kind="top" onOpen={onOpen} />)}
            {!presidents.length && (
              <div class="person-card person-card--top muted small" style="cursor:default">No president yet</div>
            )}
          </div>
          {columns.length > 0 && <div class="org__stem" />}
          <div class="org__depts">
            {columns.map(d => (
              <DepartmentColumn name={d.name} people={sorted.filter(m => m.departmentId === d.id)} onOpen={onOpen} />
            ))}
          </div>
        </div>
      </div>
      {others.length > 0 && (
        <div class="org-others">
          <div class="org__dept-name" style="text-align:left">Other members</div>
          <div class="org-others__grid">{others.map(m => <PersonCard m={m} kind="row" onOpen={onOpen} />)}</div>
        </div>
      )}
    </section>
  );
}

function DepartmentColumn({ name, people, onOpen }: {
  name: string; people: TeamMember[]; onOpen: (id: string) => void;
}) {
  const leads = people.filter(m => m.role === "lead");
  const rest = people.filter(m => m.role !== "lead");
  return (
    <div class="org__dept">
      <div class="org__dept-name">{name}</div>
      {leads.map(m => <PersonCard m={m} kind="lead" onOpen={onOpen} />)}
      {rest.length > 0 && (
        <div class="org__members">{rest.map(m => <PersonCard m={m} kind="row" onOpen={onOpen} />)}</div>
      )}
      {people.length === 0 && <p class="muted small" style="text-align:center">Nobody yet</p>}
    </div>
  );
}

function PersonCard({ m, kind, onOpen }: { m: TeamMember; kind: "top" | "lead" | "row"; onOpen: (id: string) => void }) {
  const departments = useStore(x => x.departments);
  const loginNote = m.email ? "Invitation sent, no password set yet" : "No login yet";
  return (
    <button class={`person-card person-card--${kind}`} onClick={() => onOpen(m.id)}
      title={m.email && m.active ? undefined : loginNote}>
      <Avatar name={m.name} src={m.photo} />
      <span class="person-card__text"><strong>{m.name}</strong><span>{subtitle(m, departments)}</span></span>
    </button>
  );
}
