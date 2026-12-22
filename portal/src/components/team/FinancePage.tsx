// Finance per city: reimbursement claims, money in & out, bank account,
// year-end export. With demo data off, claims (with receipts) and the bank
// connection are real (Supabase); receipts and categories for bank
// transactions are still to come. With demo data on, everything is a
// clickable mockup with made-up data that lives only in this browser tab.
// This file is the frame (city, year, tabs); the tabs are in finance/.
import { useState } from "preact/hooks";
import type { Account } from "../../lib/types";
import { TeamShell, PageHead } from "./TeamShell";
import { useParam } from "../ui/Ui";
import { Bank } from "./finance/Bank";
import { Book } from "./finance/Book";
import { Inbox } from "./finance/Inbox";
import { MyClaims } from "./finance/MyClaims";
import { Overview } from "./finance/Overview";
import { YearEnd } from "./finance/YearEnd";
import { cityId, isOpenClaim, lacksReceipt, type Claim, type Tab, type Tx } from "./finance/model";
import { useFinanceData } from "./finance/useFinanceData";

export default function FinancePage() {
  return <TeamShell active="finance">{acc => <Finance acc={acc} />}</TeamShell>;
}

function Finance({ acc }: { acc: Account }) {
  const { cities, claims, txs, setTxs, bank, ops } = useFinanceData(acc);
  const { real } = ops;
  const tabParam = useParam("tab") as Tab | null;
  const cityParam = useParam("city");
  const [tab, setTab] = useState<Tab>(tabParam ?? "mine");
  const [city, setCity] = useState(() => {
    const ownCity = cities.includes(acc.city) ? acc.city : cities[0];
    return cities.find(c => cityId(c) === cityParam) ?? ownCity ?? "";
  });
  const [year, setYear] = useState(String(new Date().getFullYear()));

  const cityClaims = claims.filter(c => c.city === city);
  const cityTxs = txs.filter(tx => tx.city === city);
  const myClaims = cityClaims.filter(ops.isMine);
  const yearTxs = cityTxs.filter(tx => tx.date.startsWith(year));
  const connection = bank.connections.find(c => c.location_id === cityId(city));

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "mine", label: "My claims", count: myClaims.filter(isOpenClaim).length },
  ];
  // Everything except "My claims" is for the presidents and the Finance & Legal lead of the city. This is
  // the only place in the portal that decides who sees these tabs; the database checks it for its data as well.
  if (!real || bank.finance[city]) {
    tabs.push(
      { id: "overview", label: "Money in & out" },
      { id: "inbox", label: "Claims to approve", count: cityClaims.filter(c => c.status === "submitted").length },
      { id: "bank", label: "Bank account", count: cityTxs.filter(lacksReceipt).length },
      { id: "year", label: "Year-end & tax" },
    );
  }
  const shownTab = tabs.some(t => t.id === tab) ? tab : "mine";

  return (
    <div class="stack" style="gap:18px">
      <PageHead overline="Finance" title="Manage your city’s finances"
        sub={"Get money back for things you paid, keep a receipt for every payment of the city account, and have "
          + "everything ready for the tax return."} />
      <div class="demo-banner" role="status">
        {real
          ? <><strong>Real data.</strong> Claims and their receipts are saved, and the bank account is real once connected.</>
          : (
            <>
              <strong>Mockup with made-up data.</strong> Click through freely: nothing is saved, no emails are sent and no money
              is moved. Reloading the page resets it.
            </>
          )}
      </div>
      <div class="city-switch-row">
        <div class="city-switch" role="group" aria-label="City">
          {cities.map(c => (
            <button class={city === c ? "is-active" : ""} aria-pressed={city === c} onClick={() => setCity(c)}>
              OneAIM {c}
              {claims.some(x => x.city === c && x.status === "submitted") && (
                <span class="city-switch__dot" title="Claims to approve" />
              )}
            </button>
          ))}
        </div>
        <span class="muted small" style="flex:1">
          Each city has its own bank account and its own books. Everything below is for {city} only.
        </span>
        {(shownTab === "overview" || shownTab === "year") && (
          <label class="row small" style="gap:6px">
            <span class="muted">Year</span>
            <select class="input input--sm" style="width:auto" value={year} aria-label="Calendar year"
              onChange={e => setYear(e.currentTarget.value)}>
              {yearsWithData(cityTxs, cityClaims).map(y => <option>{y}</option>)}
            </select>
          </label>
        )}
      </div>
      <nav class="tabs" role="tablist">
        {tabs.map(t => (
          <button role="tab" aria-selected={shownTab === t.id} class={`tab ${shownTab === t.id ? "is-active" : ""}`}
            onClick={() => setTab(t.id)}>
            {t.label}{!!t.count && <span class="count">{t.count}</span>}
          </button>
        ))}
      </nav>
      {shownTab === "mine" && <MyClaims me={acc.name} memberId={acc.memberId} city={city} claims={myClaims} ops={ops} />}
      {shownTab === "overview" && (
        <>
          <Overview city={city} year={year} txs={txs} balanceNow={real ? connection?.balance ?? 0 : undefined} />
          <Book city={city} year={year} txs={yearTxs} />
        </>
      )}
      {shownTab === "inbox" && (
        // The key starts it afresh for every city, so the IBAN and the selected claims of another city never stay
        <Inbox key={city} memberId={acc.memberId} city={city} claims={cityClaims} ops={ops}
          cityIban={connection?.accounts[0]?.iban ?? undefined} />
      )}
      {shownTab === "bank" && <Bank real={real} city={city} txs={txs} claims={claims} setTxs={setTxs} bank={bank} />}
      {shownTab === "year" && (
        <YearEnd city={city} year={year} txs={yearTxs} claims={cityClaims.filter(c => c.date.startsWith(year))} onGo={setTab} />
      )}
    </div>
  );
}

/** Years to choose: from the first year with data of this city up to this year, newest first */
function yearsWithData(txs: Tx[], claims: Claim[]): string[] {
  const thisYear = new Date().getFullYear();
  const years = [...txs, ...claims].map(x => Number(x.date.slice(0, 4))).filter(Boolean);
  const firstYear = Math.min(thisYear, ...years);
  return Array.from({ length: thisYear - firstYear + 1 }, (_, i) => String(thisYear - i));
}
