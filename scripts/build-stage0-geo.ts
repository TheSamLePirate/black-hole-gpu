// D32 (PLAN-REGLAGES-MACHINES — Sam, 16 Dec 2026: « et si c'est la Terre, montrer grossièrement les formes des continents, pays sur
// le maillage »): stage 0's Earth outlines — the coastlines and the land borders, simplified to SIMPLIFY ° and cut into cells of
// SEG_CELL ° (row 0 from the north pole, column 0 from 180° W; a margin round each: a line near a cell's edge seen from it), each
// piece's two ends from its cell's centre in SEG_UNIT °, two int16 each. The file, gzipped: the cells' counts (uint16, the coasts'
// cells then the borders'), then the pieces. shaders/stage0.wgsl measures a pixel's distance to its cell's pieces — lines a pixel and
// a half wide at any distance (a distance field on a 20 km grid, tried first, made blobs near the ground: its interpolation never
// reaches 0 between texels); system/stage0-geo.ts loads it, the stage drawing without it until it comes.
//
// Source: Natural Earth 1:50 M (public domain) — ne_50m_coastline, ne_50m_admin_0_boundary_lines_land.
//
//   bun scripts/build-stage0-geo.ts                    fetched from Natural Earth's repository
//   bun scripts/build-stage0-geo.ts coast.geojson borders.geojson

import { gzipSync } from "node:zlib";
import { SEG_CELL, SEG_COLS, SEG_MARGIN, SEG_ROWS, SEG_UNIT, segMarginLon } from "../src/system/stage0-geo";

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";
const OUT = "assets/stage0/earth-outline-segments.bin";

/** a line simplified (Douglas–Peucker) to SIMPLIFY ° — east–west by its latitude's cosine: Natural Earth's 1:50 M is itself
 *  generalised to about a kilometre; the stage shows the shapes, not the shore */
const SIMPLIFY = 0.01;
export function simplify(line: number[][], tol = SIMPLIFY): number[][] {
  if (line.length < 3) return line;
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = line[a] as [number, number];
    const [bx, by] = line[b] as [number, number];
    const c = Math.cos((((ay + by) / 2) * Math.PI) / 180);
    let far = -1;
    let at = -1;
    for (let k = a + 1; k < b; k++) {
      const [px, py] = line[k] as [number, number];
      const ex = (bx - ax) * c;
      const ey = by - ay;
      const wx = (px - ax) * c;
      const wy = py - ay;
      const ll = ex * ex + ey * ey;
      const t = ll > 0 ? Math.min(1, Math.max(0, (wx * ex + wy * ey) / ll)) : 0;
      const d = Math.hypot(wx - t * ex, wy - t * ey);
      if (d > far) {
        far = d;
        at = k;
      }
    }
    if (far > tol) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return line.filter((_, k) => keep[k]);
}

/** the segment p–q clipped to a box (Liang–Barsky), or null */
function clip(
  p: [number, number],
  q: [number, number],
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): [number, number, number, number] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  for (const [pp, qq] of [
    [-dx, p[0] - x0],
    [dx, x1 - p[0]],
    [-dy, p[1] - y0],
    [dy, y1 - p[1]],
  ] as [number, number][]) {
    if (pp === 0) {
      if (qq < 0) return null;
    } else {
      const r = qq / pp;
      if (pp < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
    }
  }
  if (t0 > t1) return null;
  return [p[0] + t0 * dx, p[1] + t0 * dy, p[0] + t1 * dx, p[1] + t1 * dy];
}

/** the lines cut into the cells: each cell's pieces, their ends from its centre [SEG_UNIT] */
export function cellPieces(polylines: number[][][]): number[][] {
  const cells: number[][] = Array.from({ length: SEG_COLS * SEG_ROWS }, () => []);
  for (const line of polylines)
    for (let k = 1; k < line.length; k++) {
      const [lon0, lat0] = line[k - 1] as [number, number];
      let [lon1, lat1] = line[k] as [number, number];
      if (lon1 - lon0 > 180) lon1 -= 360;
      if (lon1 - lon0 < -180) lon1 += 360;
      const r0 = Math.max(0, Math.floor((90 - Math.max(lat0, lat1) - SEG_MARGIN) / SEG_CELL));
      const r1 = Math.min(SEG_ROWS - 1, Math.floor((90 - Math.min(lat0, lat1) + SEG_MARGIN) / SEG_CELL));
      for (let r = r0; r <= r1; r++) {
        const cy = 90 - (r + 0.5) * SEG_CELL;
        const ml = segMarginLon(r);
        const c0 = Math.floor((Math.min(lon0, lon1) - ml + 180) / SEG_CELL);
        const c1 = Math.floor((Math.max(lon0, lon1) + ml + 180) / SEG_CELL);
        for (let cc = c0; cc <= c1; cc++) {
          const cx = -180 + (cc + 0.5) * SEG_CELL;
          const h = SEG_CELL / 2;
          const piece = clip([lon0, lat0], [lon1, lat1], cx - h - ml, cx + h + ml, cy - h - SEG_MARGIN, cy + h + SEG_MARGIN);
          if (!piece) continue;
          const c = ((cc % SEG_COLS) + SEG_COLS) % SEG_COLS;
          const q = (v: number) => Math.max(-32767, Math.min(32767, Math.round(v / SEG_UNIT)));
          cells[r * SEG_COLS + c]!.push(q(piece[0] - cx), q(piece[1] - cy), q(piece[2] - cx), q(piece[3] - cy));
        }
      }
    }
  return cells;
}

/** the segments' file: the cells' counts (uint16: the coasts' cells, then the borders'), then their pieces (int16 × 4) */
export function encodeSegs(coast: number[][], border: number[][]): Uint8Array {
  const all = [...coast, ...border];
  const pieces = all.reduce((n, c) => n + c.length / 4, 0);
  const counts = new Uint16Array(all.map((c) => c.length / 4));
  const ends = new Int16Array(pieces * 4);
  let o = 0;
  for (const c of all) {
    ends.set(c, o);
    o += c.length;
  }
  const out = new Uint8Array(counts.byteLength + ends.byteLength);
  out.set(new Uint8Array(counts.buffer), 0);
  out.set(new Uint8Array(ends.buffer), counts.byteLength);
  return out;
}

async function lines(arg: string | undefined, name: string): Promise<number[][][]> {
  const text = arg ? await Bun.file(arg).text() : await (await fetch(`${NE}/${name}.geojson`)).text();
  const out: number[][][] = [];
  for (const f of JSON.parse(text).features) {
    const g = f.geometry;
    if (g.type === "LineString") out.push(g.coordinates);
    else if (g.type === "MultiLineString") out.push(...g.coordinates);
    else if (g.type === "Polygon") out.push(...g.coordinates);
    else if (g.type === "MultiPolygon") for (const p of g.coordinates) out.push(...p);
  }
  return out;
}

if (import.meta.main) {
  const t0 = performance.now();
  const [coastArg, borderArg] = process.argv.slice(2);
  const coastCells = cellPieces((await lines(coastArg, "ne_50m_coastline")).map((l) => simplify(l)));
  const borderCells = cellPieces((await lines(borderArg, "ne_50m_admin_0_boundary_lines_land")).map((l) => simplify(l)));
  const gz = gzipSync(encodeSegs(coastCells, borderCells), { level: 9 });
  await Bun.write(OUT, gz);
  const all = [...coastCells, ...borderCells];
  const most = Math.max(...all.map((c) => c.length / 4));
  const total = all.reduce((n, c) => n + c.length / 4, 0);
  console.log(
    `${OUT}: ${total} pieces, at most ${most} in a cell, ${(gz.length / 1024).toFixed(0)} KiB gzipped, ${((performance.now() - t0) / 1000).toFixed(1)} s`,
  );
}
