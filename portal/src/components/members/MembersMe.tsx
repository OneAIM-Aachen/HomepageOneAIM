// Network site: your own profile. Contact data, studies, experience and photo can be edited here,
// name and email in their own windows. Everything here is visible to the other members of the network.
import { useEffect, useState } from "preact/hooks";
import { companyProblem, publicationProblem, researchGroupProblem } from "../../lib/affiliations";
import { storedPhoneProblem } from "../../lib/contact";
import { DEGREE_OPTIONS } from "../../lib/fields";
import { requestEmailChange, updateMe, uploadMemberPhoto, type Member } from "../../lib/members";
import { fetchFormOptions } from "../../lib/public";
import { same } from "../../lib/same";
import type { FormOptions } from "../../lib/types";
import { CompanyInput, PublicationsInput, ResearchGroupInput } from "../apply/CompanyInput";
import { ListPicker } from "../apply/ListPicker";
import { ProfileDrawer } from "../network/Profile";
import { ChangeEmailDialog } from "../ui/ChangeEmail";
import { PhoneInput } from "../ui/ContactInputs";
import { act, Avatar, Field, useParam } from "../ui/Ui";
import { ChangeNameDialog } from "./ChangeNameDialog";
import { CityUpdates } from "./CityUpdates";
import { MembersShell } from "./MembersShell";
import { MyApplications } from "./MyApplications";

export default function MembersMe() {
  return <MembersShell active="me">{(me, reload) => <Me me={me} reload={reload} />}</MembersShell>;
}

function Me({ me, reload }: { me: Member; reload: () => void }) {
  const [open, setOpen] = useState<"name" | "email" | "preview" | null>(null);
  const close = () => setOpen(null);
  const welcome = useParam("welcome") === "1";
  return (
    <div class="stack" style="gap:20px;max-width:880px">
      {welcome && (
        <div class="team-note">
          <div>
            <span class="overline">Welcome to the OneAIM network</span>
            <p>Complete your profile, so other members can find you: add a photo, your studies and your LinkedIn.</p>
          </div>
        </div>
      )}
      <header class="me-head">
        <Avatar name={me.name} src={me.photo} large />
        <div class="stack-s me-head__text">
          <h1 style="font-size:1.7rem">{me.name}</h1>
          <span class="muted small me-head__email">{me.email}</span>
          <span class="small me-head__links">
            <button type="button" class="link-btn" onClick={() => setOpen("email")}>Change email</button>
            <button type="button" class="link-btn" onClick={() => setOpen("name")}>Change name</button>
          </span>
        </div>
        <button class="btn btn--secondary btn--sm me-head__preview" onClick={() => setOpen("preview")}>
          See how others see me
        </button>
      </header>

      <ProfileForm me={me} reload={reload} />
      <CityUpdates />
      <MyApplications />

      {open === "name" && <ChangeNameDialog name={me.name} onClose={close} onSaved={reload} />}
      {open === "email" && me.email && (
        <ChangeEmailDialog mode="self" current={me.email} name={me.name} submit={requestEmailChange} onClose={close} />
      )}
      {open === "preview" && <ProfileDrawer r={me} onClose={close} />}
    </div>
  );
}

/** What can be edited in the form, as saved */
function savedDetails(me: Member) {
  return {
    phone: me.phone ?? "",
    showEmail: !!me.showEmail,
    showPhone: !!me.showPhone,
    linkedin: me.linkedin ?? "",
    universities: me.universities,
    studyPrograms: me.studyPrograms,
    companies: me.companies,
    researchGroups: me.researchGroups,
    publications: me.publications,
    degree: me.degree ?? "",
  };
}
type Details = ReturnType<typeof savedDetails>;

const firstProblem = (d: Details) => (
  storedPhoneProblem(d.phone)
  ?? companyProblem(d.companies, false)
  ?? researchGroupProblem(d.researchGroups, false)
  ?? publicationProblem(d.publications, false)
);

function ProfileForm({ me, reload }: { me: Member; reload: () => void }) {
  const [details, setDetails] = useState(() => savedDetails(me));
  const [options, setOptions] = useState<FormOptions>({ universities: [], studyPrograms: [], companies: [] });
  useEffect(() => { fetchFormOptions().then(setOptions); }, []);
  const changed = !same(details, savedDetails(me));
  const update = (patch: Partial<Details>) => setDetails(old => ({ ...old, ...patch }));

  const save = () => act(async () => {
    const problem = firstProblem(details);
    if (problem) throw new Error(problem);
    await updateMe(details);
    reload();
  }, "Profile saved");

  return (
    <section class="card stack">
      <PhotoButtons photo={me.photo} reload={reload} />
      <div class="grid-2 me-contact">
        <Field label="Phone"><PhoneInput value={details.phone} onChange={phone => update({ phone })} /></Field>
        <Field label="LinkedIn">
          <input class="input" type="url" placeholder="https://linkedin.com/in/…" value={details.linkedin}
            onInput={e => update({ linkedin: e.currentTarget.value })} />
        </Field>
      </div>
      <div class="stack-s">
        <label class="check">
          <input type="checkbox" checked={details.showEmail} onChange={e => update({ showEmail: e.currentTarget.checked })} />
          Show my email address to other network members
        </label>
        <label class="check">
          <input type="checkbox" checked={details.showPhone} onChange={e => update({ showPhone: e.currentTarget.checked })} />
          Show my phone number to other network members
        </label>
      </div>
      <div class="stack-s">
        <span class="field__label">University affiliations</span>
        <ListPicker label="University affiliations" placeholder="Start typing your university…" minChars={2}
          options={options.universities.map(u => ({ name: u.name, hint: u.country, terms: u.aliases }))}
          value={details.universities} onChange={universities => update({ universities })} />
      </div>
      <div class="stack-s">
        <span class="field__label">Study programs</span>
        <ListPicker label="Study programs" placeholder="Search your study program…"
          options={options.studyPrograms.map(p => ({ name: p.name, group: p.category }))}
          value={details.studyPrograms} onChange={studyPrograms => update({ studyPrograms })} />
      </div>
      <div class="stack-s">
        <span class="field__label">Company affiliations</span>
        <span class="field__help">
          Internships, working student jobs, work experience: one entry per company, with your position.
        </span>
        <CompanyInput options={options.companies} value={details.companies}
          onChange={companies => update({ companies: Array.isArray(companies) ? companies : [] })} />
      </div>
      <div class="stack-s">
        <span class="field__label">Research groups</span>
        <span class="field__help">Student assistant (HiWi), thesis, PhD …: one entry per group, with your role.</span>
        <ResearchGroupInput universities={options.universities} value={details.researchGroups}
          onChange={researchGroups => update({ researchGroups })} />
      </div>
      <div class="stack-s">
        <span class="field__label">Publications</span>
        <PublicationsInput value={details.publications} onChange={publications => update({ publications })} />
      </div>
      <div class="grid-2">
        <Field label="Degree level">
          <select class="input" value={details.degree} onChange={e => update({ degree: e.currentTarget.value })}>
            <option value="">–</option>
            {DEGREE_OPTIONS.map(degree => <option>{degree}</option>)}
          </select>
        </Field>
      </div>
      <p class="muted small">
        Your profile is visible to all members of the OneAIM network. Email and phone only if you tick the boxes above; the
        OneAIM team always sees them.
      </p>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--primary" disabled={!changed} onClick={save}>Save profile</button>
      </div>
    </section>
  );
}

/** Photo: saved at once, without "Save profile" */
function PhotoButtons({ photo, reload }: { photo?: string; reload: () => void }) {
  const upload = (file: File | undefined) => {
    if (!file) return;
    act(async () => {
      if (file.size > 3 * 1024 * 1024) throw new Error("Please use a photo under 3 MB.");
      await updateMe({ photo: await uploadMemberPhoto(file) });
      reload();
    }, "Photo updated");
  };
  const remove = () => act(async () => {
    await updateMe({ photo: "" });
    reload();
  }, "Photo removed");
  return (
    <div class="row">
      <label class="btn btn--secondary btn--sm" style="cursor:pointer">
        {photo ? "Change photo" : "Upload photo"}
        <input type="file" accept="image/png,image/jpeg,image/webp" style="display:none"
          onChange={e => upload(e.currentTarget.files?.[0])} />
      </label>
      {photo && <button class="btn btn--ghost btn--sm" onClick={remove}>Remove photo</button>}
    </div>
  );
}
