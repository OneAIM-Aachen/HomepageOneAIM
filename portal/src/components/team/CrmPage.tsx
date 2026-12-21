import { useEffect, useMemo, useState } from "preact/hooks";
import type { Account, Application, EventContact, FileRef, Person, Submission, SubmissionStatus } from "../../lib/types";
import { actorLabel, applicantScore, takeOverSubmissionDetails, changePersonEmail, deletePerson, inviteToNetworkSite, mergePeople, updatePersonName, loadEmailSettings, personalize, removeEventContact, ROLE_LABEL, sendGroupEmail, useStore, type EmailSettings } from "../../lib/store";
import { ALL_CITIES, applicantCity, appTitle, DEGREE_OPTIONS, fmtDate, SEMESTER_OPTIONS, STATUS_LABEL, TEMPLATE_LABEL } from "../../lib/fields";
import { TeamShell, PageHead } from "./TeamShell";
import { act, Avatar, confirmDialog, Drawer, errorText, Field, Modal, StatusChip, toast, useParam } from "../ui/Ui";
import { IconDownload, IconFile, IconMail, IconSearch } from "../ui/Icons";
import { Answers, FileCard, isFile, openFile } from "./Answers";
import { companyPeriod, researchGroupText } from "../apply/CompanyInput";
import { publicationText } from "./Answers";
import { FilterSearch, matchesFilter } from "../apply/ListPicker";
import { ChangeEmailDialog } from "../ui/ChangeEmail";
import { EmailPreview } from "./EmailPreview";
import { formatPhone } from "../../lib/contact";

// CRM: everyone who ever applied, one profile per email address, plus event
// contacts: people who signed up for an event and asked to be kept posted
// about programs and events in that city (confirmed by email).
// (The curated network is its own site: /members.)
export default function CrmPage() {
  const p = useParam("p");
  return <TeamShell active="crm">{acc => <Crm acc={acc} initial={p} />}</TeamShell>;
}

type Outcome = "" | "accepted" | "rejected" | "pending";

const contactCities = (c: EventContact) => [...c.cities, ...(c.anyCity ? ["All cities"] : [])].join(", ");

// Filters can come from the URL (links from the Insights page)
/** Lower case without accents, for the search */
const plain = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const param = (k: string) => (typeof window === "undefined" ? "" : new URLSearchParams(location.search).get(k) ?? "");

function Crm({ acc, initial }: { acc: Account; initial: string | null }) {
  const s = useStore(x => x);
  const [mailing, setMailing] = useState(false);
  const [q, setQ] = useState("");
  const [program, setProgram] = useState(param("program"));
  const [location, setLocation] = useState(param("city"));
  const [semester, setSemester] = useState(param("round"));
  const [outcome, setOutcome] = useState<Outcome>(param("status") as Outcome);
  const [uni, setUni] = useState(param("uni"));
  const [studyProg, setStudyProg] = useState(param("study"));
  const [company, setCompany] = useState(param("company"));
  const [field, setField] = useState(param("field"));
  const [termSem, setTermSem] = useState(param("sem"));
  const [degree, setDegree] = useState(param("degree"));
  const [appId, setAppId] = useState(param("app"));
  const [kind, setKind] = useState<"" | "applied" | "team" | "event">(param("team") === "1" ? "team" : "");
  const [open, setOpen] = useState<string | null>(initial);

  const rows = useMemo(() => {
    const contacts = new Map(s.eventContacts.map(c => [c.email, c]));
    const profiles = s.people.map(p => {
      const subs = s.submissions.filter(x => x.personId === p.id).map(x => ({ sub: x, app: s.applications.find(a => a.id === x.applicationId) }))
        .filter(x => x.app);
      return { p, subs, contact: contacts.get(p.email.toLowerCase()) };
    });
    return profiles;
  }, [s]);

  const unis = [...new Set(s.people.flatMap(p => p.universities))].sort();
  const studies = [...new Set(s.people.flatMap(p => p.studyPrograms))].sort();
  const companies = [...new Set(s.people.flatMap(p => p.companies.map(c => c.company)))].sort();
  const fields = [...new Set(s.studyPrograms.map(p => p.category))].sort();
  const categoryOf = (name: string) => s.studyPrograms.find(p => p.name === name)?.category ?? "Other";
  const isAccepted = (st: SubmissionStatus) => st === "accepted" || st === "confirmed";

  const terms = plain(q).split(/\s+/).filter(Boolean);
  const filtered = rows.filter(({ p, subs, contact }) => {
    if (kind === "applied" && !subs.length) return false;
    if (kind === "event" && !contact) return false;
    // Every word has to match (any order), accents and capitals ignored: "müller anna" finds "Anna Muller"
    if (terms.length) { const hay = plain(`${p.name} ${p.email}`); if (!terms.every(t => hay.includes(t))) return false; }
    if (!matchesFilter(p.companies.map(c => c.company), company, s.companies)) return false;
    if (!matchesFilter(p.universities, uni, s.universities)) return false;
    if (!matchesFilter(p.studyPrograms, studyProg, s.studyPrograms)) return false;
    if (field && !p.studyPrograms.some(x => categoryOf(x) === field)) return false;
    if (termSem && p.semester !== termSem) return false;
    if (degree && p.degree !== degree) return false;
    if (kind === "team" && !s.team.some(m => m.personId === p.id)) return false;
    // Tag filters and outcome apply to the same submission, e.g. "accepted in AIM Connect Aachen"
    // City of a joint round: the applicant's pick, or "All cities" if they didn't pick one (as in Insights)
    const match = subs.filter(({ app, sub }) => (!appId || app!.id === appId) &&
      (!program || app!.tags.program === program) && (!location || (applicantCity(app!, sub.answers) || ALL_CITIES) === location) && (!semester || app!.tags.semester === semester));
    // City updates and team members have a city, but no program or round
    const cityOnly = !!location && !program && !semester && !appId;
    const contactHere = cityOnly && !!contact && (contact.anyCity || contact.cities.includes(location));
    const teamHere = cityOnly && s.team.some(m => m.personId === p.id && m.city === location);
    if ((program || location || semester || appId) && match.length === 0 && !contactHere && !teamHere) return false;
    const pool = program || location || semester || appId ? match : subs;
    if (outcome === "accepted" && !pool.some(x => isAccepted(x.sub.status))) return false;
    if (outcome === "rejected" && !pool.some(x => x.sub.status === "rejected")) return false;
    if (outcome === "pending" && !pool.some(x => x.sub.status === "new" || x.sub.status === "invited")) return false;
    return true;
  }).sort((a, b) => a.p.name.localeCompare(b.p.name));

  // Only on the city updates (never applied, not in the team): they agreed to emails about their city only
  const newsOnly = (r: (typeof rows)[number]) => !!r.contact && !r.subs.length && !s.team.some(m => m.personId === r.p.id);
  const needsCity = filtered.filter(r => newsOnly(r) && !location && !r.contact!.anyCity).length;
  const unsubscribed = filtered.filter(r => r.p.noGroupEmails).length;
  const noEmail = filtered.filter(r => !r.p.email).length;
  const mailable = filtered.filter(r => !!r.p.email && !r.p.noGroupEmails && (!newsOnly(r) || location || r.contact!.anyCity));

  const exportCsv = () => {
    const head = ["Name", "Email", "Phone", "LinkedIn", "University affiliations", "Study programs", "Company affiliations", "Research groups", "Publications", "Semester", "Degree", "Applications", "Events", "Wants news from"];
    const lines = filtered.map(({ p, subs, contact }) => [p.name, p.email, p.phone ?? "", p.linkedin ?? "", p.universities.join("; "), p.studyPrograms.join("; "),
      p.companies.map(c => `${c.company} (${c.position}, ${companyPeriod(c)})`).join("; "),
      p.researchGroups.map(researchGroupText).join("; "), p.publications.map(publicationText).join("; "),
      p.semester ?? "", p.degree ?? "", subs.map(x => `${appTitle(x.app!)} (${STATUS_LABEL[x.sub.status]})`).join("; "),
      contact?.events.join("; ") ?? "", contact ? contactCities(contact) : ""]);
    const csv = [head, ...lines].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "oneaim-crm.csv";
    a.click();
  };

  const openRow = rows.find(r => r.p.id === open);
  const sel = (label: string, value: string, set: (v: string) => void, opts: string[]) => (
    <select class="input input--sm" style="width:auto" value={value} onChange={e => set(e.currentTarget.value)} aria-label={label}>
      <option value="">{label}</option>{opts.map(o => <option>{o}</option>)}
    </select>
  );

  return (
    <div class="stack" style="gap:20px">
      <PageHead overline="CRM" title="People"
        sub="Everyone who ever applied, the team, and people from events who asked to be kept posted. One profile per person, with the full application history. The curated network is on the network site."
        actions={<>
          <button class="btn btn--secondary" onClick={exportCsv}><IconDownload width={16} />Export CSV</button>
          <button class="btn btn--primary" disabled={!mailable.length} onClick={() => setMailing(true)}
            title="Write one email to everyone matching the current filters"><IconMail width={16} />Email {mailable.length} {mailable.length === 1 ? "person" : "people"}</button>
        </>} />
      {mailing && <GroupEmailModal people={mailable.map(r => ({ ...r.p, unsubscribeUrl: r.contact?.unsubscribeUrl }))} needsCity={needsCity} unsubscribed={unsubscribed} noEmail={noEmail} acc={acc} onClose={() => setMailing(false)} />}

      {appId && (
        <div class="row" style="margin-bottom:-6px">
          <span class="chip chip--blue">Application: {(() => { const x = s.applications.find(y => y.id === appId); return x ? appTitle(x) : "unknown"; })()}</span>
          <button class="btn btn--ghost btn--sm" onClick={() => setAppId("")}>Show all applications</button>
        </div>
      )}
      <div class="stats">
        <div class="card stat"><span class="stat__num">{s.people.length}</span><span class="stat__label">People</span></div>
        <div class="card stat"><span class="stat__num">{rows.filter(r => r.subs.some(x => isAccepted(x.sub.status))).length}</span><span class="stat__label">Participants</span><span class="muted small">accepted at least once</span></div>
        <div class="card stat"><span class="stat__num">{rows.filter(r => r.subs.length > 1).length}</span><span class="stat__label">Applied more than once</span></div>
        <div class="card stat"><span class="stat__num">{s.eventContacts.length}</span><span class="stat__label">City updates</span><span class="muted small">asked to be kept posted</span></div>
        <div class="card stat"><span class="stat__num">{unis.length}</span><span class="stat__label">Universities</span></div>
      </div>

      <div class="row">
        <div style="position:relative;flex:1;min-width:220px">
          <IconSearch width={17} style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--color-text-muted)" />
          <input class="input input--sm" style="padding-left:36px" placeholder="Search name or email…" value={q} onInput={e => setQ(e.currentTarget.value)} aria-label="Search people" />
        </div>
        <select class="input input--sm" style="width:auto" value={kind} onChange={e => setKind(e.currentTarget.value as typeof kind)} aria-label="Who">
          <option value="">Everyone</option><option value="applied">Applicants</option><option value="team">Team members</option><option value="event">City updates</option>
        </select>
        {sel("All programs", program, setProgram, s.tagLists.programs)}
        {sel("All locations", location, setLocation, [...s.tagLists.locations, ALL_CITIES])}
        {sel("All semesters", semester, setSemester, s.tagLists.semesters)}
        {sel("All fields", field, setField, fields)}
        {sel("Any semester", termSem, setTermSem, SEMESTER_OPTIONS)}
        {sel("Any degree", degree, setDegree, DEGREE_OPTIONS)}
        <select class="input input--sm" style="width:auto" value={outcome} onChange={e => setOutcome(e.currentTarget.value as Outcome)} aria-label="Outcome">
          <option value="">Any outcome</option><option value="accepted">Accepted / confirmed</option><option value="pending">In progress</option><option value="rejected">Rejected</option>
        </select>
      </div>
      <div class="row">
        <FilterSearch label="Study program" value={studyProg} onChange={setStudyProg}
          options={studies.map(name => ({ name, group: categoryOf(name) }))} />
        <FilterSearch label="University" value={uni} onChange={setUni}
          options={unis.map(name => ({ name, terms: s.universities.find(u => u.name === name)?.aliases }))} />
        <FilterSearch label="Company" value={company} onChange={setCompany}
          options={companies.map(name => ({ name, terms: s.companies.find(c => c.name === name)?.aliases }))} />
      </div>

      <div class="card card--flush">
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Person</th><th>Study</th><th>CV</th><th>Applications</th><th>Since</th></tr></thead>
            <tbody>
              {filtered.map(({ p, subs, contact }) => (
                <tr class="is-clickable" onClick={() => setOpen(p.id)}>
                  <td><div class="cell-person"><Avatar name={p.name} src={s.team.find(t => t.personId === p.id)?.photo} /><div><div class="cell-person__name"><strong>{p.name}</strong>{(() => { const m = s.team.find(t => t.personId === p.id); return m ? <span class="chip chip--purple" title={`${ROLE_LABEL[m.role]}, OneAIM ${m.city}`}>{m.status === "alumni" ? "Alumni" : "Team"} · {m.city}</span> : null; })()}</div><span class="muted small">{p.email || "No email yet"}</span></div></div></td>
                  <td><span style="color:var(--color-text-heading)">{p.studyPrograms.join(", ") || "–"}</span><br /><span class="muted small">{p.universities.join(", ")}</span></td>
                  <td>{cvsOf(subs as Entry[]).length
                    ? <span class="chip chip--blue" title={cvsOf(subs as Entry[])[0]!.file.fileName}><IconFile width={14} />CV</span>
                    : <span class="muted small">–</span>}</td>
                  <td>
                    <div class="row" style="gap:6px">
                      {subs.map(({ sub, app }) => (
                        <span class={`chip ${isAccepted(sub.status) ? "chip--green" : sub.status === "rejected" ? "chip--gray" : "chip--blue"}`} title={`${appTitle(app!)}: ${STATUS_LABEL[sub.status]}`}>
                          {app!.tags.program.replace("AIM ", "")} · {app!.tags.location} · {app!.tags.semester}
                        </span>
                      ))}
                      {contact && <span class="chip chip--purple" title={`Keep me posted: ${contactCities(contact)}${contact.events.length ? `. Events: ${contact.events.join(", ")}` : ""}`}>Updates · {contactCities(contact)}</span>}
                    </div>
                  </td>
                  <td class="muted small">{fmtDate(p.firstSeen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && <div class="empty" style="border:none">Nobody matches these filters.</div>}
      </div>
      <p class="muted small">{filtered.length} of {rows.length} people. Green = accepted/confirmed, blue = in progress, gray = rejected, purple = city updates.</p>

      {openRow && <PersonDrawer person={openRow.p} subs={openRow.subs as Entry[]} contact={openRow.contact} onClose={() => setOpen(null)} />}
    </div>
  );
}

export type Entry = { sub: Submission; app: Application };

/** All CVs of a person, newest first (each submission can carry one). */
export function cvsOf(entries: Entry[]): { file: FileRef; entry: Entry }[] {
  return entries
    .flatMap(entry => entry.app.fields.filter(f => f.kind === "cv")
      .map(f => entry.sub.answers[f.id]).filter(isFile).map(file => ({ file, entry })))
    .sort((a, b) => b.entry.sub.submittedAt.localeCompare(a.entry.sub.submittedAt));
}

/** "Keep me posted" from an event sign-up: which events, which cities */
function ContactNote({ contact: c, onRemoved }: { contact: EventContact; onRemoved: () => void }) {
  const remove = async () => {
    if (!(await confirmDialog({ title: `Remove ${c.name} from the city updates?`, confirmLabel: "Remove", message: "They won't get any more emails about applications and events. This can't be undone." }))) return;
    if (await act(async () => { await removeEventContact(c.email); return true; }, "Removed from the city updates")) onRemoved();
  };
  return (
    <section class="team-note">
      <div style="flex:1;min-width:0">
        <span class="overline">City updates · since {fmtDate(c.since)}</span>
        <p class="small">Gets emails when applications open and about new events: <strong style="color:var(--color-text-heading)">{contactCities(c)}</strong></p>
        {c.events.length > 0 && <p class="small">Signed up for: {c.events.join(", ")}</p>}
      </div>
      <button class="btn btn--ghost btn--sm" onClick={remove}>Remove</button>
    </section>
  );
}

export function PersonDrawer({ person: p, subs, contact, onClose }: { person: Person; subs: Entry[]; contact?: EventContact; onClose: () => void }) {
  const info: [string, string | undefined, "link" | "mail" | undefined][] = [
    ["Email", p.email, "mail"], ["Phone", formatPhone(p.phone), undefined], ["LinkedIn", p.linkedin, "link"],
    ["University affiliations", p.universities.join(", ") || undefined, undefined], ["Study programs", p.studyPrograms.join(", ") || undefined, undefined],
    ["Semester", p.semester, undefined], ["Degree level", p.degree, undefined],
    ["Company affiliations", p.companies.map(c => `${c.company}: ${c.position} (${companyPeriod(c)})`).join("\n") || undefined, undefined],
    ["Research groups", p.researchGroups.map(researchGroupText).join("\n") || undefined, undefined],
    ["Publications", p.publications.map(publicationText).join("\n") || undefined, undefined],
  ];
  const sorted = [...subs].sort((a, b) => b.sub.submittedAt.localeCompare(a.sub.submittedAt));
  const cvs = cvsOf(sorted);
  const [latest, ...older] = cvs;
  const member = useStore(x => x.team.find(m => m.personId === p.id));
  const dept = useStore(x => x.departments.find(d => d.id === member?.departmentId));
  const [changeEmail, setChangeEmail] = useState(false);

  if (contact && !subs.length && !member) return (
    <Drawer onClose={onClose}
      head={<div class="row" style="flex-wrap:nowrap"><Avatar name={p.name} large /><div><h2 style="font-size:1.25rem">{p.name}</h2>{p.email ? <a class="small" href={`mailto:${p.email}`}>{p.email}</a> : <span class="muted small">No email yet: add it on the team profile (Team overview)</span>}</div></div>}>
      <ContactNote contact={contact} onRemoved={onClose} />
      <p class="muted small">Hasn't applied for a program yet. Once they do, this becomes their full profile.</p>
      <PersonEvents person={p} />
      <EmailHistory person={p} />
      <ManagePerson person={p} member={!!member} onGone={onClose} />
    </Drawer>
  );

  return (
    <Drawer onClose={onClose}
      head={<div class="row" style="flex-wrap:nowrap"><Avatar name={p.name} large /><div><h2 style="font-size:1.25rem">{p.name}</h2><span class="muted small">First applied {fmtDate(p.firstSeen)} · {subs.length} application{subs.length === 1 ? "" : "s"}</span></div></div>}
      foot={<><a class="btn btn--secondary btn--sm" href={`/outbox?p=${p.id}`}>Emails with {p.name.split(" ")[0]}</a><NetworkSiteStatus person={p} />
        {!p.id.startsWith("demo-") && !!p.email && <button class="btn btn--ghost btn--sm" onClick={() => setChangeEmail(true)}>Change email</button>}<span class="spacer" />
        <span class="muted small">Profile = newest answers from their applications (confirmed by them or taken over by the team)</span></>}>

      {changeEmail && <ChangeEmailDialog mode="team" current={p.email} name={p.name}
        submit={e => changePersonEmail(p.id, e)} onClose={() => setChangeEmail(false)} />}

      {contact && <ContactNote contact={contact} onRemoved={() => undefined} />}
      {p.noGroupEmails && <p class="muted small">Unsubscribed from group emails.</p>}

      {member && (
        <section class="team-note">
          <div style="flex:1;min-width:0">
            <span class="overline">{member.status === "alumni" ? `OneAIM alumni${member.alumniSince ? ` · left ${fmtDate(member.alumniSince)}` : ""}` : "OneAIM team"}</span>
            <p><strong style="color:var(--color-text-heading)">{member.position || (member.role === "lead" && dept ? `Team Lead | ${dept.name}` : ROLE_LABEL[member.role])}</strong> · {member.city}{dept && member.role !== "lead" ? ` · ${dept.name}` : ""}{member.memberSince ? ` · since ${member.memberSince}` : ""}</p>
          </div>
          <a class="btn btn--secondary btn--sm" href={`/team?member=${member.id}`}>Team profile</a>
        </section>
      )}

      <section class="stack-s">
        <h3>CV</h3>
        {latest
          ? <div class="file-card file-card--hero">
              <span class="file-card__icon"><IconFile width={24} /></span>
              <div style="flex:1;min-width:0">
                <strong>{latest.file.fileName}</strong>
                <span class="muted small">Latest · uploaded {fmtDate(latest.entry.sub.submittedAt)} with {appTitle(latest.entry.app)}</span>
              </div>
              <button class="btn btn--primary btn--sm" onClick={() => openFile(latest.file)}>Open CV</button>
            </div>
          : <p class="muted small">No CV uploaded yet. Their applications so far didn't ask for one.</p>}
        {older.length > 0 && (
          <div class="stack-s">
            <span class="muted small">Earlier CVs</span>
            {older.map(c => <FileCard file={c.file} sub={`${fmtDate(c.entry.sub.submittedAt)} · ${appTitle(c.entry.app)}`} />)}
          </div>
        )}
      </section>

      <section class="stack-s">
        <h3>Profile</h3>
        <dl class="qa" style="display:grid;grid-template-columns:1fr 1fr;gap:14px 20px">
          {info.map(([k, v, kind]) => (
            <div><dt>{k}</dt><dd>{v ? (kind === "link" ? <a href={v} target="_blank" rel="noopener">{v.replace(/^https?:\/\/(www\.)?/, "")}</a> : kind === "mail" ? <a href={`mailto:${v}`}>{v}</a> : v) : "–"}</dd></div>
          ))}
        </dl>
      </section>

      {sorted.filter(({ sub }) => sub.profilePendingAt).slice(0, 1).map(({ sub, app }) => (
        <section class="stack-s" style="padding:12px 14px;border-radius:10px;background:#eef3ff">
          <strong>Newer details from the application of {fmtDate(sub.submittedAt)}</strong>
          <span class="muted small">They applied to {appTitle(app)} with the email of this profile without signing in, so the profile above still shows the older details. They can confirm with the button in their confirmation email, or you take them over here.</span>
          <button class="btn btn--secondary btn--sm" style="align-self:flex-start" onClick={() => act(() => takeOverSubmissionDetails(sub.id), "Profile updated")}>Use these</button>
        </section>
      ))}

      <section class="stack-s">
        <h3>Applications & answers</h3>
        <p class="muted small">Everything they submitted, newest first.</p>
        {sorted.map(({ sub, app }, i) => (
          <details class="acc" open={i === 0}>
            <summary>
              <div style="flex:1;min-width:0">
                <strong style="color:var(--color-text-heading)">{appTitle(app)}</strong>
                <div class="muted small">Applied {fmtDate(sub.submittedAt)}{applicantScore(app, sub).overall !== undefined ? ` · score ${applicantScore(app, sub).overall!.toFixed(1)} / 5` : ""}{sub.comments.length ? ` · ${sub.comments.length} comment${sub.comments.length > 1 ? "s" : ""}` : ""}</div>
              </div>
              <StatusChip status={sub.status} />
            </summary>
            <div class="acc__body">
              <Answers app={app} sub={sub} />
              {sub.comments.length > 0 && (
                <div class="stack-s">
                  <span class="overline">Team comments</span>
                  {sub.comments.map(c => <p class="small"><strong>{c.author}:</strong> {c.text}</p>)}
                </div>
              )}
              <a class="btn btn--ghost btn--sm" style="align-self:flex-start" href={`/application?id=${app.id}&s=${sub.id}`}>Open in application →</a>
            </div>
          </details>
        ))}
      </section>

      <PersonEvents person={p} />
      <EmailHistory person={p} />
      <ManagePerson person={p} member={!!member} onGone={onClose} />
    </Drawer>
  );
}

/** Event sign-ups on our website (kept as history) */
function PersonEvents({ person: p }: { person: Person }) {
  const events = useStore(x => x.eventSignups.filter(e => e.personId === p.id).sort((a, b) => b.date.localeCompare(a.date)));
  if (!events.length) return null;
  return (
    <section class="stack-s">
      <h3>Events</h3>
      {events.map(e => <p class="small"><strong style="color:var(--color-text-heading)">{e.title}</strong> <span class="muted">· {fmtDate(e.date)}</span></p>)}
    </section>
  );
}

/** Team: correct the name, merge with a second profile (other email), delete completely */
function ManagePerson({ person: p, member, onGone }: { person: Person; member: boolean; onGone: () => void }) {
  const [dialog, setDialog] = useState<"" | "name" | "merge" | "delete">("");
  if (p.id.startsWith("demo-")) return null;
  return (
    <section class="stack-s">
      <h3>Manage profile</h3>
      <div class="row" style="gap:8px">
        <button class="btn btn--secondary btn--sm" onClick={() => setDialog("name")}>Change name</button>
        <button class="btn btn--secondary btn--sm" onClick={() => setDialog("merge")}>Merge with another profile</button>
        <span class="spacer" />
        <button class="btn btn--danger btn--sm" disabled={member} title={member ? "Remove them from the team first (Team overview)" : undefined} onClick={() => setDialog("delete")}>Delete person</button>
      </div>
      {dialog === "name" && <NameDialog person={p} onClose={() => setDialog("")} />}
      {dialog === "merge" && <MergeDialog person={p} onClose={() => setDialog("")} onMerged={onGone} />}
      {dialog === "delete" && <DeleteDialog person={p} onClose={() => setDialog("")} onDeleted={onGone} />}
    </section>
  );
}

function NameDialog({ person: p, onClose }: { person: Person; onClose: () => void }) {
  const [first, setFirst] = useState(p.firstName || p.name);
  const [last, setLast] = useState(p.lastName);
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); if (await act(async () => { await updatePersonName(p.id, first, last); return true; }, "Name changed")) onClose(); setBusy(false); };
  return (
    <Modal title="Change name" onClose={onClose}>
      <p class="muted small">For typos or a new name. Applications, newsletter and team profile use the new name from now on.</p>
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

function MergeDialog({ person: p, onClose, onMerged }: { person: Person; onClose: () => void; onMerged: () => void }) {
  const people = useStore(x => x.people);
  const [q, setQ] = useState("");
  const [other, setOther] = useState<Person | null>(null);
  const [keepThis, setKeepThis] = useState(true);
  const [busy, setBusy] = useState(false);
  const hits = q.trim().length < 2 ? [] : people.filter(x => x.id !== p.id && `${x.name} ${x.email}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8);
  const [error, setError] = useState("");
  const merge = async () => {
    if (!other) return;
    setBusy(true);
    const [keep, drop] = keepThis ? [p, other] : [other, p];
    setError("");
    try {
      await mergePeople(keep.id, drop.id);
      toast(`Merged into ${keep.name} (${keep.email})`);
      onClose(); onMerged();
    } catch (e) {
      setError(errorText(e));   // stays in the dialog (a toast would vanish while the dialog stays open)
    }
    setBusy(false);
  };
  return (
    <Modal title="Merge with another profile" onClose={onClose}>
      <p class="muted small">For one person with two profiles, e.g. because they applied with two email addresses. Applications, events, newsletter and emails move to the profile you keep; the other profile is deleted.</p>
      {!other ? (
        <>
          <Field label="Other profile"><input class="input" placeholder="Search name or email…" value={q} onInput={e => setQ(e.currentTarget.value)} autoFocus /></Field>
          {hits.map(x => (
            <button type="button" class="btn btn--ghost btn--sm" style="justify-content:flex-start" onClick={() => setOther(x)}>
              <strong>{x.name}</strong>&nbsp;<span class="muted">{x.email}</span>
            </button>
          ))}
        </>
      ) : (
        <div class="stack-s">
          <span class="field__label">Which name and email should stay?</span>
          {[p, other].map((x, i) => (
            <label class="check"><input type="radio" name="keep" checked={keepThis === (i === 0)} onChange={() => setKeepThis(i === 0)} /><span><strong>{x.name}</strong> · {x.email}</span></label>
          ))}
          <p class="muted small">Missing details (phone, studies …) are taken from the other profile. This can't be undone.</p>
          {error && <p class="field__error" role="alert">{error}</p>}
        </div>
      )}
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={other ? () => setOther(null) : onClose}>{other ? "Back" : "Cancel"}</button>
        <button class="btn btn--primary" disabled={!other || busy} onClick={merge}>{busy ? "Merging…" : "Merge"}</button>
      </div>
    </Modal>
  );
}

/** Second check: the button only works after 3 seconds */
function DeleteDialog({ person: p, onClose, onDeleted }: { person: Person; onClose: () => void; onDeleted: () => void }) {
  const [wait, setWait] = useState(3);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const del = async () => {
    setBusy(true);
    if (await act(async () => { await deletePerson(p.id); return true; }, `${p.name} deleted`)) { onClose(); onDeleted(); }
    setBusy(false);
  };
  return (
    <Modal title={`Delete ${p.name}?`} onClose={onClose}>
      <p>This deletes <strong>{p.name}</strong> ({p.email}) completely: profile, all applications with answers and CVs, event sign-ups, city updates, their network login and their email conversation (received and sent emails).</p>
      <p><strong>This can't be undone.</strong></p>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--danger-solid" disabled={wait > 0 || busy} onClick={del}>{busy ? "Deleting…" : wait > 0 ? `Delete permanently (${wait})` : "Delete permanently"}</button>
      </div>
    </Modal>
  );
}

/** Every email to and from this person (sent by the portal and received in the mailbox), newest first. */
function EmailHistory({ person: p }: { person: Person }) {
  const mails = useStore(x => [
    ...x.outbox.filter(m => m.personId === p.id || (!!p.email && m.to.toLowerCase() === p.email.toLowerCase()))
      .map(m => ({ id: m.id, out: true, subject: m.subject || TEMPLATE_LABEL[m.type as keyof typeof TEMPLATE_LABEL] || "Email", body: m.body, at: m.at, note: m.status === "sent" ? "" : m.status === "queued" ? "waiting to be sent" : "sending failed" })),
    ...x.inbox.filter(m => m.personId === p.id || (!!p.email && m.fromEmail?.toLowerCase() === p.email.toLowerCase()))
      .map(m => ({ id: m.id, out: false, subject: m.subject, body: m.body, at: m.receivedAt, note: "" })),
  ].sort((a, b) => b.at.localeCompare(a.at)));

  return (
    <section class="stack-s">
      <div class="row row--between">
        <h3>Email history</h3>
        {mails.length > 0 && <a class="btn btn--ghost btn--sm" href={`/outbox?p=${p.id}`}>Open conversation →</a>}
      </div>
      {mails.length === 0 && <p class="muted small">No emails yet.</p>}
      {mails.map(m => (
        <details class="acc">
          <summary>
            <div style="flex:1;min-width:0">
              <strong style="color:var(--color-text-heading)">{m.subject}</strong>
              <div class="muted small">{m.out ? "Sent" : "Received"} {fmtDate(m.at)}{m.note ? ` · ${m.note}` : ""}</div>
            </div>
            <span class={`chip ${m.out ? "chip--blue" : "chip--green"}`}>{m.out ? "To them" : "From them"}</span>
          </summary>
          <div class="acc__body"><p class="small" style="white-space:pre-wrap">{m.body || "(Text is filled in when the email is sent.)"}</p></div>
        </details>
      ))}
    </section>
  );
}

/** One email to everyone matching the CRM filters; each person gets their own copy. */
function GroupEmailModal({ people, needsCity, unsubscribed, noEmail, acc, onClose }: {
  people: (Person & { unsubscribeUrl?: string })[]; needsCity: number; unsubscribed: number; noEmail: number; acc: Account; onClose: () => void;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState(`Hi {first_name},\n\n\n\nBest,\n${acc.legacy ? `Your OneAIM ${acc.city} team` : `${acc.name.split(" ")[0]}\nOneAIM ${acc.city}`}`);
  const [settings, setSettings] = useState<EmailSettings | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadEmailSettings().then(setSettings).catch(() => undefined); }, []);

  const real = people.filter(p => !p.id.startsWith("demo-"));
  const demoCount = people.length - real.length;
  const sample = real[0] ?? people[0];
  const days = settings ? Math.ceil(real.length / settings.daily_limit) : 1;

  const send = async () => {
    if (!(await confirmDialog({
      title: `Send to ${real.length} ${real.length === 1 ? "person" : "people"}?`, confirmLabel: "Send emails",
      message: `Everyone gets their own email (they don't see each other).${days > 1 ? ` Because of the daily limit (${settings!.daily_limit}), sending takes about ${days} days.` : ""}${settings?.test_mode ? `\n\nTest mode is on: all emails go to ${settings.test_recipient ?? "nobody"}.` : ""}`,
    }))) return;
    setBusy(true);
    const r = await act(() => sendGroupEmail(real, subject, body, actorLabel(acc), acc.city), x => `${x.queued} emails queued. You'll find them under Emails.`);
    setBusy(false);
    if (r) onClose();
  };

  return (
    <Modal title="Email everyone in this selection" onClose={onClose} wide>
      <div class="stack">
        <div class="stack-s">
          <p class="small"><strong>{real.length} recipient{real.length === 1 ? "" : "s"}</strong>, everyone matching the current filters. Each person gets their own email.</p>
          {noEmail > 0 && <p class="muted small">{noEmail} {noEmail === 1 ? "team member is" : "team members are"} left out: no email yet.</p>}
          {needsCity > 0 && <p class="muted small">{needsCity} {needsCity === 1 ? "person is" : "people are"} left out: they only signed up for updates from their city. Choose a location in the filters to write to them.</p>}
          {unsubscribed > 0 && <p class="muted small">{unsubscribed} {unsubscribed === 1 ? "person has" : "people have"} unsubscribed and {unsubscribed === 1 ? "is" : "are"} left out.</p>}
          {demoCount > 0 && <p class="muted small">{demoCount} demo people are left out (made up, they have no real address).</p>}
          <details>
            <summary class="small" style="cursor:pointer">Show recipients</summary>
            <p class="muted small" style="margin-top:6px;max-height:120px;overflow:auto">{real.map(p => `${p.name} <${p.email}>`).join(", ") || "–"}</p>
          </details>
          {settings?.test_mode && <div class="demo-banner" role="status"><span><strong>Test mode is on:</strong> all emails go to {settings.test_recipient ?? "nobody"} instead of the recipients.</span></div>}
          {days > 1 && <p class="muted small">Brevo sends up to {settings!.daily_limit} emails per day; the rest go out automatically over the next {days - 1} day{days > 2 ? "s" : ""}.</p>}
        </div>
        <Field label="Subject" required><input class="input" value={subject} onInput={e => setSubject(e.currentTarget.value)} /></Field>
        <Field label="Message" required help="{first_name} and {full_name} are filled in for each person.">
          <textarea class="input" rows={9} value={body} onInput={e => setBody(e.currentTarget.value)} />
        </Field>
        {sample && subject.trim() && (
          <EmailPreview who={sample.name} subject={personalize(subject, sample)} body={personalize(body, sample)} location={acc.city}
            layout="newsletter" header={{ city: acc.city, kicker: "News", title: personalize(subject.trim(), sample) }} />
        )}
        <div class="row" style="justify-content:flex-end">
          <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button class="btn btn--primary" disabled={busy || !real.length || !subject.trim() || !body.trim()} onClick={send}>
            {busy ? "Sending…" : `Send to ${real.length} ${real.length === 1 ? "person" : "people"}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Network site login for people in the network (accepted after a selection,
 * or team): invited when, and a button to (re)send the welcome email.
 */
function NetworkSiteStatus({ person: p }: { person: Person }) {
  const acc = useStore(x => x.networkAccounts[p.id]);
  const member = useStore(x => x.team.find(m => m.personId === p.id));
  const inNetwork = useStore(x => !!member || x.submissions.some(s => s.personId === p.id && s.status === "accepted"
    && x.applications.find(a => a.id === s.applicationId)?.pipeline !== "instant"));
  if (!inNetwork || p.id.startsWith("demo-")) return null;
  if (member?.email) return <span class="muted small">Network site: uses the team login</span>;
  if (member) return <span class="muted small">Network site: they get access with the team invitation (add their email on the team profile)</span>;
  return (
    <span class="row" style="gap:8px">
      {acc?.active ? <span class="muted small">Network site: active</span>
        : acc?.invitedAt && <span class="muted small">Network site: invited {fmtDate(acc.invitedAt)}, no password set yet</span>}
      {!acc?.active && <button class="btn btn--ghost btn--sm" onClick={() => act(() => inviteToNetworkSite(p.id), `Welcome email sent to ${p.email}`)}>
        {acc ? "Send network login again" : "Invite to network site"}
      </button>}
    </span>
  );
}
