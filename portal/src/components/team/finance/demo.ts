// Made-up finance data for demo mode. Everything typed in there stays in this
// page: nothing is saved, no emails are sent and no money is moved.
import type { SavedIban } from "../../../lib/bank";
import type { Claim, Tx } from "./model";

const CONNECT_AACHEN = "AIM Connect Aachen – SS 27";
const CONNECT_FRANKFURT = "AIM Connect Frankfurt – SS 28";

/** Claims and transactions; `me` is the signed-in person */
export function demoData(me: string): { claims: Claim[]; txs: Tx[] } {
  const claims: Claim[] = [
    {
      id: "c1", who: me, city: "Aachen", amount: 48.6, date: "2026-11-06", what: "Pizza for the interview day",
      project: CONNECT_AACHEN, category: "Food & drinks", receipt: { name: "pizza-hut-receipt.jpg" }, status: "paid",
      iban: "DE89370400440532013000", submittedAt: "2026-11-06", paidAt: "2026-11-09",
    },
    {
      id: "c2", who: me, city: "Aachen", amount: 23.9, date: "2026-11-11", what: "Name badges and markers",
      project: "General", category: "Printing & marketing", receipt: { name: "staples-2026-11-11.pdf" }, status: "submitted",
      iban: "DE89370400440532013000", submittedAt: "2026-11-11",
    },
    {
      id: "c3", who: "Eric Hölpes", city: "Aachen", amount: 112.4, date: "2026-11-08",
      what: "Train tickets Aachen–Cologne, company visit (2 people)",
      project: CONNECT_AACHEN, category: "Travel", receipt: { name: "db-ticket.pdf" }, status: "submitted",
      iban: "DE12500105170648489890", submittedAt: "2026-11-10",
    },
    {
      id: "c4", who: "Maren Raab", city: "Munich", amount: 35.0, date: "2026-11-02", what: "Coffee and snacks, info evening",
      project: "General", category: "Food & drinks", receipt: { name: "IMG_2231.jpg" }, status: "question",
      note: "The receipt shows €53.00 – which is right?",
      iban: "DE02120300000000202051", submittedAt: "2026-11-03",
    },
    {
      id: "c5", who: "Nick Breit", city: "Munich", amount: 19.99, date: "2026-10-28", what: "Canva Pro, 1 month",
      project: "General", category: "Software & tools", receipt: { name: "canva-invoice-oct.pdf" }, status: "approved",
      iban: "DE02100500000054540402", submittedAt: "2026-10-29",
    },
    {
      id: "c6", who: "Paul Rössler", city: "Frankfurt", amount: 64.2, date: "2026-11-05", what: "Drinks for the kick-off",
      project: CONNECT_FRANKFURT, category: "Food & drinks", receipt: { name: "rewe-bon.jpg" }, status: "approved",
      iban: "DE02300209000106531065", submittedAt: "2026-11-06",
    },
  ];
  const txs: Tx[] = [
    {
      id: "t1", city: "Aachen", date: "2026-11-12", counterparty: "Raumbuchung RWTH", purpose: "Rechnung 2026-4471 Seminarraum",
      amount: -150, kind: "transfer", receipt: { name: "rwth-rechnung-4471.pdf" }, category: "Room rent", project: CONNECT_AACHEN,
    },
    {
      id: "t2", city: "Aachen", date: "2026-11-10", counterparty: "AMAZON EU S.A R.L.", purpose: "Kartenzahlung Visa Debit",
      amount: -37.98, kind: "card", requestedFrom: "Eric Hölpes",
    },
    {
      id: "t3", city: "Aachen", date: "2026-11-09", counterparty: me, purpose: "Auslagenerstattung Pizza Interviewtag",
      amount: -48.6, kind: "transfer", claimId: "c1", receipt: { name: "pizza-hut-receipt.jpg" }, category: "Food & drinks",
      project: CONNECT_AACHEN,
    },
    {
      id: "t4", city: "Aachen", date: "2026-11-07", counterparty: "Mia Schulz", purpose: "Teilnahmegebuehr AIM Connect SS27",
      amount: 50, kind: "income", category: "Participation fees", project: CONNECT_AACHEN,
    },
    {
      id: "t5", city: "Aachen", date: "2026-11-07", counterparty: "Jonas Weber", purpose: "Teilnahmebeitrag Connect",
      amount: 50, kind: "income",
    },
    {
      id: "t6", city: "Aachen", date: "2026-11-03", counterparty: "Medtech GmbH",
      purpose: "Sponsoring AIM Connect WS26/27 lt. Vertrag",
      amount: 1500, kind: "income", receipt: { name: "sponsoring-vertrag-medtech.pdf" }, category: "Sponsoring",
    },
    {
      id: "t7", city: "Aachen", date: "2026-11-01", counterparty: "Sparkasse Aachen", purpose: "Kontofuehrung 10/2026",
      amount: -6.9, kind: "debit", receipt: { name: "kontoauszug-10-2026.pdf" }, category: "Bank fees",
    },
    {
      id: "t8", city: "Aachen", date: "2026-10-30", counterparty: "CANVA* 104588", purpose: "Kartenzahlung",
      amount: -11.99, kind: "card",
    },
    {
      id: "t9", city: "Munich", date: "2026-11-08", counterparty: "Edeka München", purpose: "Kartenzahlung",
      amount: -82.15, kind: "card", requestedFrom: "Maren Raab",
    },
    {
      id: "t10", city: "Munich", date: "2026-11-04", counterparty: "TUM Raumvergabe", purpose: "Miete Hörsaal Infoabend",
      amount: -90, kind: "transfer", receipt: { name: "tum-raum.pdf" }, category: "Room rent",
    },
    {
      id: "t11", city: "Munich", date: "2026-11-01", counterparty: "Spende Familie Huber", purpose: "Spende OneAIM",
      amount: 200, kind: "income", category: "Donations",
    },
    {
      id: "t12", city: "Frankfurt", date: "2026-11-06", counterparty: "Flyeralarm", purpose: "Rechnung 99812 Flyer",
      amount: -54.3, kind: "transfer", receipt: { name: "flyeralarm-99812.pdf" }, category: "Printing & marketing",
      project: CONNECT_FRANKFURT,
    },
  ];
  return { claims, txs };
}

/** The saved bank account every visit starts with */
export const demoIban = (me: string): SavedIban =>
  ({ id: "demo-iban", iban: "DE89370400440532013000", holder: me, label: "Sparkasse" });

// ── Balances and earlier months ──────────────────────────────────────────

const OPENING: Record<string, number> = { Aachen: 2480.55, Munich: 1320.1, Frankfurt: 640 };
/** Balance of the city's account before the made-up transactions */
export const demoOpening = (city: string) => OPENING[city] ?? 0;

/** Money in and out per month (Jan – Dec); the made-up transactions are added on top */
const HISTORY: Record<string, [moneyIn: number, moneyOut: number][]> = {
  "2025": [
    [0, 18], [320, 140], [450, 380], [60, 90], [180, 120], [510, 470],
    [140, 60], [0, 25], [400, 310], [880, 620], [260, 340], [120, 410],
  ],
  "2026": [
    [0, 22], [350, 160], [520, 410], [80, 75], [210, 150], [420, 310],
    [150, 95], [0, 42], [380, 260], [900, 540], [0, 0], [0, 0],
  ],
};

/** The history is the one of Aachen; the other cities have less */
function shareOf(city: string): number {
  if (city === "Aachen") return 1;
  return city === "Munich" ? 0.7 : 0.4;
}

/** `month`: 0 = January */
export function demoMonth(city: string, year: string, month: number): { moneyIn: number; moneyOut: number } {
  const [moneyIn, moneyOut] = HISTORY[year]?.[month] ?? [0, 0];
  return { moneyIn: moneyIn * shareOf(city), moneyOut: moneyOut * shareOf(city) };
}

/** Balance on 1 January of the year */
export function demoYearOpening(city: string, year: string): number {
  const result = (y: string) =>
    (HISTORY[y] ?? []).reduce((sum, [moneyIn, moneyOut]) => sum + (moneyIn - moneyOut) * shareOf(city), 0);
  const opening2026 = demoOpening(city) - result("2026");
  return year === "2025" ? opening2026 - result("2025") : opening2026;
}

/** Typical categories the history is split into, with their share */
export const HISTORY_CATEGORIES: Record<"in" | "out", [category: string, share: number][]> = {
  in: [["Participation fees", 0.7], ["Sponsoring", 0.2], ["Donations", 0.1]],
  out: [["Food & drinks", 0.4], ["Room rent", 0.3], ["Printing & marketing", 0.2], ["Software & tools", 0.1]],
};
