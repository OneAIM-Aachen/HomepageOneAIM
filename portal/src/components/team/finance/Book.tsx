// The cash book: every entry of a city in one year, numbered, with search and sums per project.
import { useMemo, useState } from "preact/hooks";
import { fmtDate } from "../../../lib/fields";
import { areaOf, GREEN, lacksReceipt, money, moneyIn, moneyOut, numberedEntries, numberPrefix, sumPer, type Tx } from "./model";
import { AmountCell, TitleCell } from "./parts";

/** `txs`: the entries of this city and year */
export function Book({ city, year, txs }: { city: string; year: string; txs: Tx[] }) {
  const [search, setSearch] = useState("");
  const entries = useMemo(() => numberedEntries(txs, city, year), [txs, city, year]);
  const matches = (tx: Tx) =>
    [tx.counterparty, tx.purpose, tx.category ?? "", tx.project ?? ""].join(" ").toLowerCase().includes(search.toLowerCase());
  const shown = entries.filter(matches).reverse();   // newest first
  const perProject = [...sumPer(shown, tx => tx.project ?? "General / not assigned")].sort((a, b) => a[1] - b[1]);
  const filtered = search ? `Filtered: ${money(moneyIn(shown))} in, ${money(-moneyOut(shown))} out.` : "";

  return (
    <div class="stack">
      <div class="row" style="margin-top:8px">
        <div class="stack-s" style="flex:1">
          <h2 style="margin:0">All entries <span class="muted small">(cash book)</span></h2>
          <span class="muted small">
            Every booking of OneAIM {city} in {year}, numbered per city and year ({numberPrefix(city, year)}-001, …). {filtered}
          </span>
        </div>
        <input class="input input--sm" style="max-width:260px" placeholder="Search entries…" value={search}
          onInput={e => setSearch(e.currentTarget.value)} />
      </div>
      <div class="grid-2" style="align-items:start;grid-template-columns:minmax(0,2fr) minmax(0,1fr)">
        <div class="card card--flush">
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>No.</th><th>Date</th><th>Entry</th><th>Category</th><th style="text-align:right">Amount</th><th></th>
                </tr>
              </thead>
              <tbody>
                {shown.map(tx => (
                  <tr>
                    <td class="mono small">{tx.no}</td>
                    <td class="muted">{fmtDate(tx.date)}</td>
                    <TitleCell title={tx.counterparty} sub={tx.project ?? "–"} />
                    <td class="small">
                      {tx.category
                        ? <>{tx.category}<br /><span class="muted">{areaOf(tx.category)}</span></>
                        : <span class="chip chip--gray">?</span>}
                    </td>
                    <AmountCell amount={tx.amount} />
                    <td>
                      {lacksReceipt(tx)
                        ? <span class="chip chip--red">no receipt</span>
                        : <span title="Receipt attached" style={`color:${GREEN}`}>✓</span>}
                    </td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={6} class="muted">No entries for {city} in {year}.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <section class="card stack-s">
          <h3>Per program / project</h3>
          {perProject.map(([project, sum]) => (
            <div class="row" style="flex-wrap:nowrap">
              <span class="small" style="flex:1;min-width:0">{project}</span>
              <strong class="small" style={sum >= 0 ? `color:${GREEN}` : ""}>{money(sum)}</strong>
            </div>
          ))}
          <p class="muted small" style="margin-top:8px">
            With the participants from the applications, this shows e.g. the cost per participant of a round.
          </p>
        </section>
      </div>
    </div>
  );
}
