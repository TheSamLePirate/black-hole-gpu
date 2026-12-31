// The game's buildings left out under an imported object (docs/PLAN-GIS-VIEWER-AAA.md §3, G4-3D: « masquer le bâtiment du jeu
// sous l'objet importé »): the footprints of the GIS viewer's 3D objects standing on the ground (a model's outline on the ground,
// an extruded polygon's rings), as places [°]. A building of the J8 cells — near (near-meshes.ts, the mesh cells) and far
// (building-far.ts, the records) — whose footprint's centre falls inside one is not drawn, nor met by the walker, nor mirrored by
// the water. The rule is the centre's: a neighbour whose wall only touches the outline stays (a hull drawn round a model's foot
// may reach past its walls by a metre). A drone scan's footprint (PLAN-DRONE-AAA D4, Sam's decision of 10 Dec 2026) masks by
// overlap too: a building with OVERLAP_SHARE of its footprint inside goes, its centre outside or not — the scan's footprint is what
// stands, measured (a building beside a scanned house, its centre a metre past the outline, stood in the scan). The masks change:
// the cells they touch, before and after, are put again (their records and meshes are the cache's: nothing read again). The
// lighthouses' towers drawn add theirs (PLAN-PHARES-AAA PH6: controller/lighthouses.ts lighthouseMaskRings, joined in main.ts).

import { cellOf, CELL_Z, fromCell } from "./building-cells";

/** a mask: its outline (lon, lat [°], not closed), its box; `overlap`: a building partly inside goes too (a drone scan's);
 *  `buildingsOnly`: the trees, the lamps, the turbines and the barriers inside stay (a famous bridge's tower: its foot is land, its
 *  deck carries lamps) */
export interface BuildingMask {
  ring: [number, number][];
  box: { w: number; s: number; e: number; n: number };
  overlap?: boolean;
  buildingsOnly?: boolean;
}

/** the share of a building's footprint inside an overlap mask that takes it out (of 5 × 5 points over its box) */
export const OVERLAP_SHARE = 0.3;
const OVERLAP_STEPS = [-0.8, -0.4, 0, 0.4, 0.8];

let masks: BuildingMask[] = [];
let revision = 0;
let key = "";

/** the masks now, their revision (changed: the cells they touch put again) */
export function buildingMasks(): { masks: readonly BuildingMask[]; revision: number } {
  return { masks, revision };
}

/** Sets the masks (outlines [lon, lat][]; `overlap[i]`: ring i masks by overlap — a scan's; `buildingsOnly[i]`: the buildings alone):
 *  the revision moved and the cells touched (the old masks' and the new ones') returned — `${z}/${x}/${y}` keys at CELL_Z — when they
 *  changed, null when the same. */
export function setBuildingMasks(
  rings: readonly (readonly [number, number][])[],
  overlap: readonly boolean[] = [],
  buildingsOnly: readonly boolean[] = [],
): Set<string> | null {
  const k = rings
    .map(
      (r, i) => `${overlap[i] ? "o" : ""}${buildingsOnly[i] ? "b" : ""}${r.map((p) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`).join(";")}`,
    )
    .join("|");
  if (k === key) return null;
  key = k;
  const next = masksOf(rings, overlap, buildingsOnly);
  const touched = new Set<string>();
  for (const m of [...masks, ...next]) for (const c of cellsUnder(m)) touched.add(c);
  masks = next;
  revision++;
  return touched;
}

/** Masks of outlines ([lon, lat][], at least three points) — their boxes made (the scenery's worker's, from its request) */
export function masksOf(
  rings: readonly (readonly (readonly [number, number])[])[],
  overlap: readonly boolean[] = [],
  buildingsOnly: readonly boolean[] = [],
): BuildingMask[] {
  return rings
    .map((r, i) => ({ r, o: !!overlap[i], b: !!buildingsOnly[i] }))
    .filter(({ r }) => r.length >= 3)
    .map(({ r, o, b }) => {
      let w = Infinity,
        s = Infinity,
        e = -Infinity,
        n = -Infinity;
      for (const [lon, lat] of r) {
        w = Math.min(w, lon);
        e = Math.max(e, lon);
        s = Math.min(s, lat);
        n = Math.max(n, lat);
      }
      return {
        ring: r.map((p) => [p[0], p[1]] as [number, number]),
        box: { w, s, e, n },
        ...(o ? { overlap: true } : {}),
        ...(b ? { buildingsOnly: true } : {}),
      };
    });
}

/** The masks of what stands beside the buildings — trees, lamps, turbines, barriers —: all but the buildings' own */
export const objectMasksOf = (list: readonly BuildingMask[]): BuildingMask[] => list.filter((m) => !m.buildingsOnly);

/** The scenery's worker's request (scenery-data.ts): the two kinds apart, their outlines copied; empty lists left out */
export function maskRequest(list: readonly BuildingMask[]): { masks?: [number, number][][]; buildingMasks?: [number, number][][] } {
  const rings = (l: readonly BuildingMask[]) => l.map((m) => m.ring.map((p) => [p[0], p[1]] as [number, number]));
  const objects = rings(objectMasksOf(list)),
    alone = rings(list.filter((m) => m.buildingsOnly));
  return { ...(objects.length ? { masks: objects } : {}), ...(alone.length ? { buildingMasks: alone } : {}) };
}

/** the cells (CELL_Z) a mask's box touches */
function cellsUnder(m: BuildingMask): string[] {
  const a = cellOf(m.box.n, m.box.w),
    b = cellOf(m.box.s, m.box.e);
  const out: string[] = [];
  // (a box over the antimeridian: not wrapped — a mask is a building's size)
  for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++)
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) out.push(`${CELL_Z}/${x}/${y}`);
  return out;
}

/** Is a place [°] inside a mask? */
export function maskedAt(lat: number, lon: number, list: readonly BuildingMask[] = masks): boolean {
  for (const m of list) {
    if (lat < m.box.s || lat > m.box.n || lon < m.box.w || lon > m.box.e) continue;
    let inside = false;
    const r = m.ring;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i]!,
        [xj, yj] = r[j]!;
      if (yi > lat !== yj > lat && lon < xi + ((lat - yi) * (xj - xi)) / (yj - yi)) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

/**
 * A cell's buildings masked: each building's footprint centre (east, north [m] in the cell's frame — `centres`, two a building,
 * NaN: none) tested; with `axes` (four a building: its box's half-sides as east, north vectors [m] — the long one, then the short
 * one), a building OVERLAP_SHARE inside an overlap mask too. Null when none is (the cell drawn whole).
 */
export function maskedBuildings(
  origin: { lat: number; lon: number },
  centres: ArrayLike<number>,
  list: readonly BuildingMask[] = masks,
  axes?: ArrayLike<number>,
): Uint8Array | null {
  if (!list.length) return null;
  const n = centres.length / 2;
  const over = axes ? list.filter((m) => m.overlap) : [];
  let out: Uint8Array | null = null;
  for (let r = 0; r < n; r++) {
    const e = centres[2 * r]!,
      no = centres[2 * r + 1]!;
    if (!Number.isFinite(e) || !Number.isFinite(no)) continue;
    const p = fromCell(origin, e, no);
    let hit = maskedAt(p.lat, p.lon, list);
    if (!hit && over.length && axes) {
      const ae = axes[4 * r]!,
        an = axes[4 * r + 1]!,
        be = axes[4 * r + 2]!,
        bn = axes[4 * r + 3]!;
      // (only near an overlap mask's box: the building's reach about its centre)
      const reach = Math.hypot(ae, an) + Math.hypot(be, bn);
      const dLat = reach / 111_000,
        dLon = reach / (111_000 * Math.max(0.01, Math.cos((p.lat * Math.PI) / 180)));
      const near = over.filter(
        (m) => p.lat + dLat >= m.box.s && p.lat - dLat <= m.box.n && p.lon + dLon >= m.box.w && p.lon - dLon <= m.box.e,
      );
      if (near.length && Number.isFinite(ae + an + be + bn)) {
        let inside = 0;
        for (const u of OVERLAP_STEPS)
          for (const v of OVERLAP_STEPS) {
            const q = fromCell(origin, e + u * ae + v * be, no + u * an + v * bn);
            if (maskedAt(q.lat, q.lon, near)) inside++;
          }
        hit = inside >= OVERLAP_SHARE * OVERLAP_STEPS.length ** 2;
      }
    }
    if (!hit) continue;
    out ??= new Uint8Array(n);
    out[r] = 1;
  }
  return out;
}

/** a Web Mercator tile's box [°] (z, x, y: the relief's tiles, earth-tiles.ts) */
export function tileBox(z: number, x: number, y: number) {
  const n = 2 ** z;
  const lat = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / n))) * 180) / Math.PI;
  return { w: (x / n) * 360 - 180, e: ((x + 1) / n) * 360 - 180, n: lat(y), s: lat(y + 1) };
}

/**
 * The texels (side × side over a Web Mercator tile, row-major from its north-west) under a mask: a texel whose square touches
 * an outline — its centre or one of its corners inside — set to 1; null when none. The far levels' overground (earth-tiles.ts
 * I6: the IGN's surface model over its ground, a tower's lattice in it) is left out there, as the J8 buildings are: an imported
 * Eiffel Tower over its own LiDAR silhouette showed a dark block of it round its second floor once the J8 boxes that hid it went
 * (e2e gis-eiffel, 5 Dec 2026). Corners as well as the centre: a z 13 texel is 12 m at Paris, a lattice's top in its corner.
 */
export function overgroundCut(z: number, x: number, y: number, side: number, list: readonly BuildingMask[] = masks): Uint8Array | null {
  if (!list.length) return null;
  const b = tileBox(z, x, y);
  const n = 2 ** z;
  const lonAt = (u: number) => ((x + u / side) / n) * 360 - 180;
  const latAt = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + v / side)) / n))) * 180) / Math.PI;
  let out: Uint8Array | null = null;
  for (const m of list) {
    if (m.box.e < b.w || m.box.w > b.e || m.box.n < b.s || m.box.s > b.n) continue;
    // (the texels the mask's box covers, one more each side)
    const c0 = Math.max(0, Math.floor(((m.box.w - b.w) / (b.e - b.w)) * side) - 1);
    const c1 = Math.min(side - 1, Math.floor(((m.box.e - b.w) / (b.e - b.w)) * side) + 1);
    let r0 = side - 1,
      r1 = 0;
    for (let r = 0; r < side; r++)
      if (latAt(r + 1) <= m.box.n && latAt(r) >= m.box.s) {
        r0 = Math.min(r0, r);
        r1 = Math.max(r1, r);
      }
    r0 = Math.max(0, r0 - 1);
    r1 = Math.min(side - 1, r1 + 1);
    const one = [m];
    // (a mask smaller than a texel — z 9's are 200 m at Paris —: the texel under its box's centre)
    const mc = Math.floor(((0.5 * (m.box.w + m.box.e) - b.w) / (b.e - b.w)) * side);
    let mr = -1;
    for (let r = 0; r < side && mr < 0; r++) if (latAt(r + 1) <= 0.5 * (m.box.s + m.box.n)) mr = r;
    if (mc >= 0 && mc < side && mr >= 0) {
      out ??= new Uint8Array(side * side);
      out[mr * side + mc] = 1;
    }
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const hit =
          maskedAt(latAt(r + 0.5), lonAt(c + 0.5), one) ||
          maskedAt(latAt(r), lonAt(c), one) ||
          maskedAt(latAt(r), lonAt(c + 1), one) ||
          maskedAt(latAt(r + 1), lonAt(c), one) ||
          maskedAt(latAt(r + 1), lonAt(c + 1), one);
        if (!hit) continue;
        out ??= new Uint8Array(side * side);
        out[r * side + c] = 1;
      }
  }
  return out;
}

/** The convex hull of points (x, y), anticlockwise, not closed (Andrew's monotone chain). */
export function convexHull(pts: readonly [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [],
    hi: [number, number][] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop();
    lo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!;
    while (hi.length >= 2 && cross(hi[hi.length - 2]!, hi[hi.length - 1]!, q) <= 0) hi.pop();
    hi.push(q);
  }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

/** (the tests') the masks forgotten */
export function resetBuildingMasks() {
  masks = [];
  key = "";
  revision++;
}
