// "Bank account": the transactions of a city's account, with receipt and category.
// Real transactions are only shown for now; the mockup can also be edited.
import { useRef, useState } from "preact/hooks";
import { fmtDate, fmtShort } from "../../../lib/fields";
import { useStore } from "../../../lib/store";
import { Field, Modal, Stat, toast } from "../../ui/Ui";
import { BankConnectionBox, ConnectBank } from "./BankConnection";
import { demoOpening } from "./demo";
import {
  areaOf, cityId, EXPENSE_CATEGORIES, INCOME_CATEGORIES, KIND_LABEL, lacksCategory, lacksReceipt, money, sumAmounts,
  type BankView, type Claim, type Tx,
} from "./model";
import { AmountCell, ReceiptView, TitleCell } from "./parts";

export function Bank({ real, city, txs, claims, setTxs, bank }: {
  real: boolean; city: string; txs: Tx[]; claims: Claim[]; setTxs: (change: (old: Tx[]) => Tx[]) => void; bank: BankView;
}) {
  const [connecting, setConnecting] = useState(false);
  const [filter, setFilter] = useState<"all" | "missing">("missing");
  const [openId, setOpenId] = useState<string | null>(null);

  const connection = bank.connections.find(c => c.location_id === cityId(city));
  const list = txs.filter(tx => tx.city === city).sort((a, b) => b.date.localeCompare(a.date));
  const shown = filter === "missing" ? list.filter(tx => lacksReceipt(tx) || lacksCategory(tx)) : list;
  const balance = real ? connection?.balance ?? 0 : demoOpening(city) + sumAmounts(list);
  const opened = txs.find(tx => tx.id === openId);
  const change = (id: string, patch: Partial<Tx>) =>
    setTxs(old => old.map(tx => (tx.id === id ? { ...tx, ...patch } : tx)));

  const syncNote = () => {
    if (!real) return " · synced today, 06:00";
    return connection?.last_sync_at ? ` · synced ${fmtShort(connection.last_sync_at)}` : "";
  };
  return (
    <div class="stack">
      {real
        ? <BankConnectionBox city={city} bank={bank} connection={connection} onConnect={() => setConnecting(true)} />
        : <DemoConnection />}
      {connecting && (
        <ConnectBank city={city} available={real && !!bank.status?.configured} onClose={() => setConnecting(false)} />
      )}
      <div class="stats">
        <Stat value={money(balance)} label="Balance" note={`OneAIM ${city} account${syncNote()}`} />
        <Stat value={list.filter(lacksReceipt).length} label="Payments without receipt" note="card payments, transfers, debits" />
        <Stat value={list.filter(lacksCategory).length} label="Not categorized" note="needed for the tax return" />
      </div>
      <div class="row" style="gap:6px">
        <button class={`chip-btn ${filter === "missing" ? "is-active" : ""}`} onClick={() => setFilter("missing")}>
          Needs attention
        </button>
        <button class={`chip-btn ${filter === "all" ? "is-active" : ""}`} onClick={() => setFilter("all")}>
          All transactions
        </button>
      </div>
      <div class="card card--flush">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>Date</th><th>Counterparty / purpose</th><th>Type</th><th style="text-align:right">Amount</th>
                <th>Receipt</th><th>Category</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(tx => (
                <tr class={real ? "" : "is-clickable"} onClick={() => !real && setOpenId(tx.id)}>
                  <td class="muted">{fmtDate(tx.date)}</td>
                  <TitleCell title={tx.counterparty} sub={tx.purpose} />
                  <td class="small">
                    {KIND_LABEL[tx.kind]}
                    {claims.some(c => c.id === tx.claimId) && <><br /><span class="muted">reimbursement</span></>}
                  </td>
                  <AmountCell amount={tx.amount} />
                  <td><ReceiptState tx={tx} /></td>
                  <td>
                    {tx.category ? <span class="small">{tx.category}</span> : <span class="chip chip--gray">?</span>}
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={6} class="muted">
                    {list.length ? "Everything has a receipt and a category. 🎉" : "No transactions yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p class="muted small">
        Every payment of the city account needs a receipt: card payments, transfers and direct debits. Whoever paid with the
        card gets a reminder until the receipt is uploaded.
        {real && " Adding receipts and categories to real transactions comes in the next step; for now they're shown as they "
          + "come from the bank."}
      </p>
      {opened && (
        <TransactionDialog tx={opened} city={city} onChange={patch => change(opened.id, patch)} onClose={() => setOpenId(null)} />
      )}
    </div>
  );
}

function DemoConnection() {
  return (
    <div class="row">
      <span class="chip chip--green">● Connected to the bank</span>
      <span class="muted small" style="flex:1">
        Transactions come in automatically through the bank's interface (API), several times a day, and are matched with
        claims. Last sync today, 06:00.
      </span>
    </div>
  );
}

function ReceiptState({ tx }: { tx: Tx }) {
  if (tx.receipt) {
    const { name } = tx.receipt;
    return <span class="chip chip--green">✓ {name.length > 18 ? `${name.slice(0, 16)}…` : name}</span>;
  }
  if (!lacksReceipt(tx)) return <span class="muted small">not needed</span>;
  if (tx.requestedFrom) return <span class="chip chip--amber">asked {tx.requestedFrom.split(" ")[0]}</span>;
  return <span class="chip chip--red">missing</span>;
}

// ── Editing a transaction (mockup) ───────────────────────────────────────

const FEE_PROJECT = "AIM Connect Aachen – SS 27";

function TransactionDialog({ tx, city, onChange, onClose }: {
  tx: Tx; city: string; onChange: (patch: Partial<Tx>) => void; onClose: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const isIncome = tx.kind === "income";
  const categories = tx.amount > 0 ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const looksLikeFee = isIncome && !tx.category && /teilnahme/i.test(tx.purpose);

  const attach = (file?: File) => {
    if (!file) return;
    const url = file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
    onChange({ receipt: { name: file.name, url }, requestedFrom: undefined });
    toast("Receipt attached");
  };
  const ask = (who: string) => {
    onChange({ requestedFrom: who });
    setAsking(false);
    toast(`${who} was asked for the receipt (mockup, no email sent)`);
  };
  return (
    <>
      <Modal title={`${tx.counterparty} · ${money(tx.amount)}`} onClose={onClose} wide>
        <div class="grid-2" style="align-items:start">
          <div class="stack-s">
            {tx.receipt || !isIncome ? <ReceiptView receipt={tx.receipt} /> : (
              <div class="receipt">
                <span class="muted small">Incoming payment: no receipt needed (a contract or invoice can be attached)</span>
              </div>
            )}
            <label class="btn btn--secondary btn--sm" style="align-self:flex-start">
              <input type="file" accept="image/*,application/pdf" style="display:none"
                onChange={e => attach(e.currentTarget.files?.[0])} />
              {tx.receipt ? "Replace receipt" : "Upload receipt"}
            </label>
            {lacksReceipt(tx) && (
              <button class="btn btn--ghost btn--sm" style="align-self:flex-start" onClick={() => setAsking(true)}>
                Ask a member for the receipt
              </button>
            )}
          </div>
          <div class="stack-s">
            <dl class="qa">
              <div><dt>Date</dt><dd>{fmtDate(tx.date)} · {KIND_LABEL[tx.kind]}</dd></div>
              <div><dt>Purpose (from the bank)</dt><dd>{tx.purpose}</dd></div>
              {tx.requestedFrom && <div><dt>Receipt requested from</dt><dd>{tx.requestedFrom}</dd></div>}
            </dl>
            <Field label="Category">
              <select class="input" value={tx.category ?? ""}
                onChange={e => onChange({ category: e.currentTarget.value || undefined })}>
                <option value="">Choose…</option>
                {categories.map(c => <option>{c}</option>)}
              </select>
            </Field>
            {tx.category && <p class="muted small">Tax area: <strong>{areaOf(tx.category)}</strong></p>}
            <Field label="Belongs to">
              <input class="input" placeholder={`e.g. ${FEE_PROJECT}`} value={tx.project ?? ""}
                onInput={e => onChange({ project: e.currentTarget.value || undefined })} />
            </Field>
            {looksLikeFee && (
              <div class="card card--tint small">
                Looks like a participation fee: <strong>{tx.counterparty}</strong> is an accepted participant of {FEE_PROJECT}.
                <button class="btn btn--secondary btn--sm" style="margin-top:8px"
                  onClick={() => onChange({ category: "Participation fees", project: FEE_PROJECT })}>Assign</button>
              </div>
            )}
          </div>
        </div>
        <div class="row" style="justify-content:flex-end">
          <button class="btn btn--primary" onClick={onClose}>Done</button>
        </div>
      </Modal>
      {asking && <AskForReceipt city={city} onAsk={ask} onClose={() => setAsking(false)} />}
    </>
  );
}

function AskForReceipt({ city, onAsk, onClose }: { city: string; onAsk: (who: string) => void; onClose: () => void }) {
  const team = useStore(s => s.team.filter(m => m.status === "active"));
  const member = useRef<HTMLSelectElement>(null);
  const fromCity = team.filter(m => m.city === city);
  const others = team.filter(m => m.city !== city).slice(0, 10);
  return (
    <Modal title="Ask for the receipt" onClose={onClose}>
      <p class="small">
        Who paid this? They get an email with a link to upload the receipt, and a reminder after 3 days.
      </p>
      <select class="input" ref={member}>
        {[...fromCity, ...others].map(m => <option>{m.name}</option>)}
      </select>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" onClick={() => onAsk(member.current!.value)}>Send request</button>
      </div>
    </Modal>
  );
}
