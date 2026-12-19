// Emails: the sender account's conversations.
// Incoming mail (mailbox_messages, synced via IMAP) and everything we sent
// (email_log), grouped into one conversation per email address. Each email
// links to its application.
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Account, Application, InboxMessage, SentEmail, State, Submission } from "../../lib/types";
import {
  actorLabel, linkMessage, loadEmailSettings, markRead, markUnread, renderTemplate, sendReply, syncMailboxNow, useStore,
} from "../../lib/store";
import { applicantCity, appTitle, isAllCities, TEMPLATE_LABEL } from "../../lib/fields";
import { conversationKey, isNotificationSender } from "../../lib/mail";
import { TeamShell, PageHead } from "./TeamShell";
import { act, Avatar, StatusChip, useParam } from "../ui/Ui";
import { IconFile, IconSearch } from "../ui/Icons";

const dt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const ago = (iso?: string) => {
  if (!iso) return "never";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return min < 1 ? "just now" : min < 60 ? `${min} min ago` : dt.format(new Date(iso));
};

type Item = { kind: "in"; at: string; msg: InboxMessage } | { kind: "out"; at: string; mail: SentEmail };

interface Conversation {
  key: string;
  personId?: string;
  email: string;
  name: string;
  items: Item[];          // oldest first (shown newest first)
  last: string;
  unread: number;
  /** Cities of the person's applications and of the emails' applications */
  cities: Set<string>;
}

function buildConversations(s: State): Conversation[] {
  const map = new Map<string, Conversation>();
  // One conversation per address; a linked profile gives it the person's name
  const get = (personId: string | undefined, email: string, name: string) => {
    const key = conversationKey(email);
    let c = map.get(key);
    if (!c) { c = { key, personId, email, name, items: [], last: "", unread: 0, cities: new Set() }; map.set(key, c); }
    else if (personId && !c.personId) { c.personId = personId; c.name = name; }
    return c;
  };
  // Joint rounds for all cities: the applicant's city, not "All cities"
  const cityOfApp = (id?: string) => { const a = s.applications.find(x => x.id === id); return a && !isAllCities(a) ? a.tags.location : undefined; };
  const cityOfSub = (id?: string) => {
    const sub = s.submissions.find(x => x.id === id), a = sub && s.applications.find(x => x.id === sub.applicationId);
    return a ? applicantCity(a, sub!.answers) || undefined : undefined;
  };

  for (const m of s.inbox) {
    const p = m.personId ? s.people.find(x => x.id === m.personId) : undefined;
    const c = get(m.personId, m.fromEmail ?? p?.email ?? "", p?.name ?? m.fromName ?? m.fromEmail ?? "Unknown sender");
    c.items.push({ kind: "in", at: m.receivedAt, msg: m });
    if (!m.readAt) c.unread++;
    const city = cityOfSub(m.submissionId);
    if (city) c.cities.add(city);
  }
  for (const m of s.outbox) {
    const p = m.personId ? s.people.find(x => x.id === m.personId) : undefined;
    const c = get(m.personId, m.to || p?.email || "", p?.name ?? m.toName);
    c.items.push({ kind: "out", at: m.at, mail: m });
    const city = cityOfApp(m.applicationId);
    if (city) c.cities.add(city);
  }
  for (const c of map.values()) {
    c.items.sort((a, b) => a.at.localeCompare(b.at));
    c.last = c.items[c.items.length - 1]!.at;
    if (c.personId) for (const x of s.submissions) if (x.personId === c.personId) { const city = cityOfSub(x.id); if (city) c.cities.add(city); }
  }
  return [...map.values()].sort((a, b) => b.last.localeCompare(a.last));
}

/** Stored text once sent; before that a preview from the template. */
/** "Re: AW: Fwd: Your interview" → "your interview" */
const plainSubject = (x: string) => x.replace(/^\s*((re|aw|fwd?|wg|antw)\s*(\[\d+\])?\s*:\s*)+/i, "").trim().toLowerCase();

/**
 * Splits one person's emails into exchanges: emails that answer each other (shared
 * Message-IDs in the reply headers) or have the same subject apart from "Re:".
 * Returns the exchange key of every email.
 */
function exchanges(s: State, items: Item[]): Map<Item, string> {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const seen = new Map<string, number>();
  items.forEach((it, i) => {
    const ids = it.kind === "in" ? [it.msg.messageId, ...it.msg.references] : [it.mail.messageId, ...(it.mail.references ?? [])];
    const subj = plainSubject(it.kind === "in" ? it.msg.subject : outContent(s, it.mail).subject);
    for (const k of [...ids.filter(Boolean).map(id => `id:${id}`), ...(subj ? [`subject:${subj}`] : [])]) {
      const j = seen.get(k);
      if (j === undefined) seen.set(k, i); else parent[find(i)] = find(j);
    }
  });
  return new Map(items.map((it, i) => [it, String(find(i))]));
}

function outContent(s: State, m: SentEmail): { subject: string; body: string } {
  if (m.subject || m.type === "reply" || m.type === "event_signup" || m.type === "round_alert" || m.type === "account") return { subject: m.subject, body: m.body };
  const app = s.applications.find(a => a.id === m.applicationId);
  const sub = s.submissions.find(x => x.id === m.submissionId);
  if (!app) return { subject: "(application deleted)", body: "" };
  const t = app.templates[m.type];
  return { subject: renderTemplate(t.subject, app, { name: m.toName }, sub), body: renderTemplate(t.body, app, { name: m.toName }, sub) };
}

const kindLabel = (m: SentEmail) => (
  m.type === "reply" ? "Team email" : m.type === "event_signup" ? "Event sign-up" : m.type === "round_alert" ? "City updates" : m.type === "account" ? "Account email" : TEMPLATE_LABEL[m.type]);

function linkify(text: string) {
  return text.split(/(https?:\/\/\S+)/g).map((part, i) => (i % 2 ? <a href={part} target="_blank" rel="noopener">{part}</a> : part));
}

/** Splits off quoted history ("> …" or "On … wrote:") so threads stay readable. */
function splitQuote(body: string): [string, string] {
  const lines = body.split("\n");
  const i = lines.findIndex((l, k) => /^>/.test(l) || (/^(On|Am) .+(wrote|schrieb):?\s*$/.test(l) && !!lines[k + 1]?.startsWith(">")));
  return i > 0 ? [lines.slice(0, i).join("\n").trimEnd(), lines.slice(i).join("\n")] : [body, ""];
}

export default function OutboxPage() {
  const p = useParam("p");
  const c = useParam("c");
  return <TeamShell active="outbox">{acc => <Emails acc={acc} initialPerson={p} initial={c} />}</TeamShell>;
}

type Filter = "all" | "unread" | "applicants" | "others" | "notifications" | "failed";

function Emails({ acc, initial, initialPerson }: { acc: Account; initial: string | null; initialPerson: string | null }) {
  const s = useStore(x => x);
  const convs = useMemo(() => buildConversations(s), [s]);
  const [filter, setFilter] = useState<Filter>("all");
  const [city, setCity] = useState("");
  const [q, setQ] = useState("");
  // ?p=<person>: their most recent conversation
  const [open, setOpen] = useState<string | null>(() => initial ?? (initialPerson ? convs.find(c => c.personId === initialPerson)?.key ?? null : null));

  const byCity = convs.filter(c => !city || c.cities.has(city));
  // Automatic notifications only show under their own filter
  const auto = (c: Conversation) => !c.personId && isNotificationSender(c.email);
  const matches = (c: Conversation, f: Filter) =>
    f === "notifications" ? auto(c)
    : auto(c) ? false
    : f === "unread" ? c.unread > 0
    : f === "applicants" ? !!c.personId
    : f === "others" ? !c.personId
    : f === "failed" ? c.items.some(i => i.kind === "out" && i.mail.status === "failed")
    : true;

  const shown = byCity.filter(c => {
    if (!matches(c, filter)) return false;
    if (!q) return true;
    const ql = q.toLowerCase();
    return `${c.name} ${c.email}`.toLowerCase().includes(ql) ||
      c.items.some(i => (i.kind === "in" ? `${i.msg.subject} ${i.msg.body}` : `${i.mail.subject} ${i.mail.body}`).toLowerCase().includes(ql));
  });
  const current = convs.find(c => c.key === open) ?? null;

  const labels: Record<Filter, string> = { all: "All", unread: "Unread", applicants: "Applicants", others: "Other senders", notifications: "Notifications", failed: "Failed" };
  const mb = s.mailbox;

  return (
    <div class="stack" style="gap:18px">
      <PageHead overline="Emails" title="Sent & received emails"
        sub="Everything sent and received on the email account, as conversations. Emails from applicants are linked to their applications."
        actions={<>
          <span class={`small ${mb?.lastError ? "" : "muted"}`} style={mb?.lastError ? "color:var(--p-red)" : ""} title={mb?.lastError}>
            {mb?.lastError ? `Mailbox error: ${mb.lastError.slice(0, 80)}` : `Mailbox synced ${ago(mb?.lastSyncAt)}`}
          </span>
          <button class="btn btn--secondary" onClick={() => act(syncMailboxNow, r =>
            r.skipped ? `Mailbox not connected: ${r.skipped}` : r.error ? `Sync failed: ${r.error}` : `${r.synced ?? 0} new email${r.synced === 1 ? "" : "s"}${r.more ? ", more coming" : ""}`)}>
            Sync now
          </button>
        </>} />

      <div class="row">
        {(Object.keys(labels) as Filter[]).map(f => (
          <button class={`chip-btn ${filter === f ? "is-active" : ""}`} onClick={() => setFilter(f)}>
            {labels[f]}<span style="opacity:.7;margin-left:6px">{byCity.filter(c => matches(c, f)).length}</span>
          </button>
        ))}
        <span class="spacer" />
        <select class="input input--sm" style="width:auto" value={city} onChange={e => setCity(e.currentTarget.value)} aria-label="City of application">
          <option value="">All cities</option>
          {s.tagLists.locations.map(l => <option>{l}</option>)}
        </select>
        <div style="position:relative;min-width:220px">
          <IconSearch width={17} style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--color-text-muted)" />
          <input class="input input--sm" style="padding-left:36px" placeholder="Search name, email, text…" value={q} onInput={e => setQ(e.currentTarget.value)} aria-label="Search emails" />
        </div>
      </div>
      {city && <p class="muted small" style="margin-top:-8px">Showing conversations with people who applied in {city}. Senders without an application have no city and are hidden.</p>}

      <div class="mailbox">
        <div class="card card--flush mailbox__list">
          {shown.length === 0 && <div class="empty" style="border:none">No conversations.</div>}
          {shown.map(c => {
            const lastItem = c.items[c.items.length - 1]!;
            const subj = lastItem.kind === "in" ? lastItem.msg.subject : outContent(s, lastItem.mail).subject;
            const apps = appsOf(s, c.personId);
            return (
              <button class={`conv ${c.key === open ? "is-active" : ""} ${c.unread ? "is-unread" : ""}`} onClick={() => setOpen(c.key)}>
                <Avatar name={c.name} />
                <div style="flex:1;min-width:0">
                  <div class="row row--between" style="flex-wrap:nowrap;gap:8px">
                    <strong class="conv__name">{c.name}</strong>
                    <span class="muted small" style="white-space:nowrap">{dt.format(new Date(c.last))}</span>
                  </div>
                  <div class="conv__subject">{lastItem.kind === "out" ? "You: " : ""}{subj || "(no subject)"}</div>
                  <div class="row" style="gap:4px;margin-top:4px">
                    {c.unread > 0 && <span class="chip chip--blue">{c.unread} new</span>}
                    {apps.slice(0, 2).map(a => <span class="chip chip--outline">{a.app.tags.program.replace("AIM ", "")} · {a.app.tags.location}</span>)}
                    {apps.length > 2 && <span class="chip chip--outline">+{apps.length - 2}</span>}
                    {!c.personId && <span class="chip chip--gray">Not an applicant</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div class="mailbox__thread">
          {current
            ? <Thread key={current.key} acc={acc} s={s} conv={current} />
            : <div class="empty">Pick a conversation.</div>}
        </div>
      </div>
    </div>
  );
}

function appsOf(s: State, personId?: string): { sub: Submission; app: Application }[] {
  if (!personId) return [];
  return s.submissions.filter(x => x.personId === personId)
    .map(sub => ({ sub, app: s.applications.find(a => a.id === sub.applicationId)! }))
    .filter(x => x.app)
    .sort((a, b) => b.sub.submittedAt.localeCompare(a.sub.submittedAt));
}

function Thread({ acc, s, conv }: { acc: Account; s: State; conv: Conversation }) {
  const apps = appsOf(s, conv.personId);
  // Shown: the exchange of the newest email (or the one picked below); all other emails only on request
  const groupOf = useMemo(() => exchanges(s, conv.items), [s, conv]);
  const newestFirst = [...conv.items].reverse();
  const [focus, setFocus] = useState(groupOf.get(newestFirst[0]!)!);
  const [showAll, setShowAll] = useState(false);
  const [compose, setCompose] = useState<{ item: Item; mode: Mode } | null>(null);
  const [ours, setOurs] = useState<string[]>([]);
  useEffect(() => { loadEmailSettings().then(x => setOurs([x.sender_email, x.reply_to ?? ""].filter(Boolean).map(e => e.toLowerCase()))).catch(() => {}); }, []);
  const current = newestFirst.filter(i => groupOf.get(i) === focus);
  const others = newestFirst.filter(i => groupOf.get(i) !== focus);
  const firstName = conv.name.split(" ")[0];

  // Marks the incoming emails of the shown exchange as read
  useEffect(() => {
    const unread = current.flatMap(i => (i.kind === "in" && !i.msg.readAt ? [i.msg.id] : []));
    if (unread.length) act(() => markRead(unread));
  }, [conv.key, focus]);

  /** One email with Reply / Reply all / Forward, and the composer below it once opened */
  const withActions = (item: Item) => {
    const open = compose?.item === item;
    const canReplyAll = recipients(item, "replyAll", ours).to.length + recipients(item, "replyAll", ours).cc.length > 1;
    return (
      <div class="stack-s">
        <Mail s={s} item={item} apps={apps} />
        {!open && (
          <div class="row" style="gap:6px">
            <button class="btn btn--secondary btn--sm" onClick={() => setCompose({ item, mode: "reply" })}>Reply</button>
            {canReplyAll && <button class="btn btn--secondary btn--sm" onClick={() => setCompose({ item, mode: "replyAll" })}>Reply all</button>}
            <button class="btn btn--secondary btn--sm" onClick={() => setCompose({ item, mode: "forward" })}>Forward</button>
          </div>
        )}
        {open && <Composer key={`${compose!.mode}`} acc={acc} s={s} conv={conv} apps={apps} item={item} mode={compose!.mode} ours={ours}
          onClose={() => setCompose(null)} />}
      </div>
    );
  };

  return (
    <div class="stack" style="gap:14px">
      <div class="card stack-s">
        <div class="row" style="flex-wrap:nowrap">
          <Avatar name={conv.name} large />
          <div style="flex:1;min-width:0">
            <h2 style="font-size:1.2rem">{conv.name}</h2>
            <span class="muted small">{conv.email}</span>
          </div>
          {conv.personId && <a class="btn btn--ghost btn--sm" href={`/crm?p=${conv.personId}`}>CRM profile →</a>}
        </div>
        {apps.length > 0 ? (
          <div class="stack-s">
            <span class="overline" style="font-size:10.5px">Applications{apps.length > 1 ? ` (${apps.length})` : ""}</span>
            <div class="row" style="gap:6px">
              {apps.map(({ sub, app }) => (
                <a class="app-link" href={`/application?id=${app.id}&s=${sub.id}`}>
                  <span>{appTitle(app)}</span><StatusChip status={sub.status} />
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </div>



      {/* The shown exchange, newest email first */}
      {current.map(withActions)}

      {others.length > 0 && !showAll && (
        <button class="btn btn--secondary" style="align-self:center" onClick={() => setShowAll(true)}>
          Show all emails with {firstName} ({conv.items.length})
        </button>
      )}
      {showAll && others.length > 0 && (
        <div class="stack" style="gap:14px">
          <div class="row row--between">
            <h3>Other emails with {firstName}</h3>
            <button class="btn btn--ghost btn--sm" onClick={() => setShowAll(false)}>Hide</button>
          </div>
          {others.map(withActions)}
        </div>
      )}
    </div>
  );
}

type Mode = "reply" | "replyAll" | "forward";

const Mail = ({ s, item, apps }: { s: State; item: Item; apps: { sub: Submission; app: Application }[] }) =>
  item.kind === "in" ? <Incoming msg={item.msg} apps={apps} /> : <Outgoing s={s} mail={item.mail} />;

/** All addresses in "Anna <a@x.de>, b@y.de" */
const addresses = (text?: string) => [...new Set((text ?? "").match(/[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/g)?.map(x => x.toLowerCase()) ?? [])];
const list = (x: string) => x.split(/[,;\s]+/).map(e => e.trim()).filter(Boolean);

/** Who a reply goes to, as in a mail program (our own addresses left out) */
function recipients(item: Item, mode: Mode, ours: string[]): { to: string[]; cc: string[] } {
  if (mode === "forward") return { to: [], cc: [] };
  const from = item.kind === "in" ? (item.msg.fromEmail ?? "").toLowerCase() : "";
  const allTo = item.kind === "in" ? addresses(item.msg.to) : [item.mail.to.toLowerCase(), ...(item.mail.moreTo ?? []).map(x => x.toLowerCase())];
  const allCc = item.kind === "in" ? addresses(item.msg.cc) : (item.mail.cc ?? []).map(x => x.toLowerCase());
  const notOurs = (e: string) => !!e && !ours.includes(e);
  if (mode === "reply") return { to: item.kind === "in" ? [from] : allTo.slice(0, 1), cc: [] };
  const to = [...new Set([...(item.kind === "in" ? [from] : []), ...allTo])].filter(notOurs);
  return { to, cc: allCc.filter(e => notOurs(e) && !to.includes(e)) };
}

/** New email for Reply / Reply all / Forward: To, Cc, subject and the quoted original */
function Composer({ acc, s, conv, apps, item, mode, ours, onClose }: {
  acc: Account; s: State; conv: Conversation; apps: { sub: Submission; app: Application }[];
  item: Item; mode: Mode; ours: string[]; onClose: () => void;
}) {
  const orig = item.kind === "in"
    ? { from: `${item.msg.fromName ? `${item.msg.fromName} ` : ""}<${item.msg.fromEmail}>`, to: item.msg.to ?? "", subject: item.msg.subject, body: splitQuote(item.msg.body)[0] || item.msg.body, at: item.msg.receivedAt, id: item.msg.messageId, refs: item.msg.references }
    : { from: "OneAIM", to: [item.mail.to, ...(item.mail.moreTo ?? [])].join(", "), ...outContent(s, item.mail), at: item.mail.at, id: item.mail.messageId, refs: item.mail.references ?? [] };
  const r = recipients(item, mode, ours);
  const plain = orig.subject.replace(/^\s*((re|aw|fwd?|wg)\s*:\s*)+/i, "");
  const when = dt.format(new Date(orig.at));
  const sign = `\n\nBest,\n${acc.name.split(" ")[0]}\nOneAIM${acc.city ? ` ${acc.city}` : ""}`;
  const quote = mode === "forward"
    ? `\n\n---------- Forwarded message ----------\nFrom: ${orig.from}\nDate: ${when}\nSubject: ${orig.subject}\nTo: ${orig.to}\n\n${orig.body}`
    : `\n\nOn ${when}, ${orig.from} wrote:\n${orig.body.split("\n").map(l => `> ${l}`).join("\n")}`;

  const [to, setTo] = useState(r.to.join(", "));
  const [cc, setCc] = useState(r.cc.join(", "));
  const [showCc, setShowCc] = useState(r.cc.length > 0);
  const [subject, setSubject] = useState(mode === "forward" ? `Fwd: ${plain}` : `Re: ${plain}`);
  const [body, setBody] = useState(`${mode === "forward" ? "" : `Hi ${conv.name.split(" ")[0]},\n\n`}${sign}${quote}`);
  const linkedSub = item.kind === "in" ? item.msg.submissionId : item.mail.submissionId;
  const [context, setContext] = useState<string>(linkedSub ?? (apps.length === 1 ? apps[0]!.sub.id : ""));
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const [first, ...more] = list(to);
    setBusy(true);
    const ctx = apps.find(a => a.sub.id === context);
    const reply = mode !== "forward";
    const sent = await act(() => sendReply({
      toEmail: first ?? "", toName: first && first.toLowerCase() === conv.email.toLowerCase() ? conv.name : first ?? "",
      moreTo: more, cc: showCc ? list(cc) : [], subject, body,
      personId: reply ? conv.personId : undefined, submissionId: ctx?.sub.id, applicationId: ctx?.app.id,
      inReplyTo: reply ? orig.id : undefined, references: reply ? [...orig.refs, ...(orig.id ? [orig.id] : [])] : [],
    }, actorLabel(acc)), x => (x.skipped ? `Saved, not sent yet: ${x.skipped}` : x.failed ? "Sending failed, see the message below" : mode === "forward" ? "Forwarded" : "Reply sent"));
    setBusy(false);
    if (sent) onClose();
  };

  return (
    <div class="card stack">
      <strong>{mode === "forward" ? "Forward" : mode === "replyAll" ? "Reply all" : "Reply"}</strong>
      <label class="field">
        <div class="row row--between"><span class="field__label">To</span>
          {!showCc && <button type="button" class="btn btn--ghost btn--sm" style="padding:2px 8px" onClick={() => setShowCc(true)}>Cc</button>}</div>
        <input class="input" value={to} onInput={e => setTo(e.currentTarget.value)} placeholder="name@example.com, …" autoFocus={mode === "forward"} />
      </label>
      {showCc && (
        <label class="field"><span class="field__label">Cc</span>
          <input class="input" value={cc} onInput={e => setCc(e.currentTarget.value)} placeholder="name@example.com, …" />
        </label>
      )}
      <label class="field"><span class="field__label">Subject</span>
        <input class="input" value={subject} onInput={e => setSubject(e.currentTarget.value)} />
      </label>
      <textarea class="input" style="min-height:260px" value={body} onInput={e => setBody(e.currentTarget.value)} aria-label="Message" />
      {apps.length > 1 && mode !== "forward" && (
        <label class="field">
          <span class="field__label">About which application?</span>
          <select class="input input--sm" value={context} onChange={e => setContext(e.currentTarget.value)}>
            <option value="">Not about a specific application</option>
            {apps.map(({ sub, app }) => <option value={sub.id}>{appTitle(app)}</option>)}
          </select>
        </label>
      )}
      <div class="row" style="gap:8px">
        <button class="btn btn--primary" disabled={busy || !list(to).length || !subject.trim() || !body.trim()} onClick={send}>
          {busy ? "Sending…" : "Send"}
        </button>
        <button class="btn btn--ghost" disabled={busy} onClick={onClose}>Discard</button>
      </div>
    </div>
  );
}

function Incoming({ msg, apps }: { msg: InboxMessage; apps: { sub: Submission; app: Application }[] }) {
  const [main, quoted] = splitQuote(msg.body);
  const [showQuote, setShowQuote] = useState(false);
  const linked = apps.find(a => a.sub.id === msg.submissionId);
  return (
    <div class="mail">
      <div class="mail__head">
        <div class="row row--between" style="flex-wrap:nowrap">
          <span><strong>{msg.fromName ?? msg.fromEmail}</strong> <span class="muted">&lt;{msg.fromEmail}&gt;</span></span>
          <span class="muted small" style="white-space:nowrap">{dt.format(new Date(msg.receivedAt))}</span>
        </div>
        {msg.to && <span class="small"><span class="muted">To:</span> {msg.to}</span>}
        {msg.cc && <span class="small"><span class="muted">Cc:</span> {msg.cc}</span>}
        <span><span class="muted">Subject:</span> <strong>{msg.subject || "(no subject)"}</strong></span>
        <div class="row" style="gap:6px;margin-top:4px">
          <span class="chip chip--purple">Received</span>
          {linked && (
            <a class="chip chip--blue" href={`/application?id=${linked.app.id}&s=${linked.sub.id}`} title={msg.matchedBy === "thread" ? "Reply to one of our emails" : "Linked to this application"}>
              {msg.matchedBy === "thread" ? "Reply about" : "About"}: {appTitle(linked.app)} →
            </a>
          )}
          {apps.length > 0 && (
            <select class="input input--sm" style="width:auto;padding-top:3px;padding-bottom:3px;font-size:12.5px" aria-label="Link to application"
              value={msg.submissionId ?? ""} onChange={e => act(() => linkMessage(msg.id, e.currentTarget.value || null), "Email linked")}>
              <option value="">{apps.length > 1 ? "Link to application…" : "Not linked"}</option>
              {apps.map(({ sub, app }) => <option value={sub.id}>{appTitle(app)}</option>)}
            </select>
          )}
          {msg.readAt && <button class="btn btn--ghost btn--sm" style="padding:2px 8px" onClick={() => act(() => markUnread(msg.id))}>Mark unread</button>}
        </div>
      </div>
      <div class="mail__body">
        {linkify(main || "(empty message)")}
        {quoted && (
          <div style="margin-top:10px">
            <button class="btn btn--ghost btn--sm" style="padding:2px 8px" onClick={() => setShowQuote(!showQuote)}>{showQuote ? "Hide" : "Show"} quoted text</button>
            {showQuote && <div class="muted small" style="margin-top:6px;white-space:pre-wrap">{quoted}</div>}
          </div>
        )}
        {msg.attachments.length > 0 && (
          <div class="row" style="gap:6px;margin-top:12px">
            {msg.attachments.map(a => <span class="chip chip--outline" title="Open it in the mailbox"><IconFile width={14} />{a.fileName} · {Math.max(1, Math.round(a.size / 1024))} KB</span>)}
          </div>
        )}
      </div>
    </div>
  );
}

function Outgoing({ s, mail }: { s: State; mail: SentEmail }) {
  const c = outContent(s, mail);
  const app = s.applications.find(a => a.id === mail.applicationId);
  return (
    <div class="mail mail--out">
      <div class="mail__head">
        <div class="row row--between" style="flex-wrap:nowrap">
          <span><strong>OneAIM</strong> <span class="muted">→ {[mail.to, ...(mail.moreTo ?? [])].join(", ")}</span></span>
          <span class="muted small" style="white-space:nowrap">{dt.format(new Date(mail.at))}</span>
        </div>
        {(mail.cc?.length ?? 0) > 0 && <span class="small"><span class="muted">Cc:</span> {mail.cc!.join(", ")}</span>}
        <span><span class="muted">Subject:</span> <strong>{c.subject}</strong></span>
        <div class="row" style="gap:6px;margin-top:4px">
          <span class={`chip ${mail.status === "sent" ? "chip--green" : mail.status === "failed" ? "chip--red" : "chip--amber"}`}>
            {mail.status === "sent" ? "Sent" : mail.status === "failed" ? "Failed" : "Queued"}
          </span>
          <span class="chip chip--outline">{kindLabel(mail)} · by {mail.queuedBy}</span>
          {app && <a class="chip chip--blue" href={`/application?id=${app.id}${mail.submissionId ? `&s=${mail.submissionId}` : ""}`}>{appTitle(app)} →</a>}
        </div>
        {mail.error && <span class={`small ${mail.status === "sent" ? "muted" : ""}`} style={mail.status === "sent" ? "" : "color:var(--p-red)"}>{mail.error}</span>}
      </div>
      <div class="mail__body">{linkify(c.body)}</div>
    </div>
  );
}
