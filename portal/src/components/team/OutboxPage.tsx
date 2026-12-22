// Emails: everything sent and received on the sender account, as conversations
// (parts in the folder outbox/).
import { useMemo, useState } from "preact/hooks";
import { plural } from "../../lib/fields";
import { isNotificationSender } from "../../lib/mail";
import { syncMailboxNow, useStore } from "../../lib/store";
import type { Account, MailboxStatus } from "../../lib/types";
import { act, Avatar, SearchInput, useParam } from "../ui/Ui";
import { buildConversations, type Conversation, type Item } from "./outbox/conversations";
import { fmtTime } from "./outbox/mailContent";
import { Thread } from "./outbox/Thread";
import { PageHead, TeamShell } from "./TeamShell";

export default function OutboxPage() {
  const person = useParam("p");
  const conversation = useParam("c");
  return (
    <TeamShell active="outbox">
      {acc => <Emails acc={acc} initialPerson={person} initialKey={conversation} />}
    </TeamShell>
  );
}

type Filter = "all" | "unread" | "applicants" | "others" | "notifications" | "failed";

const FILTERS: Record<Filter, { label: string; test: (c: Conversation) => boolean }> = {
  all: { label: "All", test: () => true },
  unread: { label: "Unread", test: c => c.unread > 0 },
  applicants: { label: "Applicants", test: c => !!c.personId },
  others: { label: "Other senders", test: c => !c.personId },
  notifications: { label: "Notifications", test: () => true },
  failed: { label: "Failed", test: c => c.items.some(i => i.kind === "out" && i.mail.status === "failed") },
};

const isNotification = (c: Conversation) => !c.personId && isNotificationSender(c.email);

/** Automatic notifications only show under their own filter */
const matchesFilter = (c: Conversation, filter: Filter) =>
  isNotification(c) === (filter === "notifications") && FILTERS[filter].test(c);

function matchesSearch(c: Conversation, query: string): boolean {
  if (!query) return true;
  const wanted = query.toLowerCase();
  const textOf = (item: Item) => {
    const { subject, body } = item.kind === "in" ? item.msg : item.mail;
    return `${subject} ${body}`;
  };
  return `${c.name} ${c.email}`.toLowerCase().includes(wanted)
    || c.items.some(item => textOf(item).toLowerCase().includes(wanted));
}

function Emails({ acc, initialKey, initialPerson }: {
  acc: Account; initialKey: string | null; initialPerson: string | null;
}) {
  const s = useStore(x => x);
  const conversations = useMemo(() => buildConversations(s), [s]);
  const [filter, setFilter] = useState<Filter>("all");
  const [city, setCity] = useState("");
  const [query, setQuery] = useState("");
  // ?c=<conversation> or ?p=<person>: their most recent conversation
  const [openKey, setOpenKey] = useState<string | null>(() =>
    initialKey ?? conversations.find(c => c.personId && c.personId === initialPerson)?.key ?? null);

  const inCity = conversations.filter(c => !city || c.cities.has(city));
  const shown = inCity.filter(c => matchesFilter(c, filter) && matchesSearch(c, query));
  const opened = conversations.find(c => c.key === openKey);

  return (
    <div class="stack" style="gap:18px">
      <PageHead overline="Emails" title="Sent & received emails"
        sub={"Everything sent and received on the email account, as conversations. "
          + "Emails from applicants are linked to their applications."}
        actions={<MailboxSync status={s.mailbox} />} />

      <div class="row">
        {(Object.keys(FILTERS) as Filter[]).map(f => (
          <button class={`chip-btn ${filter === f ? "is-active" : ""}`} onClick={() => setFilter(f)}>
            {FILTERS[f].label}
            <span style="opacity:.7;margin-left:6px">{inCity.filter(c => matchesFilter(c, f)).length}</span>
          </button>
        ))}
        <span class="spacer" />
        <select class="input input--sm" style="width:auto" value={city} aria-label="City of application"
          onChange={e => setCity(e.currentTarget.value)}>
          <option value="">All cities</option>
          {s.tagLists.locations.map(name => <option>{name}</option>)}
        </select>
        <div style="position:relative;min-width:220px">
          <SearchInput value={query} onInput={setQuery} placeholder="Search name, email, text…" label="Search emails" />
        </div>
      </div>
      {city && (
        <p class="muted small" style="margin-top:-8px">
          Showing conversations with people who applied in {city}. Senders without an application have no city and are hidden.
        </p>
      )}

      <div class="mailbox">
        <div class="card card--flush mailbox__list">
          {shown.length === 0 && <div class="empty" style="border:none">No conversations.</div>}
          {shown.map(c => <ConversationRow conv={c} active={c.key === openKey} onOpen={() => setOpenKey(c.key)} />)}
        </div>
        <div class="mailbox__thread">
          {opened
            ? <Thread key={opened.key} acc={acc} s={s} conv={opened} />
            : <div class="empty">Pick a conversation.</div>}
        </div>
      </div>
    </div>
  );
}

function ConversationRow({ conv, active, onOpen }: { conv: Conversation; active: boolean; onOpen: () => void }) {
  const { apps, items, unread } = conv;
  const byUs = items[items.length - 1]!.kind === "out";
  return (
    <button class={`conv ${active ? "is-active" : ""} ${unread ? "is-unread" : ""}`} onClick={onOpen}>
      <Avatar name={conv.name} />
      <div style="flex:1;min-width:0">
        <div class="row row--between" style="flex-wrap:nowrap;gap:8px">
          <strong class="conv__name">{conv.name}</strong>
          <span class="muted small" style="white-space:nowrap">{fmtTime(conv.last)}</span>
        </div>
        <div class="conv__subject">{byUs ? "You: " : ""}{conv.lastSubject || "(no subject)"}</div>
        <div class="row" style="gap:4px;margin-top:4px">
          {unread > 0 && <span class="chip chip--blue">{unread} new</span>}
          {apps.slice(0, 2).map(({ app }) => (
            <span class="chip chip--outline">{app.tags.program.replace("AIM ", "")} · {app.tags.location}</span>
          ))}
          {apps.length > 2 && <span class="chip chip--outline">+{apps.length - 2}</span>}
          {!conv.personId && <span class="chip chip--gray">Not an applicant</span>}
        </div>
      </div>
    </button>
  );
}

function timeAgo(iso?: string): string {
  if (!iso) return "never";
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  return minutes < 60 ? `${minutes} min ago` : fmtTime(iso);
}

function syncText({ skipped, error, synced = 0, more }: Awaited<ReturnType<typeof syncMailboxNow>>): string {
  if (skipped) return `Mailbox not connected: ${skipped}`;
  if (error) return `Sync failed: ${error}`;
  return `${plural(synced, "new email")}${more ? ", more coming" : ""}`;
}

/** When the mailbox was last read, or why it can't be read */
function MailboxSync({ status }: { status: MailboxStatus | null }) {
  const error = status?.lastError;
  return (
    <>
      {error
        ? <span class="small" style="color:var(--p-red)" title={error}>Mailbox error: {error.slice(0, 80)}</span>
        : <span class="small muted">Mailbox synced {timeAgo(status?.lastSyncAt)}</span>}
      <button class="btn btn--secondary" onClick={() => act(syncMailboxNow, syncText)}>Sync now</button>
    </>
  );
}
