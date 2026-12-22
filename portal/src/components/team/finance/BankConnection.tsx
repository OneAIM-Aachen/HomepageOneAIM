// Connection of a city's bank account (Enable Banking): its state, and choosing the bank.
import { useEffect, useState } from "preact/hooks";
import { connectBank, disconnectBank, listBanks, type BankConnection } from "../../../lib/bank";
import { fmtDate, fmtShort, plural } from "../../../lib/fields";
import { friendlyError } from "../../../lib/supabase";
import { act, confirmDialog, Modal, toast } from "../../ui/Ui";
import { IconPlus } from "../../ui/Icons";
import { cityId, type BankView } from "./model";

const DAY = 24 * 60 * 60 * 1000;
const RENEW_DAYS = 14;

/** Connected (with renewing and disconnecting), or why not and a button to connect */
export function BankConnectionBox({ city, bank, connection, onConnect }: {
  city: string; bank: BankView; connection?: BankConnection; onConnect: () => void;
}) {
  const configured = !!bank.status?.configured;
  if (configured && connection?.status === "active") {
    return <Connected city={city} connection={connection} onConnect={onConnect} onDisconnected={bank.reload} />;
  }
  return (
    <section class="card row bank-connect">
      <div style="flex:1;min-width:0" class="stack-s">
        <strong style="color:var(--color-text-heading)">No bank account connected for OneAIM {city}</strong>
        <span class="muted small">{whyNotConnected(city, configured, connection)}</span>
      </div>
      <button class="btn btn--primary" onClick={onConnect}><IconPlus width={18} />Connect bank account</button>
    </section>
  );
}

function whyNotConnected(city: string, configured: boolean, connection?: BankConnection): string {
  if (!configured) {
    return "Bank access isn't set up yet: the Enable Banking keys still need to be added to the Supabase secrets (see "
      + "docs/supabase-setup.md). Then every city can connect its account here.";
  }
  const bank = connection?.aspsp_name;
  switch (connection?.status) {
    case "expired": return `The access to ${bank} ran out. Connect again to keep syncing.`;
    case "error": return `Connecting to ${bank} didn't work${connection.last_error ? `: ${connection.last_error}` : ""}.`;
    case "pending": return `Connecting to ${bank} was started but not finished at the bank.`;
    case "disconnected": return `The ${bank} account was disconnected.`;
    default: return `Connect the ${city} account once: transactions then come in automatically several times a day, and every `
      + "payment shows up here to add its receipt.";
  }
}

function Connected({ city, connection, onConnect, onDisconnected }: {
  city: string; connection: BankConnection; onConnect: () => void; onDisconnected: () => void;
}) {
  const daysLeft = connection.valid_until ? Math.floor((Date.parse(connection.valid_until) - Date.now()) / DAY) : null;
  const disconnect = async () => {
    const sure = await confirmDialog({
      title: "Disconnect the bank account?",
      message: `Stop syncing the ${city} account? Transactions fetched so far stay.`,
      confirmLabel: "Disconnect",
      danger: true,
    });
    if (!sure) return;
    await act(() => disconnectBank(cityId(city)), "Bank account disconnected");
    onDisconnected();
  };
  return (
    <div class="stack-s">
      <div class="row">
        <span class="chip chip--green">● Connected: {connection.aspsp_name}</span>
        <span class="muted small" style="flex:1">{connectionDetails(connection)}</span>
        <button class="btn btn--ghost btn--sm" onClick={disconnect}>Disconnect</button>
      </div>
      {daysLeft !== null && daysLeft <= RENEW_DAYS && (
        <div class="card card--tint row small">
          <span style="flex:1">
            The bank access runs out in {plural(Math.max(0, daysLeft), "day")}. Confirm it again at the bank to keep syncing.
          </span>
          <button class="btn btn--primary btn--sm" onClick={onConnect}>Renew access</button>
        </div>
      )}
      {connection.last_error && <p class="small field__error">Last sync failed: {connection.last_error}</p>}
    </div>
  );
}

/** "2 accounts (…1234, …5678) · last sync 14 Dec · syncs automatically 4 times a day · access until 3 May 2027" */
function connectionDetails({ accounts, last_sync_at, valid_until }: BankConnection): string {
  const ibans = accounts.map(a => (a.iban ? `…${a.iban.slice(-4)}` : "")).join(", ");
  return [
    plural(accounts.length, "account") + (accounts[0]?.iban ? ` (${ibans})` : ""),
    last_sync_at && `last sync ${fmtShort(last_sync_at)}`,
    "syncs automatically 4 times a day",
    valid_until && `access until ${fmtDate(valid_until.slice(0, 10))}`,
  ].filter(Boolean).join(" · ");
}

// ── Choosing the bank ────────────────────────────────────────────────────

interface BankChoice { name: string; logo: string | null }

/** Shown where no bank can be connected (mockup, or keys missing); otherwise the list comes from Enable Banking */
const EXAMPLE_BANKS: BankChoice[] = [
  "Sparkasse Aachen", "Stadtsparkasse München", "Frankfurter Sparkasse", "Volksbank / Raiffeisenbank", "Deutsche Bank",
  "Commerzbank", "GLS Bank", "Qonto", "N26 Business", "Other bank",
].map(name => ({ name, logo: null }));

/** `available`: real data and the keys of Enable Banking are set */
export function ConnectBank({ city, available, onClose }: { city: string; available: boolean; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState("");
  /** null while loading */
  const [banks, setBanks] = useState<BankChoice[] | null>(available ? null : EXAMPLE_BANKS);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      setBanks(await listBanks("DE"));
    } catch (e) {
      setBanks([]);
      setError(friendlyError(e));
    }
  };
  useEffect(() => { if (available) load(); }, []);

  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (banks ?? []).filter(b => words.every(w => b.name.toLowerCase().includes(w))).slice(0, 60);

  const goToBank = async () => {
    if (!available) {
      toast("Connecting banks isn't available yet: the Enable Banking keys still need to be added to the Supabase secrets.");
      onClose();
      return;
    }
    setBusy(true);
    try {
      location.href = await connectBank(cityId(city), chosen);
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  };
  return (
    <Modal title={`Connect the bank account of OneAIM ${city}`} onClose={onClose}>
      <ol class="stack-s small" style="margin:0;padding-left:18px">
        <li>Pick the bank of the {city} account.</li>
        <li>
          You're sent to the bank's own login page and confirm with your TAN or banking app. Your online-banking password never
          reaches this website.
        </li>
        <li>
          Back here, transactions come in automatically several times a day. Read-only: no money can be moved from here.
        </li>
      </ol>
      <input class="input" placeholder="Search your bank, e.g. Sparkasse Aachen" value={search}
        onInput={e => setSearch(e.currentTarget.value)} autoFocus />
      <div class="stack-s" style="max-height:260px;overflow-y:auto">
        {banks === null && <p class="muted small">Loading the list of banks…</p>}
        {shown.map(b => (
          <button type="button" class={`slot ${chosen === b.name ? "is-active" : ""}`} onClick={() => setChosen(b.name)}
            style="text-align:left;flex-direction:row;align-items:center;gap:10px">
            {b.logo && <img src={b.logo} alt="" width={22} height={22} style="object-fit:contain" />}
            <strong>{b.name}</strong>
          </button>
        ))}
        {banks !== null && !shown.length && !error && (
          <p class="muted small">No bank found{search ? ` for “${search}”` : ""}.</p>
        )}
      </div>
      {error && <p class="field__error">{error}</p>}
      <p class="muted small">
        The bank asks to confirm the access again about every 180 days; you get an email before it runs out.
      </p>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={!chosen || busy} onClick={goToBank}>
          {busy ? "Opening the bank…" : `Continue to ${chosen || "your bank"} →`}
        </button>
      </div>
    </Modal>
  );
}
