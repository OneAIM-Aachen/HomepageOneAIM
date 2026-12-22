// CRM: the profile of one person as a side drawer, with all their applications,
// events and emails. People who only asked to be kept posted get a short version.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Application, EventContact, FileRef, MailKind, Person, State, Submission, TeamMember } from "../../lib/types";
import {
  applicantScore, changePersonEmail, inviteToNetworkSite, removeEventContact, takeOverSubmissionDetails, useStore,
} from "../../lib/store";
import { isDemoId } from "../../lib/demoMode";
import { subtitle } from "../../lib/teamRoles";
import { formatPhone } from "../../lib/contact";
import { appTitle, fmtDate, plural, TEMPLATE_LABEL } from "../../lib/fields";
import { act, actOk, Avatar, confirmDialog, Drawer, StatusChip } from "../ui/Ui";
import { IconFile } from "../ui/Icons";
import { ChangeEmailDialog } from "../ui/ChangeEmail";
import { researchGroupText } from "../../lib/affiliations";
import { Answers, companyText, FileCard, isFile, openFile, publicationText } from "./Answers";
import { ManagePerson } from "./ManagePerson";

/** One application of a person, with the round they applied to */
export interface Entry { sub: Submission; app: Application }

const byNewest = (a: Entry, b: Entry) => b.sub.submittedAt.localeCompare(a.sub.submittedAt);

/** All CVs of a person, newest first (each application can carry one) */
export function cvsOf(entries: Entry[]): { file: FileRef; entry: Entry }[] {
  return [...entries].sort(byNewest).flatMap(entry => entry.app.fields
    .filter(f => f.kind === "cv")
    .map(f => entry.sub.answers[f.id])
    .filter(isFile)
    .map(file => ({ file, entry })));
}

/** Cities someone wants news from: "Aachen, Munich, All cities" */
export const contactCities = (c: EventContact) => [...c.cities, ...(c.anyCity ? ["All cities"] : [])].join(", ");

export function PersonDrawer({ person, subs, contact, member, onClose }: {
  person: Person; subs: Entry[]; contact?: EventContact; member?: TeamMember; onClose: () => void;
}) {
  if (contact && !subs.length && !member) return <ContactDrawer person={person} contact={contact} onClose={onClose} />;
  return <ProfileDrawer person={person} entries={[...subs].sort(byNewest)} contact={contact} member={member} onClose={onClose} />;
}

/** Someone who only signed up for the city updates */
function ContactDrawer({ person, contact, onClose }: { person: Person; contact: EventContact; onClose: () => void }) {
  return (
    <Drawer onClose={onClose}
      head={<DrawerHead person={person}><a class="small" href={`mailto:${person.email}`}>{person.email}</a></DrawerHead>}>
      <ContactNote contact={contact} onRemoved={onClose} />
      <p class="muted small">Hasn't applied for a program yet. Once they do, this becomes their full profile.</p>
      <PersonEvents person={person} />
      <EmailHistory person={person} />
      <ManagePerson person={person} inTeam={false} onGone={onClose} />
    </Drawer>
  );
}

/** `entries`: their applications, newest first */
function ProfileDrawer({ person, entries, contact, member, onClose }: {
  person: Person; entries: Entry[]; contact?: EventContact; member?: TeamMember; onClose: () => void;
}) {
  const [changeEmail, setChangeEmail] = useState(false);
  return (
    <Drawer onClose={onClose}
      head={
        <DrawerHead person={person}>
          <span class="muted small">
            First applied {fmtDate(person.firstSeen)} · {plural(entries.length, "application")}
          </span>
        </DrawerHead>
      }
      foot={<>
        <a class="btn btn--secondary btn--sm" href={`/outbox?p=${person.id}`}>Emails with {person.name.split(" ")[0]}</a>
        <NetworkSiteStatus person={person} entries={entries} member={member} />
        {!isDemoId(person.id) && !!person.email && (
          <button class="btn btn--ghost btn--sm" onClick={() => setChangeEmail(true)}>Change email</button>
        )}
        <span class="spacer" />
        <span class="muted small">
          Profile = newest answers from their applications (confirmed by them or taken over by the team)
        </span>
      </>}>

      {changeEmail && <ChangeEmailDialog mode="team" current={person.email} name={person.name}
        submit={email => changePersonEmail(person.id, email)} onClose={() => setChangeEmail(false)} />}

      {contact && <ContactNote contact={contact} onRemoved={() => undefined} />}
      {person.noGroupEmails && <p class="muted small">Unsubscribed from group emails.</p>}
      {member && <TeamNote member={member} />}
      <CvSection entries={entries} />
      <ProfileSection person={person} />
      <NewerDetails entries={entries} />
      <ApplicationsSection entries={entries} />
      <PersonEvents person={person} />
      <EmailHistory person={person} />
      <ManagePerson person={person} inTeam={!!member} onGone={onClose} />
    </Drawer>
  );
}

function DrawerHead({ person, children }: { person: Person; children: ComponentChildren }) {
  return (
    <div class="row" style="flex-wrap:nowrap">
      <Avatar name={person.name} large />
      <div>
        <h2 style="font-size:1.25rem">{person.name}</h2>
        {children}
      </div>
    </div>
  );
}

// ── Notes at the top ─────────────────────────────────────────────────────

/** "Keep me posted" from an event sign-up: which events, which cities */
function ContactNote({ contact, onRemoved }: { contact: EventContact; onRemoved: () => void }) {
  const remove = async () => {
    const sure = await confirmDialog({
      title: `Remove ${contact.name} from the city updates?`,
      message: "They won't get any more emails about applications and events. This can't be undone.",
      confirmLabel: "Remove",
    });
    if (!sure) return;
    if (await actOk(() => removeEventContact(contact.email), "Removed from the city updates")) onRemoved();
  };
  return (
    <section class="team-note">
      <div style="flex:1;min-width:0">
        <span class="overline">City updates · since {fmtDate(contact.since)}</span>
        <p class="small">
          Gets emails when applications open and about new events:
          {" "}<strong style="color:var(--color-text-heading)">{contactCities(contact)}</strong>
        </p>
        {contact.events.length > 0 && <p class="small">Signed up for: {contact.events.join(", ")}</p>}
      </div>
      <button class="btn btn--ghost btn--sm" onClick={remove}>Remove</button>
    </section>
  );
}

function TeamNote({ member }: { member: TeamMember }) {
  const departments = useStore(x => x.departments);
  const department = departments.find(d => d.id === member.departmentId);
  const left = member.alumniSince ? ` · left ${fmtDate(member.alumniSince)}` : "";
  return (
    <section class="team-note">
      <div style="flex:1;min-width:0">
        <span class="overline">{member.status === "alumni" ? `OneAIM alumni${left}` : "OneAIM team"}</span>
        <p>
          <strong style="color:var(--color-text-heading)">{subtitle(member, departments)}</strong> · {member.city}
          {department && member.role !== "lead" && ` · ${department.name}`}
          {member.memberSince && ` · since ${member.memberSince}`}
        </p>
      </div>
      <a class="btn btn--secondary btn--sm" href={`/team?member=${member.id}`}>Team profile</a>
    </section>
  );
}

// ── CV, profile, applications ────────────────────────────────────────────

function CvSection({ entries }: { entries: Entry[] }) {
  const [latest, ...older] = cvsOf(entries);
  return (
    <section class="stack-s">
      <h3>CV</h3>
      {!latest && <p class="muted small">No CV uploaded yet. Their applications so far didn't ask for one.</p>}
      {latest && (
        <div class="file-card file-card--hero">
          <span class="file-card__icon"><IconFile width={24} /></span>
          <div style="flex:1;min-width:0">
            <strong>{latest.file.fileName}</strong>
            <span class="muted small">
              Latest · uploaded {fmtDate(latest.entry.sub.submittedAt)} with {appTitle(latest.entry.app)}
            </span>
          </div>
          <button class="btn btn--primary btn--sm" onClick={() => openFile(latest.file)}>Open CV</button>
        </div>
      )}
      {older.length > 0 && (
        <div class="stack-s">
          <span class="muted small">Earlier CVs</span>
          {older.map(({ file, entry }) => (
            <FileCard file={file} sub={`${fmtDate(entry.sub.submittedAt)} · ${appTitle(entry.app)}`} />
          ))}
        </div>
      )}
    </section>
  );
}

function ProfileSection({ person: p }: { person: Person }) {
  return (
    <section class="stack-s">
      <h3>Profile</h3>
      <dl class="qa" style="display:grid;grid-template-columns:1fr 1fr;gap:14px 20px">
        <Detail label="Email">{p.email && <a href={`mailto:${p.email}`}>{p.email}</a>}</Detail>
        <Detail label="Phone">{formatPhone(p.phone)}</Detail>
        <Detail label="LinkedIn">
          {p.linkedin && (
            <a href={p.linkedin} target="_blank" rel="noopener">{p.linkedin.replace(/^https?:\/\/(www\.)?/, "")}</a>
          )}
        </Detail>
        <Detail label="University affiliations">{p.universities.join(", ")}</Detail>
        <Detail label="Study programs">{p.studyPrograms.join(", ")}</Detail>
        <Detail label="Semester">{p.semester}</Detail>
        <Detail label="Degree level">{p.degree}</Detail>
        <Detail label="Company affiliations">{p.companies.map(companyText).join("\n")}</Detail>
        <Detail label="Research groups">{p.researchGroups.map(researchGroupText).join("\n")}</Detail>
        <Detail label="Publications">{p.publications.map(publicationText).join("\n")}</Detail>
      </dl>
    </section>
  );
}

function Detail({ label, children }: { label: string; children: ComponentChildren }) {
  return <div><dt>{label}</dt><dd>{children || "–"}</dd></div>;
}

/** Applied without signing in: their profile still shows the older details */
function NewerDetails({ entries }: { entries: Entry[] }) {
  const pending = entries.find(e => e.sub.profilePendingAt);
  if (!pending) return null;
  const { sub, app } = pending;
  return (
    <section class="stack-s" style="padding:12px 14px;border-radius:10px;background:#eef3ff">
      <strong>Newer details from the application of {fmtDate(sub.submittedAt)}</strong>
      <span class="muted small">
        They applied to {appTitle(app)} with the email of this profile without signing in, so the profile above still shows
        the older details. They can confirm with the button in their confirmation email, or you take them over here.
      </span>
      <button class="btn btn--secondary btn--sm" style="align-self:flex-start"
        onClick={() => act(() => takeOverSubmissionDetails(sub.id), "Profile updated")}>Use these</button>
    </section>
  );
}

function ApplicationsSection({ entries }: { entries: Entry[] }) {
  return (
    <section class="stack-s">
      <h3>Applications & answers</h3>
      <p class="muted small">Everything they submitted, newest first.</p>
      {entries.map((entry, i) => <ApplicationDetails entry={entry} open={i === 0} />)}
    </section>
  );
}

function ApplicationDetails({ entry: { sub, app }, open }: { entry: Entry; open: boolean }) {
  const score = applicantScore(app, sub).overall;
  const facts = [
    `Applied ${fmtDate(sub.submittedAt)}`,
    score !== undefined && `score ${score.toFixed(1)} / 5`,
    sub.comments.length > 0 && plural(sub.comments.length, "comment"),
  ];
  return (
    <details class="acc" open={open}>
      <summary>
        <div style="flex:1;min-width:0">
          <strong style="color:var(--color-text-heading)">{appTitle(app)}</strong>
          <div class="muted small">{facts.filter(Boolean).join(" · ")}</div>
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
        <a class="btn btn--ghost btn--sm" style="align-self:flex-start"
          href={`/application?id=${app.id}&s=${sub.id}`}>Open in application →</a>
      </div>
    </details>
  );
}

// ── Events and emails ────────────────────────────────────────────────────

/** Event sign-ups on our website (kept as history) */
function PersonEvents({ person }: { person: Person }) {
  const signups = useStore(x => x.eventSignups);
  const events = signups.filter(e => e.personId === person.id).sort((a, b) => b.date.localeCompare(a.date));
  if (!events.length) return null;
  return (
    <section class="stack-s">
      <h3>Events</h3>
      {events.map(e => (
        <p class="small">
          <strong style="color:var(--color-text-heading)">{e.title}</strong> <span class="muted">· {fmtDate(e.date)}</span>
        </p>
      ))}
    </section>
  );
}

interface HistoryEmail { fromThem: boolean; subject: string; body: string; at: string; note?: string }

/** "Reply" and other free emails have no template name */
const templateLabel = (type: MailKind) => TEMPLATE_LABEL[type as keyof typeof TEMPLATE_LABEL] ?? "Email";
const SENDING_NOTE = { sent: undefined, queued: "waiting to be sent", failed: "sending failed" };

/** Every email to and from this person (sent by the portal and received in the mailbox), newest first */
function emailsWith(person: Person, s: State): HistoryEmail[] {
  const email = person.email.toLowerCase();
  const isTheirs = (personId?: string, address?: string) =>
    personId === person.id || (!!email && address?.toLowerCase() === email);
  const sent = s.outbox.filter(m => isTheirs(m.personId, m.to)).map(m => ({
    fromThem: false, subject: m.subject || templateLabel(m.type), body: m.body, at: m.at, note: SENDING_NOTE[m.status],
  }));
  const received = s.inbox.filter(m => isTheirs(m.personId, m.fromEmail)).map(m => ({
    fromThem: true, subject: m.subject, body: m.body, at: m.receivedAt,
  }));
  return [...sent, ...received].sort((a, b) => b.at.localeCompare(a.at));
}

function EmailHistory({ person }: { person: Person }) {
  const emails = useStore(s => emailsWith(person, s));
  return (
    <section class="stack-s">
      <div class="row row--between">
        <h3>Email history</h3>
        {emails.length > 0 && <a class="btn btn--ghost btn--sm" href={`/outbox?p=${person.id}`}>Open conversation →</a>}
      </div>
      {emails.length === 0 && <p class="muted small">No emails yet.</p>}
      {emails.map(m => (
        <details class="acc">
          <summary>
            <div style="flex:1;min-width:0">
              <strong style="color:var(--color-text-heading)">{m.subject}</strong>
              <div class="muted small">{m.fromThem ? "Received" : "Sent"} {fmtDate(m.at)}{m.note && ` · ${m.note}`}</div>
            </div>
            <span class={`chip ${m.fromThem ? "chip--green" : "chip--blue"}`}>{m.fromThem ? "From them" : "To them"}</span>
          </summary>
          <div class="acc__body">
            <p class="small" style="white-space:pre-wrap">{m.body || "(Text is filled in when the email is sent.)"}</p>
          </div>
        </details>
      ))}
    </section>
  );
}

// ── Network site ─────────────────────────────────────────────────────────

/**
 * Network site login for people in the network (accepted after a selection,
 * or team): invited when, and a button to (re)send the welcome email.
 */
function NetworkSiteStatus({ person, entries, member }: { person: Person; entries: Entry[]; member?: TeamMember }) {
  const login = useStore(x => x.networkAccounts[person.id]);
  const tookPart = entries.some(e => e.sub.status === "accepted" && e.app.pipeline !== "instant");
  if (isDemoId(person.id) || (!member && !tookPart)) return null;
  if (member?.email) return <span class="muted small">Network site: uses the team login</span>;
  if (member) {
    return (
      <span class="muted small">
        Network site: they get access with the team invitation (add their email on the team profile)
      </span>
    );
  }
  if (login?.active) return <span class="row" style="gap:8px"><span class="muted small">Network site: active</span></span>;
  return (
    <span class="row" style="gap:8px">
      {login?.invitedAt && (
        <span class="muted small">Network site: invited {fmtDate(login.invitedAt)}, no password set yet</span>
      )}
      <button class="btn btn--ghost btn--sm"
        onClick={() => act(() => inviteToNetworkSite(person.id), `Welcome email sent to ${person.email}`)}>
        {login ? "Send network login again" : "Invite to network site"}
      </button>
    </span>
  );
}
