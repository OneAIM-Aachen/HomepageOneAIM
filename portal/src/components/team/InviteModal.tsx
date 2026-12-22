// Team overview: invite a new team member by email.
import { useState } from "preact/hooks";
import type { Account, State, TeamRole } from "../../lib/types";
import { inviteMember, useStore, type InviteInput } from "../../lib/store";
import { appTitle, EMAIL_RE } from "../../lib/fields";
import { act, Field, Modal } from "../ui/Ui";
import { RoleFields } from "./RoleFields";

const normalized = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** An imported profile with this name but without login: invited from the profile instead of creating a second one */
function profileWithoutLogin(s: State, fullName: string) {
  return s.team.find(m => !m.email && m.status === "active" && normalized(m.name) === normalized(fullName));
}

/** What the CRM knows about someone, e.g. "participant AIM Connect Aachen – WS 26/27" */
function crmContext(s: State, personId: string): string {
  const last = s.submissions
    .filter(sub => sub.personId === personId)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .map(sub => ({ sub, app: s.applications.find(a => a.id === sub.applicationId) }))
    .find(x => x.app);
  if (!last) return "in the network";
  const tookPart = last.sub.status === "accepted" || last.sub.status === "confirmed";
  return `${tookPart ? "participant" : "applicant"} ${appTitle(last.app!)}`;
}

/**
 * The email is already in the network under another name: offered to invite that person
 * as they are (nobody is renamed or merged silently; the name can be edited later).
 */
function knownUnderOtherName(s: State, email: string, fullName: string) {
  if (!EMAIL_RE.test(email)) return undefined;
  const person = s.people.find(p => p.email.toLowerCase() === email.toLowerCase());
  if (!person || normalized(person.name) === normalized(fullName)) return undefined;
  const inTeam = s.team.some(m => m.email?.toLowerCase() === email.toLowerCase());
  if (inTeam) return undefined;
  // Older profiles only have a full name: the last word is taken as the last name
  const words = person.name.trim().split(/\s+/);
  return {
    name: person.name,
    context: crmContext(s, person.id),
    firstName: person.firstName || words.slice(0, -1).join(" ") || person.name,
    lastName: person.lastName || (words.length > 1 ? words.at(-1)! : ""),
  };
}

export function InviteModal({ acc, city: chosenCity, onClose, onDone }: {
  acc: Account; city: string; onClose: () => void;
  /** With the id of the profile that should be opened next */
  onDone: (memberId: string) => void;
}) {
  const cities = useStore(x => x.tagLists.locations);
  const [d, setD] = useState({
    firstName: "", lastName: "", email: "", city: chosenCity || acc.city || cities[0] || "", role: "member" as TeamRole,
    departmentId: undefined as string | undefined, position: "",
  });
  const set = (patch: Partial<typeof d>) => setD(old => ({ ...old, ...patch }));
  const [busy, setBusy] = useState(false);

  const email = d.email.trim();
  const fullName = `${d.firstName} ${d.lastName}`;
  const existing = useStore(s => (d.firstName.trim() ? profileWithoutLogin(s, fullName) : undefined));
  const known = useStore(s => knownUnderOtherName(s, email, fullName));
  const valid = !!d.firstName.trim() && !!d.lastName.trim() && EMAIL_RE.test(email) && !!d.city && !known;

  const invite = async (input: InviteInput) => {
    setBusy(true);
    const member = await act(() => inviteMember(input), r => (r.mailError
      ? `Account created, but the email failed: ${r.mailError}. Use “Send invitation again”.`
      : `Invitation sent to ${email}`));
    setBusy(false);
    if (member) onDone(member.id);
  };
  const submit = (e: Event) => {
    e.preventDefault();
    if (valid) invite(d);
  };

  return (
    <Modal title="Invite a team member" onClose={onClose} wide>
      <form class="stack" onSubmit={submit}>
        <p class="muted small">
          They get an email with a link to set their own password. If they already applied to OneAIM, use the same email and
          name, so their team profile is linked to their CRM profile.
        </p>
        <div class="grid-2">
          <Field label="First name(s)" required>
            <input class="input" value={d.firstName} onInput={e => set({ firstName: e.currentTarget.value })} />
          </Field>
          <Field label="Last name" required>
            <input class="input" value={d.lastName} onInput={e => set({ lastName: e.currentTarget.value })} />
          </Field>
        </div>
        <div class="grid-2">
          <Field label="Email" required>
            <input class="input" type="email" value={d.email} onInput={e => set({ email: e.currentTarget.value })} />
          </Field>
        </div>
        <div class="grid-2">
          <Field label="City" required>
            <select class="input" value={d.city} onChange={e => set({ city: e.currentTarget.value, departmentId: undefined })}>
              {cities.map(c => <option>{c}</option>)}
            </select>
          </Field>
          <Field label="Position" help="Optional, replaces the role label. Leads show as “Team Lead | Department”.">
            <input class="input" value={d.position} onInput={e => set({ position: e.currentTarget.value })} />
          </Field>
        </div>
        <RoleFields city={d.city} role={d.role} departmentId={d.departmentId} onChange={set} />
        {known && (
          <div class="demo-banner" role="status">
            <span>This email already belongs to <strong>{known.name}</strong> ({known.context}).</span>
            <button type="button" class="btn btn--secondary btn--sm" disabled={busy || !d.city}
              onClick={() => invite({ ...d, firstName: known.firstName, lastName: known.lastName })}>
              Add {known.name} to the team
            </button>
          </div>
        )}
        {existing && (
          <div class="demo-banner" role="status">
            <span>
              <strong>{existing.name}</strong> already has a profile in {existing.city} without a login. Add the email there
              instead, so there's no second profile.
            </span>
            <button type="button" class="btn btn--secondary btn--sm" onClick={() => onDone(existing.id)}>Open profile</button>
          </div>
        )}
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button class="btn btn--primary" disabled={!valid || busy}>{busy ? "Sending…" : "Send invitation"}</button>
        </div>
      </form>
    </Modal>
  );
}
