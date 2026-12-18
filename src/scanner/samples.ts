// PLAN-SCANNER-AAA SC2, SC4, SC5 — what the scanner's pass reads back of the view: a grid of the image's points (SCAN_GRID_X ×
// SCAN_GRID_Y, each at its cell's centre) and the aimed point (the screen's centre), each its height over the sea, its distance, its
// class, its identity, its latitude and longitude, the levels of its tiles (shaders/scanner.wgsl writeSample; scanner/pass.ts copies
// them out every few frames). From them, on the CPU: the aimed point's place and detail (SC2), the summits in view (SC4), the
// buildings and their height (SC5) — labels the overlay draws where the samples stand on the screen (ui/overlay.ts).
//
// Pure (tested under Bun: tests/scanner-samples.test.ts).

export const SCAN_GRID_X = 48;
export const SCAN_GRID_Y = 27;
/** the grid's points, then the aimed point */
export const SCAN_SAMPLES = SCAN_GRID_X * SCAN_GRID_Y + 1;
/** two vec4 a sample (shaders/scanner.wgsl scanSamples) */
export const SCAN_SAMPLE_FLOATS = 8;

/** a sample's class (shaders/scanner.wgsl writeSample: its raster code, else these) */
export const SAMPLE_SKY = -1;
export const SAMPLE_CRAFT = -2;
export const SAMPLE_TREE = 100;

export interface ScanSample {
  /** its place on the screen (0 … 1 of the width, of the height) */
  x: number;
  y: number;
  /** its height over the sea [m] (over the figure off the Earth) */
  h: number;
  /** its distance from the eye [m] */
  d: number;
  /** the raster's code (0 … 63: the ground's 0 … 56, a turbine 57, a pylon 58, a building's box 60, a bridge 61 or ≥ 63, a building
   *  62), SAMPLE_TREE a tree, SAMPLE_SKY none, SAMPLE_CRAFT the flown craft */
  code: number;
  /** the raster's identity (0 none) */
  id: number;
  /** latitude, longitude [°] (NaN off a body) */
  lat: number;
  lon: number;
  /** the finest level of its tile there and that tile's state (shaders/scanner.wgsl loadZ: z + state / 10 — scanner/load-map.ts
   *  LOAD_STATE): the relief's, the orthophotos' (-1 unknown) */
  reliefZ: number;
  orthoZ: number;
}

/** a level read back (z + state / 10) as its z and its tile's state (LOAD_STATE: 5 drawn, 4 a coarser one stands in …); null none */
export function levelOf(v: number): { z: number; state: number } | null {
  if (!(v >= 0)) return null;
  const z = Math.floor(v + 1e-3);
  return { z, state: Math.round((v - z) * 10) };
}

export interface ScanSamples {
  /** the grid, row by row (null: nothing there — the sky, the craft) */
  grid: (ScanSample | null)[];
  /** the screen's centre's (null: the sky) */
  aim: ScanSample | null;
}

const isGround = (s: ScanSample | null | undefined): s is ScanSample => !!s && s.code >= 0 && s.code < 56.5;
const isBuilding = (s: ScanSample | null | undefined): s is ScanSample =>
  !!s && ((s.code > 59.5 && s.code < 60.5) || (s.code > 61.5 && s.code < 62.5));

/** where the sample i stands on the screen (its cell's centre; the last, the centre) */
export function sampleAt(i: number): { x: number; y: number } {
  if (i >= SCAN_GRID_X * SCAN_GRID_Y) return { x: 0.5, y: 0.5 };
  return { x: ((i % SCAN_GRID_X) + 0.5) / SCAN_GRID_X, y: (Math.floor(i / SCAN_GRID_X) + 0.5) / SCAN_GRID_Y };
}

/** the samples from the floats read back (their identities as the same bits — `bits`, a Uint32Array over the same buffer) */
export function readSamples(f: Float32Array, bits: Uint32Array): ScanSamples {
  const grid: (ScanSample | null)[] = [];
  let aim: ScanSample | null = null;
  for (let i = 0; i < SCAN_SAMPLES; i++) {
    const o = i * SCAN_SAMPLE_FLOATS;
    const d = f[o + 1]!;
    const code = f[o + 2]!;
    const ok = d > 0 && code >= 0 && Number.isFinite(f[o]!);
    const at = sampleAt(i);
    const s: ScanSample | null = ok
      ? {
          x: at.x,
          y: at.y,
          h: f[o]!,
          d,
          code,
          id: bits[o + 3]!,
          lat: Math.abs(f[o + 4]!) <= 90 ? f[o + 4]! : Number.NaN,
          lon: Math.abs(f[o + 4]!) <= 90 ? f[o + 5]! : Number.NaN,
          reliefZ: f[o + 6]!,
          orthoZ: f[o + 7]!,
        }
      : null;
    if (i < SCAN_GRID_X * SCAN_GRID_Y) grid.push(s);
    else aim = s;
  }
  return { grid, aim };
}

export interface ScanSummit {
  x: number;
  y: number;
  h: number;
  d: number;
}

/**
 * The summits in view (SC4): the grid's ground points higher than their eight neighbours (the sky or nothing counts as lower — a peak
 * against the sky), standing out from the lowest of them by `prominence` (20 m, or 1/500 of the distance far), within `reach` [m],
 * 50 m over the sea at least; the highest `max`, two cells apart at least.
 */
export function scanSummits(g: readonly (ScanSample | null)[], max = 6, reach = 80_000): ScanSummit[] {
  const X = SCAN_GRID_X,
    Y = SCAN_GRID_Y;
  const found: (ScanSummit & { i: number; j: number })[] = [];
  for (let j = 0; j < Y; j++)
    for (let i = 0; i < X; i++) {
      const s = g[j * X + i];
      if (!isGround(s) || s.d > reach || s.h < 50) continue;
      let top = true;
      let low = s.h;
      let grounds = 0;
      for (let dj = -1; dj <= 1 && top; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ii = i + di,
            jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= X || jj >= Y) continue;
          const n = g[jj * X + ii];
          if (!n || n.code < 0) continue;
          if (n.h >= s.h) {
            top = false;
            break;
          }
          if (isGround(n)) {
            grounds++;
            low = Math.min(low, n.h);
          }
        }
      if (!top || grounds < 2) continue;
      if (s.h - low < Math.max(20, s.d / 500)) continue;
      found.push({ x: s.x, y: s.y, h: s.h, d: s.d, i, j });
    }
  found.sort((a, b) => b.h - a.h);
  const out: (ScanSummit & { i: number; j: number })[] = [];
  for (const f of found) {
    if (out.some((o) => Math.abs(o.i - f.i) < 2 && Math.abs(o.j - f.j) < 2)) continue;
    out.push(f);
    if (out.length >= max) break;
  }
  return out.map(({ x, y, h, d }) => ({ x, y, h, d }));
}

export interface ScanBuilding {
  x: number;
  y: number;
  id: number;
  d: number;
  /** its height over the ground beside it [m] (null: no ground seen beside it) */
  height: number | null;
}

/**
 * The buildings in view (SC5): the grid's points on a building, one a building (its identity) — its nearest point, its highest —, its
 * height the highest point's over the lowest ground in its points' neighbourhoods (2 … 600 m, else unknown); the nearest `max`.
 */
export function scanBuildings(g: readonly (ScanSample | null)[], max = 6): ScanBuilding[] {
  const X = SCAN_GRID_X,
    Y = SCAN_GRID_Y;
  const by = new Map<number, { near: ScanSample; top: number; ground: number }>();
  for (let j = 0; j < Y; j++)
    for (let i = 0; i < X; i++) {
      const s = g[j * X + i];
      if (!isBuilding(s)) continue;
      let ground = Number.POSITIVE_INFINITY;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const ii = i + di,
            jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= X || jj >= Y) continue;
          const n = g[jj * X + ii];
          if (isGround(n)) ground = Math.min(ground, n.h);
        }
      const key = s.id || -(j * X + i + 1);
      const b = by.get(key);
      if (!b) by.set(key, { near: s, top: s.h, ground });
      else {
        if (s.d < b.near.d) b.near = s;
        b.top = Math.max(b.top, s.h);
        b.ground = Math.min(b.ground, ground);
      }
    }
  const out: ScanBuilding[] = [];
  for (const [, b] of by) {
    const h = b.top - b.ground;
    out.push({ x: b.near.x, y: b.near.y, id: b.near.id, d: b.near.d, height: h >= 2 && h <= 600 ? h : null });
  }
  out.sort((a, b) => a.d - b.d);
  return out.slice(0, max);
}

/** the aimed point's place, as the scanner's reticle says it: `43.0712° N · 6.3210° E` */
export function latLonText(lat: number, lon: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "";
  const a = `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? "N" : "S"}`;
  const b = `${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? "E" : "W"}`;
  return `${a} · ${b}`;
}

/** the summits' reach [m]: 80 km, or the scan's own — the horizon from the eye (its uniform's eye.w: scanner/pass.ts scanReach) */
export function summitReach(floats: ArrayLike<number> | null | undefined): number {
  return Math.max(80_000, floats?.[11] ?? 0);
}

/**
 * The aimed point (SC2): the screen's centre where it meets a surface on a body; where it does not — the sky over the horizon, the
 * craft in a chase view —, the first ground straight under it (the grid's centre column, down from the centre). null none.
 */
export function aimOf(s: ScanSamples): ScanSample | null {
  if (s.aim && Number.isFinite(s.aim.lat)) return s.aim;
  const i = SCAN_GRID_X >> 1;
  for (let j = SCAN_GRID_Y >> 1; j < SCAN_GRID_Y; j++) {
    const g = s.grid[j * SCAN_GRID_X + i];
    if (g && Number.isFinite(g.lat)) return g;
  }
  return null;
}
