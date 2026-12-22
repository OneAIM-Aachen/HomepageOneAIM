// Applications per round: grouped columns, rounds on the x axis, one column per city.
import { ALL_CITIES, plural } from "../../../lib/fields";
import { useStore } from "../../../lib/store";
import type { Entry } from "./entries";

/** Fixed per city (blue, orange, aqua, violet), never by rank */
const CITY_COLORS = ["#0052E9", "#eb6834", "#1baf7a", "#8D2DF1"];

// Sizes in pixels
const HEIGHT = 180;
const TOP = 12;
const AXIS = 34;   // width of the numbers on the left
const COLUMN = 18;
const GAP = 2;
const ROUND_GAP = 28;

export function Trends({ entries }: { entries: Entry[] }) {
  const { locations, semesters } = useStore(s => s.tagLists);
  const rounds = semesters.filter(r => entries.some(e => e.app.tags.semester === r));
  const cities = [...locations, ALL_CITIES].filter(c => entries.some(e => e.city === c));
  if (!rounds.length) return <p class="muted small">No data.</p>;

  const colorOf = (city: string) => CITY_COLORS[Math.max(0, locations.indexOf(city)) % CITY_COLORS.length]!;
  const count = (round: string, city: string) =>
    entries.filter(e => e.app.tags.semester === round && e.city === city).length;

  const top = niceMax(Math.max(1, ...rounds.flatMap(r => cities.map(c => count(r, c)))));
  const y = (value: number) => TOP + HEIGHT - (value / top) * HEIGHT;
  const roundWidth = cities.length * COLUMN + (cities.length - 1) * GAP;
  const width = 40 + rounds.length * (roundWidth + ROUND_GAP);
  return (
    <div class="stack-s">
      <div class="legend">{cities.map(c => <span><i style={`background:${colorOf(c)}`} />{c}</span>)}</div>
      <div style="overflow-x:auto">
        <svg width={width} height={TOP + HEIGHT + 36} role="img" aria-label="Applications per round and city">
          {[0, top / 2, top].map(value => (
            <g>
              <line x1={AXIS} x2={width} y1={y(value)} y2={y(value)} stroke="#E4E7EE" stroke-width={1} />
              <text x={AXIS - 6} y={y(value) + 4} text-anchor="end" font-size="11" fill="#6B7599">{Math.round(value)}</text>
            </g>
          ))}
          {rounds.map((round, i) => {
            const left = AXIS + 10 + i * (roundWidth + ROUND_GAP);
            return (
              <g>
                {cities.map((city, j) => {
                  const value = count(round, city);
                  const x = left + j * (COLUMN + GAP);
                  return (
                    <g>
                      <title>{`${city}, ${round}: ${plural(value, "application")}`}</title>
                      {value > 0 && <path d={column(x, y(value), TOP + HEIGHT - y(value))} fill={colorOf(city)} />}
                      <rect x={x} y={TOP} width={COLUMN + GAP} height={HEIGHT} fill="transparent" />
                    </g>
                  );
                })}
                <text x={left + roundWidth / 2} y={TOP + HEIGHT + 18} text-anchor="middle" font-size="12" fill="#3D4660">
                  {round}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <details class="no-print">
        <summary class="small muted" style="cursor:pointer">Show as table</summary>
        <table class="table" style="margin-top:8px">
          <thead>
            <tr><th>Round</th>{cities.map(c => <th class="num">{c}</th>)}<th class="num">Total</th></tr>
          </thead>
          <tbody>
            {rounds.map(r => (
              <tr>
                <td>{r}</td>
                {cities.map(c => <td class="num">{count(r, c)}</td>)}
                <td class="num"><strong>{cities.reduce((total, c) => total + count(r, c), 0)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** Top of the scale: even steps only, so the middle gridline is a whole number */
function niceMax(value: number): number {
  const steps = [2, 4, 6, 8, 10, 20, 30, 40, 50, 60, 80, 100, 200, 300, 400, 500, 1000];
  return steps.find(s => s >= value) ?? Math.ceil(value / 1000) * 1000;
}

/** Outline of a column with rounded corners at the top */
function column(x: number, y: number, height: number): string {
  const radius = Math.min(4, height, COLUMN / 2);
  const right = x + COLUMN;
  const bottom = y + height;
  return `M${x},${bottom} V${y + radius} Q${x},${y} ${x + radius},${y} `
    + `H${right - radius} Q${right},${y} ${right},${y + radius} V${bottom} Z`;
}
