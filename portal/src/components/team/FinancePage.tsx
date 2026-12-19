// Finance per city: reimbursement claims, money in & out, bank account,
// year-end export. With demo data off, claims (with receipts) and the bank
// connection are real (Supabase); receipts and categories for bank
// transactions are still to come. With demo data on, everything is a
// clickable mockup with made-up data that lives only in this browser tab.
import { useEffect, useMemo, useState } from "preact/hooks";
import { DateInput } from "../ui/DateInput";
import type { Account, TeamMember } from "../../lib/types";
import { useStore } from "../../lib/store";
import { appInCity, appTitle, fmtDate, fmtShort } from "../../lib/fields";
import { isDemo } from "../../lib/demo";
import {
  bankStatus, connectBank, deleteIban, disconnectBank, formatIban, ibanValid, isFinance, listBanks, loadBankData, loadMyIbans, normalizeIban,
  saveIban, type BankConnection, type BankStatus, type SavedIban,
} from "../../lib/bank";
import { answerClaim, decideClaims, deleteClaim, loadClaims, markClaimsPaid, receiptUrl, submitClaim, type ClaimRow } from "../../lib/claims";
import { TeamShell, PageHead } from "./TeamShell";
import { act, confirmDialog, Field, Modal, toast, useParam } from "../ui/Ui";
import { IconCheck, IconDownload, IconFile, IconPlus } from "../ui/Icons";

// ── Mock data model ──────────────────────────────────────────────────────

type ClaimStatus = "submitted" | "question" | "approved" | "paid" | "rejected";
interface Claim {
  id: string; who: string; city: string; amount: number; date: string; what: string; project: string;
  category: string; receipt: Receipt; status: ClaimStatus; note?: string; iban: string; submittedAt: string; paidAt?: string;
  /** Real claims: team_members.id of the claimant, answer to a question, who decided */
  memberId?: string; holder?: string; answer?: string; decidedBy?: string;
}
/** url: local preview (mockup / before upload); path: stored receipt; file: chosen file before upload */
interface Receipt { name: string; url?: string; path?: string; file?: File }

/** What can be done with claims: saved in Supabase (real) or only in this page (mockup) */
interface ClaimOps {
  real: boolean;
  isMine: (c: Claim) => boolean;
  submit: (c: Claim) => Promise<boolean>;
  remove: (c: Claim) => Promise<boolean>;
  answer: (c: Claim, text: string) => Promise<boolean>;
  decide: (c: Claim, d: "approve" | "question" | "reject", note?: string) => Promise<boolean>;
  markPaid: (cs: Claim[]) => Promise<boolean>;
}
type TxKind = "card" | "transfer" | "debit" | "income" | "booking";
interface Tx {
  id: string; city: string; date: string; counterparty: string; purpose: string; amount: number; kind: TxKind;
  receipt?: Receipt; category?: string; project?: string; claimId?: string; requestedFrom?: string;
}

/** Categories and the tax area they are suggested for (to be confirmed with a tax advisor) */
const CATEGORIES: Record<string, { area: Area; income?: boolean }> = {
  "Participation fees": { area: "Zweckbetrieb", income: true },
  "Donations": { area: "Ideeller Bereich", income: true },
  "Membership fees": { area: "Ideeller Bereich", income: true },
  "Sponsoring": { area: "Wirtschaftlicher Geschäftsbetrieb", income: true },
  "Interest": { area: "Vermögensverwaltung", income: true },
  "Food & drinks": { area: "Zweckbetrieb" },
  "Room rent": { area: "Zweckbetrieb" },
  "Travel": { area: "Zweckbetrieb" },
  "Printing & marketing": { area: "Ideeller Bereich" },
  "Software & tools": { area: "Ideeller Bereich" },
  "Bank fees": { area: "Ideeller Bereich" },
  "Administration & legal fees": { area: "Ideeller Bereich" },   // register of associations, notary, court fees
  "Insurance": { area: "Ideeller Bereich" },
  "Merchandise": { area: "Wirtschaftlicher Geschäftsbetrieb" },
};
type Area = "Ideeller Bereich" | "Vermögensverwaltung" | "Zweckbetrieb" | "Wirtschaftlicher Geschäftsbetrieb";
const AREAS: [Area, string][] = [
  ["Ideeller Bereich", "Non-profit core: donations, membership fees, general costs"],
  ["Vermögensverwaltung", "Asset management: interest"],
  ["Zweckbetrieb", "Purpose-related operations: programs and their fees"],
  ["Wirtschaftlicher Geschäftsbetrieb", "Commercial activities: e.g. some sponsoring, merchandise"],
];
const EXPENSE_CATS = Object.keys(CATEGORIES).filter(c => !CATEGORIES[c]!.income);
const CLAIM_LABEL: Record<ClaimStatus, [string, string]> = {
  submitted: ["Submitted", "chip--blue"], question: ["Question", "chip--amber"], approved: ["Approved", "chip--purple"],
  paid: ["Paid", "chip--green"], rejected: ["Rejected", "chip--red"],
};
const KIND_LABEL: Record<TxKind, string> = { card: "Card payment", transfer: "Transfer", debit: "Direct debit", income: "Incoming", booking: "Booking" };
/** City name → location id in the database */
const cityId = (city: string) => city.toLowerCase();

/** Real bank data (demo data off): provider status, connection per city, who may see it */
interface BankView { status: BankStatus | null; connections: BankConnection[]; finance: Record<string, boolean>; reload: () => void }
/** Each city has its own, independent bank account (balance before the mock transactions; 0 without demo data) */
const MOCK_OPENING: Record<string, number> = { Aachen: 2480.55, Munich: 1320.1, Frankfurt: 640 };
const openingBalance = (city: string) => (isDemo() ? MOCK_OPENING[city] ?? 0 : 0);

/** Who may approve claims of a city: the head of Finance & Legal and the presidents of that city */
function approversOf(team: TeamMember[], departments: { id: string; name: string }[], city: string) {
  const finance = new Set(departments.filter(d => /finance/i.test(d.name)).map(d => d.id));
  return team.filter(m => m.status === "active" && m.city === city
    && (m.role === "president" || m.role === "co_president" || (m.role === "lead" && m.departmentId && finance.has(m.departmentId))));
}

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const money = (n: number) => eur.format(n);
const maskIban = (iban: string) => `${iban.slice(0, 4)} •••• •••• ${iban.replace(/\s/g, "").slice(-4)}`;
let seq = 100;
const nextId = (p: string) => `${p}${++seq}`;

/** Made-up claims and transactions; empty when demo data is switched off (not connected to the database yet) */
function initialData(me: string): { claims: Claim[]; txs: Tx[] } {
  if (!isDemo()) return { claims: [], txs: [] };
  const claims: Claim[] = [
    { id: "c1", who: me, city: "Aachen", amount: 48.6, date: "2026-11-06", what: "Pizza for the interview day", project: "AIM Connect Aachen – SS 27", category: "Food & drinks", receipt: { name: "pizza-hut-receipt.jpg" }, status: "paid", iban: "DE89370400440532013000", submittedAt: "2026-11-06", paidAt: "2026-11-09" },
    { id: "c2", who: me, city: "Aachen", amount: 23.9, date: "2026-11-11", what: "Name badges and markers", project: "General", category: "Printing & marketing", receipt: { name: "staples-2026-11-11.pdf" }, status: "submitted", iban: "DE89370400440532013000", submittedAt: "2026-11-11" },
    { id: "c3", who: "Eric Hölpes", city: "Aachen", amount: 112.4, date: "2026-11-08", what: "Train tickets Aachen–Cologne, company visit (2 people)", project: "AIM Connect Aachen – SS 27", category: "Travel", receipt: { name: "db-ticket.pdf" }, status: "submitted", iban: "DE12500105170648489890", submittedAt: "2026-11-10" },
    { id: "c4", who: "Maren Raab", city: "Munich", amount: 35.0, date: "2026-11-02", what: "Coffee and snacks, info evening", project: "General", category: "Food & drinks", receipt: { name: "IMG_2231.jpg" }, status: "question", note: "The receipt shows 53,00 € – which is right?", iban: "DE02120300000000202051", submittedAt: "2026-11-03" },
    { id: "c5", who: "Nick Breit", city: "Munich", amount: 19.99, date: "2026-10-28", what: "Canva Pro, 1 month", project: "General", category: "Software & tools", receipt: { name: "canva-invoice-oct.pdf" }, status: "approved", iban: "DE02100500000054540402", submittedAt: "2026-10-29" },
    { id: "c6", who: "Paul Rössler", city: "Frankfurt", amount: 64.2, date: "2026-11-05", what: "Drinks for the kick-off", project: "AIM Connect Frankfurt – SS 28", category: "Food & drinks", receipt: { name: "rewe-bon.jpg" }, status: "approved", iban: "DE02300209000106531065", submittedAt: "2026-11-06" },
  ];
  const txs: Tx[] = [
    { id: "t1", city: "Aachen", date: "2026-11-12", counterparty: "Raumbuchung RWTH", purpose: "Rechnung 2026-4471 Seminarraum", amount: -150, kind: "transfer", receipt: { name: "rwth-rechnung-4471.pdf" }, category: "Room rent", project: "AIM Connect Aachen – SS 27" },
    { id: "t2", city: "Aachen", date: "2026-11-10", counterparty: "AMAZON EU S.A R.L.", purpose: "Kartenzahlung Visa Debit", amount: -37.98, kind: "card", requestedFrom: "Eric Hölpes" },
    { id: "t3", city: "Aachen", date: "2026-11-09", counterparty: me, purpose: "Auslagenerstattung Pizza Interviewtag", amount: -48.6, kind: "transfer", claimId: "c1", receipt: { name: "pizza-hut-receipt.jpg" }, category: "Food & drinks", project: "AIM Connect Aachen – SS 27" },
    { id: "t4", city: "Aachen", date: "2026-11-07", counterparty: "Mia Schulz", purpose: "Teilnahmegebuehr AIM Connect SS27", amount: 50, kind: "income", category: "Participation fees", project: "AIM Connect Aachen – SS 27" },
    { id: "t5", city: "Aachen", date: "2026-11-07", counterparty: "Jonas Weber", purpose: "Teilnahmebeitrag Connect", amount: 50, kind: "income" },
    { id: "t6", city: "Aachen", date: "2026-11-03", counterparty: "Medtech GmbH", purpose: "Sponsoring AIM Connect WS26/27 lt. Vertrag", amount: 1500, kind: "income", receipt: { name: "sponsoring-vertrag-medtech.pdf" }, category: "Sponsoring" },
    { id: "t7", city: "Aachen", date: "2026-11-01", counterparty: "Sparkasse Aachen", purpose: "Kontofuehrung 10/2026", amount: -6.9, kind: "debit", receipt: { name: "kontoauszug-10-2026.pdf" }, category: "Bank fees" },
    { id: "t8", city: "Aachen", date: "2026-10-30", counterparty: "CANVA* 104588", purpose: "Kartenzahlung", amount: -11.99, kind: "card" },
    { id: "t9", city: "Munich", date: "2026-11-08", counterparty: "Edeka München", purpose: "Kartenzahlung", amount: -82.15, kind: "card", requestedFrom: "Maren Raab" },
    { id: "t10", city: "Munich", date: "2026-11-04", counterparty: "TUM Raumvergabe", purpose: "Miete Hörsaal Infoabend", amount: -90, kind: "transfer", receipt: { name: "tum-raum.pdf" }, category: "Room rent" },
    { id: "t11", city: "Munich", date: "2026-11-01", counterparty: "Spende Familie Huber", purpose: "Spende OneAIM", amount: 200, kind: "income", category: "Donations" },
    { id: "t12", city: "Frankfurt", date: "2026-11-06", counterparty: "Flyeralarm", purpose: "Rechnung 99812 Flyer", amount: -54.3, kind: "transfer", receipt: { name: "flyeralarm-99812.pdf" }, category: "Printing & marketing", project: "AIM Connect Frankfurt – SS 28" },
  ];
  return { claims, txs };
}

// ── Page ─────────────────────────────────────────────────────────────────

type Tab = "mine" | "overview" | "inbox" | "bank" | "year";

export default function FinancePage() {
  return <TeamShell active="finance">{acc => <Finance acc={acc} />}</TeamShell>;
}

function Finance({ acc }: { acc: Account }) {
  const me = acc.name;
  const [data, setData] = useState(() => initialData(me));
  const tabParam = useParam("tab") as Tab | null, cityParam = useParam("city");
  const [tab, setTab] = useState<Tab>(tabParam ?? "mine");
  const CITIES = useStore(x => x.tagLists.locations);
  const [city, setCity] = useState(CITIES.find(c => cityId(c) === cityParam) ?? (CITIES.includes(acc.city) ? acc.city : CITIES[0] ?? ""));
  const [bank, setBank] = useState<Omit<BankView, "reload">>({ status: null, connections: [], finance: {} });
  const loadBank = () => {
    if (isDemo()) return;
    Promise.all([bankStatus(), loadBankData(), Promise.all(CITIES.map(c => isFinance(cityId(c))))]).then(([status, d, fin]) => {
      setBank({ status, connections: d.connections, finance: Object.fromEntries(CITIES.map((c, i) => [c, fin[i]!])) });
      const name = (id: string) => CITIES.find(c => cityId(c) === id) ?? id;
      setData(x => ({ ...x, txs: d.transactions.map(t => ({
        id: t.id, city: name(t.location_id), date: t.booking_date, counterparty: t.counterparty || "–", purpose: t.purpose,
        amount: t.amount, kind: (t.amount > 0 ? "income" : "booking") as TxKind,
      })) }));
    }).catch(e => toast(e instanceof Error ? e.message : String(e)));
  };
  useEffect(loadBank, []);
  const bankView: BankView = { ...bank, reload: loadBank };
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const setClaims = (f: (c: Claim[]) => Claim[]) => setData(d => ({ ...d, claims: f(d.claims) }));
  const setTxs = (f: (t: Tx[]) => Tx[]) => setData(d => ({ ...d, txs: f(d.txs) }));

  // Claims: real ones from Supabase when demo data is off
  const real = !isDemo();
  const team = useStore(s => s.team);
  const cityName = (id: string) => CITIES.find(c => cityId(c) === id) ?? id;
  const toClaim = (r: ClaimRow): Claim => ({
    id: r.id, memberId: r.member_id, who: team.find(m => m.id === r.member_id)?.name ?? "Former member", city: cityName(r.location_id),
    amount: r.amount, date: r.paid_on, what: r.what, project: r.project, category: r.category,
    receipt: { name: r.receipt_name, path: r.receipt_path }, status: r.status, note: r.note ?? undefined, answer: r.answer ?? undefined,
    decidedBy: r.decided_by ?? undefined, iban: r.iban, holder: r.holder, submittedAt: r.created_at.slice(0, 10), paidAt: r.paid_at?.slice(0, 10),
  });
  const reloadClaims = () => real ? loadClaims().then(rows => setData(x => ({ ...x, claims: rows.map(toClaim) }))).catch(e => toast(e instanceof Error ? e.message : String(e))) : Promise.resolve();
  useEffect(() => { reloadClaims(); }, [team.length]);
  const ok = (x: unknown) => x !== undefined;
  const ops: ClaimOps = real ? {
    real,
    isMine: c => !!acc.memberId && c.memberId === acc.memberId,
    submit: async c => {
      if (!acc.memberId || !c.receipt.file) { toast("Claims need a personal team account and a receipt."); return false; }
      const r = await act(() => submitClaim({
        memberId: acc.memberId!, locationId: cityId(c.city), amount: c.amount, paidOn: c.date, what: c.what, project: c.project,
        category: c.category, iban: c.iban, holder: c.holder ?? me, file: c.receipt.file!,
      }), "Claim submitted. The approvers of the city see it now.");
      await reloadClaims();
      return ok(r);
    },
    remove: async c => { const r = await act(() => deleteClaim(c.id), "Claim deleted"); await reloadClaims(); return ok(r); },
    answer: async (c, text) => { const r = await act(() => answerClaim(c.id, text), "Answer saved, the claim is back with the approvers"); await reloadClaims(); return ok(r); },
    decide: async (c, d, note) => {
      const r = await act(() => decideClaims([c.id], d, note), d === "approve" ? "Approved" : d === "question" ? "Question saved: the member sees it in their claims" : "Rejected");
      await reloadClaims(); return ok(r);
    },
    markPaid: async cs => { const r = await act(() => markClaimsPaid(cs.map(c => c.id)), n => `${n} claim${n === 1 ? "" : "s"} marked as paid`); await reloadClaims(); return ok(r); },
  } : {
    real,
    isMine: c => c.who === me,
    submit: async c => { setClaims(l => [c, ...l]); toast("Claim submitted (mockup, not saved)."); return true; },
    remove: async c => { setClaims(l => l.filter(x => x.id !== c.id)); toast("Claim deleted"); return true; },
    answer: async (c, text) => { setClaims(l => l.map(x => x.id === c.id ? { ...x, status: "submitted", answer: text } : x)); toast("Answer saved"); return true; },
    decide: async (c, d, note) => {
      setClaims(l => l.map(x => x.id === c.id ? { ...x, status: d === "approve" ? "approved" : d === "question" ? "question" : "rejected", note: d === "approve" ? undefined : note, decidedBy: me } : x));
      toast(d === "approve" ? "Approved" : d === "question" ? "Question saved" : "Rejected"); return true;
    },
    markPaid: async cs => {
      const today = new Date().toISOString().slice(0, 10), ids = new Set(cs.map(c => c.id));
      setClaims(l => l.map(c => (ids.has(c.id) ? { ...c, status: "paid", paidAt: today } : c)));
      setTxs(l => [...cs.map(c => ({
        id: nextId("t"), city: c.city, date: today, counterparty: c.who, purpose: `Auslagenerstattung ${c.what}`, amount: -c.amount,
        kind: "transfer" as const, claimId: c.id, receipt: c.receipt, category: c.category, project: c.project,
      })), ...l]);
      toast("Marked as paid. The cash book entries were created with the receipts attached."); return true;
    },
  };

  // Years to choose: from the first year with data of this city up to this year
  const thisYear = new Date().getFullYear();
  const firstYear = Math.min(thisYear, ...[...data.txs.filter(t => t.city === city).map(t => t.date), ...data.claims.filter(c => c.city === city).map(c => c.date)]
    .map(d => Number(d.slice(0, 4))).filter(Boolean));
  const years = Array.from({ length: thisYear - firstYear + 1 }, (_, i) => String(thisYear - i));

  const toCheck = data.claims.filter(c => c.city === city && c.status === "submitted").length;
  const missing = data.txs.filter(t => t.city === city && !t.receipt && t.kind !== "income").length;
  // Everything except "My claims" is for the presidents and the Finance & Legal lead of the city
  const financeView = !real || !!bank.finance[city];
  const tabs: [Tab, string, number?][] = [
    ["mine", "My claims", data.claims.filter(c => c.city === city && ops.isMine(c) && c.status !== "paid" && c.status !== "rejected").length || undefined],
    ...(financeView ? [
      ["overview", "Money in & out"], ["inbox", "Claims to approve", toCheck || undefined], ["bank", "Bank account", missing || undefined], ["year", "Year-end & tax"],
    ] as [Tab, string, number?][] : []),
  ];
  const shownTab: Tab = tabs.some(([k]) => k === tab) ? tab : "mine";

  return (
    <div class="stack" style="gap:18px">
      <PageHead overline="Finance" title="Manage your city’s finances"
        sub="Get money back for things you paid, keep a receipt for every payment of the city account, and have everything ready for the tax return." />
      <div class="demo-banner" role="status">
        {isDemo()
          ? <><strong>Mockup with made-up data.</strong> Click through freely: nothing is saved, no emails are sent and no money is moved. Reloading the page resets it.</>
          : <><strong>Real data.</strong> Claims and their receipts are saved, and the bank account is real once connected. Receipts and categories for bank transactions come next. Switch on “Demo data” in the sidebar to see the full mockup.</>}
      </div>
      <div class="city-switch-row">
        <div class="city-switch" role="group" aria-label="City">
          {CITIES.map(c => (
            <button class={city === c ? "is-active" : ""} aria-pressed={city === c} onClick={() => setCity(c)}>
              OneAIM {c}
              {data.claims.some(x => x.city === c && x.status === "submitted") && <span class="city-switch__dot" title="Claims to approve" />}
            </button>
          ))}
        </div>
        <span class="muted small" style="flex:1">Each city has its own bank account and its own books. Everything below is for {city} only.</span>
        {(shownTab === "overview" || shownTab === "year") && (
          <label class="row small" style="gap:6px">
            <span class="muted">Year</span>
            <select class="input input--sm" style="width:auto" value={year} onChange={e => setYear(e.currentTarget.value)} aria-label="Calendar year">
              {years.map(y => <option>{y}</option>)}
            </select>
          </label>
        )}
      </div>
      <nav class="tabs" role="tablist">
        {tabs.map(([k, label, n]) => (
          <button role="tab" aria-selected={shownTab === k} class={`tab ${shownTab === k ? "is-active" : ""}`} onClick={() => setTab(k)}>
            {label}{n !== undefined && <span class="count">{n}</span>}
          </button>
        ))}
      </nav>
      {shownTab === "mine" && <MyClaims me={me} memberId={acc.memberId} city={city} claims={data.claims.filter(c => ops.isMine(c) && c.city === city)} ops={ops} />}
      {shownTab === "overview" && <>
        <Overview city={city} year={year} txs={data.txs} balanceNow={isDemo() ? undefined : bank.connections.find(c => c.location_id === cityId(city))?.balance ?? 0} />
        <Book city={city} year={year} txs={data.txs.filter(t => t.city === city && t.date.startsWith(year))} />
      </>}
      {shownTab === "inbox" && <Inbox memberId={acc.memberId} city={city} claims={data.claims.filter(c => c.city === city)} ops={ops}
        canApprove={real ? !!bank.finance[city] : undefined} cityIban={bank.connections.find(c => c.location_id === cityId(city))?.accounts[0]?.iban ?? undefined} />}
      {shownTab === "bank" && <Bank city={city} txs={data.txs} claims={data.claims} setTxs={setTxs} bank={bankView} />}
      {shownTab === "year" && <YearEnd city={city} year={year} txs={data.txs.filter(t => t.city === city && t.date.startsWith(year))} claims={data.claims.filter(c => c.city === city && c.date.startsWith(year))} onGo={setTab} />}
    </div>
  );
}

function ReceiptView({ r }: { r?: Receipt }) {
  const [signed, setSigned] = useState<string | null>(null);
  useEffect(() => { setSigned(null); if (r?.path) receiptUrl(r.path).then(setSigned).catch(() => undefined); }, [r?.path]);
  if (!r) return <div class="receipt receipt--missing">No receipt yet</div>;
  const isImage = /\.(png|jpe?g|webp|heic|heif)$/i.test(r.name);
  const url = r.url ?? signed;
  if (url && isImage) return <a href={url} target="_blank" rel="noopener" title="Open full size"><img class="receipt" src={url} alt={r.name} /></a>;
  return (
    <div class="receipt"><IconFile width={28} /><strong>{r.name}</strong>
      {r.path ? (url ? <a class="btn btn--secondary btn--sm" href={url} target="_blank" rel="noopener">Open receipt</a> : <span class="muted small">Loading…</span>)
        : <span class="muted small">Preview of the receipt</span>}
    </div>
  );
}

// ── My claims (every team member) ────────────────────────────────────────

function MyClaims({ me, memberId, city, claims, ops }: { me: string; memberId?: string; city: string; claims: Claim[]; ops: ClaimOps }) {
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const opened = claims.find(c => c.id === open);
  const outstanding = claims.filter(c => c.status !== "paid" && c.status !== "rejected").reduce((s, c) => s + c.amount, 0);
  return (
    <div class="stack">
      <div class="row">
        <p class="muted small" style="flex:1;margin:0">Paid something for OneAIM {city} yourself? Upload the receipt and get the money back from the {city} account, usually within a week. <strong>{money(outstanding)}</strong> waiting for you right now.</p>
        <button class="btn btn--primary" disabled={ops.real && !memberId} title={ops.real && !memberId ? "Claims need a personal team account" : ""} onClick={() => setCreating(true)}><IconPlus width={18} />Get money back</button>
      </div>
      <div class="card card--flush">
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>What</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {claims.map(c => (
                <tr class="is-clickable" onClick={() => setOpen(c.id)}>
                  <td><strong style="color:var(--color-text-heading)">{c.what}</strong><br /><span class="muted small">{c.project} · {c.category}</span></td>
                  <td class="muted">{fmtDate(c.date)}</td>
                  <td><strong>{money(c.amount)}</strong></td>
                  <td><span class={`chip ${CLAIM_LABEL[c.status][1]}`}>{CLAIM_LABEL[c.status][0]}</span>{c.paidAt && <span class="muted small"> {fmtDate(c.paidAt)}</span>}</td>
                </tr>
              ))}
              {!claims.length && <tr><td colSpan={4} class="muted">No claims yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <p class="muted small">The status of your claims shows here: approved, a question from the approvers, or paid. No emails are sent.</p>
      {creating && <NewClaim me={me} memberId={memberId} city={city} onClose={() => setCreating(false)}
        onSubmit={async c => { if (await ops.submit(c)) setCreating(false); }} />}
      {opened && (
        <Modal title={opened.what} onClose={() => setOpen(null)} wide>
          <div class="grid-2" style="align-items:start">
            <ReceiptView r={opened.receipt} />
            <dl class="qa">
              <div><dt>Status</dt><dd><span class={`chip ${CLAIM_LABEL[opened.status][1]}`}>{CLAIM_LABEL[opened.status][0]}</span></dd></div>
              {opened.note && <div><dt>{opened.status === "rejected" ? "Reason" : "Question"}{opened.decidedBy ? ` from ${opened.decidedBy}` : ""}</dt><dd>{opened.note}</dd></div>}
              {opened.answer && <div><dt>Your answer</dt><dd>{opened.answer}</dd></div>}
              <div><dt>Amount</dt><dd>{money(opened.amount)}</dd></div>
              <div><dt>Paid on</dt><dd>{fmtDate(opened.date)}</dd></div>
              <div><dt>For</dt><dd>{opened.project} · {opened.category}</dd></div>
              <div><dt>To account</dt><dd>{maskIban(opened.iban)}</dd></div>
            </dl>
          </div>
          {opened.status === "question" && (
            <textarea class="input" style="min-height:60px" placeholder="Your answer to the question" value={answer} onInput={e => setAnswer(e.currentTarget.value)} />
          )}
          <div class="row">
            {opened.status === "submitted" || opened.status === "question" ? (
              <button class="btn btn--ghost btn--sm" onClick={async () => {
                if (!(await confirmDialog({ title: "Delete claim?", danger: true, confirmLabel: "Delete claim",
                  message: `Delete “${opened.what}” (${money(opened.amount)})? It hasn't been approved yet, so nothing else changes.` }))) return;
                if (await ops.remove(opened)) setOpen(null);
              }}>Delete claim</button>
            ) : (
              <span class="muted small" style="flex:1">
                {opened.status === "approved" ? "Approved claims can't be deleted any more. Ask the approver to reject it if it's wrong."
                  : opened.status === "paid" ? "Paid claims stay in the books (needed for the tax return)."
                  : "Rejected claims are kept for the records."}
              </span>
            )}
            <span class="spacer" />
            {opened.status === "question" && (
              <button class="btn btn--primary" disabled={!answer.trim()} onClick={async () => { if (await ops.answer(opened, answer.trim())) { setAnswer(""); setOpen(null); } }}>Answer & resubmit</button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Saved accounts in the mockup (demo data on): kept for this visit only */
let demoIbans: SavedIban[] | null = null;

function NewClaim({ me, memberId, city, onClose, onSubmit }: { me: string; memberId?: string; city: string; onClose: () => void; onSubmit: (c: Claim) => Promise<void> | void }) {
  const apps = useStore(s => s.applications.filter(a => appInCity(a, city)).slice(0, 6));
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [what, setWhat] = useState("");
  const [project, setProject] = useState("General");
  const [category, setCategory] = useState(EXPENSE_CATS[0]!);
  // Pay it to: one of the saved accounts, or a new one (saved for next time if wanted)
  const demo = isDemo();
  const [saved, setSaved] = useState<SavedIban[] | null>(null);
  const [choice, setChoice] = useState<string>("new");
  const [iban, setIban] = useState("");
  const [holder, setHolder] = useState(me);
  const [label, setLabel] = useState("");
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const done = (l: SavedIban[]) => { setSaved(l); if (l.length) setChoice(l[l.length - 1]!.id); };
    if (demo) done(demoIbans ??= [{ id: "demo-iban", iban: "DE89370400440532013000", holder: me, label: "Sparkasse" }]);
    else if (memberId) loadMyIbans(memberId).then(done).catch(() => done([]));
    else done([]);
  }, []);
  const picked = saved?.find(x => x.id === choice);
  const ibanOk = picked ? true : ibanValid(iban) && holder.trim().length > 0;
  // "23,90", "23.90" or "1200"; "1.200" could mean two things, so it is asked again
  const typed = amount.replace(/[€\s]/g, "");
  const value = /^-?\d+([.,]\d{1,2})?$/.test(typed) ? Number(typed.replace(",", ".")) : NaN;
  const amountProblem = !typed ? undefined
    : Number.isNaN(value) ? "Please enter the amount like 23,90 or 1200,00."
    : value <= 0 ? "You can't submit a claim for 0 € or less. Please enter the amount on the receipt." : undefined;
  const [amountLeft, setAmountLeft] = useState(false); // not while "0,50" is being typed
  const missing = [!receipt && "receipt", !(value > 0) && (typed ? "a valid amount" : "amount"), !date && "date", !what.trim() && "what it was for", !ibanOk && "bank account"].filter((x): x is string => !!x);
  const valid = missing.length === 0;
  const removeSaved = async (x: SavedIban) => {
    if (!(await confirmDialog({ title: "Remove saved account?", confirmLabel: "Remove", message: `Remove ${formatIban(x.iban)} from your saved accounts? Claims already submitted keep it.` }))) return;
    if (!demo) { const r = await act(() => deleteIban(x.id)); if (r === undefined) return; }
    const next = (saved ?? []).filter(y => y.id !== x.id);
    if (demo) demoIbans = next;
    setSaved(next);
    if (choice === x.id) setChoice(next[0]?.id ?? "new");
  };
  const submit = async () => {
    let target = picked?.iban ?? normalizeIban(iban);
    if (!picked && keep) {
      setBusy(true);
      if (demo) demoIbans = [...(demoIbans ?? []), { id: nextId("iban"), iban: target, holder, label: label || null }];
      else if (memberId) {
        const r = await act(() => saveIban(memberId, target, holder, label));
        if (!r) { setBusy(false); return; }
        target = r.iban;
      }
    }
    setBusy(true);
    await onSubmit({
      id: nextId("c"), who: me, memberId, city, amount: value, date, what, project, category, receipt: receipt!, status: "submitted",
      iban: target, holder: picked?.holder ?? holder, submittedAt: new Date().toISOString().slice(0, 10),
    });
    setBusy(false);
  };
  return (
    <Modal title="Get money back" onClose={onClose} wide>
      <div class="grid-2" style="align-items:start">
        <label class="receipt receipt--drop">
          <input type="file" accept="image/*,application/pdf" capture="environment" style="display:none"
            onChange={e => {
              const f = e.currentTarget.files?.[0];
              if (!f) return;
              if (f.size > 10 * 1024 * 1024) { toast("This file is larger than 10 MB. Please take a smaller photo or PDF."); return; }
              setReceipt({ name: f.name, file: f, url: f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined });
            }} />
          {receipt ? (receipt.url ? <img src={receipt.url} alt={receipt.name} style="max-width:100%;border-radius:10px" /> : <><IconFile width={28} /><strong>{receipt.name}</strong></>)
            : <><IconPlus width={28} /><strong>Photo or PDF of the receipt</strong><span class="muted small">On the phone this opens the camera</span></>}
        </label>
        <div class="stack-s">
          <Field label="Amount (€)" required error={amountLeft ? amountProblem : undefined}><input class={`input ${amountLeft && amountProblem ? "input--invalid" : ""}`} inputMode="decimal" placeholder="23,90" value={amount}
            onInput={e => setAmount(e.currentTarget.value)} onFocus={() => setAmountLeft(false)} onBlur={() => setAmountLeft(true)} /></Field>
          <Field label="Paid on" required><DateInput value={date} onChange={setDate} /></Field>
          <Field label="What was it for?" required><input class="input" placeholder="e.g. Pizza for the interview day" value={what} onInput={e => setWhat(e.currentTarget.value)} /></Field>
          <div class="grid-2">
            <Field label="Belongs to">
              <select class="input" value={project} onChange={e => setProject(e.currentTarget.value)}>
                <option>General</option>
                {apps.map(a => <option>{appTitle(a)}</option>)}
              </select>
            </Field>
            <Field label="Category">
              <select class="input" value={category} onChange={e => setCategory(e.currentTarget.value)}>{EXPENSE_CATS.map(c => <option>{c}</option>)}</select>
            </Field>
          </div>
          <div class="stack-s">
            <span class="field__label">Pay it to<span class="req">*</span></span>
            {saved === null && <span class="muted small">Loading your saved accounts…</span>}
            {saved?.map(x => (
              <label class={`iban-option ${choice === x.id ? "is-active" : ""}`}>
                <input type="radio" name="payto" checked={choice === x.id} onChange={() => setChoice(x.id)} />
                <span style="flex:1;min-width:0"><strong>{x.label || x.holder}</strong><br /><span class="mono small">{formatIban(x.iban)}</span>{x.label && <span class="muted small"> · {x.holder}</span>}</span>
                <button type="button" class="icon-btn" aria-label="Remove saved account" title="Remove saved account" onClick={e => { e.preventDefault(); removeSaved(x); }}>×</button>
              </label>
            ))}
            {saved !== null && (
              <label class={`iban-option ${choice === "new" ? "is-active" : ""}`}>
                <input type="radio" name="payto" checked={choice === "new"} onChange={() => setChoice("new")} />
                <span><strong>{saved.length ? "Another account" : "Your bank account"}</strong></span>
              </label>
            )}
            {choice === "new" && saved !== null && (
              <div class="stack-s" style="padding-left:6px">
                <input class="input mono" placeholder="IBAN, e.g. DE89 3704 0044 0532 0130 00" value={iban} onInput={e => setIban(e.currentTarget.value)}
                  onBlur={() => ibanValid(iban) && setIban(formatIban(iban))} />
                {iban.trim().length >= 15 && !ibanValid(iban) && <span class="field__error">This IBAN isn't valid. Please check it for typos.</span>}
                <div class="grid-2">
                  <input class="input" placeholder="Account holder" value={holder} onInput={e => setHolder(e.currentTarget.value)} aria-label="Account holder" />
                  <input class="input" placeholder="Name, e.g. Sparkasse (optional)" value={label} onInput={e => setLabel(e.currentTarget.value)} aria-label="Name for this account" />
                </div>
                {(memberId || demo) && <label class="check small"><input type="checkbox" checked={keep} onChange={e => setKeep(e.currentTarget.checked)} /><span>Save for my next claims</span></label>}
              </div>
            )}
            <span class="field__help">Saved accounts are only visible to you and to the people who approve claims in your city.</span>
          </div>
        </div>
      </div>
      <p class="muted small">Paid with the city's bank card instead? Then don't submit a claim: the payment shows up under “Bank account”, where the receipt is added.</p>
      <div class="row" style="justify-content:flex-end">
        {!valid && <span class="muted small" role="status">Still needed: {missing.join(", ")}</span>}
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={!valid || busy} onClick={submit}>{busy ? "Uploading…" : "Submit claim"}</button>
      </div>
    </Modal>
  );
}

// ── Finance inbox ────────────────────────────────────────────────────────

function Inbox({ memberId, city, claims, ops, canApprove: canApproveReal, cityIban }: {
  memberId?: string; city: string; claims: Claim[]; ops: ClaimOps;
  /** Real data: is_finance for this city from the database; mockup: from the team list */
  canApprove?: boolean;
  /** IBAN of the city's account (from the bank connection) for the SEPA file */
  cityIban?: string;
}) {
  const team = useStore(s => s.team);
  const departments = useStore(s => s.departments);
  const approvers = approversOf(team, departments, city);
  const canApprove = canApproveReal ?? approvers.some(m => m.id === memberId);
  const [debtorIban, setDebtorIban] = useState(cityIban ? formatIban(cityIban) : "");
  const [sel, setSel] = useState<string | null>(claims.find(c => c.status === "submitted")?.id ?? null);
  const [question, setQuestion] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const open = claims.filter(c => c.status === "submitted" || c.status === "question");
  const approved = claims.filter(c => c.status === "approved");
  const cur = claims.find(c => c.id === sel);
  const nextOpen = (after: string) => open.find(c => c.id !== after && c.status === "submitted")?.id ?? null;
  const toPay = approved.filter(c => picked.has(c.id));

  const sepaReady = !ops.real || ibanValid(debtorIban);
  const sepa = () => {
    const xml = sepaXml(toPay, { name: `OneAIM ${city}`, iban: ops.real ? normalizeIban(debtorIban) : "DE00000000000000000000" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
    a.download = `sepa-oneaim-${new Date().toISOString().slice(0, 10)}.xml`;
    a.click();
    toast(`SEPA file with ${toPay.length} transfers downloaded. Upload it in the bank's online banking.`);
  };
  const markPaid = async () => {
    if (!(await confirmDialog({ title: "Mark as paid?", confirmLabel: "Mark as paid",
      message: `Did the bank carry out the ${toPay.length} transfer${toPay.length === 1 ? "" : "s"} (${money(toPay.reduce((s, c) => s + c.amount, 0))})? The members see “Paid” in their claims.` }))) return;
    if (await ops.markPaid(toPay)) setPicked(new Set());
  };
  const decide = async (c: Claim, d: "approve" | "question" | "reject") => {
    if (await ops.decide(c, d, d === "approve" ? undefined : question.trim())) { setQuestion(""); setSel(nextOpen(c.id)); }
  };

  if (ops.real && !canApprove) {
    return (
      <div class="empty">
        Claims of {city} are approved by the head of Finance & Legal and the presidents
        {approvers.length ? ` (${approvers.map(m => m.name).join(", ")})` : ""}. Only they see this list. Your own claims are under “My claims”.
      </div>
    );
  }
  return (
    <div class="stack">
      <div class="card card--tint small">
        <strong>Who approves claims in {city}:</strong> the head of Finance & Legal and the presidents
        {approvers.length ? <> ({approvers.map(m => m.name).join(", ")})</> : " (nobody set yet in the Team overview)"}.
        {canApprove ? " That includes you." : ops.real ? " Only they see the claims of the city." : " You can look, but not approve here."} Nobody approves their own claim.
      </div>
      <div class="stats">
        <div class="card stat"><span class="stat__num">{claims.filter(c => c.status === "submitted").length}</span><span class="stat__label">To check</span></div>
        <div class="card stat"><span class="stat__num">{claims.filter(c => c.status === "question").length}</span><span class="stat__label">Waiting for an answer</span></div>
        <div class="card stat"><span class="stat__num">{approved.length}</span><span class="stat__label">Approved, to pay</span><span class="muted small">{money(approved.reduce((s, c) => s + c.amount, 0))}</span></div>
      </div>

      <div class="finance-split">
        <section class="card card--flush">
          <div class="card__head" style="padding:18px 20px 0"><h2>Claims to check</h2></div>
          <div class="table-wrap">
            <table class="table">
              <tbody>
                {open.map(c => (
                  <tr class={`is-clickable ${sel === c.id ? "is-selected" : ""}`} onClick={() => setSel(c.id)}>
                    <td><strong style="color:var(--color-text-heading)">{c.who}</strong> <span class="muted small">· {c.city}</span><br /><span class="small">{c.what}</span></td>
                    <td style="text-align:right;white-space:nowrap"><strong>{money(c.amount)}</strong><br /><span class={`chip ${CLAIM_LABEL[c.status][1]}`}>{CLAIM_LABEL[c.status][0]}</span></td>
                  </tr>
                ))}
                {!open.length && <tr><td class="muted">Nothing to check.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section class="card stack">
          {!cur ? <p class="muted">Pick a claim on the left.</p> : <>
            <div class="row"><h2 style="flex:1;margin:0">{cur.what}</h2><span class={`chip ${CLAIM_LABEL[cur.status][1]}`}>{CLAIM_LABEL[cur.status][0]}</span></div>
            <div class="grid-2" style="align-items:start">
              <ReceiptView r={cur.receipt} />
              <dl class="qa">
                <div><dt>From</dt><dd>{cur.who} ({cur.city})</dd></div>
                <div><dt>Amount</dt><dd><strong>{money(cur.amount)}</strong></dd></div>
                <div><dt>Paid on</dt><dd>{fmtDate(cur.date)}</dd></div>
                <div><dt>For</dt><dd>{cur.project}</dd></div>
                <div><dt>Category</dt><dd>{cur.category} <span class="muted small">→ {CATEGORIES[cur.category]?.area}</span></dd></div>
                <div><dt>IBAN</dt><dd class="mono">{maskIban(cur.iban)}{cur.holder ? <span class="muted small"> · {cur.holder}</span> : ""}</dd></div>
              </dl>
            </div>
            {cur.note && <div class="card card--tint small"><strong>Question{cur.decidedBy ? ` (${cur.decidedBy})` : ""}:</strong> {cur.note}</div>}
            {cur.answer && <div class="card card--tint small"><strong>Answer from {cur.who}:</strong> {cur.answer}</div>}
            {cur.status === "submitted" && (ops.isMine(cur)
              ? <p class="small field__error">Your own claim: another approver has to approve it (four-eyes rule).</p>
              : !canApprove
              ? <p class="small muted">Only the head of Finance & Legal or the presidents of {city} can approve this claim.</p>
              : <>
                  <textarea class="input" style="min-height:54px" placeholder="Question or reason (for “Ask” and “Reject”)" value={question} onInput={e => setQuestion(e.currentTarget.value)} />
                  <div class="row">
                    <button class="btn btn--ghost btn--sm" disabled={!question.trim()} onClick={() => decide(cur, "reject")}>Reject</button>
                    <span class="spacer" />
                    <button class="btn btn--secondary btn--sm" disabled={!question.trim()} onClick={() => decide(cur, "question")}>Ask</button>
                    <button class="btn btn--primary btn--sm" onClick={() => decide(cur, "approve")}><IconCheck width={16} />Approve</button>
                  </div>
                </>)}
          </>}
        </section>
      </div>

      <section class="card card--flush">
        <div class="card__head" style="padding:18px 20px 0">
          <h2>Approved: pay</h2>
          <span class="muted small">Paid from the {city} account: select, download the SEPA file, upload it in online banking, then mark as paid.</span>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th style="width:36px"><input type="checkbox" aria-label="Select all" checked={approved.length > 0 && approved.every(c => picked.has(c.id))}
              onChange={e => setPicked(e.currentTarget.checked ? new Set(approved.map(c => c.id)) : new Set())} /></th><th>To</th><th>For</th><th>Account</th><th style="text-align:right">Amount</th></tr></thead>
            <tbody>
              {approved.map(c => (
                <tr>
                  <td><input type="checkbox" checked={picked.has(c.id)} onChange={() => setPicked(p => { const n = new Set(p); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n; })} /></td>
                  <td><strong>{c.who}</strong></td><td class="small">{c.what}</td><td class="mono small">{maskIban(c.iban)}</td>
                  <td style="text-align:right"><strong>{money(c.amount)}</strong></td>
                </tr>
              ))}
              {!approved.length && <tr><td colSpan={5} class="muted">Nothing to pay.</td></tr>}
            </tbody>
          </table>
        </div>
        {toPay.length > 0 && (
          <div class="row" style="padding:12px 20px 18px">
            <span class="small" style="flex:1">{toPay.length} selected · <strong>{money(toPay.reduce((s, c) => s + c.amount, 0))}</strong></span>
            {ops.real && (
              <input class="input input--sm mono" style="max-width:260px" placeholder={`IBAN of the OneAIM ${city} account`} aria-label={`IBAN of the OneAIM ${city} account`}
                value={debtorIban} onInput={e => setDebtorIban(e.currentTarget.value)} title="The account the money is paid from (filled in when the bank account is connected)" />
            )}
            <button class="btn btn--secondary btn--sm" disabled={!sepaReady} title={sepaReady ? "" : "Enter the IBAN of the city's account first"} onClick={sepa}><IconDownload width={16} />SEPA file</button>
            <button class="btn btn--primary btn--sm" disabled={!canApprove} onClick={markPaid}>Mark as paid</button>
          </div>
        )}
      </section>
    </div>
  );
}

/** SEPA credit transfer file (pain.001) for online banking, paid from the city's account */
function sepaXml(list: Claim[], debtor: { name: string; iban: string }) {
  const now = new Date().toISOString().slice(0, 19);
  const total = list.reduce((s, c) => s + c.amount, 0).toFixed(2);
  const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]!)).slice(0, 140);
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03">
  <CstmrCdtTrfInitn>
    <GrpHdr><MsgId>ONEAIM-${Date.now()}</MsgId><CreDtTm>${now}</CreDtTm><NbOfTxs>${list.length}</NbOfTxs><CtrlSum>${total}</CtrlSum><InitgPty><Nm>${esc(debtor.name)}</Nm></InitgPty></GrpHdr>
    <PmtInf><PmtInfId>REIMB-${Date.now()}</PmtInfId><PmtMtd>TRF</PmtMtd><NbOfTxs>${list.length}</NbOfTxs><CtrlSum>${total}</CtrlSum>
      <ReqdExctnDt>${now.slice(0, 10)}</ReqdExctnDt><Dbtr><Nm>${esc(debtor.name)}</Nm></Dbtr><DbtrAcct><Id><IBAN>${debtor.iban}</IBAN></Id></DbtrAcct><DbtrAgt><FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId></DbtrAgt>
${list.map(c => `      <CdtTrfTxInf><PmtId><EndToEndId>${c.id}</EndToEndId></PmtId><Amt><InstdAmt Ccy="EUR">${c.amount.toFixed(2)}</InstdAmt></Amt><Cdtr><Nm>${esc(c.holder ?? c.who)}</Nm></Cdtr><CdtrAcct><Id><IBAN>${c.iban}</IBAN></Id></CdtrAcct><RmtInf><Ustrd>${esc(`Auslagenerstattung ${c.what}`)}</Ustrd></RmtInf></CdtTrfTxInf>`).join("\n")}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`;
}

// ── City bank accounts ───────────────────────────────────────────────────

function Bank({ city, txs, claims, setTxs, bank }: { city: string; txs: Tx[]; claims: Claim[]; setTxs: (f: (t: Tx[]) => Tx[]) => void; bank: BankView }) {
  const [connecting, setConnecting] = useState(false);
  const real = !isDemo();
  const conn = bank.connections.find(c => c.location_id === cityId(city));
  const team = useStore(s => s.team.filter(m => m.status === "active"));
  const [filter, setFilter] = useState<"all" | "missing">("missing");
  const [edit, setEdit] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const list = txs.filter(t => t.city === city).sort((a, b) => b.date.localeCompare(a.date));
  const needsReceipt = (t: Tx) => !t.receipt && t.kind !== "income";
  const needsCategory = (t: Tx) => !t.category;
  const shown = filter === "missing" ? list.filter(t => needsReceipt(t) || needsCategory(t)) : list;
  const balance = real ? conn?.balance ?? 0 : openingBalance(city) + list.reduce((s, t) => s + t.amount, 0);
  if (real && bank.status && !bank.finance[city]) {
    return <div class="empty">Only the presidents and the head of Finance & Legal of {city} can see the bank account of OneAIM {city}.</div>;
  }
  const cur = txs.find(t => t.id === edit);
  const set = (id: string, patch: Partial<Tx>) => setTxs(l => l.map(t => (t.id === id ? { ...t, ...patch } : t)));

  return (
    <div class="stack">
      {isDemo() ? (
        <div class="row">
          <span class="chip chip--green">● Connected to the bank</span>
          <span class="muted small" style="flex:1">Transactions come in automatically through the bank's interface (API), several times a day, and are matched with claims. Last sync today, 06:00.</span>
        </div>
      ) : <BankConnectionBox city={city} bank={bank} conn={conn} onConnect={() => setConnecting(true)} />}
      {connecting && <ConnectBank city={city} real={real && !!bank.status?.configured} onClose={() => setConnecting(false)} />}
      <div class="stats">
        <div class="card stat"><span class="stat__num">{money(balance)}</span><span class="stat__label">Balance</span><span class="muted small">OneAIM {city} account{isDemo() ? " · synced today, 06:00" : conn?.last_sync_at ? ` · synced ${fmtShort(conn.last_sync_at)}` : ""}</span></div>
        <div class="card stat"><span class="stat__num">{list.filter(needsReceipt).length}</span><span class="stat__label">Payments without receipt</span><span class="muted small">card payments, transfers, debits</span></div>
        <div class="card stat"><span class="stat__num">{list.filter(needsCategory).length}</span><span class="stat__label">Not categorized</span><span class="muted small">needed for the tax return</span></div>
      </div>
      <div class="row" style="gap:6px">
        <button class={`chip-btn ${filter === "missing" ? "is-active" : ""}`} onClick={() => setFilter("missing")}>Needs attention</button>
        <button class={`chip-btn ${filter === "all" ? "is-active" : ""}`} onClick={() => setFilter("all")}>All transactions</button>
      </div>
      <div class="card card--flush">
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Date</th><th>Counterparty / purpose</th><th>Type</th><th style="text-align:right">Amount</th><th>Receipt</th><th>Category</th></tr></thead>
            <tbody>
              {shown.map(t => {
                const claim = claims.find(c => c.id === t.claimId);
                return (
                  <tr class={real ? "" : "is-clickable"} onClick={() => !real && setEdit(t.id)}>
                    <td class="muted">{fmtDate(t.date)}</td>
                    <td><strong style="color:var(--color-text-heading)">{t.counterparty}</strong><br /><span class="muted small">{t.purpose}</span></td>
                    <td class="small">{KIND_LABEL[t.kind]}{claim && <><br /><span class="muted">reimbursement</span></>}</td>
                    <td style={`text-align:right;white-space:nowrap;font-weight:700;color:${t.amount < 0 ? "var(--color-text-heading)" : "#1A7F4B"}`}>{t.amount > 0 ? "+" : ""}{money(t.amount)}</td>
                    <td>{t.receipt ? <span class="chip chip--green">✓ {t.receipt.name.length > 18 ? t.receipt.name.slice(0, 16) + "…" : t.receipt.name}</span>
                      : t.kind === "income" ? <span class="muted small">not needed</span>
                      : t.requestedFrom ? <span class="chip chip--amber">asked {t.requestedFrom.split(" ")[0]}</span>
                      : <span class="chip chip--red">missing</span>}</td>
                    <td>{t.category ? <span class="small">{t.category}</span> : <span class="chip chip--gray">?</span>}</td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={6} class="muted">{list.length ? "Everything has a receipt and a category. 🎉" : "No transactions yet."}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <p class="muted small">Every payment of the city account needs a receipt: card payments, transfers and direct debits. Whoever paid with the card gets a reminder until the receipt is uploaded.
        {real && " Adding receipts and categories to real transactions comes in the next step; for now they're shown as they come from the bank."}</p>

      {cur && (
        <Modal title={`${cur.counterparty} · ${money(cur.amount)}`} onClose={() => setEdit(null)} wide>
          <div class="grid-2" style="align-items:start">
            <div class="stack-s">
              {cur.receipt || cur.kind !== "income" ? <ReceiptView r={cur.receipt} /> : <div class="receipt"><span class="muted small">Incoming payment: no receipt needed (a contract or invoice can be attached)</span></div>}
              <label class="btn btn--secondary btn--sm" style="align-self:flex-start">
                <input type="file" accept="image/*,application/pdf" style="display:none"
                  onChange={e => { const f = e.currentTarget.files?.[0]; if (f) { set(cur.id, { receipt: { name: f.name, url: f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined }, requestedFrom: undefined }); toast("Receipt attached"); } }} />
                {cur.receipt ? "Replace receipt" : "Upload receipt"}
              </label>
              {!cur.receipt && cur.kind !== "income" && (
                <button class="btn btn--ghost btn--sm" style="align-self:flex-start" onClick={() => setAsk(cur.id)}>Ask a member for the receipt</button>
              )}
            </div>
            <div class="stack-s">
              <dl class="qa">
                <div><dt>Date</dt><dd>{fmtDate(cur.date)} · {KIND_LABEL[cur.kind]}</dd></div>
                <div><dt>Purpose (from the bank)</dt><dd>{cur.purpose}</dd></div>
                {cur.requestedFrom && <div><dt>Receipt requested from</dt><dd>{cur.requestedFrom}</dd></div>}
              </dl>
              <Field label="Category">
                <select class="input" value={cur.category ?? ""} onChange={e => set(cur.id, { category: e.currentTarget.value || undefined })}>
                  <option value="">Choose…</option>
                  {Object.keys(CATEGORIES).filter(c => !!CATEGORIES[c]!.income === cur.amount > 0).map(c => <option>{c}</option>)}
                </select>
              </Field>
              {cur.category && <p class="muted small">Tax area: <strong>{CATEGORIES[cur.category]!.area}</strong></p>}
              <Field label="Belongs to">
                <input class="input" placeholder="e.g. AIM Connect Aachen – SS 27" value={cur.project ?? ""} onInput={e => set(cur.id, { project: e.currentTarget.value || undefined })} />
              </Field>
              {cur.kind === "income" && !cur.category && /teilnahme/i.test(cur.purpose) && (
                <div class="card card--tint small">Looks like a participation fee: <strong>{cur.counterparty}</strong> is an accepted participant of AIM Connect Aachen – SS 27.
                  <button class="btn btn--secondary btn--sm" style="margin-top:8px" onClick={() => set(cur.id, { category: "Participation fees", project: "AIM Connect Aachen – SS 27" })}>Assign</button></div>
              )}
            </div>
          </div>
          <div class="row" style="justify-content:flex-end"><button class="btn btn--primary" onClick={() => setEdit(null)}>Done</button></div>
        </Modal>
      )}
      {ask && (
        <Modal title="Ask for the receipt" onClose={() => setAsk(null)}>
          <p class="small">Who paid this? They get an email with a link to upload the receipt, and a reminder after 3 days.</p>
          <select class="input" id="ask-member">
            {team.filter(m => m.city === city).map(m => <option>{m.name}</option>)}
            {team.filter(m => m.city !== city).slice(0, 10).map(m => <option>{m.name}</option>)}
          </select>
          <div class="row" style="justify-content:flex-end">
            <button class="btn btn--ghost" onClick={() => setAsk(null)}>Cancel</button>
            <button class="btn btn--primary" onClick={() => {
              const who = (document.getElementById("ask-member") as HTMLSelectElement).value;
              set(ask, { requestedFrom: who }); setAsk(null); toast(`${who} was asked for the receipt (mockup, no email sent)`);
            }}>Send request</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── Cash book ────────────────────────────────────────────────────────────

function Book({ city, year, txs }: { city: string; year: string; txs: Tx[] }) {
  const [q, setQ] = useState("");
  const rows = useMemo(() => [...txs].sort((a, b) => a.date.localeCompare(b.date)).map((t, i) => ({ ...t, no: `${city.slice(0, 2).toUpperCase()}-${year}-${String(i + 1).padStart(3, "0")}` })), [txs, city, year]);
  const shown = rows.filter(t => (!q || `${t.counterparty} ${t.purpose} ${t.category ?? ""} ${t.project ?? ""}`.toLowerCase().includes(q.toLowerCase()))).reverse();
  const income = shown.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const expenses = shown.filter(t => t.amount < 0).reduce((s, t) => s + t.amount, 0);
  const byProject = [...shown.reduce((m, t) => m.set(t.project ?? "General / not assigned", (m.get(t.project ?? "General / not assigned") ?? 0) + t.amount), new Map<string, number>())].sort((a, b) => a[1] - b[1]);

  return (
    <div class="stack">
      <div class="row" style="margin-top:8px">
        <div class="stack-s" style="flex:1">
          <h2 style="margin:0">All entries <span class="muted small">(cash book)</span></h2>
          <span class="muted small">Every booking of OneAIM {city} in {year}, numbered per city and year ({city.slice(0, 2).toUpperCase()}-{year}-001, …). {q ? `Filtered: ${money(income)} in, ${money(-expenses)} out.` : ""}</span>
        </div>
        <input class="input input--sm" style="max-width:260px" placeholder="Search entries…" value={q} onInput={e => setQ(e.currentTarget.value)} />
      </div>
      <div class="grid-2" style="align-items:start;grid-template-columns:minmax(0,2fr) minmax(0,1fr)">
        <div class="card card--flush">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>No.</th><th>Date</th><th>Entry</th><th>Category</th><th style="text-align:right">Amount</th><th></th></tr></thead>
              <tbody>
                {shown.map(t => (
                  <tr>
                    <td class="mono small">{t.no}</td>
                    <td class="muted">{fmtDate(t.date)}</td>
                    <td><strong style="color:var(--color-text-heading)">{t.counterparty}</strong><br /><span class="muted small">{t.project ?? "–"}</span></td>
                    <td class="small">{t.category ?? <span class="chip chip--gray">?</span>}{t.category && <><br /><span class="muted">{CATEGORIES[t.category]!.area}</span></>}</td>
                    <td style={`text-align:right;white-space:nowrap;font-weight:700;color:${t.amount < 0 ? "var(--color-text-heading)" : "#1A7F4B"}`}>{t.amount > 0 ? "+" : ""}{money(t.amount)}</td>
                    <td>{t.receipt || t.kind === "income" ? <span title="Receipt attached" style="color:#1A7F4B">✓</span> : <span class="chip chip--red">no receipt</span>}</td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={6} class="muted">No entries for {city} in {year}.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <section class="card stack-s">
          <h3>Per program / project</h3>
          {byProject.map(([p, n]) => (
            <div class="row" style="flex-wrap:nowrap"><span class="small" style="flex:1;min-width:0">{p}</span><strong class="small" style={n >= 0 ? "color:#1A7F4B" : ""}>{money(n)}</strong></div>
          ))}
          <p class="muted small" style="margin-top:8px">With the participants from the applications, this shows e.g. the cost per participant of a round.</p>
        </section>
      </div>
    </div>
  );
}

// ── Year-end & tax ───────────────────────────────────────────────────────

/** All entries of a city as a spreadsheet (CSV, opens in Excel / Numbers) */
function exportCsv(city: string, year: string, txs: Tx[]) {
  const head = ["Receipt no.", "Date", "Counterparty", "Purpose", "Category", "Tax area", "Project", "Income", "Expense", "Receipt file"];
  const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const num = (n: number) => n.toFixed(2).replace(".", ",");
  const rows = [...txs].sort((a, b) => a.date.localeCompare(b.date)).map((t, i) => [
    `${city.slice(0, 2).toUpperCase()}-${year}-${String(i + 1).padStart(3, "0")}`, t.date, t.counterparty, t.purpose, t.category ?? "",
    t.category ? CATEGORIES[t.category]!.area : "", t.project ?? "", t.amount > 0 ? num(t.amount) : "", t.amount < 0 ? num(-t.amount) : "", t.receipt?.name ?? "",
  ]);
  const csv = "\uFEFF" + [head, ...rows].map(r => r.map(v => q(String(v))).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `oneaim-${city.toLowerCase()}-${year}-entries.csv`;
  a.click();
  toast("Spreadsheet downloaded (made-up data)");
}

function YearEnd({ city, year, txs, claims, onGo }: { city: string; year: string; txs: Tx[]; claims: Claim[]; onGo: (t: Tab) => void }) {
  const noReceipt = txs.filter(t => !t.receipt && t.kind !== "income").length;
  const noCategory = txs.filter(t => !t.category).length;
  const openClaims = claims.filter(c => c.status === "submitted" || c.status === "question" || c.status === "approved").length;
  const sum = (area: Area, sign: 1 | -1) => txs.filter(t => t.category && CATEGORIES[t.category]!.area === area && Math.sign(t.amount) === sign).reduce((s, t) => s + t.amount, 0);
  const donations = txs.filter(t => t.category === "Donations");
  const ready = !noReceipt && !noCategory && !openClaims;
  const checks: [boolean, string, string, Tab][] = [
    [!noReceipt, "Every payment has a receipt", `${noReceipt} payment${noReceipt === 1 ? "" : "s"} without receipt`, "bank"],
    [!noCategory, "Every transaction has a category", `${noCategory} not categorized`, "bank"],
    [!openClaims, "No open claims", `${openClaims} claim${openClaims === 1 ? "" : "s"} not paid or decided yet`, "inbox"],
  ];
  return (
    <div class="stack">
      <div class="grid-2" style="align-items:start">
        <section class="card stack-s">
          <h2>OneAIM {city}: ready for the {year} tax return?</h2>
          {checks.map(([ok, good, bad, go]) => (
            <div class="row" style="flex-wrap:nowrap">
              <span class={`chip ${ok ? "chip--green" : "chip--amber"}`}>{ok ? "✓" : "!"}</span>
              <span class="small" style="flex:1">{ok ? good : bad}</span>
              {!ok && <button class="btn btn--ghost btn--sm" onClick={() => onGo(go)}>Fix</button>}
            </div>
          ))}
          <div class="row" style="margin-top:8px">
            <button class="btn btn--primary" disabled={!ready}
              onClick={() => toast("Here the full package would download: summary PDF, spreadsheet and all receipts as ZIP (mockup)")}><IconDownload width={16} />Download tax package</button>
            <button class="btn btn--secondary" onClick={() => exportCsv(city, year, txs)}><IconDownload width={16} />Entries as spreadsheet</button>
          </div>
          <p class="muted small">{ready ? "" : "The full package is available once everything above is done; the spreadsheet works any time. "}
            The package is made for filling in the tax return of a non-profit association yourself (corporate tax return with the non-profit annex, Anlage Gem), without a tax advisor:
            a summary with the profit statement per tax area, all entries as a spreadsheet, all receipts numbered as a ZIP, and the list of donations.</p>
        </section>
        <section class="card stack-s">
          <h2>Donation receipts</h2>
          <p class="muted small">Donors get an official donation receipt (Zuwendungsbestätigung), made from this list.</p>
          {donations.map(t => <div class="row"><span class="small" style="flex:1">{t.counterparty} · {fmtDate(t.date)}</span><strong class="small">{money(t.amount)}</strong>
            <button class="btn btn--ghost btn--sm" onClick={() => toast("Donation receipt as PDF (mockup)")}>PDF</button></div>)}
        </section>
      </div>

      <section class="card card--flush">
        <div class="card__head" style="padding:18px 20px 0"><h2>Profit statement per tax area</h2><span class="muted small">Einnahmen-Überschuss-Rechnung · 1 Jan – 31 Dec {year}</span></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Tax area</th><th style="text-align:right">Income</th><th style="text-align:right">Expenses</th><th style="text-align:right">Result</th></tr></thead>
            <tbody>
              {AREAS.map(([a, desc]) => (
                <tr>
                  <td><strong style="color:var(--color-text-heading)">{a}</strong><br /><span class="muted small">{desc}</span></td>
                  <td style="text-align:right">{money(sum(a, 1))}</td>
                  <td style="text-align:right">{money(-sum(a, -1))}</td>
                  <td style="text-align:right"><strong>{money(sum(a, 1) + sum(a, -1))}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p class="muted small" style="padding:0 20px 18px">Which category belongs to which tax area is a suggestion, set once in the settings; after that every entry is split automatically. Worth checking once with someone who knows non-profit taxes.</p>
      </section>
    </div>
  );
}

// ── Money in & out per city ──────────────────────────────────────────────

function Overview({ city, year, txs, balanceNow }: { city: string; year: string; txs: Tx[]; balanceNow?: number }) {
  const mine = txs.filter(t => t.city === city && t.date.startsWith(year));
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const thisMonth = new Date().toISOString().slice(0, 7);
  // Mock history (in, out) per month; the real mock transactions are added on top
  const history: Record<string, [number, number][]> = !isDemo() ? {} : {
    "2025": [[0, 18], [320, 140], [450, 380], [60, 90], [180, 120], [510, 470], [140, 60], [0, 25], [400, 310], [880, 620], [260, 340], [120, 410]],
    "2026": [[0, 22], [350, 160], [520, 410], [80, 75], [210, 150], [420, 310], [150, 95], [0, 42], [380, 260], [900, 540], [0, 0], [0, 0]],
  };
  const scale = city === "Aachen" ? 1 : city === "Munich" ? 0.7 : 0.4;
  const per = months.map((m, i) => {
    const real = mine.filter(t => t.date.startsWith(m));
    const [hi, ho] = history[year]?.[i] ?? [0, 0];
    return {
      m, future: m > thisMonth,
      inn: hi * scale + real.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0),
      out: ho * scale - real.filter(t => t.amount < 0).reduce((s, t) => s + t.amount, 0),
      hi: hi * scale, ho: ho * scale,
    };
  });
  const max = Math.max(1, ...per.flatMap(p => [p.inn, p.out]));
  const monthName = (m: string) => new Date(`${m}-01`).toLocaleDateString("en-GB", { month: "short" });
  // Categories over the whole year: real entries plus the mock history split into typical categories
  const byCat = (sign: 1 | -1) => {
    const m = new Map<string, number>();
    for (const t of mine.filter(x => Math.sign(x.amount) === sign)) m.set(t.category ?? "Not categorized", (m.get(t.category ?? "Not categorized") ?? 0) + Math.abs(t.amount));
    const split: [string, number][] = sign > 0
      ? [["Participation fees", 0.7], ["Sponsoring", 0.2], ["Donations", 0.1]]
      : [["Food & drinks", 0.4], ["Room rent", 0.3], ["Printing & marketing", 0.2], ["Software & tools", 0.1]];
    const hist = per.reduce((s, p) => s + (sign > 0 ? p.hi : p.ho), 0);
    for (const [c, f] of split) m.set(c, (m.get(c) ?? 0) + hist * f);
    return [...m].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  };
  const totalIn = per.reduce((s, p) => s + p.inn, 0), totalOut = per.reduce((s, p) => s + p.out, 0);
  // Opening balance of the year (mock), end = opening + result
  const histResult = (y: string) => (history[y] ?? []).reduce((s, [i, o]) => s + (i - o) * scale, 0);
  const open2026 = openingBalance(city) - histResult("2026");
  // Real data: today's balance from the bank minus everything booked since 1 January of that year
  const opening = balanceNow !== undefined
    ? balanceNow - txs.filter(t => t.city === city && t.date >= `${year}-01-01`).reduce((s, t) => s + t.amount, 0)
    : year === "2025" ? open2026 - histResult("2025") : open2026;
  const past = year < thisMonth.slice(0, 4);

  return (
    <div class="stack">
      <div class="stats">
        <div class="card stat"><span class="stat__num">{money(opening)}</span><span class="stat__label">Balance on 1 Jan {year}</span></div>
        <div class="card stat"><span class="stat__num" style="color:#1A7F4B">+{money(totalIn)}</span><span class="stat__label">Money in, {year}</span></div>
        <div class="card stat"><span class="stat__num">−{money(totalOut)}</span><span class="stat__label">Money out, {year}</span></div>
        <div class="card stat"><span class="stat__num">{money(opening + totalIn - totalOut)}</span><span class="stat__label">{past ? `Balance on 31 Dec ${year}` : "Balance today"}</span>
          <span class="muted small" style={`color:${totalIn - totalOut >= 0 ? "#1A7F4B" : "inherit"}`}>{totalIn - totalOut >= 0 ? "+" : "−"}{money(Math.abs(totalIn - totalOut))} this year</span></div>
      </div>
      <section class="card stack-s">
        <div class="row"><h2 style="flex:1;margin:0">{year} per month</h2>
          <span class="small"><span class="money-key money-key--in" /> in <span class="money-key money-key--out" style="margin-left:10px" /> out</span></div>
        <div class="money-chart">
          {per.map(p => (
            <div class={`money-chart__col ${p.future ? "is-future" : ""}`} title={p.future ? `${monthName(p.m)}: not yet` : `${monthName(p.m)}: +${money(p.inn)} / −${money(p.out)}`}>
              <div class="money-chart__bars">
                <span class="money-chart__bar money-chart__bar--in" style={`height:${(p.inn / max) * 100}%`} />
                <span class="money-chart__bar money-chart__bar--out" style={`height:${(p.out / max) * 100}%`} />
              </div>
              <span class="small muted">{monthName(p.m)}</span>
              <span class="small" style={`font-weight:700;color:${p.inn - p.out >= 0 ? "#1A7F4B" : "var(--color-text-heading)"}`}>
                {p.future ? "–" : `${p.inn - p.out >= 0 ? "+" : "−"}${Math.round(Math.abs(p.inn - p.out))} €`}</span>
            </div>
          ))}
        </div>
      </section>
      <div class="grid-2" style="align-items:start">
        {([[1, "Where money came from"], [-1, "What it was spent on"]] as const).map(([sign, title]) => (
          <section class="card stack-s">
            <h3>{title} <span class="muted small">({year})</span></h3>
            {byCat(sign).map(([c, n]) => (
              <div class="row" style="flex-wrap:nowrap"><span class="small" style="flex:1">{c}</span><strong class="small">{money(n)}</strong></div>
            ))}
            {!byCat(sign).length && <p class="muted small">Nothing yet.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}

// ── Connect a bank account (not available yet) ──────────────────────────

/** Shown in the mockup (demo data on); with real access the list comes from Enable Banking */
const MOCK_BANKS = ["Sparkasse Aachen", "Stadtsparkasse München", "Frankfurter Sparkasse", "Volksbank / Raiffeisenbank", "Deutsche Bank", "Commerzbank", "GLS Bank", "Qonto", "N26 Business", "Other bank"];

function ConnectBank({ city, real, onClose }: { city: string; real: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [bank, setBank] = useState("");
  const [banks, setBanks] = useState<{ name: string; logo: string | null }[] | null>(real ? null : MOCK_BANKS.map(name => ({ name, logo: null })));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (real) listBanks("DE").then(setBanks).catch(e => { setBanks([]); setError(e instanceof Error ? e.message : String(e)); }); }, []);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = (banks ?? []).filter(b => words.every(w => b.name.toLowerCase().includes(w))).slice(0, 60);

  const go = async () => {
    if (!real) { toast("Connecting banks isn't available yet: the Enable Banking keys still need to be added to the Supabase secrets."); onClose(); return; }
    setBusy(true);
    try { location.href = await connectBank(cityId(city), bank); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };

  return (
    <Modal title={`Connect the bank account of OneAIM ${city}`} onClose={onClose}>
      <ol class="stack-s small" style="margin:0;padding-left:18px">
        <li>Pick the bank of the {city} account.</li>
        <li>You're sent to the bank's own login page and confirm with your TAN or banking app. Your online-banking password never reaches this website.</li>
        <li>Back here, transactions come in automatically several times a day. Read-only: no money can be moved from here.</li>
      </ol>
      <input class="input" placeholder="Search your bank, e.g. Sparkasse Aachen" value={q} onInput={e => setQ(e.currentTarget.value)} autoFocus />
      <div class="stack-s" style="max-height:260px;overflow-y:auto">
        {banks === null && <p class="muted small">Loading the list of banks…</p>}
        {list.map(b => (
          <button type="button" class={`slot ${bank === b.name ? "is-active" : ""}`} style="text-align:left;flex-direction:row;align-items:center;gap:10px" onClick={() => setBank(b.name)}>
            {b.logo && <img src={b.logo} alt="" width={22} height={22} style="object-fit:contain" />}<strong>{b.name}</strong>
          </button>
        ))}
        {banks !== null && !list.length && !error && <p class="muted small">No bank found{q ? ` for “${q}”` : ""}.</p>}
      </div>
      {error && <p class="field__error">{error}</p>}
      <p class="muted small">The bank asks to confirm the access again about every 180 days; you get an email before it runs out.</p>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={!bank || busy} onClick={go}>{busy ? "Opening the bank…" : `Continue to ${bank || "your bank"} →`}</button>
      </div>
    </Modal>
  );
}

/** Connection state of a city's account (real data) */
function BankConnectionBox({ city, bank, conn, onConnect }: { city: string; bank: BankView; conn?: BankConnection; onConnect: () => void }) {
  if (!bank.status) return <p class="muted small">Loading the bank connection…</p>;
  if (!bank.status.configured) {
    return (
      <section class="card row bank-connect">
        <div style="flex:1;min-width:0" class="stack-s">
          <strong style="color:var(--color-text-heading)">No bank account connected for OneAIM {city}</strong>
          <span class="muted small">Bank access isn't set up yet: the Enable Banking keys still need to be added to the Supabase secrets (see docs/supabase-setup.md). Then every city can connect its account here.</span>
        </div>
        <button class="btn btn--primary" onClick={onConnect}><IconPlus width={18} />Connect bank account</button>
      </section>
    );
  }
  if (conn?.status === "active") {
    const daysLeft = conn.valid_until ? Math.floor((Date.parse(conn.valid_until) - Date.now()) / 864e5) : null;
    return (
      <div class="stack-s">
        <div class="row">
          <span class="chip chip--green">● Connected: {conn.aspsp_name}</span>
          <span class="muted small" style="flex:1">
            {conn.accounts.length} account{conn.accounts.length === 1 ? "" : "s"}{conn.accounts[0]?.iban ? ` (${conn.accounts.map(a => a.iban ? `…${a.iban.slice(-4)}` : "").join(", ")})` : ""}
            {conn.last_sync_at ? ` · last sync ${fmtShort(conn.last_sync_at)}` : ""} · syncs automatically 4 times a day
            {conn.valid_until ? ` · access until ${fmtDate(conn.valid_until.slice(0, 10))}` : ""}
          </span>
          <button class="btn btn--ghost btn--sm" onClick={async () => {
            if (await confirmDialog({ title: "Disconnect the bank account?", danger: true, confirmLabel: "Disconnect",
              message: `Stop syncing the ${city} account? Transactions fetched so far stay.` }))
              act(() => disconnectBank(cityId(city)), "Bank account disconnected").then(bank.reload);
          }}>Disconnect</button>
        </div>
        {daysLeft !== null && daysLeft <= 14 && (
          <div class="card card--tint row small">
            <span style="flex:1">The bank access runs out in {Math.max(0, daysLeft)} day{daysLeft === 1 ? "" : "s"}. Confirm it again at the bank to keep syncing.</span>
            <button class="btn btn--primary btn--sm" onClick={onConnect}>Renew access</button>
          </div>
        )}
        {conn.last_error && <p class="small field__error">Last sync failed: {conn.last_error}</p>}
      </div>
    );
  }
  const why = conn?.status === "expired" ? `The access to ${conn.aspsp_name} ran out. Connect again to keep syncing.`
    : conn?.status === "error" ? `Connecting to ${conn.aspsp_name} didn't work${conn.last_error ? `: ${conn.last_error}` : ""}.`
    : conn?.status === "pending" ? `Connecting to ${conn.aspsp_name} was started but not finished at the bank.`
    : conn?.status === "disconnected" ? `The ${conn.aspsp_name} account was disconnected.`
    : `Connect the ${city} account once: transactions then come in automatically several times a day, and every payment shows up here to add its receipt.`;
  return (
    <section class="card row bank-connect">
      <div style="flex:1;min-width:0" class="stack-s">
        <strong style="color:var(--color-text-heading)">No bank account connected for OneAIM {city}</strong>
        <span class="muted small">{why}</span>
      </div>
      <button class="btn btn--primary" onClick={onConnect}><IconPlus width={18} />Connect bank account</button>
    </section>
  );
}
