import { useEffect, useState } from "preact/hooks";
import type { Account, Tags } from "../../lib/types";
import {
  addTag, changePassword, loadEmailSettings, removeTag, saveEmailSettings, sendQueuedNow, useStore, type EmailSettings,
  type TagListKey,
} from "../../lib/store";
import { same } from "../../lib/same";
import { TeamShell, PageHead } from "./TeamShell";
import { ProfileLists } from "./ProfileLists";
import { act, actOk, Field, useLeaveGuard } from "../ui/Ui";
import { IconX } from "../ui/Icons";

export default function SettingsPage() {
  return <TeamShell active="settings">{acc => <Settings acc={acc} />}</TeamShell>;
}

interface TagList {
  key: TagListKey;
  /** What it's called on an application */
  tag: keyof Tags;
  label: string;
  help: string;
  placeholder: string;
}
const TAG_LISTS: TagList[] = [
  {
    key: "semesters", tag: "semester", label: "Semesters", help: "WS = winter semester, SS = summer semester.",
    placeholder: "e.g. WS 27/28",
  },
  {
    key: "programs", tag: "program", label: "Programs", help: "Programs applications can be tagged with.",
    placeholder: "e.g. AIM Science",
  },
  {
    key: "locations", tag: "location", label: "Locations", help: "Cities with a OneAIM chapter.",
    placeholder: "e.g. Berlin",
  },
];

/** Id and name of the sections in the jump menu */
const SECTIONS: [string, string][] = [
  ["lists", "Lists"], ["emails", "Emails"], ["tags", "Tags"], ...TAG_LISTS.map((l): [string, string] => [l.key, l.label]),
  ["account", "Your account"],
];
/** Room above a section the jump menu scrolls to */
const JUMP = "scroll-margin-top:16px";

function Settings({ acc }: { acc: Account }) {
  return (
    <div class="stack" style="gap:22px">
      <PageHead overline="Settings" title="Lists, emails & accounts"
        sub="Tag lists, university and study program lists, emails and city accounts." />
      <nav class="row" style="gap:6px;margin-top:-8px" aria-label="Jump to">
        {SECTIONS.map(([id, name]) => (
          <a class="chip-btn" style="text-decoration:none;color:inherit" href={`#${id}`}>{name}</a>
        ))}
      </nav>

      <section class="stack" id="lists" style={JUMP}><ProfileLists /></section>
      <EmailSection />
      <section class="stack" id="tags" style={JUMP}>
        <h2>Tags</h2>
        <div class="grid-3" style="align-items:start">{TAG_LISTS.map(list => <TagCard list={list} />)}</div>
      </section>
      <section class="grid-2" style={`align-items:start;${JUMP}`} id="account">
        <AccountCard acc={acc} />
        <PasswordForm />
      </section>
    </div>
  );
}

// ── Emails ───────────────────────────────────────────────────────────────

function EmailSection() {
  const [saved, setSaved] = useState<EmailSettings | null>(null);
  const [draft, setDraft] = useState<EmailSettings | null>(null);
  useEffect(() => {
    act(loadEmailSettings).then(settings => {
      if (!settings) return;
      setSaved(settings);
      setDraft(settings);
    });
  }, []);

  const dirty = !!draft && !same(draft, saved);
  const save = async () => {
    if (!draft) return false;
    return actOk(async () => {
      await saveEmailSettings(draft);
      setSaved(draft);
    }, "Email settings saved");
  };
  useLeaveGuard(dirty, save, () => setDraft(saved));
  if (!draft) return null;

  const set = (patch: Partial<EmailSettings>) => setDraft({ ...draft, ...patch });
  const sendQueued = () => act(sendQueuedNow, r =>
    (r.skipped ? `Not sent: ${r.skipped}` : `${r.sent ?? 0} sent, ${r.failed ?? 0} failed`));
  return (
    <section class="card stack" id="emails" style={JUMP}>
      <div class="row row--between">
        <div class="stack-s">
          <h2>Emails</h2>
          <p class="muted small">
            Sent through Brevo from one address. Placeholder {"{location}"} in the sender name becomes the city of the
            application.
          </p>
        </div>
        {draft.test_mode
          ? <span class="chip chip--amber">Test mode</span>
          : <span class="chip chip--green">Live: sending to applicants</span>}
      </div>

      <div class="card card--tint stack-s" style="box-shadow:none">
        <label class="check">
          <input type="checkbox" checked={draft.test_mode} onChange={e => set({ test_mode: e.currentTarget.checked })} />
          <span>
            <strong>Test mode</strong>
            {" "}<span class="muted small">
              Every email goes to the test inbox below instead of the applicant. The real recipient is shown in the subject.
            </span>
          </span>
        </label>
        <Field label="Test inbox" help={draft.test_mode && !draft.test_recipient
          ? "Required in test mode: without it, no email is sent at all."
          : undefined}>
          <input class="input" type="email" placeholder="you@example.com" value={draft.test_recipient ?? ""}
            onInput={e => set({ test_recipient: e.currentTarget.value })} />
        </Field>
      </div>

      <div class="grid-2">
        <Field label="Sender address" help="Must be a verified sender in Brevo. Replies arrive in this mailbox (Emails page).">
          <input class="input" type="email" value={draft.sender_email}
            onInput={e => set({ sender_email: e.currentTarget.value })} />
        </Field>
        <Field label="Sender name" help='e.g. "OneAIM {location}" → "OneAIM Aachen"'>
          <input class="input" value={draft.sender_name} onInput={e => set({ sender_name: e.currentTarget.value })} />
        </Field>
        <Field label="Reply-to address" help="Empty = replies go to the sender address.">
          <input class="input" type="email" value={draft.reply_to ?? ""}
            onInput={e => set({ reply_to: e.currentTarget.value })} />
        </Field>
        <Field label="Link base for emails"
          help="Address of the website in email links (booking, feedback, invitations). Later: https://one-aim.org">
          <input class="input" type="url" value={draft.apply_base_url}
            onInput={e => set({ apply_base_url: e.currentTarget.value })} />
        </Field>
        <Field label="Daily limit" help="Brevo free plan: 300/day. Emails above it go out the next day.">
          <input class="input" type="number" min={1} value={draft.daily_limit}
            onInput={e => set({ daily_limit: Math.max(1, Number(e.currentTarget.value) || 1) })} />
        </Field>
      </div>

      <div class="row">
        <button class="btn btn--primary" disabled={!dirty} onClick={save}>{dirty ? "Save email settings" : "Saved"}</button>
        <button class="btn btn--secondary" onClick={sendQueued}>Send queued emails now</button>
      </div>
    </section>
  );
}

// ── Tags ─────────────────────────────────────────────────────────────────

function TagCard({ list }: { list: TagList }) {
  const tags = useStore(x => x.tagLists[list.key]);
  const applications = useStore(x => x.applications);
  const [newTag, setNewTag] = useState("");
  const add = async (e: Event) => {
    e.preventDefault();
    if (await actOk(() => addTag(list.key, newTag), `Added ${newTag}`)) setNewTag("");
  };
  return (
    <div class="card stack-s" id={list.key} style={JUMP}>
      <h3>{list.label}</h3>
      <p class="muted small">{list.help}</p>
      <div class="row" style="gap:6px;margin:6px 0">
        {tags.map(tag => {
          const used = applications.some(a => a.tags[list.tag] === tag);
          return (
            <span class="chip chip--blue" style="padding-right:4px">
              {tag}
              <button class="icon-btn" style="width:20px;height:20px" aria-label={`Remove ${tag}`} disabled={used}
                title={used ? "Used by an application" : "Remove"}
                onClick={() => act(() => removeTag(list.key, tag), `Removed ${tag}`)}><IconX /></button>
            </span>
          );
        })}
      </div>
      <form class="row" style="flex-wrap:nowrap" onSubmit={add}>
        <input class="input input--sm" placeholder={list.placeholder} aria-label={`New ${list.label}`} value={newTag}
          onInput={e => setNewTag(e.currentTarget.value)} />
        <button class="btn btn--secondary btn--sm" disabled={!newTag.trim()}>Add</button>
      </form>
    </div>
  );
}

// ── Your account ─────────────────────────────────────────────────────────

function AccountCard({ acc }: { acc: Account }) {
  return (
    <div class="card stack-s">
      <h2>Your account</h2>
      <p class="muted small">
        Every team member has their own login. All members have the same rights: everyone sees all cities and can invite or
        remove team members.
      </p>
      <table class="table" style="margin-top:8px">
        <tbody>
          <tr>
            <td class="muted small">Name</td>
            <td><strong style="color:var(--color-text-heading)">{acc.name}</strong></td>
          </tr>
          <tr><td class="muted small">Email</td><td class="small">{acc.email}</td></tr>
          <tr><td class="muted small">City</td><td class="small">{acc.city}</td></tr>
        </tbody>
      </table>
      <div class="row">
        {acc.memberId && (
          <a class="btn btn--secondary btn--sm" href={`/team?member=${acc.memberId}`}>Edit my team profile</a>
        )}
        <a class="btn btn--ghost btn--sm" href="/team">Team overview</a>
      </div>
    </div>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const change = async (e: Event) => {
    e.preventDefault();
    await act(() => changePassword(password), "Password changed");
    setPassword("");
    setRepeated("");
  };
  return (
    <form class="card stack" onSubmit={change}>
      <h2>Change password</h2>
      <Field label="New password" help="At least 10 characters.">
        <input class="input" type="password" autoComplete="new-password" value={password}
          onInput={e => setPassword(e.currentTarget.value)} />
      </Field>
      <Field label="Repeat password" error={repeated && password !== repeated ? "Passwords don't match." : undefined}>
        <input class="input" type="password" autoComplete="new-password" value={repeated}
          onInput={e => setRepeated(e.currentTarget.value)} />
      </Field>
      <button class="btn btn--primary" style="align-self:flex-start"
        disabled={password.length < 10 || password !== repeated}>Change password</button>
    </form>
  );
}
