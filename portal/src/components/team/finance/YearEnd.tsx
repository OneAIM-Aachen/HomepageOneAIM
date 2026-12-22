// "Year-end & tax": what is still missing, the spreadsheet of all entries, donations
// and the profit statement per tax area.
import { isDemo } from "../../../lib/demoMode";
import { downloadFile, toCsv } from "../../../lib/download";
import { fmtDate, plural } from "../../../lib/fields";
import { toast } from "../../ui/Ui";
import { IconDownload } from "../../ui/Icons";
import {
  areaOf, AREAS, cityId, isOpenClaim, lacksCategory, lacksReceipt, money, moneyIn, moneyOut, numberedEntries,
  type Claim, type Tab, type Tx,
} from "./model";
import { TitleCell } from "./parts";

/** `txs` and `claims`: those of this city and year */
export function YearEnd({ city, year, txs, claims, onGo }: {
  city: string; year: string; txs: Tx[]; claims: Claim[]; onGo: (tab: Tab) => void;
}) {
  const noReceipt = txs.filter(lacksReceipt).length;
  const noCategory = txs.filter(lacksCategory).length;
  const openClaims = claims.filter(isOpenClaim).length;
  const ready = !noReceipt && !noCategory && !openClaims;
  const donations = txs.filter(tx => tx.category === "Donations");

  return (
    <div class="stack">
      <div class="grid-2" style="align-items:start">
        <section class="card stack-s">
          <h2>OneAIM {city}: ready for the {year} tax return?</h2>
          <Check done={!noReceipt} good="Every payment has a receipt" bad={`${plural(noReceipt, "payment")} without receipt`}
            onFix={() => onGo("bank")} />
          <Check done={!noCategory} good="Every transaction has a category" bad={`${noCategory} not categorized`}
            onFix={() => onGo("bank")} />
          <Check done={!openClaims} good="No open claims" bad={`${plural(openClaims, "claim")} not paid or decided yet`}
            onFix={() => onGo("inbox")} />
          <div class="row" style="margin-top:8px">
            <button class="btn btn--primary" disabled={!ready} onClick={announcePackage}>
              <IconDownload width={16} />Download tax package
            </button>
            <button class="btn btn--secondary" onClick={() => downloadEntries(city, year, txs)}>
              <IconDownload width={16} />Entries as spreadsheet
            </button>
          </div>
          <p class="muted small">
            {ready ? "" : "The full package is available once everything above is done; the spreadsheet works any time. "}
            The package is made for filling in the tax return of a non-profit association yourself (corporate tax return with
            the non-profit annex, Anlage Gem), without a tax advisor: a summary with the profit statement per tax area, all
            entries as a spreadsheet, all receipts numbered as a ZIP, and the list of donations.
          </p>
        </section>
        <section class="card stack-s">
          <h2>Donation receipts</h2>
          <p class="muted small">
            Donors get an official donation receipt (Zuwendungsbestätigung), made from this list.
          </p>
          {donations.map(tx => (
            <div class="row">
              <span class="small" style="flex:1">{tx.counterparty} · {fmtDate(tx.date)}</span>
              <strong class="small">{money(tx.amount)}</strong>
              <button class="btn btn--ghost btn--sm" onClick={() => toast("Donation receipt as PDF (mockup)")}>PDF</button>
            </div>
          ))}
        </section>
      </div>
      <ProfitStatement year={year} txs={txs} />
    </div>
  );
}

const announcePackage = () =>
  toast("Here the full package would download: summary PDF, spreadsheet and all receipts as ZIP (mockup)");

function Check({ done, good, bad, onFix }: { done: boolean; good: string; bad: string; onFix: () => void }) {
  return (
    <div class="row" style="flex-wrap:nowrap">
      <span class={`chip ${done ? "chip--green" : "chip--amber"}`}>{done ? "✓" : "!"}</span>
      <span class="small" style="flex:1">{done ? good : bad}</span>
      {!done && <button class="btn btn--ghost btn--sm" onClick={onFix}>Fix</button>}
    </div>
  );
}

function ProfitStatement({ year, txs }: { year: string; txs: Tx[] }) {
  return (
    <section class="card card--flush">
      <div class="card__head" style="padding:18px 20px 0">
        <h2>Profit statement per tax area</h2>
        <span class="muted small">Einnahmen-Überschuss-Rechnung · 1 Jan – 31 Dec {year}</span>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Tax area</th><th style="text-align:right">Income</th><th style="text-align:right">Expenses</th>
              <th style="text-align:right">Result</th>
            </tr>
          </thead>
          <tbody>
            {AREAS.map(area => {
              const entries = txs.filter(tx => tx.category && areaOf(tx.category) === area.name);
              return (
                <tr>
                  <TitleCell title={area.name} sub={area.description} />
                  <td style="text-align:right">{money(moneyIn(entries))}</td>
                  <td style="text-align:right">{money(-moneyOut(entries))}</td>
                  <td style="text-align:right"><strong>{money(moneyIn(entries) + moneyOut(entries))}</strong></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="muted small" style="padding:0 20px 18px">
        Which category belongs to which tax area is a suggestion, set once in the settings; after that every entry is split
        automatically. Worth checking once with someone who knows non-profit taxes.
      </p>
    </section>
  );
}

/** All entries of a city and year as a spreadsheet (CSV, opens in Excel / Numbers) */
function downloadEntries(city: string, year: string, txs: Tx[]) {
  const amount = (value: number) => value.toFixed(2).replace(".", ",");
  const columns = [
    "Receipt no.", "Date", "Counterparty", "Purpose", "Category", "Tax area", "Project", "Income", "Expense", "Receipt file",
  ];
  const rows = numberedEntries(txs, city, year).map(tx => [
    tx.no,
    tx.date,
    tx.counterparty,
    tx.purpose,
    tx.category ?? "",
    tx.category ? areaOf(tx.category)! : "",
    tx.project ?? "",
    tx.amount > 0 ? amount(tx.amount) : "",
    tx.amount < 0 ? amount(-tx.amount) : "",
    tx.receipt?.name ?? "",
  ]);
  const csv = toCsv([columns, ...rows], { separator: ";" });
  downloadFile(`oneaim-${cityId(city)}-${year}-entries.csv`, csv, "text/csv;charset=utf-8");
  toast(isDemo() ? "Spreadsheet downloaded (made-up data)" : "Spreadsheet downloaded");
}
