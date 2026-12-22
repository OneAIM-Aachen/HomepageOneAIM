// Bank access (read-only, Enable Banking / PSD2) for the Finance area.
// Keys and bank sessions stay on the server (edge function "bank");
// the portal reads connection status and transactions of the cities the
// signed-in person is finance for (presidents, Finance & Legal lead).
import { callFunction, check, loadRows, supabase } from "./supabase";

export interface BankStatus { configured: boolean }

export interface BankConnection {
  id: string;
  location_id: string;
  status: "pending" | "active" | "expired" | "error" | "disconnected";
  aspsp_name: string;
  accounts: { uid: string; iban: string | null; name: string | null; currency: string | null }[];
  valid_until: string | null;
  balance: number | null;
  currency: string | null;
  last_sync_at: string | null;
  last_error: string | null;
  connected_by: string | null;
}

export interface BankTransaction {
  id: string;
  location_id: string;
  booking_date: string;
  amount: number;
  currency: string;
  counterparty: string;
  purpose: string;
}

const BANK_CALLBACK_PATH = "/bank-callback";

const MESSAGES = {
  not_allowed: "Only the presidents and the head of Finance & Legal can do this.",
  bank_not_configured: "Bank access isn't set up yet: the Enable Banking keys are missing in the Supabase secrets.",
  bank_link_invalid: "This bank link is not valid any more. Please start connecting again.",
  bank_cancelled: "Connecting was cancelled at the bank.",
};
const call = <T>(body: object) => callFunction<T>("bank", body, { messages: MESSAGES });

/** Are the Enable Banking keys set (Supabase secrets, see docs/supabase-setup.md)? */
export const bankStatus = () => call<BankStatus>({ action: "status" });

/** Is the signed-in person finance for this city (or any city when location is null)? */
export async function isFinance(location: string | null): Promise<boolean> {
  const { data } = await supabase.rpc("is_finance", { p_location: location });
  return data === true;
}

interface Bank { name: string; country: string; logo: string | null }

export const listBanks = (country = "DE") =>
  call<{ banks: Bank[] }>({ action: "banks", country }).then(r => r.banks);

/** Starts the bank login; returns the URL of the bank's page */
export const connectBank = (locationId: string, aspspName: string) =>
  call<{ url: string }>({
    action: "connect", location_id: locationId, aspsp_name: aspspName,
    redirect_url: `${location.origin}${BANK_CALLBACK_PATH}`,
  }).then(r => r.url);

/** What the bank's page adds to the address when it sends the person back */
interface BankCallback {
  code?: string | null;
  state?: string | null;
  error?: string | null;
  error_description?: string | null;
}

export const finishBankLogin = (callback: BankCallback) =>
  call<{ ok: true; location_id: string; accounts: number }>({ action: "callback", ...callback });

export const disconnectBank = (locationId: string) =>
  call<{ ok: true }>({ action: "disconnect", location_id: locationId });

export async function loadBankData(): Promise<{ connections: BankConnection[]; transactions: BankTransaction[] }> {
  const rows = await loadRows({
    connections: supabase.from("bank_connections").select("*"),
    transactions: supabase.from("bank_transactions")
      .select("id, location_id, booking_date, amount, currency, counterparty, purpose")
      .order("booking_date", { ascending: false }).limit(5000),
  });
  return {
    connections: rows.connections.map((c: BankConnection) => ({ ...c, balance: c.balance === null ? null : Number(c.balance) })),
    transactions: rows.transactions.map((t: BankTransaction) => ({ ...t, amount: Number(t.amount) })),
  };
}

// ── Saved IBANs of the signed-in member (for reimbursements) ─────────────

export interface SavedIban { id: string; iban: string; holder: string; label: string | null }

/** Removes spaces, upper case: "de89 3704 …" → "DE893704…" */
export const normalizeIban = (s: string) => s.replace(/\s+/g, "").toUpperCase();

/** Groups of four for display: DE89 3704 0044 0532 0130 00 */
export const formatIban = (s: string) => normalizeIban(s).replace(/(.{4})/g, "$1 ").trim();

/** Checks format and check digits (ISO 13616, mod 97) */
export function ibanValid(s: string): boolean {
  const iban = normalizeIban(s);
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  if (iban.startsWith("DE") && iban.length !== 22) return false;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

export async function loadMyIbans(memberId: string): Promise<SavedIban[]> {
  return check(await supabase.from("member_bank_accounts")
    .select("id, iban, holder, label").eq("member_id", memberId).order("created_at")) as SavedIban[];
}

export async function saveIban(memberId: string, iban: string, holder: string, label?: string): Promise<SavedIban> {
  const row = { member_id: memberId, iban: normalizeIban(iban), holder: holder.trim(), label: label?.trim() || null };
  return check(await supabase.from("member_bank_accounts")
    .upsert(row, { onConflict: "member_id,iban" }).select("id, iban, holder, label").single()) as SavedIban;
}

export async function deleteIban(id: string): Promise<true> {
  check(await supabase.from("member_bank_accounts").delete().eq("id", id));
  return true;
}
