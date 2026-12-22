// The opened conversation: the exchange of the newest email first, all other
// emails with this person only on request.
import { useEffect, useMemo, useState } from "preact/hooks";
import { appTitle } from "../../../lib/fields";
import { loadEmailSettings, markRead } from "../../../lib/store";
import type { Account, State } from "../../../lib/types";
import { act, Avatar, StatusChip } from "../../ui/Ui";
import { Composer } from "./Composer";
import { exchangesOf, itemId, type Conversation, type Item } from "./conversations";
import { Incoming, Outgoing } from "./Mail";
import { MODE_LABEL, recipients, type Mode } from "./reply";

/** Our own addresses, so "Reply all" doesn't write to ourselves */
function useOwnAddresses(): string[] {
  const [addresses, setAddresses] = useState<string[]>([]);
  useEffect(() => {
    loadEmailSettings()
      .then(({ sender_email, reply_to }) =>
        setAddresses([sender_email, reply_to ?? ""].filter(Boolean).map(x => x.toLowerCase())))
      .catch(() => {});   // "Reply all" then lists our address too, which can be removed by hand
  }, []);
  return addresses;
}

export function Thread({ acc, s, conv }: { acc: Account; s: State; conv: Conversation }) {
  const ours = useOwnAddresses();
  const exchangeOf = useMemo(() => exchangesOf(s, conv.items), [s, conv]);
  const newestFirst = [...conv.items].reverse();
  // Emails are remembered by id: loading the data again creates new objects.
  // The newest email when the conversation is opened decides which exchange is shown; it stays when new emails come in.
  const [openedWith] = useState(itemId(newestFirst[0]!));
  const shownExchange = exchangeOf.get(newestFirst.find(item => itemId(item) === openedWith) ?? newestFirst[0]!);
  const [showOthers, setShowOthers] = useState(false);
  const [compose, setCompose] = useState<{ id: string; mode: Mode } | null>(null);
  const shown = newestFirst.filter(item => exchangeOf.get(item) === shownExchange);
  const others = newestFirst.filter(item => exchangeOf.get(item) !== shownExchange);
  const firstName = conv.name.split(" ")[0];

  // Marks the incoming emails of the shown exchange as read when the conversation is opened
  useEffect(() => {
    const unread = shown.flatMap(item => (item.kind === "in" && !item.msg.readAt ? [item.msg.id] : []));
    if (unread.length) act(() => markRead(unread));
  }, []);

  /** One email with Reply / Reply all / Forward, and the composer below it once opened */
  const mail = (item: Item) => (
    <div class="stack-s" key={itemId(item)}>
      {item.kind === "in" ? <Incoming msg={item.msg} apps={conv.apps} /> : <Outgoing s={s} mail={item.mail} />}
      {compose?.id === itemId(item)
        ? <Composer acc={acc} s={s} conv={conv} item={item} mode={compose.mode} ours={ours}
            onClose={() => setCompose(null)} />
        : <Actions item={item} ours={ours} onPick={mode => setCompose({ id: itemId(item), mode })} />}
    </div>
  );

  return (
    <div class="stack" style="gap:14px">
      <Header conv={conv} />
      {shown.map(mail)}

      {others.length > 0 && !showOthers && (
        <button class="btn btn--secondary" style="align-self:center" onClick={() => setShowOthers(true)}>
          Show all emails with {firstName} ({conv.items.length})
        </button>
      )}
      {others.length > 0 && showOthers && (
        <div class="stack" style="gap:14px">
          <div class="row row--between">
            <h3>Other emails with {firstName}</h3>
            <button class="btn btn--ghost btn--sm" onClick={() => setShowOthers(false)}>Hide</button>
          </div>
          {others.map(mail)}
        </div>
      )}
    </div>
  );
}

function Actions({ item, ours, onPick }: { item: Item; ours: string[]; onPick: (mode: Mode) => void }) {
  const { to, cc } = recipients(item, "replyAll", ours);
  const modes: Mode[] = to.length + cc.length > 1 ? ["reply", "replyAll", "forward"] : ["reply", "forward"];
  return (
    <div class="row" style="gap:6px">
      {modes.map(mode => (
        <button class="btn btn--secondary btn--sm" onClick={() => onPick(mode)}>{MODE_LABEL[mode]}</button>
      ))}
    </div>
  );
}

function Header({ conv }: { conv: Conversation }) {
  const { apps } = conv;
  return (
    <div class="card stack-s">
      <div class="row" style="flex-wrap:nowrap">
        <Avatar name={conv.name} large />
        <div style="flex:1;min-width:0">
          <h2 style="font-size:1.2rem">{conv.name}</h2>
          <span class="muted small">{conv.email}</span>
        </div>
        {conv.personId && <a class="btn btn--ghost btn--sm" href={`/crm?p=${conv.personId}`}>CRM profile →</a>}
      </div>
      {apps.length > 0 && (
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
      )}
    </div>
  );
}
