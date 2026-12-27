import type { HeliRun } from "../controller/heliflight";
import type { heliTaskThings } from "../controller/helitask";
import { VESSELS } from "../vessels";
import type { V3 } from "./h145";
import { HOIST, HOOK, LOADS, type LoadKind } from "./line";
import type { HeliVisual } from "../net/proto";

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
  | "heli-float"
  | "heli-victim"
  | "heli-castaway"
  | "heli-raft"
  | "heli-pad";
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

const COM = VESSELS.h145.com;
// (body: ahead, left, up → the ship's: left, up, ahead, from its origin)
const shipDir = (b: readonly number[]): V3 => [b[1]!, b[2]!, b[0]!];
const fromCom = (b: readonly number[]): V3 => [b[1]! + COM[0], b[2]! + COM[1], b[0]! + COM[2]];

/** What a helicopter carries outside, the flown one's or another player's (net/proto.ts HeliVisual), `up` the vertical in its axes: its
 *  hoist's arm, its floats swelling, its cable and its load. */
export function gearOf(g: HeliVisual, up: V3): Hung[] {
  const out: Hung[] = [{ id: "heli-hoist", p: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }];
  if (g.floats > 0) {
    const w = 0.15 + 0.85 * g.floats;
    for (const b of FLOAT_AT) out.push({ id: "heli-float", p: fromCom(b), x: [w, 0, 0], y: [0, w, 0], z: [0, 0, 0.6 + 0.4 * g.floats] });
  }
  if (!g.load) return out;
  const a = fromCom(g.hoist ? HOIST.at : HOOK.at),
    e = fromCom(g.to);
  const d: V3 = [a[0] - e[0], a[1] - e[1], a[2] - e[2]];
  const l = Math.hypot(...d);
  if (!g.free && l > 0.02) {
    const A = upright(d, [0, 0, 1]);
    const wide = (v: V3): V3 => [v[0] * CABLE_R, v[1] * CABLE_R, v[2] * CABLE_R];
    out.push({ id: "heli-cable", p: a, x: wide(A.x), y: d, z: wide(A.z) });
  }
  out.push({ id: MESH[g.load], p: e, ...upright(g.free || g.down || l < 0.02 ? up : d, [0, 0, 1]) });
  return out;
}
/** What the flown one carries, as the others are told of it. */
export function gearNow(run: HeliRun): HeliVisual {
  const F = run.flight,
    L = F.line,
    R = F.R;
  const to = (L ? [0, 1, 2].map((c) => R[c]! * L.r[0] + R[3 + c]! * L.r[1] + R[6 + c]! * L.r[2]) : [0, 0, 0]) as V3;
  return { load: L?.kind ?? null, hoist: L?.at === HOIST.at, free: !!L?.free, down: !!L?.down, to, floats: F.floats };
}

/** (`things`: an exercise's, standing on the ground — controller/helitask.ts) */
export function hungNow(run: HeliRun | null | undefined, things: ReturnType<typeof heliTaskThings> = []): Hung[] {
  if (!run || run.flight.lost) return [];
  const F = run.flight,
    R = F.R;
  const body = (l: readonly number[]): V3 => [0, 1, 2].map((c) => R[c]! * l[0]! + R[3 + c]! * l[1]! + R[6 + c]! * l[2]!) as V3;
  const up = shipDir(body([0, 0, 1]));
  const out = gearOf(gearNow(run), up);
  const h = F.height();
  const stand = (id: HeliGearId, x: { lat: number; lon: number; heading: number }, z: number) => {
    const [east, north] = F.offsetTo(x.lat, x.lon);
    if (Math.hypot(east, north) > SEEN) return;
    const p = fromCom(body([east, north, z - h]));
    out.push({ id, p, ...upright(up, shipDir(body([Math.sin(x.heading), Math.cos(x.heading), 0]))) });
  };
  // (its origin is its line's end, over its foot)
  for (const x of run.lying) stand(MESH[x.kind], x, x.h + LOADS[x.kind].foot);
  for (const x of things) stand(x.id, x, x.h);
  return out;
}
