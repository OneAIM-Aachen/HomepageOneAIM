// New email for Reply / Reply all / Forward: To, Cc, subject and the quoted original.
import { useState } from "preact/hooks";
import { appTitle } from "../../../lib/fields";
import { actorLabel, sendReply } from "../../../lib/store";
import type { Account, State } from "../../../lib/types";
import { act } from "../../ui/Ui";
import type { Conversation, Item } from "./conversations";
import { draftFor, MODE_LABEL, originalOf, recipients, resultText, typedAddresses, type Mode } from "./reply";

export function Composer({ acc, s, conv, item, mode, ours, onClose }: {
  acc: Account; s: State; conv: Conversation; item: Item; mode: Mode;
  /** Our own addresses */
  ours: string[];
  onClose: () => void;
}) {
  const { apps } = conv;
  const isReply = mode !== "forward";
  const original = originalOf(s, item);
  const suggested = recipients(item, mode, ours);
  const [to, setTo] = useState(suggested.to.join(", "));
  const [cc, setCc] = useState(suggested.cc.join(", "));
  const [showCc, setShowCc] = useState(suggested.cc.length > 0);
  const [draft, setDraft] = useState(() => draftFor(original, mode, acc, conv.name));
  // Application the email is about, as submission id
  const [about, setAbout] = useState<string>(() => {
    const linked = item.kind === "in" ? item.msg.submissionId : item.mail.submissionId;
    return linked ?? (apps.length === 1 ? apps[0]!.sub.id : "");
  });
  const [busy, setBusy] = useState(false);
  const complete = typedAddresses(to).length > 0 && draft.subject.trim() && draft.body.trim();

  const send = async () => {
    const [first = "", ...moreTo] = typedAddresses(to);
    const linked = apps.find(a => a.sub.id === about);
    // A forwarded email starts a new thread and isn't part of this person's history
    const thread = isReply
      ? { personId: conv.personId, inReplyTo: original.id,
        references: original.id ? [...original.references, original.id] : original.references }
      : { references: [] };
    setBusy(true);
    const sent = await act(() => sendReply({
      toEmail: first, toName: first.toLowerCase() === conv.email.toLowerCase() ? conv.name : first,
      moreTo, cc: showCc ? typedAddresses(cc) : [], ...draft,
      submissionId: linked?.sub.id, applicationId: linked?.app.id, ...thread,
    }, actorLabel(acc)), result => resultText(result, mode));
    setBusy(false);
    if (sent) onClose();
  };

  return (
    <div class="card stack">
      <strong>{MODE_LABEL[mode]}</strong>
      <label class="field">
        <div class="row row--between">
          <span class="field__label">To</span>
          {!showCc && (
            <button type="button" class="btn btn--ghost btn--sm" style="padding:2px 8px"
              onClick={() => setShowCc(true)}>Cc</button>
          )}
        </div>
        <input class="input" value={to} onInput={e => setTo(e.currentTarget.value)} placeholder="name@example.com, …"
          autoFocus={!isReply} />
      </label>
      {showCc && (
        <label class="field">
          <span class="field__label">Cc</span>
          <input class="input" value={cc} onInput={e => setCc(e.currentTarget.value)} placeholder="name@example.com, …" />
        </label>
      )}
      <label class="field">
        <span class="field__label">Subject</span>
        <input class="input" value={draft.subject}
          onInput={e => setDraft({ ...draft, subject: e.currentTarget.value })} />
      </label>
      <textarea class="input" style="min-height:260px" value={draft.body} aria-label="Message"
        onInput={e => setDraft({ ...draft, body: e.currentTarget.value })} />
      {apps.length > 1 && isReply && (
        <label class="field">
          <span class="field__label">About which application?</span>
          <select class="input input--sm" value={about} onChange={e => setAbout(e.currentTarget.value)}>
            <option value="">Not about a specific application</option>
            {apps.map(({ sub, app }) => <option value={sub.id}>{appTitle(app)}</option>)}
          </select>
        </label>
      )}
      <div class="row" style="gap:8px">
        <button class="btn btn--primary" disabled={busy || !complete} onClick={send}>{busy ? "Sending…" : "Send"}</button>
        <button class="btn btn--ghost" disabled={busy} onClick={onClose}>Discard</button>
      </div>
    </div>
  );
}
