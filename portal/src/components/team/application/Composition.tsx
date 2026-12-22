// How a group of applicants is composed: one bar per value, most frequent first.
import { countValues, percent } from "../../../lib/lists";

const MAX_BARS = 6;

/** Share of the planned group per value, e.g. study fields */
export function Breakdown({ title, values, total }: { title: string; values: string[]; total: number }) {
  const counts = [...countValues(values)].sort((a, b) => b[1] - a[1]);
  return (
    <div class="stack-s">
      <span class="overline">{title}</span>
      {counts.slice(0, MAX_BARS).map(([value, count]) => (
        <div class="breakdown">
          <span class="breakdown__label" title={value}>{value}</span>
          <span class="breakdown__bar"><span style={`width:${percent(count, total)}%`} /></span>
          <span class="breakdown__num">{count}</span>
        </div>
      ))}
      {counts.length > MAX_BARS && <span class="muted small">+{counts.length - MAX_BARS} more</span>}
    </div>
  );
}

/** Share per value in the whole batch (decided + planned) vs. among all applicants of the stage (`pool`) */
export function Composition({ title, fixed, planned, pool, batchSize, poolSize }: {
  title: string; fixed: string[]; planned: string[]; pool: string[]; batchSize: number; poolSize: number;
}) {
  const inFixed = countValues(fixed);
  const inPlanned = countValues(planned);
  const inPool = countValues(pool);
  const inBatch = countValues([...fixed, ...planned]);
  const countIn = (counts: Map<string, number>, value: string) => counts.get(value) ?? 0;
  const values = [...inPool.keys()].sort((a, b) =>
    countIn(inBatch, b) - countIn(inBatch, a) || countIn(inPool, b) - countIn(inPool, a));
  return (
    <div class="stack-s">
      <span class="overline">{title}</span>
      {values.slice(0, MAX_BARS).map(value => (
        <CompositionBar value={value} decided={countIn(inFixed, value)} planned={countIn(inPlanned, value)}
          all={countIn(inPool, value)} batchSize={batchSize} poolSize={poolSize} />
      ))}
      {values.length > MAX_BARS && <span class="muted small">+{values.length - MAX_BARS} more</span>}
    </div>
  );
}

function CompositionBar({ value, decided, planned, all, batchSize, poolSize }: {
  value: string; decided: number; planned: number; all: number; batchSize: number; poolSize: number;
}) {
  const inBatch = decided + planned;
  const width = (part: number) => `width:${batchSize ? (part / batchSize) * 100 : 0}%`;
  const split = decided ? `; ${decided} decided, ${planned} planned` : "";
  const title = `${value}: ${inBatch} in the batch (${percent(inBatch, batchSize)}%${split}), `
    + `${all} of all (${percent(all, poolSize)}%)`;
  return (
    <div class="composition" title={title}>
      <span class="breakdown__label">{value}</span>
      <span class="composition__bar">
        <span class="composition__fills">
          <span class="composition__fill" style={width(decided)} />
          <span class="composition__fill composition__fill--planned" style={width(planned)} />
        </span>
        <span class="composition__pool" style={`left:${percent(all, poolSize)}%`} />
      </span>
      <span class="breakdown__num">{inBatch}<span class="muted">/{all}</span></span>
    </div>
  );
}
