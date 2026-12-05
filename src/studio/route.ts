// PLAN-RENDU-VIDEO-AAA RV8 — a film's route: the places a recording's view went through, and the cells the world will want along
// them. One owner for the selection: what the readiness checks along a track (readiness.ts — J8-A's `flightReady({ track })`, the
// promo director's, the Studio's) and what the Studio prepares before a film's first frame are the same cells.
// Pure: no DOM, no cache (readiness.ts reads the caches and prepares).

import { inBdtopoBox } from "../system/bdtopo";
import { FOREST_NEAR_M, MESH_NEAR_M } from "../system/building-cells";
import { tilesWithin } from "../system/ign-canopy";
import { cellsAlong } from "../system/zone-cells";
import { ZONE_FAR_REACH_M, ZONE_STREET_REACH_M } from "../system/zones";

export type Tile = { x: number; y: number };
/** a place [° geodetic latitude, longitude — WGS84] */
export type LatLon = readonly [number, number];

const M_PER_DEG = 111_320;
const metres = (a: LatLon, b: LatLon) =>
  Math.hypot((b[0] - a[0]) * M_PER_DEG, (b[1] - a[1]) * M_PER_DEG * Math.cos((a[0] * Math.PI) / 180));

/**
 * A recording's places thinned to a track: a point each `stepM` [m] along the way (the first and the last kept), the frames without a
 * place on the Earth (off it, a recording made before RV8) left out. Empty when none has one.
 */
export function trackOf(places: readonly (LatLon | null | undefined)[], stepM = 250): [number, number][] {
  const out: [number, number][] = [];
  let last: LatLon | null = null;
  let tail: LatLon | null = null;
  for (const p of places) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    tail = p;
    if (!last || metres(last, p) >= stepM) {
      out.push([p[0], p[1]]);
      last = p;
      tail = null;
    }
  }
  if (tail && last && metres(last, tail) > 1) out.push([tail[0], tail[1]]);
  return out;
}

/**
 * The cells a track wants (J8-A's selection, moved from readiness.ts whole): the far layer's building cells within its reach and the
 * street cells within the lamps' (z 15, the track sampled every 2 km), the mesh cells within MESH_NEAR_M in the BD TOPO's box and the
 * forest cells within FOREST_NEAR_M (zone-cells.ts cellsAlong: the zones' own selection).
 */
export function routeCells(
  points: readonly (readonly [number, number, number?])[],
  /** the far layer's reach [m] (default its own, ZONE_FAR_REACH_M) */
  farReach: number = ZONE_FAR_REACH_M,
): {
  far: Tile[];
  street: Tile[];
  mesh: Tile[];
  forest: Tile[];
} {
  const pts = points.map((q) => [q[0], q[1]] as [number, number]);
  if (!pts.length) return { far: [], street: [], mesh: [], forest: [] };
  // (the track sampled every 2 km: the cells within reach of each)
  const samples: [number, number][] = [];
  for (let k = 0; k < pts.length; k++) {
    const [a, b] = [pts[k]!, pts[Math.min(k + 1, pts.length - 1)]!];
    const km = Math.hypot((b[0] - a[0]) * 111.2, (b[1] - a[1]) * 111.2 * Math.cos((a[0] * Math.PI) / 180));
    const n = Math.max(1, Math.ceil(km / 2));
    for (let i = 0; i < n; i++) samples.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  }
  samples.push(pts[pts.length - 1]!);
  const within = (reach: number) => {
    const seen = new Map<string, Tile>();
    for (const [la, lo] of samples)
      for (const t of tilesWithin(15, la, lo, reach)) if (!seen.has(`${t.x}/${t.y}`)) seen.set(`${t.x}/${t.y}`, { x: t.x, y: t.y });
    return [...seen.values()];
  };
  return {
    far: within(farReach),
    street: within(ZONE_STREET_REACH_M),
    mesh: cellsAlong(pts, MESH_NEAR_M).filter((t) => inBdtopoBox(t.x, t.y)),
    forest: cellsAlong(pts, FOREST_NEAR_M),
  };
}

/**
 * (RV8, 5 Dec 2026) Where a film's near scene is centred along its route: the places split into stretches each scene holds — every
 * place of a stretch within `holdM` [m] of its centre (the middle of their box) —, the first from 0; a stretch's `t` [s] the film's time
 * it begins. The game centres its scene ahead of the craft by its speed × the last build's time (renderer.ts buildLead); a film knows
 * where its view goes: one scene for the whole of a short take where the game's lead asked two (Luxembourg-ville at 150 m/s, 10.5 s:
 * two full scenes of ~27 s each, studio-rv8, 4 Dec 2026). Empty without places.
 */
export function sceneFoci(places: readonly { t: number; p: LatLon }[], holdM: number): { t: number; centre: [number, number] }[] {
  const out: { t: number; centre: [number, number] }[] = [];
  let s = 0;
  while (s < places.length) {
    let box: [number, number, number, number] | null = null;
    let j = s;
    for (; j < places.length; j++) {
      const p = places[j]!.p;
      const b: [number, number, number, number] = box
        ? [Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1])]
        : [p[0], p[1], p[0], p[1]];
      // (its half-diagonal: every place of the box within it of the box's middle)
      if (box && metres([b[0], b[1]], [b[2], b[3]]) / 2 > holdM) break;
      box = b;
    }
    out.push({ t: places[s]!.t, centre: [(box![0] + box![2]) / 2, (box![1] + box![3]) / 2] });
    s = j;
  }
  return out;
}

/** The stretch a film's time falls in (sceneFoci): its centre, or null before the first / without any. */
export function focusAt(foci: readonly { t: number; centre: [number, number] }[], t: number): [number, number] | null {
  let c: [number, number] | null = null;
  for (const f of foci) {
    if (f.t > t) break;
    c = f.centre;
  }
  return c ?? foci[0]?.centre ?? null;
}
