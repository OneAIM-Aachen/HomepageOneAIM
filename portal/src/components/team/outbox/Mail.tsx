// One email as shown in a conversation: received (Incoming) or sent by us (Outgoing).
import { useState } from "preact/hooks";
import { appTitle } from "../../../lib/fields";
import { linkMessage, markUnread } from "../../../lib/store";
import type { InboxMessage, SentEmail, State } from "../../../lib/types";
import { IconFile } from "../../ui/Icons";
import { act } from "../../ui/Ui";
import type { LinkedApp } from "./conversations";
import { fmtTime, kindLabel, sentContent, splitQuote } from "./mailContent";

/** Text with clickable web addresses */
function linkify(text: string) {
  // The pattern is in brackets, so every second part is an address
  return text.split(/(https?:\/\/\S+)/g).map((part, i) => (
    i % 2 ? <a href={part} target="_blank" rel="noopener">{part}</a> : part
  ));
}

export function Incoming({ msg, apps }: { msg: InboxMessage; apps: LinkedApp[] }) {
  const [text, quoted] = splitQuote(msg.body);
  return (
    <div class="mail">
      <div class="mail__head">
        <div class="row row--between" style="flex-wrap:nowrap">
          <span><strong>{msg.fromName ?? msg.fromEmail}</strong> <span class="muted">&lt;{msg.fromEmail}&gt;</span></span>
          <span class="muted small" style="white-space:nowrap">{fmtTime(msg.receivedAt)}</span>
        </div>
        {msg.to && <span class="small"><span class="muted">To:</span> {msg.to}</span>}
        {msg.cc && <span class="small"><span class="muted">Cc:</span> {msg.cc}</span>}
        <span><span class="muted">Subject:</span> <strong>{msg.subject || "(no subject)"}</strong></span>
        <div class="row" style="gap:6px;margin-top:4px">
          <span class="chip chip--purple">Received</span>
          <LinkedApplication msg={msg} apps={apps} />
          {msg.readAt && (
            <button class="btn btn--ghost btn--sm" style="padding:2px 8px"
              onClick={() => act(() => markUnread(msg.id))}>Mark unread</button>
          )}
        </div>
      </div>
      <div class="mail__body">
        {linkify(text || "(empty message)")}
        {quoted && <QuotedText text={quoted} />}
        {msg.attachments.length > 0 && (
          <div class="row" style="gap:6px;margin-top:12px">
            {msg.attachments.map(a => (
              <span class="chip chip--outline" title="Open it in the mailbox">
                <IconFile width={14} />{a.fileName} · {Math.max(1, Math.round(a.size / 1024))} KB
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Which application the email is about, and the list to change it */
function LinkedApplication({ msg, apps }: { msg: InboxMessage; apps: LinkedApp[] }) {
  const linked = apps.find(a => a.sub.id === msg.submissionId);
  const isAnswer = msg.matchedBy === "thread";
  return (
    <>
      {linked && (
        <a class="chip chip--blue" href={`/application?id=${linked.app.id}&s=${linked.sub.id}`}
          title={isAnswer ? "Reply to one of our emails" : "Linked to this application"}>
          {isAnswer ? "Reply about" : "About"}: {appTitle(linked.app)} →
        </a>
      )}
      {apps.length > 0 && (
        <select class="input input--sm" style="width:auto;padding-top:3px;padding-bottom:3px;font-size:12.5px"
          aria-label="Link to application" value={msg.submissionId ?? ""}
          onChange={e => act(() => linkMessage(msg.id, e.currentTarget.value || null), "Email linked")}>
          <option value="">{apps.length > 1 ? "Link to application…" : "Not linked"}</option>
          {apps.map(({ sub, app }) => <option value={sub.id}>{appTitle(app)}</option>)}
        </select>
      )}
    </>
  );
}

function QuotedText({ text }: { text: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div style="margin-top:10px">
      <button class="btn btn--ghost btn--sm" style="padding:2px 8px" onClick={() => setShown(!shown)}>
        {shown ? "Hide" : "Show"} quoted text
      </button>
      {shown && <div class="muted small" style="margin-top:6px;white-space:pre-wrap">{text}</div>}
    </div>
  );
}

const SEND_STATUS: Record<SentEmail["status"], { label: string; chip: string }> = {
  sent: { label: "Sent", chip: "chip--green" },
  failed: { label: "Failed", chip: "chip--red" },
  queued: { label: "Queued", chip: "chip--amber" },
};

export function Outgoing({ s, mail }: { s: State; mail: SentEmail }) {
  const { subject, body } = sentContent(s, mail);
  const app = s.applications.find(a => a.id === mail.applicationId);
  const status = SEND_STATUS[mail.status];
  const cc = mail.cc ?? [];
  return (
    <div class="mail mail--out">
      <div class="mail__head">
        <div class="row row--between" style="flex-wrap:nowrap">
          <span>
            <strong>OneAIM</strong> <span class="muted">→ {[mail.to, ...(mail.moreTo ?? [])].join(", ")}</span>
          </span>
          <span class="muted small" style="white-space:nowrap">{fmtTime(mail.at)}</span>
        </div>
        {cc.length > 0 && <span class="small"><span class="muted">Cc:</span> {cc.join(", ")}</span>}
        <span><span class="muted">Subject:</span> <strong>{subject}</strong></span>
        <div class="row" style="gap:6px;margin-top:4px">
          <span class={`chip ${status.chip}`}>{status.label}</span>
          <span class="chip chip--outline">{kindLabel(mail)} · by {mail.queuedBy}</span>
          {app && (
            <a class="chip chip--blue"
              href={`/application?id=${app.id}${mail.submissionId ? `&s=${mail.submissionId}` : ""}`}>{appTitle(app)} →</a>
          )}
        </div>
        {/* Sent emails can carry a note here as well, e.g. about the test inbox */}
        {mail.error && mail.status === "sent" && <span class="small muted">{mail.error}</span>}
        {mail.error && mail.status !== "sent" && <span class="small" style="color:var(--p-red)">{mail.error}</span>}
      </div>
      <div class="mail__body">{linkify(body)}</div>
    </div>
  );
}
