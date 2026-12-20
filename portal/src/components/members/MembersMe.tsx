// Members site: your own profile. Name and email can be changed (the email with a
// confirmation link to the new address); contact data, studies
// and photo you can edit. Everything here is visible to the
// other members of the network.
import { useEffect, useState } from "preact/hooks";
import { fetchFormOptions } from "../../lib/store";
import { fetchMyApplications, fetchMyCityUpdates, requestEmailChange, setMyCityUpdate, updateMe, updateMyName, uploadMemberPhoto, type CityUpdate, type Member, type MyApplication } from "../../lib/members";
import { DEGREE_OPTIONS, fmtDate } from "../../lib/fields";
import type { FormOptions } from "../../lib/types";
import { ProfileDrawer } from "../network/Profile";
import { MembersShell } from "./MembersShell";
import { act, Avatar, Drawer, Field, Modal } from "../ui/Ui";
import { FieldAnswers } from "../team/Answers";
import { PhoneInput } from "../ui/ContactInputs";
import { ChangeEmailDialog } from "../ui/ChangeEmail";
import { storedPhoneProblem } from "../../lib/contact";
import { ListPicker } from "../apply/ListPicker";
import { CompanyInput, companyProblem, PublicationsInput, publicationProblem, ResearchGroupInput, researchGroupProblem } from "../apply/CompanyInput";
import { same } from "../../lib/same";

export default function MembersMe() {
  return <MembersShell active="me">{(me, reload) => <Me me={me} reload={reload} />}</MembersShell>;
}

function Me({ me, reload }: { me: Member; reload: () => void }) {
  const initial = {
    phone: me.phone ?? "", showEmail: !!me.showEmail, showPhone: !!me.showPhone, linkedin: me.linkedin ?? "", universities: me.universities, studyPrograms: me.studyPrograms,
    companies: me.companies, researchGroups: me.researchGroups, publications: me.publications, degree: me.degree ?? "",
  };
  const [d, setD] = useState(initial);
  const [options, setOptions] = useState<FormOptions>({ universities: [], studyPrograms: [], companies: [] });
  const [preview, setPreview] = useState(false);
  const [changeName, setChangeName] = useState(false);
  const [changeEmail, setChangeEmail] = useState(false);
  const welcome = new URLSearchParams(location.search).get("welcome") === "1";
  useEffect(() => { fetchFormOptions().then(setOptions); }, []);
  const dirty = !same(d, initial);

  const photo = (e: Event) => {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) { act(() => Promise.reject(new Error("Please use a photo under 3 MB."))); return; }
    act(async () => { await updateMe({ photo: await uploadMemberPhoto(f) }); reload(); }, "Photo updated");
  };

  return (
    <div class="stack" style="gap:20px;max-width:880px">
      {welcome && (
        <div class="team-note">
          <div><span class="overline">Welcome to the OneAIM network</span>
            <p>Complete your profile, so other members can find you: add a photo, your studies and your LinkedIn.</p></div>
        </div>
      )}
      <header class="me-head">
        <Avatar name={me.name} src={me.photo} large />
        <div class="stack-s me-head__text">
          <h1 style="font-size:1.7rem">{me.name}</h1>
          <span class="muted small me-head__email">{me.email}</span>
          <span class="small me-head__links">
            <button type="button" class="link-btn" onClick={() => setChangeEmail(true)}>Change email</button>
            <button type="button" class="link-btn" onClick={() => setChangeName(true)}>Change name</button>
          </span>
        </div>
        <button class="btn btn--secondary btn--sm me-head__preview" onClick={() => setPreview(true)}>See how others see me</button>
      </header>

      <section class="card stack">
        <div class="row">
          <label class="btn btn--secondary btn--sm" style="cursor:pointer">
            {me.photo ? "Change photo" : "Upload photo"}
            <input type="file" accept="image/png,image/jpeg,image/webp" style="display:none" onChange={photo} />
          </label>
          {me.photo && <button class="btn btn--ghost btn--sm" onClick={() => act(async () => { await updateMe({ photo: "" }); reload(); }, "Photo removed")}>Remove photo</button>}
        </div>
        <div class="grid-2 me-contact">
          <Field label="Phone"><PhoneInput value={d.phone} onChange={v => setD({ ...d, phone: v })} /></Field>
          <Field label="LinkedIn"><input class="input" type="url" placeholder="https://linkedin.com/in/…" value={d.linkedin} onInput={e => setD({ ...d, linkedin: e.currentTarget.value })} /></Field>
        </div>
        <div class="stack-s">
          <label class="check"><input type="checkbox" checked={d.showEmail} onChange={e => setD({ ...d, showEmail: e.currentTarget.checked })} />Show my email address to other network members</label>
          <label class="check"><input type="checkbox" checked={d.showPhone} onChange={e => setD({ ...d, showPhone: e.currentTarget.checked })} />Show my phone number to other network members</label>
        </div>
        <div class="stack-s">
          <span class="field__label">University affiliations</span>
          <ListPicker label="University affiliations" placeholder="Start typing your university…" minChars={2}
            options={options.universities.map(u => ({ name: u.name, hint: u.country, terms: u.aliases }))}
            value={d.universities} onChange={v => setD({ ...d, universities: v })} />
        </div>
        <div class="stack-s">
          <span class="field__label">Study programs</span>
          <ListPicker label="Study programs" placeholder="Search your study program…"
            options={options.studyPrograms.map(o => ({ name: o.name, group: o.category }))}
            value={d.studyPrograms} onChange={v => setD({ ...d, studyPrograms: v })} />
        </div>
        <div class="stack-s">
          <span class="field__label">Company affiliations</span>
          <span class="field__help">Internships, working student jobs, work experience: one entry per company, with your position.</span>
          <CompanyInput options={options.companies} value={d.companies} onChange={v => setD({ ...d, companies: Array.isArray(v) ? v : [] })} />
        </div>
        <div class="stack-s">
          <span class="field__label">Research groups</span>
          <span class="field__help">Student assistant (HiWi), thesis, PhD …: one entry per group, with your role.</span>
          <ResearchGroupInput universities={options.universities} value={d.researchGroups} onChange={v => setD({ ...d, researchGroups: v })} />
        </div>
        <div class="stack-s">
          <span class="field__label">Publications</span>
          <PublicationsInput value={d.publications} onChange={v => setD({ ...d, publications: v })} />
        </div>
        <div class="grid-2">
          <Field label="Degree level">
            <select class="input" value={d.degree} onChange={e => setD({ ...d, degree: e.currentTarget.value })}>
              <option value="">–</option>{DEGREE_OPTIONS.map(x => <option>{x}</option>)}
            </select>
          </Field>
        </div>
        <p class="muted small">Your profile is visible to all members of the OneAIM network. Email and phone only if you tick the boxes above; the OneAIM team always sees them.</p>
        <div class="row" style="justify-content:flex-end">
          <button class="btn btn--primary" disabled={!dirty} onClick={() => act(async () => { const problem = storedPhoneProblem(d.phone) ?? companyProblem(d.companies, false) ?? researchGroupProblem(d.researchGroups, false) ?? publicationProblem(d.publications, false); if (problem) throw new Error(problem); await updateMe(d); reload(); }, "Profile saved")}>Save profile</button>
        </div>
      </section>

      <CityUpdates />

      <MyApplications />

      {changeName && <ChangeNameDialog me={me} onClose={() => setChangeName(false)} onSaved={reload} />}
      {changeEmail && me.email && <ChangeEmailDialog mode="self" current={me.email} name={me.name} submit={requestEmailChange} onClose={() => setChangeEmail(false)} />}
      {preview && <ProfileDrawer r={me} onClose={() => setPreview(false)} />}
    </div>
  );
}

const APP_STATUS: Record<MyApplication["status"], [string, string]> = {
  in_review: ["In review", "chip--blue"],
  interview: ["Invited to interview", "chip--purple"],
  accepted:  ["Accepted", "chip--green"],
  rejected:  ["Not accepted", "chip--gray"],
  withdrawn: ["Withdrawn", "chip--gray"],
};

/** "Keep me posted": emails when applications open and about new events, per city. Saved at once. */
function ChangeNameDialog({ me, onClose, onSaved }: { me: Member; onClose: () => void; onSaved: () => void }) {
  const parts = me.name.trim().split(/\s+/);
  const [first, setFirst] = useState(parts.length > 1 ? parts.slice(0, -1).join(" ") : me.name);
  const [last, setLast] = useState(parts.length > 1 ? parts[parts.length - 1] : "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    if (await act(async () => { await updateMyName(first, last); return true; }, "Name changed")) { onClose(); onSaved(); }
    setBusy(false);
  };
  return (
    <Modal title="Change name" onClose={onClose}>
      <p class="muted small">Use the name you apply with. Future applications need to use this name with your email.</p>
      <div class="grid-2">
        <Field label="First name(s)" required><input class="input" value={first} onInput={e => setFirst(e.currentTarget.value)} /></Field>
        <Field label="Last name"><input class="input" value={last} onInput={e => setLast(e.currentTarget.value)} /></Field>
      </div>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={busy || !first.trim()} onClick={save}>Save</button>
      </div>
    </Modal>
  );
}

function CityUpdates() {
  const [list, setList] = useState<CityUpdate[] | null>(null);
  useEffect(() => { fetchMyCityUpdates().then(setList).catch(() => setList([])); }, []);
  if (!list?.length) return null;
  const toggle = (c: CityUpdate, on: boolean) => act(async () => {
    await setMyCityUpdate(c.locationId, on);
    setList(l => l!.map(x => (x.locationId === c.locationId ? { ...x, subscribed: on } : x)));
  }, on ? `You'll hear from OneAIM ${c.name}` : `No more emails from OneAIM ${c.name}`);
  return (
    <section class="card stack-s">
      <div class="row row--between"><h2 style="font-size:1.15rem">Keep me posted</h2><span class="muted small">Only you see this</span></div>
      <p class="muted small">Emails when applications open and about upcoming events in these cities. Untick a city to unsubscribe.</p>
      <div class="row" style="gap:8px 20px">
        {list.map(c => (
          <label class="check"><input type="checkbox" checked={c.subscribed} onChange={e => toggle(c, e.currentTarget.checked)} /><span>{c.name}</span></label>
        ))}
      </div>
    </section>
  );
}

/** Your applications to OneAIM programs and events; only you see this. */
function MyApplications() {
  const [apps, setApps] = useState<MyApplication[] | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState<MyApplication | null>(null);
  useEffect(() => { fetchMyApplications().then(setApps).catch(() => setError(true)); }, []);
  return (
    <section class="card stack-s">
      <div class="row row--between"><h2 style="font-size:1.15rem">My applications</h2><span class="muted small">Only you see this</span></div>
      {error ? <p class="muted small">Your applications couldn't be loaded. Please reload the page.</p>
        : apps === null ? <div class="loading" role="status" aria-label="Loading"><span /></div>
        : apps.length === 0 ? <p class="muted small">No applications yet.</p>
        : <div class="stack-s">
            {apps.map(a => (
              <button type="button" class="row my-app" style="flex-wrap:nowrap" onClick={() => setOpen(a)} aria-label={`Show your application: ${a.title}`}>
                <div style="flex:1;min-width:0">
                  <strong style="color:var(--color-text-heading)">{a.title}</strong>
                  <div class="muted small">Applied {fmtDate(a.submittedAt.slice(0, 10))}</div>
                </div>
                <span class={`chip ${APP_STATUS[a.status][1]}`}>{APP_STATUS[a.status][0]}</span>
                <span class="muted small" aria-hidden="true">View →</span>
              </button>
            ))}
          </div>}
      {open && (
        <Drawer onClose={() => setOpen(null)}
          head={<div class="stack-s" style="min-width:0">
            <h2 style="font-size:1.2rem">{open.title}</h2>
            <span class="muted small">Applied {fmtDate(open.submittedAt.slice(0, 10))} · <span class={`chip ${APP_STATUS[open.status][1]}`}>{APP_STATUS[open.status][0]}</span></span>
          </div>}>
          <p class="muted small">Everything you submitted with this application.</p>
          <FieldAnswers fields={open.fields} answers={open.answers} at={open.submittedAt} />
        </Drawer>
      )}
    </section>
  );
}
