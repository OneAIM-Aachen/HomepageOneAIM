// What the Finance pages work with: claims, transactions of the city accounts,
// categories with their tax area, and small helpers for amounts.
import type { BankConnection, BankStatus } from "../../../lib/bank";
import type { TeamMember } from "../../../lib/types";

export type Tab = "mine" | "overview" | "inbox" | "bank" | "year";

// ── Claims (money back for a member) ─────────────────────────────────────

export type ClaimStatus = "submitted" | "question" | "approved" | "paid" | "rejected";
export type Decision = "approve" | "question" | "reject";

export interface Receipt {
  name: string;
  /** Preview in this browser (mockup, or before the upload) */
  url?: string;
  /** Where the stored receipt is */
  path?: string;
  /** The chosen file, before the upload */
  file?: File;
}

export interface Claim {
  id: string;
  /** Who paid; with real data also their id in the team list */
  who: string;
  memberId?: string;
  city: string;
  amount: number;
  /** Day it was paid */
  date: string;
  what: string;
  project: string;
  category: string;
  receipt: Receipt;
  status: ClaimStatus;
  /** Question or reason of the approver, and the member's answer */
  note?: string;
  answer?: string;
  decidedBy?: string;
  iban: string;
  holder?: string;
  submittedAt: string;
  paidAt?: string;
}

/** What can be done with claims: saved in Supabase (real) or only in this page (mockup). True = it worked. */
export interface ClaimOps {
  real: boolean;
  isMine: (claim: Claim) => boolean;
  submit: (claim: Claim) => Promise<boolean>;
  remove: (claim: Claim) => Promise<boolean>;
  answer: (claim: Claim, text: string) => Promise<boolean>;
  decide: (claim: Claim, decision: Decision, note?: string) => Promise<boolean>;
  markPaid: (claims: Claim[]) => Promise<boolean>;
}

/** Neither paid nor rejected */
export const isOpenClaim = (claim: Claim) => claim.status !== "paid" && claim.status !== "rejected";

// ── Transactions of the city accounts ────────────────────────────────────

type TxKind = "card" | "transfer" | "debit" | "income" | "booking";

export interface Tx {
  id: string;
  city: string;
  date: string;
  counterparty: string;
  purpose: string;
  /** Above 0: money in, below 0: money out */
  amount: number;
  kind: TxKind;
  receipt?: Receipt;
  category?: string;
  project?: string;
  /** Pays back this claim */
  claimId?: string;
  /** Member who was asked for the receipt */
  requestedFrom?: string;
}

export const KIND_LABEL: Record<TxKind, string> = {
  card: "Card payment",
  transfer: "Transfer",
  debit: "Direct debit",
  income: "Incoming",
  booking: "Booking",
};

/** Every payment needs a receipt, money coming in doesn't */
export const lacksReceipt = (tx: Tx) => !tx.receipt && tx.kind !== "income";
export const lacksCategory = (tx: Tx) => !tx.category;

/** Real bank data (empty with demo data): provider status, connection per city, who may see it */
export interface BankView {
  status: BankStatus | null;
  connections: BankConnection[];
  /** City → is the signed-in person finance for it (presidents, Finance & Legal lead)? */
  finance: Record<string, boolean>;
  reload: () => void;
}

// ── Categories and tax areas ─────────────────────────────────────────────

export type Area = "Ideeller Bereich" | "Vermögensverwaltung" | "Zweckbetrieb" | "Wirtschaftlicher Geschäftsbetrieb";

export const AREAS: { name: Area; description: string }[] = [
  { name: "Ideeller Bereich", description: "Non-profit core: donations, membership fees, general costs" },
  { name: "Vermögensverwaltung", description: "Asset management: interest" },
  { name: "Zweckbetrieb", description: "Purpose-related operations: programs and their fees" },
  { name: "Wirtschaftlicher Geschäftsbetrieb", description: "Commercial activities: e.g. some sponsoring, merchandise" },
];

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
export const areaOf = (category: string): Area | undefined => CATEGORIES[category]?.area;

const categoryNames = Object.keys(CATEGORIES);
export const INCOME_CATEGORIES = categoryNames.filter(name => CATEGORIES[name]!.income);
export const EXPENSE_CATEGORIES = categoryNames.filter(name => !CATEGORIES[name]!.income);

// ── Cities and people ────────────────────────────────────────────────────

/** City name → location id in the database */
export const cityId = (city: string) => city.toLowerCase();

/** Who may approve claims of a city: the head of Finance & Legal and the presidents of that city */
export function approversOf(team: TeamMember[], departments: { id: string; name: string }[], city: string) {
  const financeDepartments = new Set(departments.filter(d => /finance/i.test(d.name)).map(d => d.id));
  const mayApprove = (m: TeamMember) => {
    if (m.role === "president" || m.role === "co_president") return true;
    return m.role === "lead" && !!m.departmentId && financeDepartments.has(m.departmentId);
  };
  return team.filter(m => m.status === "active" && m.city === city && mayApprove(m));
}

// ── Amounts, numbers, days ───────────────────────────────────────────────

/** Colour of money coming in */
export const GREEN = "#1A7F4B";

const euro = new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR" });
export const money = (amount: number) => euro.format(amount);

export const sumAmounts = (list: { amount: number }[]) => list.reduce((sum, x) => sum + x.amount, 0);
export const moneyIn = (txs: Tx[]) => sumAmounts(txs.filter(tx => tx.amount > 0));
/** Below 0 (or 0) */
export const moneyOut = (txs: Tx[]) => sumAmounts(txs.filter(tx => tx.amount < 0));

/** Sum per project, category, …; in the order they first appear */
export function sumPer(txs: Tx[], keyOf: (tx: Tx) => string): Map<string, number> {
  const sums = new Map<string, number>();
  for (const tx of txs) sums.set(keyOf(tx), (sums.get(keyOf(tx)) ?? 0) + tx.amount);
  return sums;
}

export const maskIban = (iban: string) => `${iban.slice(0, 4)} •••• •••• ${iban.replace(/\s/g, "").slice(-4)}`;

/** Start of the receipt numbers of a city and year: "AA-2026" */
export const numberPrefix = (city: string, year: string) => `${city.slice(0, 2).toUpperCase()}-${year}`;

/** All entries of a city and year by date, each with its receipt number: the same in the cash book and the spreadsheet */
export function numberedEntries(txs: Tx[], city: string, year: string): (Tx & { no: string })[] {
  const byDate = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  return byDate.map((tx, i) => ({ ...tx, no: `${numberPrefix(city, year)}-${String(i + 1).padStart(3, "0")}` }));
}

/** Day (UTC) as "2026-12-14", for files and what the mockup saves */
export const utcToday = () => new Date().toISOString().slice(0, 10);

let lastId = 100;
/** Id for what is only kept in this page */
export const nextId = (prefix: string) => `${prefix}${++lastId}`;
