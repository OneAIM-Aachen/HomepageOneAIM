// Profile of one team member as a side drawer: team profile (role,
// department, photo…) plus studies and contact from their network profile.
// Opened from the Team overview and from "my profile" in the sidebar.
import { useState } from "preact/hooks";
import { companyProblem, publicationProblem, researchGroupProblem } from "../../lib/affiliations";
import type { Account, Person, TeamMember } from "../../lib/types";
import {
  activateMember, changePersonEmail, checkinNow, cityKey, formOptionsFromState, resendInvite, setMemberStatus, updateMember,
  updatePersonDetails, useStore,
} from "../../lib/store";
import { subtitle } from "../../lib/teamRoles";
import { IMAGE_ACCEPT, removeOldImage, uploadImage } from "../../lib/images";
import { isDemoId } from "../../lib/demoMode";
import { DEGREE_OPTIONS, EMAIL_RE, fmtDate, plural, SEMESTER_OPTIONS } from "../../lib/fields";
import { storedPhoneProblem } from "../../lib/contact";
import { same } from "../../lib/same";
import { act, actOk, Avatar, confirmDialog, Drawer, Field, leaveGuarded, useLeaveGuard } from "../ui/Ui";
import { PhoneInput } from "../ui/ContactInputs";
import { ChangeEmailDialog } from "../ui/ChangeEmail";
import { ListPicker } from "../apply/ListPicker";
import { CompanyInput, PublicationsInput, ResearchGroupInput } from "../apply/CompanyInput";
import { MemberHistory } from "./MemberHistory";
import { RoleFields } from "./RoleFields";

// ── What can be edited ("" = empty) ──────────────────────────────────────

const teamFields = (m: TeamMember) => ({
  firstName: m.firstName,
  lastName: m.lastName,
  city: m.city,
  role: m.role,
  departmentId: m.departmentId,
  position: m.position ?? "",
  memberSince: m.memberSince ?? "",
  about: m.about ?? "",
  linkedin: m.linkedin ?? "",
});
type TeamFields = ReturnType<typeof teamFields>;

const studyFields = (p?: Person) => ({
  universities: p?.universities ?? [],
  studyPrograms: p?.studyPrograms ?? [],
  companies: p?.companies ?? [],
  researchGroups: p?.researchGroups ?? [],
  publications: p?.publications ?? [],
  semester: p?.semester ?? "",
  degree: p?.degree ?? "",
  phone: p?.phone ?? "",
  linkedin: p?.linkedin ?? "",
});
type StudyFields = ReturnType<typeof studyFields>;

const studyProblem = (d: StudyFields): string | null | undefined =>
  storedPhoneProblem(d.phone) ?? companyProblem(d.companies, false) ?? researchGroupProblem(d.researchGroups, false)
  ?? publicationProblem(d.publications, false);

// ── Drawer ───────────────────────────────────────────────────────────────

export function MemberDrawer({ member: m, acc, onClose }: { member: TeamMember; acc: Account; onClose: () => void }) {
  const person = useStore(x => x.people.find(p => p.id === m.personId));
  const departments = useStore(x => x.departments);
  const demo = isDemoId(m.id);
  // Only what was changed here. Everything else follows the stored profile, which can become
  // another one while the drawer is open: adding an email links the person's CRM profile.
  const [teamEdits, setTeamEdits] = useState<Partial<TeamFields>>({});
  const [studyEdits, setStudyEdits] = useState<Partial<StudyFields>>({});
  const team = { ...teamFields(m), ...teamEdits };
  const studies = { ...studyFields(person), ...studyEdits };
  const dirty = !same(team, teamFields(m)) || (!!person && !same(studies, studyFields(person)));

  const save = () => actOk(async () => {
    const problem = studyProblem(studies);
    if (problem) throw new Error(problem);
    await updateMember(m.id, team);
    if (person) await updatePersonDetails(person.id, studies);
    // Something typed while saving stays
    setTeamEdits(now => (now === teamEdits ? {} : now));
    setStudyEdits(now => (now === studyEdits ? {} : now));
  }, "Profile saved");
  useLeaveGuard(dirty, save, () => undefined);

  return (
    <Drawer onClose={() => leaveGuarded(onClose)}
      head={
        <div class="row" style="flex-wrap:nowrap">
          <Avatar name={m.name} src={m.photo} large />
          <div style="min-width:0">
            <h2 style="font-size:1.25rem">
              {m.name}
              {acc.memberId === m.id && (
                <span class="chip chip--blue" style="margin-left:8px;vertical-align:middle">You</span>
              )}
            </h2>
            <span class="muted small">{subtitle(m, departments)} · OneAIM {m.city}</span>
          </div>
        </div>
      }
      foot={demo
        ? <span class="muted small">Demo member: made up, can't be changed.</span>
        : <>
            <button class="btn btn--primary btn--sm" disabled={!dirty} onClick={save}>Save profile</button>
            {person && <CrmLink personId={person.id} />}
            <span class="spacer" />
          </>}>

      <AccountSection member={m} demo={demo} />
      {!demo && (m.status === "alumni" ? <AlumniNote member={m} /> : <YearlyCheck member={m} />)}
      <MemberHistory member={m} readOnly={demo} />

      <fieldset class="stack" disabled={demo} style="border:none;padding:0;margin:0">
        <TeamSection member={m} fields={team} withLinkedin={!person}
          onChange={patch => setTeamEdits(old => ({ ...old, ...patch }))} />
        {person && <StudySection fields={studies} onChange={patch => setStudyEdits(old => ({ ...old, ...patch }))} />}
      </fieldset>
    </Drawer>
  );
}

function CrmLink({ personId }: { personId: string }) {
  const applications = useStore(x => x.submissions.filter(sub => sub.personId === personId).length);
  return (
    <a class="btn btn--secondary btn--sm" href={`/crm?p=${personId}`}>
      CRM profile{applications ? ` (${plural(applications, "application")})` : ""}
    </a>
  );
}

// ── Account ──────────────────────────────────────────────────────────────

function AccountSection({ member: m, demo }: { member: TeamMember; demo: boolean }) {
  const [changeEmail, setChangeEmail] = useState(false);
  const { email, personId } = m;
  if (!email) {
    return (
      <section class="stack-s">
        <h3>Account</h3>
        <InviteForm member={m} demo={demo} />
      </section>
    );
  }
  return (
    <section class="stack-s">
      <h3>Account</h3>
      <div class="row small">
        <a href={`mailto:${email}`}>{email}</a>
        {m.active
          ? <span class="chip chip--green">Active{m.lastSignInAt ? ` · last login ${fmtDate(m.lastSignInAt)}` : ""}</span>
          : <span class="chip chip--amber">Invited{m.invitedAt ? ` ${fmtDate(m.invitedAt)}` : ""} · no password yet</span>}
        {!demo && !m.active && (
          <button class="btn btn--secondary btn--sm"
            onClick={() => act(() => resendInvite(m.id), `Invitation sent again to ${email}`)}>Send invitation again</button>
        )}
        {!demo && personId && (
          <button class="btn btn--ghost btn--sm" onClick={() => setChangeEmail(true)}>Change email</button>
        )}
      </div>
      {changeEmail && personId && <ChangeEmailDialog mode="team" current={email} name={m.name}
        submit={newEmail => changePersonEmail(personId, newEmail)} onClose={() => setChangeEmail(false)} />}
    </section>
  );
}

/** Someone without a login: add their email, which also sends the invitation */
function InviteForm({ member: m, demo }: { member: TeamMember; demo: boolean }) {
  const [email, setEmail] = useState("");
  const invite = async (e: Event) => {
    e.preventDefault();
    const result = await act(() => activateMember(m.id, email), r => (r.mailError
      ? `Email saved, but sending failed: ${r.mailError}. Use “Send invitation again”.`
      : `Invitation sent to ${email.trim()}`));
    if (result) setEmail("");
  };
  return (
    <form class="stack-s" onSubmit={invite}>
      <span class="chip chip--gray" style="align-self:flex-start">No login yet</span>
      <p class="muted small">
        Add {m.name.split(" ")[0]}'s email to send the invitation. If they applied before, use the same email, so their
        applications are linked.
      </p>
      <div class="row" style="flex-wrap:nowrap">
        <input class="input input--sm" type="email" placeholder="name@example.com" value={email} disabled={demo}
          onInput={e => setEmail(e.currentTarget.value)} aria-label={`Email of ${m.name}`} />
        <button class="btn btn--primary btn--sm" style="white-space:nowrap" disabled={demo || !EMAIL_RE.test(email.trim())}>
          Add email & invite
        </button>
      </div>
    </form>
  );
}

// ── In the team or alumni ────────────────────────────────────────────────

function AlumniNote({ member: m }: { member: TeamMember }) {
  const bringBack = async () => {
    const sure = await confirmDialog({
      title: `Bring ${m.name} back to the team?`, confirmLabel: "Back to the team",
      message: "They appear in the organigram again with their current role and can sign in again (if they have a login).",
    });
    if (sure) act(() => setMemberStatus(m.id, "active"), `${m.name} is back in the team`);
  };
  return (
    <section class="team-note">
      <div style="flex:1;min-width:0">
        <span class="overline">Alumni</span>
        <p>
          Left the team{m.alumniSince ? ` on ${fmtDate(m.alumniSince)}` : ""}. Not in the organigram, no portal access.
        </p>
      </div>
      <button class="btn btn--secondary btn--sm" onClick={bringBack}>Back to the team</button>
    </section>
  );
}

const oneMonthAfter = (iso: string) => {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + 1);
  return d.toISOString();
};

/** Where the yearly "still active?" email stands */
function checkText(m: TeamMember): string {
  if (m.checkSentAt) {
    const reminded = m.checkRemindedAt ? `, reminded on ${fmtDate(m.checkRemindedAt)}` : "";
    return `Asked on ${fmtDate(m.checkSentAt)} whether they're still active${reminded}. `
      + `Without an answer they move to the alumni on ${fmtDate(oneMonthAfter(m.checkSentAt))}.`;
  }
  if (m.nextCheckAt) {
    const confirmed = m.lastConfirmedAt ? ` (last confirmed ${fmtDate(m.lastConfirmedAt)})` : "";
    return `Next “still active?” email: ${fmtDate(m.nextCheckAt)}${confirmed}.`;
  }
  return "The yearly “still active?” email starts one year after an email is added.";
}

function YearlyCheck({ member: m }: { member: TeamMember }) {
  const askNow = () => act(() => checkinNow(m.id), `Asked ${m.name.split(" ")[0]} by email`);
  const moveToAlumni = async () => {
    const sure = await confirmDialog({
      title: `Move ${m.name} to the alumni?`, confirmLabel: "Move to alumni",
      message: "They leave the organigram and can no longer sign in to the team portal. Their login, profile, positions and "
        + "network access stay.",
    });
    if (sure) act(() => setMemberStatus(m.id, "alumni"), `${m.name} moved to the alumni`);
  };
  return (
    <section class="stack-s">
      <h3>Yearly check</h3>
      <p class="muted small">{checkText(m)}</p>
      <div class="row">
        {m.email && m.active && <button class="btn btn--secondary btn--sm" onClick={askNow}>Ask now</button>}
        <button class="btn btn--ghost btn--sm" onClick={moveToAlumni}>Move to alumni</button>
      </div>
    </section>
  );
}

// ── Team profile ─────────────────────────────────────────────────────────

/** Photo and "Show on one-aim.org" are saved right away, the other fields with "Save profile" */
function TeamSection({ member: m, fields: d, withLinkedin, onChange }: {
  member: TeamMember; fields: TeamFields; withLinkedin: boolean; onChange: (patch: Partial<TeamFields>) => void;
}) {
  const cities = useStore(x => x.tagLists.locations);
  const semesters = useStore(x => x.tagLists.semesters);
  const sinceOptions = [...new Set([...semesters, ...(d.memberSince ? [d.memberSince] : [])])];
  const showOnWebsite = (on: boolean) =>
    act(() => updateMember(m.id, { onWebsite: on }), on ? "Shown on one-aim.org" : "No longer shown on one-aim.org");
  return (
    <section class="stack">
      <h3>Team profile</h3>
      <PhotoButtons member={m} />
      <div class="grid-2">
        <Field label="First name(s)" required>
          <input class="input" value={d.firstName} onInput={e => onChange({ firstName: e.currentTarget.value })} />
        </Field>
        <Field label="Last name" required>
          <input class="input" value={d.lastName} onInput={e => onChange({ lastName: e.currentTarget.value })} />
        </Field>
      </div>
      <div class="grid-2">
        <Field label="City" required>
          <select class="input" value={d.city}
            onChange={e => onChange({ city: e.currentTarget.value, departmentId: undefined })}>
            {cities.map(c => <option>{c}</option>)}
          </select>
        </Field>
      </div>
      <RoleFields city={d.city} role={d.role} departmentId={d.departmentId} onChange={onChange} />
      <div class="grid-2">
        <Field label="Position" help="Optional, replaces the role label (leads show as “Team Lead | Department”)">
          <input class="input" value={d.position} onInput={e => onChange({ position: e.currentTarget.value })} />
        </Field>
        <Field label="Member since">
          <select class="input" value={d.memberSince} onChange={e => onChange({ memberSince: e.currentTarget.value })}>
            <option value="">–</option>
            {sinceOptions.map(x => <option>{x}</option>)}
          </select>
        </Field>
      </div>
      {withLinkedin && (
        <Field label="LinkedIn" help="Moves to their CRM profile once an email is added.">
          <LinkedinInput value={d.linkedin} onChange={linkedin => onChange({ linkedin })} />
        </Field>
      )}
      <label class="check">
        <input type="checkbox" checked={m.onWebsite} onChange={e => showOnWebsite(e.currentTarget.checked)} />
        <span>
          Show on one-aim.org<br />
          <span class="muted small">Name, photo, role and LinkedIn, on the team page and the city page.</span>
        </span>
      </label>
      <Field label="About" help="A few words for the team (max. 600 characters)">
        <textarea class="input" maxLength={600} value={d.about} onInput={e => onChange({ about: e.currentTarget.value })} />
      </Field>
    </section>
  );
}

function PhotoButtons({ member: m }: { member: TeamMember }) {
  const change = (file?: File) => {
    if (!file) return;
    act(async () => {
      await updateMember(m.id, { photo: await uploadImage(file, `team/${cityKey(m.city)}`, m.name) });
      removeOldImage(m.photo);
    }, "Photo updated");
  };
  const remove = () => act(async () => {
    await updateMember(m.id, { photo: undefined });
    removeOldImage(m.photo);
  }, "Photo removed");
  return (
    <div class="row">
      <label class="btn btn--secondary btn--sm" style="cursor:pointer">
        {m.photo ? "Change photo" : "Upload photo"}
        <input type="file" accept={IMAGE_ACCEPT} style="display:none" onChange={e => change(e.currentTarget.files?.[0])} />
      </label>
      {m.photo && <button class="btn btn--ghost btn--sm" onClick={remove}>Remove photo</button>}
    </div>
  );
}

function LinkedinInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input class="input" type="url" placeholder="https://linkedin.com/in/…" value={value}
      onInput={e => onChange(e.currentTarget.value)} />
  );
}

// ── Studies & contact ────────────────────────────────────────────────────

function StudySection({ fields: d, onChange }: { fields: StudyFields; onChange: (patch: Partial<StudyFields>) => void }) {
  const options = formOptionsFromState(useStore(x => x));
  return (
    <section class="stack">
      <div class="stack-s">
        <h3>Studies & contact</h3>
        <p class="muted small">Stored once in their CRM profile, the same one their applications update.</p>
      </div>
      <ListPicker label="University affiliations" placeholder="Start typing a university…" minChars={2}
        options={options.universities.map(u => ({ name: u.name, hint: u.country, terms: u.aliases }))}
        value={d.universities} onChange={universities => onChange({ universities })} />
      <ListPicker label="Study programs" placeholder="Search study programs…"
        options={options.studyPrograms.map(p => ({ name: p.name, group: p.category }))}
        value={d.studyPrograms} onChange={studyPrograms => onChange({ studyPrograms })} />
      <div class="stack-s">
        <span class="field__label">Company affiliations</span>
        <CompanyInput options={options.companies} value={d.companies}
          onChange={v => onChange({ companies: Array.isArray(v) ? v : [] })} />
      </div>
      <div class="stack-s">
        <span class="field__label">Research groups</span>
        <ResearchGroupInput universities={options.universities} value={d.researchGroups}
          onChange={researchGroups => onChange({ researchGroups })} />
      </div>
      <div class="stack-s">
        <span class="field__label">Publications</span>
        <PublicationsInput value={d.publications} onChange={publications => onChange({ publications })} />
      </div>
      <div class="grid-2">
        <Field label="Semester">
          <select class="input" value={d.semester} onChange={e => onChange({ semester: e.currentTarget.value })}>
            <option value="">–</option>
            {SEMESTER_OPTIONS.map(x => <option>{x}</option>)}
          </select>
        </Field>
        <Field label="Degree level">
          <select class="input" value={d.degree} onChange={e => onChange({ degree: e.currentTarget.value })}>
            <option value="">–</option>
            {DEGREE_OPTIONS.map(x => <option>{x}</option>)}
          </select>
        </Field>
        <Field label="Phone"><PhoneInput value={d.phone} onChange={phone => onChange({ phone })} /></Field>
        <Field label="LinkedIn"><LinkedinInput value={d.linkedin} onChange={linkedin => onChange({ linkedin })} /></Field>
      </div>
    </section>
  );
}
