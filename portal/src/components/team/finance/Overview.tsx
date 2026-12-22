// "Money in & out": balance, months and categories of a city in one year.
import { Stat } from "../../ui/Ui";
import { demoMonth, demoYearOpening, HISTORY_CATEGORIES } from "./demo";
import { GREEN, money, moneyIn, moneyOut, sumAmounts, sumPer, type Tx } from "./model";

interface Month { id: string; name: string; future: boolean; in: number; out: number }

/** `balanceNow`: today's balance from the bank; undefined in the mockup, which has a made-up history instead */
export function Overview({ city, year, txs, balanceNow }: { city: string; year: string; txs: Tx[]; balanceNow?: number }) {
  const demo = balanceNow === undefined;
  const ofCity = txs.filter(tx => tx.city === city);
  const ofYear = ofCity.filter(tx => tx.date.startsWith(year));
  const thisMonth = new Date().toISOString().slice(0, 7);

  const history = Array.from({ length: 12 }, (_, i) => (demo ? demoMonth(city, year, i) : { moneyIn: 0, moneyOut: 0 }));
  const months = history.map((before, i): Month => {
    const id = `${year}-${String(i + 1).padStart(2, "0")}`;
    const booked = ofYear.filter(tx => tx.date.startsWith(id));
    return {
      id,
      name: new Date(`${id}-01`).toLocaleDateString("en-GB", { month: "short" }),
      future: id > thisMonth,
      in: before.moneyIn + moneyIn(booked),
      out: before.moneyOut - moneyOut(booked),
    };
  });
  const totalIn = months.reduce((sum, m) => sum + m.in, 0);
  const totalOut = months.reduce((sum, m) => sum + m.out, 0);

  // Real data: today's balance minus everything booked since 1 January of that year
  const opening = demo
    ? demoYearOpening(city, year)
    : balanceNow - sumAmounts(ofCity.filter(tx => tx.date >= `${year}-01-01`));
  const result = totalIn - totalOut;
  const isPastYear = year < thisMonth.slice(0, 4);

  /** Sums per category, largest first */
  const perCategory = (direction: "in" | "out") => {
    const booked = ofYear.filter(tx => (direction === "in" ? tx.amount > 0 : tx.amount < 0));
    const sums = new Map([...sumPer(booked, tx => tx.category ?? "Not categorized")].map(([c, n]) => [c, Math.abs(n)]));
    const before = history.reduce((sum, m) => sum + (direction === "in" ? m.moneyIn : m.moneyOut), 0);
    for (const [category, share] of HISTORY_CATEGORIES[direction]) {
      sums.set(category, (sums.get(category) ?? 0) + before * share);
    }
    return [...sums].filter(([, sum]) => sum > 0).sort((a, b) => b[1] - a[1]);
  };
  return (
    <div class="stack">
      <div class="stats">
        <Stat value={money(opening)} label={`Balance on 1 Jan ${year}`} />
        <Stat value={`+${money(totalIn)}`} label={`Money in, ${year}`} tone="good" />
        <Stat value={`−${money(totalOut)}`} label={`Money out, ${year}`} />
        <div class="card stat">
          <span class="stat__num">{money(opening + totalIn - totalOut)}</span>
          <span class="stat__label">{isPastYear ? `Balance on 31 Dec ${year}` : "Balance today"}</span>
          <span class="muted small" style={`color:${result >= 0 ? GREEN : "inherit"}`}>
            {result >= 0 ? "+" : "−"}{money(Math.abs(result))} this year
          </span>
        </div>
      </div>
      <MonthChart year={year} months={months} />
      <div class="grid-2" style="align-items:start">
        <CategorySums title="Where money came from" year={year} sums={perCategory("in")} />
        <CategorySums title="What it was spent on" year={year} sums={perCategory("out")} />
      </div>
    </div>
  );
}

function MonthChart({ year, months }: { year: string; months: Month[] }) {
  const highest = Math.max(1, ...months.flatMap(m => [m.in, m.out]));
  const height = (amount: number) => `height:${(amount / highest) * 100}%`;
  return (
    <section class="card stack-s">
      <div class="row">
        <h2 style="flex:1;margin:0">{year} per month</h2>
        <span class="small">
          <span class="money-key money-key--in" /> in{" "}
          <span class="money-key money-key--out" style="margin-left:10px" /> out
        </span>
      </div>
      <div class="money-chart">
        {months.map(m => {
          const result = m.in - m.out;
          const signed = `${result >= 0 ? "+" : "−"}€${Math.round(Math.abs(result))}`;
          return (
            <div class={`money-chart__col ${m.future ? "is-future" : ""}`}
              title={m.future ? `${m.name}: not yet` : `${m.name}: +${money(m.in)} / −${money(m.out)}`}>
              <div class="money-chart__bars">
                <span class="money-chart__bar money-chart__bar--in" style={height(m.in)} />
                <span class="money-chart__bar money-chart__bar--out" style={height(m.out)} />
              </div>
              <span class="small muted">{m.name}</span>
              <span class="small" style={`font-weight:700;color:${result >= 0 ? GREEN : "var(--color-text-heading)"}`}>
                {m.future ? "–" : signed}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CategorySums({ title, year, sums }: { title: string; year: string; sums: [category: string, sum: number][] }) {
  return (
    <section class="card stack-s">
      <h3>{title} <span class="muted small">({year})</span></h3>
      {sums.map(([category, sum]) => (
        <div class="row" style="flex-wrap:nowrap">
          <span class="small" style="flex:1">{category}</span>
          <strong class="small">{money(sum)}</strong>
        </div>
      ))}
      {!sums.length && <p class="muted small">Nothing yet.</p>}
    </section>
  );
}
