// PLAN-J8 J8-E — the inland water of the whole view (Sam, 16 Nov 2026: « les fleuves et rivières doivent TOUS être chargés dans la
// vue »): the rivers, canals and lakes of OpenMapTiles' `water` (polygons) and `waterway` (lines) layers, drawn from the same vector
// tile night-roads.ts reads for the street levels (OpenFreeMap's z 13 — ROAD_MVT_Z1 —, a z 14 tile from its parent's quarter) into
// a 256² coverage (0 … 1, anti-aliased): the street levels' layer carries it (earth-tiles.ts IMG_ROADS0, its g), shadeLite reads it
// past the scene's square (inlandWater, the scene's own water nearer). The sea left out — the game's sea is the geoid's (its
// `ocean`/`sea` polygons): a lake, a river's polygon, a canal, a dock kept. A river under a texel keeps its share of the texel (its
// width over the pixel): the tile's mips fade it out, no dotted line. The bridges' decks (PLAN-J8 J8-RP RP7, 17 Nov 2026 — the
// approaches' session, the file lent by the render session): `transportation`'s bridges — their class's width (roadWidth) and
// BRIDGE_SIDES_M of parapets — cut out of the coverage, no water painted over a deck seen from afar. Pure, run in the decode worker
// (tile-decode.ts); tests/water-mask.test.ts.

import { maskLayer } from "./mvt-layer";
import type { HydroWidth } from "./bdtopo";
import { roadWidth } from "./scenery-geometry";

/** Skip the WFS for tiles without linear water, including open sea. */
export function hasWaterways(raw: ArrayBuffer) {
  return !!maskLayer(raw, "waterway")?.length;
}
const TILE = 256;
/** the polygons' supersampling a side (4 × 4 a texel: the coverage in sixteenths) */
const SS = 4;
/** OpenMapTiles' `water` classes left out: the sea's (the game's own) and the pools */
const WATER_SKIP = new Set(["ocean", "sea", "swimming_pool"]);
/** (25 Nov 2026) the sea's own classes — `sea` asks their coverage alone (water-flatten.ts clearSeaNoise) */
const SEA_CLASSES = new Set(["ocean", "sea"]);
/** each `waterway` class's width [m] (OpenMapTiles gives none): a river's, a canal's, a stream's, a ditch's */
export const WATERWAY_WIDTH_M: Record<string, number> = { river: 14, canal: 8, stream: 3, drain: 2, ditch: 1.5 };
/** Shared by local geometry, distant coverage and bed flattening. Bare numbers are metres. */
export function waterwayWidth(cls: string, width: unknown, survey?: number): number {
  if (!Object.hasOwn(WATERWAY_WIDTH_M, cls)) return 0;
  const metres = /^(\d+(?:\.\d+)?)\s*m?$/i.exec(String(width).trim());
  const w = Number(metres?.[1]);
  return w > 0 && w <= 1000 ? w : (survey ?? WATERWAY_WIDTH_M[cls]!);
}
/** Never expand a narrow stream based on a nearby wider class. */
export function surveyWidth(hydro: HydroWidth | undefined, cls: string, props: Record<string, unknown>, u: number, v: number) {
  if (!hydro || (cls !== "river" && cls !== "stream") || props.brunnel === "bridge") return;
  const width = hydro(u, v, props.name);
  if (width === undefined) return;
  return waterwayWidth(cls, props.width, Math.min(width, WATERWAY_WIDTH_M[cls]!));
}
/** a bridge's deck beyond its class's carriageway: its parapets, both sides [m] (J8-RP RP7) */
export const BRIDGE_SIDES_M = 2;

/**
 * A vector tile's inland water drawn into a 256² coverage (row 0 the north): its `water` polygons (even-odd, 4 × 4 samples a texel)
 * and its `waterway` lines (each class's width, anti-aliased by the distance — a line under a texel its width's share of it), the
 * greater kept; null when the tile has neither layer. `sub`: a coarser tile's square (k levels up, this tile's place in it).
 */
export function waterMask(
  raw: ArrayBuffer | Uint8Array,
  mpp: number,
  sub: { k: number; x: number; y: number } = { k: 0, x: 0, y: 0 },
  /** (25 Nov 2026) the bridges' decks cut out (the water seen from afar); false: the bed under them the river's (water-flatten.ts) */
  cutBridges = true,
  /** (25 Nov 2026) the sea's coverage instead (its `ocean`/`sea` polygons alone: no line, no deck cut) — water-flatten.ts clearSeaNoise */
  sea = false,
  hydro?: HydroWidth,
): Float32Array | null {
  const water = maskLayer(raw, "water"),
    ways = sea ? undefined : maskLayer(raw, "waterway");
  if (!water && !ways) return null;
  const m = new Float32Array(TILE * TILE);
  if (water) {
    const k = (TILE * 2 ** sub.k) / water.extent;
    const ox = sub.x * TILE,
      oy = sub.y * TILE;
    const hits = new Uint16Array(TILE * TILE);
    for (let f = 0; f < water.length; f++) {
      const ft = water.feature(f);
      const cls = String(ft.properties.class ?? "");
      if (ft.type !== 3 || (sea ? !SEA_CLASSES.has(cls) : WATER_SKIP.has(cls))) continue;
      fillRings(ft.loadGeometry(), k, ox, oy, hits);
    }
    for (let i = 0; i < m.length; i++) m[i] = Math.min(hits[i]! / (SS * SS), 1);
  }
  if (ways) {
    const k = (TILE * 2 ** sub.k) / ways.extent;
    const ox = sub.x * TILE,
      oy = sub.y * TILE;
    for (let f = 0; f < ways.length; f++) {
      const ft = ways.feature(f);
      if (ft.type !== 2) continue;
      const cls = String(ft.properties.class ?? "");
      const w = waterwayWidth(cls, ft.properties.width);
      // (a tunnel's — a culvert, an underground channel —: not seen)
      if (!w || ft.properties.brunnel === "tunnel") continue;
      // (its width over the pixel: under a texel, its share of it — the coverage a line that thin leaves)
      for (const line of ft.loadGeometry()) {
        const pts = line.map((p) => [p.x * k - ox, p.y * k - oy] as [number, number]);
        for (let i = 1; i < pts.length; i++) {
          const a = line[i - 1]!,
            b = line[i]!;
          const measured = surveyWidth(hydro, cls, ft.properties, (a.x + b.x) / (2 * ways.extent), (a.y + b.y) / (2 * ways.extent));
          const pixels = (measured ?? w) / mpp;
          stroke(m, pts[i - 1]!, pts[i]!, Math.max(pixels / 2, 0.5), Math.min(pixels, 1));
        }
      }
    }
  }
  // (J8-RP RP7: the bridges' decks cut out — a road's, a railway's, a footbridge's —, each its class's width and its parapets, their
  // share of a texel as a line's)
  const roads = cutBridges && !sea ? maskLayer(raw, "transportation") : undefined;
  if (roads) {
    const k = (TILE * 2 ** sub.k) / roads.extent;
    const ox = sub.x * TILE,
      oy = sub.y * TILE;
    for (let f = 0; f < roads.length; f++) {
      const ft = roads.feature(f);
      if (ft.type !== 2 || ft.properties.brunnel !== "bridge") continue;
      const cls = String(ft.properties.class ?? "");
      if (cls === "ferry" || cls === "aerialway") continue;
      const w =
        roadWidth(cls === "transit" ? "rail" : cls.replace("_construction", ""), String(ft.properties.subclass ?? "")) + BRIDGE_SIDES_M;
      const half = Math.max(w / mpp / 2, 0.5),
        share = Math.min(w / mpp, 1);
      for (const line of ft.loadGeometry()) {
        const pts = line.map((p) => [p.x * k - ox, p.y * k - oy] as [number, number]);
        for (let i = 1; i < pts.length; i++) stroke(m, pts[i - 1]!, pts[i]!, half, share, true);
      }
    }
  }
  return m;
}

/**
 * (3 Dec 2026 — PROBLEMES « Viaduc de Millau : une bande de taches sombres ») A vector tile's bridges' decks drawn into a 256²
 * coverage, each widened by a texel on each side: the far levels' overground (earth-tiles.ts I6, the IGN's surface less its ground — the
 * top of each texel's samples) holds a deck where it stands, a wall of relief from the valley floor up to it; cleared there
 * (water-flatten.ts clearOverBridges). Its `transportation` lines with `brunnel` "bridge" (ferries and aerialways aside), their class's
 * width and BRIDGE_SIDES_M of parapets; null when the tile has none.
 */
export function bridgeMask(
  raw: ArrayBuffer | Uint8Array,
  mpp: number,
  sub: { k: number; x: number; y: number } = { k: 0, x: 0, y: 0 },
): Float32Array | null {
  const roads = maskLayer(raw, "transportation");
  if (!roads) return null;
  const m = new Float32Array(TILE * TILE);
  const k = (TILE * 2 ** sub.k) / roads.extent;
  const ox = sub.x * TILE,
    oy = sub.y * TILE;
  let any = false;
  for (let f = 0; f < roads.length; f++) {
    const ft = roads.feature(f);
    if (ft.type !== 2 || ft.properties.brunnel !== "bridge") continue;
    const cls = String(ft.properties.class ?? "");
    if (cls === "ferry" || cls === "aerialway") continue;
    const w =
      roadWidth(cls === "transit" ? "rail" : cls.replace("_construction", ""), String(ft.properties.subclass ?? "")) + BRIDGE_SIDES_M;
    // (a texel more each side: the deck's surface in any texel it touches — the overground the top of a texel's samples)
    const half = Math.max(w / mpp / 2, 0.5) + 1;
    for (const line of ft.loadGeometry()) {
      const pts = line.map((p) => [p.x * k - ox, p.y * k - oy] as [number, number]);
      for (let i = 1; i < pts.length; i++) stroke(m, pts[i - 1]!, pts[i]!, half, 1);
      any = true;
    }
  }
  return any ? m : null;
}

/** the polygons' samples a side, and `fillRings`'s tables: each sample row's crossings, kept in one array (a row's from rowAt[row]) */
const S = TILE * SS;
const rowAt = new Int32Array(S + 1);
const rowFill = new Int32Array(S);
let crossings = new Float64Array(4096);

/**
 * A polygon's samples counted into its texels: its rings (the outer and its holes: even-odd), scaled by `k` and moved by (−ox, −oy) into
 * texels, then into samples. Each edge is visited over the rows it crosses alone (28 Dec 2026 — every edge was read again for each of the 1 024 rows: over
 * a quarter of the tiles' decoding on arriving at Nice).
 */
function fillRings(rings: { x: number; y: number }[][], k: number, ox: number, oy: number, hits: Uint16Array) {
  // (twice over the edges: each row's crossings counted, then written in the row's place)
  rowAt.fill(0);
  let total = 0;
  for (let write = 0; write < 2; write++) {
    for (const r of rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const ay = (r[j]!.y * k - oy) * SS,
          by = (r[i]!.y * k - oy) * SS;
        if (ay === by) continue;
        const from = Math.max(Math.ceil(Math.min(ay, by) - 0.5), 0),
          to = Math.min(Math.ceil(Math.max(ay, by) - 0.5), S);
        if (!write) {
          for (let sy = from; sy < to; sy++) rowAt[sy + 1]!++;
          continue;
        }
        const ax = (r[j]!.x * k - ox) * SS,
          bx = (r[i]!.x * k - ox) * SS;
        for (let sy = from; sy < to; sy++) crossings[rowFill[sy]!++] = ax + ((sy + 0.5 - ay) * (bx - ax)) / (by - ay);
      }
    if (write) break;
    for (let sy = 0; sy < S; sy++) {
      rowFill[sy] = total;
      total += rowAt[sy + 1]!;
      rowAt[sy + 1] = total;
    }
    if (total > crossings.length) crossings = new Float64Array(2 * total);
  }
  for (let sy = 0; sy < S; sy++) {
    const a = rowAt[sy]!,
      b = rowAt[sy + 1]!;
    if (b - a < 2) continue;
    sortSpan(crossings, a, b);
    const row = (sy >> 2) * TILE;
    for (let i = a; i + 1 < b; i += 2) {
      const sa = Math.max(Math.ceil(crossings[i]! - 0.5), 0),
        sb = Math.min(Math.floor(crossings[i + 1]! - 0.5), S - 1);
      if (sa > sb) continue;
      // (four samples a texel along the row, its first and last texels in part)
      const ta = sa >> 2,
        tb = sb >> 2;
      if (ta === tb) hits[row + ta]! += sb - sa + 1;
      else {
        hits[row + ta]! += 4 - (sa & 3);
        for (let t = ta + 1; t < tb; t++) hits[row + t]! += 4;
        hits[row + tb]! += (sb & 3) + 1;
      }
    }
  }
}

/** v[a … b) in rising order, in place: by insertion for the few crossings a row has */
function sortSpan(v: Float64Array, a: number, b: number) {
  if (b - a > 32) {
    v.subarray(a, b).sort();
    return;
  }
  for (let i = a + 1; i < b; i++) {
    const x = v[i]!;
    let j = i - 1;
    for (; j >= a && v[j]! > x; j--) v[j + 1] = v[j]!;
    v[j + 1] = x;
  }
}

/** a segment drawn into the coverage: each texel within half + 1 of it, its cover by the distance × share, the greater kept — or, `cut`,
 *  taken out of it (a deck over the water: the coverage scaled by what the deck leaves) */
function stroke(m: Float32Array, a: [number, number], b: [number, number], half: number, share: number, cut = false) {
  const r = half + 1;
  const x0 = Math.max(Math.floor(Math.min(a[0], b[0]) - r), 0),
    x1 = Math.min(Math.ceil(Math.max(a[0], b[0]) + r), TILE - 1),
    y0 = Math.max(Math.floor(Math.min(a[1], b[1]) - r), 0),
    y1 = Math.min(Math.ceil(Math.max(a[1], b[1]) + r), TILE - 1);
  if (x0 > x1 || y0 > y1) return;
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l2 = dx * dx + dy * dy;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - a[0],
        py = y + 0.5 - a[1];
      const t = l2 > 0 ? Math.min(Math.max((px * dx + py * dy) / l2, 0), 1) : 0;
      const ex = px - t * dx,
        ey = py - t * dy;
      const c = Math.min(Math.max(half + 0.5 - Math.sqrt(ex * ex + ey * ey), 0), 1) * share;
      if (cut) m[y * TILE + x]! *= 1 - c;
      else if (c > m[y * TILE + x]!) m[y * TILE + x] = c;
    }
}
