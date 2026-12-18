// PLAN-SCANNER-AAA SC3 — the load map: where each part of the view stands, for the scanner's « load » mode (shaders/scanner.wgsl
// loadInk). Each tile level of the Earth (EarthTiles.loadLevels: the relief's, the orthophotos') gives its window — z, its first
// tile, its width and height in tiles — and each tile's state; the map is one texel a tile, a row a level, the levels finest first
// for each kind. The shader finds a pixel's tile at each level by Web Mercator — exact: the tiles' own edges are drawn —, the finest
// level holding it says its state. A tile come in lights up (its freshness, 1 → 0 over LOAD_FRESH_MS).
//
// Pure (buildLoadMap — tested under Bun); the renderer writes the texels and the levels' table each frame the mode shows.

/** a tile's state (shaders/scanner.wgsl loadColour — × 32 in the texel's red) */
export const LOAD_STATE = {
  unknown: 0,
  none: 1,
  waiting: 2,
  inFlight: 3,
  coarse: 4,
  fine: 5,
  failed: 6,
} as const;
export type LoadState = (typeof LOAD_STATE)[keyof typeof LOAD_STATE];

/** a level's window and its tiles' states, as EarthTiles gives them */
export interface LoadLevel {
  /** 0 the relief, 1 the orthophotos */
  kind: 0 | 1;
  z: number;
  /** its first tile (x wraps at n = 2^z), its window's size in tiles */
  x0: number;
  y0: number;
  w: number;
  h: number;
  n: number;
  /** each tile's state, row by row (w × h) */
  states: ArrayLike<number>;
}

/** the texels a row holds (a level's window ≤ 16 × 16 tiles) */
export const LOAD_MAP_W = 256;
/** the levels the map holds */
export const LOAD_MAP_ROWS = 32;
/** how long a tile come in shines [ms] */
export const LOAD_FRESH_MS = 1500;
/** shaders/scanner.wgsl loadLevels: two vec4 a level */
export const LOAD_LEVEL_FLOATS = 8;

const PRIMED = "∅";

/** the map's texels (rgba8: r the state × 32, g the freshness × 255) and the levels' table, built from `levels` at `now`; `seen`
 *  keeps when each tile came in (its key `kind/z/x/y` → ms), between calls — empty at a scan's start (the tiles in then are not news) */
export function buildLoadMap(
  levels: readonly LoadLevel[],
  now: number,
  seen: Map<string, number>,
  out?: { texels: Uint8Array<ArrayBuffer>; table: Float32Array<ArrayBuffer> },
): { texels: Uint8Array<ArrayBuffer>; table: Float32Array<ArrayBuffer>; count: number; counts: Record<string, number> } {
  const texels = out?.texels ?? new Uint8Array(LOAD_MAP_W * LOAD_MAP_ROWS * 4);
  const table = out?.table ?? new Float32Array(LOAD_MAP_ROWS * LOAD_LEVEL_FLOATS);
  texels.fill(0);
  table.fill(0);
  const counts: Record<string, number> = { none: 0, waiting: 0, inFlight: 0, coarse: 0, fine: 0, failed: 0 };
  const names = ["unknown", "none", "waiting", "inFlight", "coarse", "fine", "failed"];
  // (finest first in each kind: the shader takes the first level holding the pixel)
  const order = [...levels].filter((L) => L.w > 0 && L.h > 0 && L.w * L.h <= LOAD_MAP_W).sort((a, b) => a.kind - b.kind || b.z - a.z);
  const alive = new Set<string>();
  // (the first map of a scan: the tiles already in are not news — only those that come in while it shows light up)
  const primed = seen.has(PRIMED);
  let row = 0;
  for (const L of order) {
    if (row >= LOAD_MAP_ROWS) break;
    for (let j = 0; j < L.h; j++)
      for (let i = 0; i < L.w; i++) {
        const s = (L.states[j * L.w + i] ?? 0) as LoadState;
        const key = `${L.kind}/${L.z}/${(((L.x0 + i) % L.n) + L.n) % L.n}/${L.y0 + j}`;
        let fresh = 0;
        if (s === LOAD_STATE.fine) {
          alive.add(key);
          let at = seen.get(key);
          if (at === undefined) {
            at = primed ? now : now - LOAD_FRESH_MS;
            seen.set(key, at);
          }
          fresh = Math.max(0, 1 - (now - at) / LOAD_FRESH_MS);
        }
        const name = names[s];
        if (name && name !== "unknown") counts[name] = (counts[name] ?? 0) + 1;
        const t = (row * LOAD_MAP_W + j * L.w + i) * 4;
        texels[t] = Math.min(255, s * 32);
        texels[t + 1] = Math.round(fresh * 255);
        texels[t + 3] = 255;
      }
    table.set([L.z, L.x0, L.y0, L.w, L.h, L.n, L.kind, row], row * LOAD_LEVEL_FLOATS);
    row++;
  }
  // (a tile gone from every window forgotten: come in again, it shines again)
  for (const k of seen.keys()) if (k !== PRIMED && !alive.has(k)) seen.delete(k);
  seen.set(PRIMED, now);
  return { texels, table, count: row, counts };
}
