// Draws the map on the home page: grey country borders, Germany filled with
// fine dots, and a pulsing pin per city.
//
// The borders in mapOutline.json are cut out of the free world map "world-atlas"
// (version 2.0.2, countries-50m): everything between 6° west and 27° east and
// 33° and 65° north. A new city needs no new borders, only its entry in cityData.ts.

import outline from "./mapOutline.json";

export interface MapCity {
  name: string;
  href: string;
  lon: number;
  lat: number;
}

type Point = [x: number, y: number];
type Line = Point[];

const PADDING = 26;
const DOT_STEP = 6;
const DOT_RADIUS = 1.32;

/** What has to fit into the map, in units of the projection: [left, top, right, bottom] */
const GERMANY = [0.10225986347298245, -1.1559999929930513, 0.26210569614595786, -0.938788938868378];
const GERMANY_AUSTRIA_SWITZERLAND = [0.10225986347298245, -1.1559999929930513, 0.29930252513275124, -0.9019953055869185];

/** Mercator projection: longitude and latitude to x and y */
const mercator = (lon: number, lat: number): Point => [
  (lon * Math.PI) / 180,
  -Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
];

/** Border lines are stored as "x y x y …|x y …", each point as the step from the one before */
function readLines(text: string): Line[] {
  return text.split("|").map(line => {
    const steps = line.match(/-?\d+/g)!.map(Number);
    const points: Line = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i < steps.length; i += 2) {
      x += steps[i];
      y += steps[i + 1];
      points.push(mercator(outline.origin[0] + x * outline.step[0], outline.origin[1] + y * outline.step[1]));
    }
    return points;
  });
}

const svgPath = (lines: Line[]) =>
  lines.map(line => "M" + line.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join("L")).join("");

/**
 * Dots inside Germany, as one path (thousands of separate circles would slow the page down).
 * For every row of dots: where does it cross the border? Between the first and second
 * crossing (third and fourth, …) the row is inside the country.
 */
function dotFill(border: Line[], height: number, latitudeAt: (y: number) => number): string {
  const crossings: number[][] = Array.from({ length: Math.ceil(height / DOT_STEP) }, () => []);
  for (const line of border) {
    for (let i = 1; i < line.length; i++) {
      const [upper, lower] = line[i - 1][1] < line[i][1] ? [line[i - 1], line[i]] : [line[i], line[i - 1]];
      const firstRow = Math.max(0, Math.ceil(upper[1] / DOT_STEP));
      for (let row = firstRow; row < crossings.length && row * DOT_STEP < lower[1]; row++) {
        // Borders are straight on the globe, not on the map
        const share = (latitudeAt(row * DOT_STEP) - latitudeAt(upper[1])) / (latitudeAt(lower[1]) - latitudeAt(upper[1]));
        crossings[row].push(upper[0] + (lower[0] - upper[0]) * share);
      }
    }
  }
  const r = DOT_RADIUS;
  let path = "";
  crossings.forEach((xs, row) => {
    xs.sort((a, b) => a - b);
    for (let i = 0; i < xs.length; i += 2) {
      for (let x = Math.ceil(xs[i] / DOT_STEP) * DOT_STEP; x < xs[i + 1]; x += DOT_STEP) {
        path += `M${x - r},${row * DOT_STEP}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0-${2 * r},0`;
      }
    }
  });
  return path;
}

/** A pin with two rings that keep spreading (animated in MapHero.astro) */
function pin(city: MapCity, [x, y]: Point, index: number): string {
  // Without non-scaling-stroke the ring would get thicker while it grows
  const ring = (name: string, width: number, delay: number) =>
    `<circle class="map-hero-${name}" r="6" fill="none" stroke="#8D2DF1" stroke-width="${width}"
       vector-effect="non-scaling-stroke" style="animation-delay:${delay}s"/>`;
  return `
    <a href="${city.href}" class="map-hero-pin" aria-label="OneAIM ${city.name}: view chapter">
      <g transform="translate(${x},${y})">
        ${ring("ping1", 2, index * 0.35)}
        ${ring("ping2", 1.4, index * 0.35 + 0.55)}
        <circle class="map-hero-core" r="7" fill="#8D2DF1" stroke="#fff" stroke-width="2.5"/>
        <text class="map-hero-citylbl" x="16" y="9">${city.name}</text>
        <text class="map-hero-hoverlbl" x="16" y="26">View chapter →</text>
      </g>
    </a>`;
}

export function drawMap(el: HTMLElement, cities: MapCity[]) {
  const width = el.clientWidth;
  const height = el.clientHeight;
  // On narrow screens the map stands alone: Germany itself fills it, so it sits centered
  const narrow = window.matchMedia("(max-width: 900px)").matches;
  const [left, top, right, bottom] = narrow ? GERMANY : GERMANY_AUSTRIA_SWITZERLAND;
  const scale = Math.min((width - 2 * PADDING) / (right - left), (height - 2 * PADDING) / (bottom - top));
  const moveX = (width - scale * (left + right)) / 2;
  const moveY = (height - scale * (top + bottom)) / 2;
  const place = ([x, y]: Point): Point => [x * scale + moveX, y * scale + moveY];
  const linesOf = (text: string) => readLines(text).map(line => line.map(place));

  const coast = [...linesOf(outline.coast), ...linesOf(outline.germanCoast)];
  const germanBorder = linesOf(outline.germanBorder);
  const borders = [...linesOf(outline.border), ...germanBorder];
  const germany = [...linesOf(outline.germanCoast), ...germanBorder];
  const dots = dotFill(germany, height, y => Math.sinh((y - moveY) / scale));

  // Borders between two countries belong to both, so they are drawn twice (a little darker than coasts)
  el.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="100%">
      <g fill="none" stroke="#dfe2e9" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round">
        <path d="${svgPath([...coast, ...borders])}"/>
        <path d="${svgPath(borders)}"/>
      </g>
      <path d="${dots}" fill="#c3d3fb"/>
      <g>${cities.map((city, i) => pin(city, place(mercator(city.lon, city.lat)), i)).join("")}</g>
    </svg>`;
}
