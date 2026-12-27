import type { HeliRun } from "../controller/heliflight";
import { VESSELS } from "../vessels";
import type { V3 } from "./h145";
import { LOADS, type LoadKind } from "./line";

// What hangs under the flown helicopter, and what it left on the ground, as ship.ts draws them (docs/PLAN-NAVETTE-HELICOPTERES.md, H5): the hoist's
// arm, a cable stretched from where it is made fast to its load, the load in line with it — upright once on the ground —, the loads lying. In the
// ship's frame (x left, y up, z ahead, its origin the craft's). Pure.

export type HeliGearId =
  | "heli-hoist"
  | "heli-cable"
  | "heli-hook"
  | "heli-crate"
  | "heli-bucket"
  | "heli-rescuer"
  | "heli-survivor"
  | "heli-float";
export interface Hung {
  id: HeliGearId;
  p: V3;
  /** its axes: the images of its x, its y, its z (columns) */
  x: V3;
  y: V3;
  z: V3;
}
/** where its four floats lie along its skids, from its centre of gravity: ahead, left, up [m] */
export const FLOAT_AT: readonly V3[] = [
  [1.62, 1.34, -1.16],
  [1.62, -1.34, -1.16],
  [-0.42, 1.34, -1.16],
  [-0.42, -1.34, -1.16],
];
/** a cable's radius [m]; what lies farther than this is not drawn [m] */
export const CABLE_R = 0.004;
export const SEEN = 2500;
const MESH: Record<LoadKind, HeliGearId> = {
  crate: "heli-crate",
  bucket: "heli-bucket",
  rescuer: "heli-rescuer",
  survivor: "heli-survivor",
  hook: "heli-hook",
};
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** axes with `up`, their z as near `ahead` as it can be */
function upright(up: V3, ahead: V3): { x: V3; y: V3; z: V3 } {
  const y = unit(up);
  const x = unit(cross(y, ahead));
  return { x, y, z: cross(x, y) };
}

/** where the searchlight looks when something hangs: from under its nose to the load (craft axes); null: nothing hangs */
export function hungWay(run: HeliRun): V3 | null {
  const L = run.flight.line;
  if (!L || L.length < 3) return null;
  const R = run.flight.R;
  const b = [0, 1, 2].map((c) => R[c]! * L.r[0] + R[3 + c]! * L.r[1] + R[6 + c]! * L.r[2]) as V3;
  return unit([b[1], b[2] + 1, b[0] - 3.2]);
}

export function hungNow(run: HeliRun | null | undefined): Hung[] {
  if (!run || run.flight.lost) return [];
  const F = run.flight,
    R = F.R;
  const com = VESSELS.h145.com;
  // (body: ahead, left, up → the ship's: left, up, ahead, from its origin)
  const ship = (b: V3): V3 => [b[1], b[2], b[0]];
  const from = (b: V3): V3 => [b[1] + com[0], b[2] + com[1], b[0] + com[2]];
  const body = (l: readonly number[]): V3 => [0, 1, 2].map((c) => R[c]! * l[0]! + R[3 + c]! * l[1]! + R[6 + c]! * l[2]!) as V3;
  const up = ship(body([0, 0, 1]));
  const out: Hung[] = [{ id: "heli-hoist", p: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }];
  // (its floats, swelling)
  if (F.floats > 0) {
    const w = 0.15 + 0.85 * F.floats;
    for (const b of FLOAT_AT) out.push({ id: "heli-float", p: from(b), x: [w, 0, 0], y: [0, w, 0], z: [0, 0, 0.6 + 0.4 * F.floats] });
  }
  const L = F.line;
  if (L) {
    const a = from(L.at),
      e = from(body(L.r));
    const d: V3 = [a[0] - e[0], a[1] - e[1], a[2] - e[2]];
    const l = Math.hypot(...d);
    if (!L.free && l > 0.02) {
      const A = upright(d, [0, 0, 1]);
      const wide = (v: V3): V3 => [v[0] * CABLE_R, v[1] * CABLE_R, v[2] * CABLE_R];
      out.push({ id: "heli-cable", p: a, x: wide(A.x), y: d, z: wide(A.z) });
    }
    out.push({ id: MESH[L.kind], p: e, ...upright(L.free || L.down || l < 0.02 ? up : d, [0, 0, 1]) });
  }
  const h = F.height();
  for (const x of run.lying) {
    const [east, north] = F.offsetTo(x.lat, x.lon);
    if (Math.hypot(east, north) > SEEN) continue;
    // (its origin is its line's end, over its foot)
    const p = from(body([east, north, x.h + LOADS[x.kind].foot - h]));
    out.push({ id: MESH[x.kind], p, ...upright(up, ship(body([Math.sin(x.heading), Math.cos(x.heading), 0]))) });
  }
  return out;
}
