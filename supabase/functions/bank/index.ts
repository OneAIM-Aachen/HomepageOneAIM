// supabase/functions/bank
//
// Read-only bank access per city through Enable Banking (PSD2 account
// information). Keys: Supabase secrets ENABLE_BANKING_APP_ID and
// ENABLE_BANKING_PRIVATE_KEY (the .pem content), see docs/supabase-setup.md.
// • status                                       (team) are the keys set?
// • banks {country?}                             (finance) banks to pick from
// • connect {location_id, aspsp_name, redirect_url}  (finance of that city)
//   returns the bank's login URL; the treasurer confirms there with TAN/app
// • callback {code?, state, error?}              (finance of that city) after the bank
//   redirected back to the team area's /bank-callback: creates the session, first sync
// • disconnect {location_id}                     (finance of that city)
// • sync_all                                     (timer job with its key, or team; 4× a day) skips
//   connections synced within the last 5 hours (banks allow ~4 fetches a day)
//
// "Finance" = presidents, co-presidents and the lead of the Finance & Legal
// department (SQL function is_finance).

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { callerClient, cronOrTeam } from "../_shared/access.ts";
import { cors, errText, json } from "../_shared/http.ts";
import { signJwt } from "./jwt.ts";

const API = "https://api.enablebanking.com";
const DAY_MS = 24 * 3600 * 1000;
const MIN_SYNC_GAP_MS = 5 * 3600 * 1000;

// ── Enable Banking API ───────────────────────────────────────────────────

class Bank {
  private constructor(private jwt: string) {}

  static configured() {
    return !!(Deno.env.get("ENABLE_BANKING_APP_ID") && Deno.env.get("ENABLE_BANKING_PRIVATE_KEY"));
  }

  static async create(): Promise<Bank> {
    const appId = Deno.env.get("ENABLE_BANKING_APP_ID");
    const key = Deno.env.get("ENABLE_BANKING_PRIVATE_KEY");
    if (!appId || !key) throw new Error("bank_not_configured");
    // Secrets set as one line keep "\n" literally
    return new Bank(await signJwt(appId.trim(), key.replace(/\\n/g, "\n").trim()));
  }

  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.jwt}`, "Content-Type": "application/json", Accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      const reason = out.message ?? out.error ?? JSON.stringify(out).slice(0, 200);
      throw new Error(`Enable Banking ${res.status}: ${reason}`);
    }
    return out as T;
  }
}

// ── Sync ─────────────────────────────────────────────────────────────────

interface EbAmount { amount: string; currency: string }
interface EbBalances { balances: { balance_amount: EbAmount; balance_type: string }[] }
interface EbTransactions { transactions: EbTransaction[]; continuation_key?: string | null }
interface EbTransaction {
  entry_reference?: string | null;
  transaction_amount: EbAmount;
  credit_debit_indicator: string;
  status: string;
  booking_date?: string;
  value_date?: string;
  transaction_date?: string;
  creditor?: { name?: string } | null;
  debtor?: { name?: string } | null;
  remittance_information?: string[] | null;
}

/** A row of bank_connections: the bank account(s) of a city */
// deno-lint-ignore no-explicit-any
type Connection = any;

/** Kinds of balance, the best one first: closing booked, then available and expected ones */
const BALANCE_TYPES = ["CLBD", "ITAV", "CLAV", "XPCD", "ITBD"];

async function hash(s: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(digest.slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
}

/** A transaction as a row of bank_transactions; null for one that isn't booked yet or has no date */
async function transactionRow(t: EbTransaction, location: string, accountUid: string) {
  if (t.status && t.status !== "BOOK") return null;
  const isExpense = t.credit_debit_indicator === "DBIT";
  const amount = Math.abs(Number(t.transaction_amount.amount)) * (isExpense ? -1 : 1);
  const bookingDate = t.booking_date ?? t.value_date ?? t.transaction_date;
  if (!bookingDate) return null;

  const counterparty = (isExpense ? t.creditor?.name : t.debtor?.name) ?? "";
  const purpose = (t.remittance_information ?? []).join(" ").trim();
  return {
    location_id: location,
    account_uid: accountUid,
    external_id: t.entry_reference || await hash(`${bookingDate}|${amount}|${counterparty}|${purpose}`),
    booking_date: bookingDate,
    value_date: t.value_date ?? null,
    amount,
    currency: t.transaction_amount.currency,
    counterparty,
    purpose,
    raw: t,
  };
}

/** Saves the booked transactions of one account, page by page; known ones are left alone */
async function syncTransactions(
  db: SupabaseClient, bank: Bank, location: string, accountUid: string, dateFrom: string | null,
) {
  let nextPage: string | null = null;
  do {
    // Without a start date: as far back as the bank allows
    const query = new URLSearchParams(dateFrom ? { date_from: dateFrom } : { strategy: "longest" });
    if (nextPage) query.set("continuation_key", nextPage);
    const page: EbTransactions = await bank.call("GET", `/accounts/${accountUid}/transactions?${query}`);
    const rows = [];
    for (const t of page.transactions ?? []) {
      const row = await transactionRow(t, location, accountUid);
      if (row) rows.push(row);
    }
    if (rows.length) {
      const { error } = await db.from("bank_transactions")
        .upsert(rows, { onConflict: "account_uid,external_id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
    nextPage = page.continuation_key ?? null;
  } while (nextPage);
}

async function syncConnection(db: SupabaseClient, bank: Bank, connection: Connection) {
  // From a few days before the last booked transaction (late bookings)
  const { data: last } = await db.from("bank_transactions").select("booking_date")
    .eq("location_id", connection.location_id).order("booking_date", { ascending: false }).limit(1).maybeSingle();
  const dateFrom = last ? new Date(Date.parse(last.booking_date) - 7 * DAY_MS).toISOString().slice(0, 10) : null;

  let balance: number | null = null;
  let currency: string | null = null;
  for (const account of (connection.accounts ?? []) as { uid: string }[]) {
    const { balances } = await bank.call<EbBalances>("GET", `/accounts/${account.uid}/balances`);
    const best = BALANCE_TYPES.map(type => balances?.find(b => b.balance_type === type)).find(Boolean) ?? balances?.[0];
    if (best) {
      balance = (balance ?? 0) + Number(best.balance_amount.amount);
      currency = best.balance_amount.currency;
    }
    await syncTransactions(db, bank, connection.location_id, account.uid, dateFrom);
  }

  const now = new Date().toISOString();
  await db.from("bank_connections")
    .update({ balance, currency, balance_at: now, last_sync_at: now, last_error: null }).eq("id", connection.id);
}

/** Syncs one connection; a problem is saved with it (the finance page shows it) instead of stopping. Did it work? */
async function trySync(db: SupabaseClient, bank: Bank, connection: Connection): Promise<boolean> {
  try {
    await syncConnection(db, bank, connection);
    return true;
  } catch (e) {
    await db.from("bank_connections").update({ last_error: errText(e) }).eq("id", connection.id);
    return false;
  }
}

/** sync_all: every active connection that is due */
async function syncAll(db: SupabaseClient): Promise<Response> {
  const { data: connections } = await db.from("bank_connections").select("*").eq("status", "active");
  const due = (connections ?? [])
    .filter(c => !c.last_sync_at || Date.now() - Date.parse(c.last_sync_at) > MIN_SYNC_GAP_MS);
  if (!due.length) return json({ synced: 0 });

  const bank = await Bank.create();
  let synced = 0;
  let failed = 0;
  for (const connection of due) {
    const consentEnded = connection.valid_until && Date.parse(connection.valid_until) < Date.now();
    if (consentEnded) {
      await db.from("bank_connections").update({ status: "expired" }).eq("id", connection.id);
      continue;
    }
    if (await trySync(db, bank, connection)) synced++;
    else failed++;
  }
  return json({ synced, failed });
}

// ── Connecting a bank account ────────────────────────────────────────────

/** Asks the bank for access to the accounts; the answer has the address where the treasurer logs in */
async function requestAccess(bank: Bank, aspsp: { name: string; country: string }, state: string, redirectUrl: string) {
  const askFor = (days: number) => bank.call<{ url: string }>("POST", "/auth", {
    access: { valid_until: new Date(Date.now() + days * DAY_MS).toISOString() },
    aspsp,
    state,
    redirect_url: redirectUrl,
    psu_type: "business",
    language: "de",
  });
  // Some banks allow less than 180 days: then ask for 90
  return await askFor(180).catch(() => askFor(90));
}

/** Who is connecting the account: "Anna Müller (Aachen)" */
async function nameOf(db: SupabaseClient, user: { id: string; email?: string }): Promise<string> {
  const { data: member } = await db.from("team_members").select("name, locations(name)").eq("user_id", user.id).maybeSingle();
  if (!member) return user.email ?? "Team";
  const city = (member.locations as { name?: string } | null)?.name ?? "";
  return `${member.name} (${city})`;
}

// deno-lint-ignore no-explicit-any
async function connect(db: SupabaseClient, user: { id: string; email?: string }, input: any): Promise<Response> {
  const name = String(input.aspsp_name ?? "").trim();
  const country = String(input.aspsp_country ?? "DE");
  const redirectUrl = String(input.redirect_url ?? "");
  if (!name || !/^https?:\/\/[^/]+\/bank-callback$/.test(redirectUrl)) return json({ error: "missing_field" }, 400);

  const bank = await Bank.create();
  const state = crypto.randomUUID();
  const access = await requestAccess(bank, { name, country }, state, redirectUrl);
  const { error } = await db.from("bank_connections").upsert({
    location_id: String(input.location_id ?? ""),
    status: "pending",
    aspsp_name: name,
    aspsp_country: country,
    auth_state: state,
    connected_by: await nameOf(db, user),
    last_error: null,
  }, { onConflict: "location_id" });
  if (error) throw new Error(error.message);
  return json({ url: access.url });
}

/** The bank sent the treasurer back: creates the session and fetches the transactions for the first time */
// deno-lint-ignore no-explicit-any
async function finishConnecting(db: SupabaseClient, connection: Connection, input: any): Promise<Response> {
  const locationId = connection.location_id;
  if (input.error || !input.code) {
    await db.from("bank_connections").update({
      status: connection.session_id ? "active" : "error",
      auth_state: null,
      last_error: String(input.error_description ?? input.error ?? "cancelled"),
    }).eq("id", connection.id);
    return json({ error: "bank_cancelled", location_id: locationId }, 400);
  }

  const bank = await Bank.create();
  // deno-lint-ignore no-explicit-any
  const session = await bank.call<any>("POST", "/sessions", { code: String(input.code) });
  // A new connection replaces the old session of this city
  if (connection.session_id && connection.session_id !== session.session_id) await endSession(bank, connection.session_id);

  const accounts = (session.accounts ?? []).map(
    (a: { uid: string; account_id?: { iban?: string }; name?: string; currency?: string }) => ({
      uid: a.uid,
      iban: a.account_id?.iban ?? null,
      name: a.name ?? null,
      currency: a.currency ?? null,
    }),
  );
  const { data: updated, error } = await db.from("bank_connections").update({
    status: "active",
    session_id: session.session_id,
    accounts,
    valid_until: session.access?.valid_until ?? null,
    auth_state: null,
    last_error: null,
  }).eq("id", connection.id).select("*").single();
  if (error) throw new Error(error.message);
  await trySync(db, bank, updated);
  return json({ ok: true, location_id: locationId, accounts: accounts.length });
}

/** Ends our access at the bank; it also runs out by itself, so a failure doesn't matter */
const endSession = (bank: Bank, sessionId: string) =>
  bank.call("DELETE", `/sessions/${sessionId}`).catch(() => undefined);

async function disconnect(db: SupabaseClient, location: string): Promise<Response> {
  const { data: connection } = await db.from("bank_connections").select("*").eq("location_id", location).maybeSingle();
  if (!connection) return json({ ok: true });
  if (connection.session_id) {
    const bank = await Bank.create().catch(() => null);   // without keys there is nothing to end
    if (bank) await endSession(bank, connection.session_id);
  }
  await db.from("bank_connections").update({ status: "disconnected", session_id: null, auth_state: null })
    .eq("id", connection.id);
  return json({ ok: true });
}

// ── Requests ─────────────────────────────────────────────────────────────

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const input = await req.json().catch(() => ({}));
  const action = String(input.action ?? "");
  const location = String(input.location_id ?? "");
  const notAllowed = () => json({ error: "not_allowed" }, 403);

  try {
    // ── Timer job or team
    if (action === "sync_all") {
      if (!(await cronOrTeam(req, db))) return notAllowed();
      return await syncAll(db);
    }

    // ── Everything else: signed in, then team or finance people
    const { jwt, caller } = callerClient(req);
    const { data: { user } } = await caller.auth.getUser(jwt);
    if (!user) return notAllowed();
    const hasFinanceRole = async (city: string | null) =>
      (await caller.rpc("is_finance", { p_location: city })).data === true;

    if (action === "status") {
      const { data: isTeam } = await caller.rpc("is_team");
      if (isTeam !== true) return notAllowed();
      return json({ configured: Bank.configured() });
    }

    if (action === "banks") {
      if (!(await hasFinanceRole(null))) return notAllowed();
      const bank = await Bank.create();
      const country = /^[A-Z]{2}$/.test(String(input.country ?? "")) ? input.country : "DE";
      const { aspsps } = await bank.call<{ aspsps?: { name: string; country: string; logo?: string }[] }>(
        "GET", `/aspsps?country=${country}&service=AIS`,
      );
      return json({ banks: (aspsps ?? []).map(b => ({ name: b.name, country: b.country, logo: b.logo ?? null })) });
    }

    if (action === "connect") {
      if (!(await hasFinanceRole(location))) return notAllowed();
      return await connect(db, user, input);
    }

    if (action === "callback") {
      const { data: connection } = await db.from("bank_connections").select("*")
        .eq("auth_state", String(input.state ?? "")).maybeSingle();
      if (!connection) return json({ error: "bank_link_invalid" }, 400);
      if (!(await hasFinanceRole(connection.location_id))) return notAllowed();
      return await finishConnecting(db, connection, input);
    }

    if (action === "disconnect") {
      if (!(await hasFinanceRole(location))) return notAllowed();
      return await disconnect(db, location);
    }

    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    const message = errText(e);
    return json({ error: message }, message === "bank_not_configured" ? 409 : 500);
  }
});
