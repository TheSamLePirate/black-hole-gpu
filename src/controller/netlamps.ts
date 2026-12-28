// The lights of the others' craft (docs/PLAN-RESEAU-APPAREILS.md A3): what our page says of ours — its switches, its searchlight's way —, and
// where another's are this frame, on its own axes, what colour, how bright, which way: seen as points of light by night as by day
// (renderer.glaresNow), and the beams they throw on the world (craft-beams.ts). Pure.
import { type CraftBeam, REACH, SEARCH_CONE } from "../craft-beams";
import type { LampsVisual, Visual } from "../net/proto";
import { beaconAt, F35_LAMPS, type LampDef, type LampKind, RANGER_LAMPS, strobeAt } from "../ship-lights";
import type { VesselId } from "../vessels";

type V3 = [number, number, number];
/** A light lit on another's craft: its place, its colour (display-referred), its beam — on the craft's own axes (left, top, nose). */
export interface NetLamp {
  p: V3;
  rgb: V3;
  beam?: V3;
  cone?: number;
  /** how far it lights the world [m]; none: a point of light alone */
  reach?: number;
}
/** another's beams light the world within this distance [m]; a lamp's glare [m] — never under a few pixels (ship.wgsl) */
export const NET_BEAMS_M = 2500;
export const NET_LAMP_R = 0.35;
const RED: V3 = [3, 0.18, 0.09],
  GREEN: V3 = [0.24, 3, 0.9],
  WHITE: V3 = [2.4, 2.3, 2],
  FLASH: V3 = [4, 4, 4.4],
  BEACON: V3 = [4, 0.25, 0.12];
type Def = Pick<LampDef, "kind" | "at" | "colour" | "beam" | "cone">;
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cone = (deg: number) => Math.cos((deg * Math.PI) / 180);
const both = (kind: LampKind, [x, y, z]: V3, colour: V3, o: Partial<Def> = {}): Def[] =>
  [x, -x].map((s) => ({ kind, at: [s, y, z] as V3, colour, ...o }));
const tips = ([x, y, z]: V3): Def[] => [
  { kind: "nav", at: [x, y, z], colour: RED },
  { kind: "nav", at: [-x, y, z], colour: GREEN },
];
/** (the rigged craft's: as their meshes have them — scripts/build-a320.py, build-h145.py, build-ec130.py LAMPS; tests/netlamps.test.ts holds
 *  these to the files) */
export const NET_LAMPS: Partial<Record<VesselId, readonly Def[]>> = {
  ranger: RANGER_LAMPS,
  f35: F35_LAMPS,
  a320: [
    ...tips([16.38, 2.97, -1.54]),
    { kind: "nav", at: [-0.05, 3.32, -18.8], colour: WHITE },
    ...both("strobe", [17.1, 3.34, -2.31], FLASH),
    { kind: "strobe", at: [0.05, 3.32, -18.8], colour: FLASH },
    { kind: "beacon", at: [0, 4.6, 3.59], colour: BEACON },
    { kind: "beacon", at: [0, 0.14, 3.97], colour: BEACON },
    ...both("landing", [2.22, 0.96, 2.08], [7, 6.8, 6.2], { beam: norm([0, -0.1, 1]), cone: cone(12) }),
  ],
  h145: [
    ...tips([1.32, 1.6, -5.2]),
    { kind: "nav", at: [0.03, 2.14, -7.66], colour: WHITE },
    { kind: "beacon", at: [0.04, 3.66, -7.07], colour: BEACON },
    ...both("strobe", [0.87, 0.87, -0.97], FLASH),
    { kind: "landing", at: [-0.26, 0.12, 2.25], colour: [7, 6.8, 6.2], beam: norm([0, -0.55, 1]), cone: cone(12) },
    { kind: "taxi", at: [0, 0.35, 3.2], colour: [9, 8.7, 7.8], cone: SEARCH_CONE },
  ],
  ec130: [
    ...tips([1.39, 1.08, -4.89]),
    { kind: "nav", at: [-0.07, 3.15, -7.32], colour: WHITE },
    { kind: "beacon", at: [-0.04, 3.17, -6.65], colour: BEACON },
    ...both("strobe", [1.39, 1.08, -5.01], FLASH),
    { kind: "landing", at: [0.49, 0.01, 1.45], colour: [7, 6.8, 6.2], beam: norm([0, -0.55, 1]), cone: cone(12) },
    { kind: "taxi", at: [-0.4, -0.02, 1.45], colour: [9, 8.7, 7.8], cone: SEARCH_CONE },
  ],
};

/** The lights lit on another's craft at scene time `t` [s]. `nav`: its navigation lights (and its beacons) on. */
export function netLamps(id: VesselId, vis: Visual, nav: boolean, t: number): NetLamp[] {
  const L = vis.lamps;
  const S = L?.search ?? null;
  // (it rides the nose gear, or folds out for the landing: dark with the gear up — a helicopter's folds by itself)
  const down = !(id === "f35" || id === "a320") || vis.gear > 0.9;
  return (NET_LAMPS[id] ?? []).flatMap((D, i): NetLamp[] => {
    const at = { p: D.at, rgb: D.colour };
    const level =
      D.kind === "nav"
        ? +nav
        : D.kind === "beacon"
          ? nav
            ? beaconAt(t, i % 2 ? 0.5 : 0)
            : 0
          : D.kind === "strobe"
            ? L?.strobes
              ? strobeAt(t)
              : 0
            : D.kind === "landing"
              ? +(!!L?.landing && down)
              : +(D.kind === "taxi" && !!S);
    if (level <= 0) return [];
    if (D.kind === "taxi" && S) return [{ ...at, beam: S, cone: D.cone, reach: REACH.search }];
    if (D.kind === "landing") return [{ ...at, beam: D.beam, cone: D.cone, reach: REACH.landing }];
    return [level === 1 ? at : { ...at, rgb: D.colour.map((x) => x * level) as V3 }];
  });
}
/** How much of a lamp's light comes to an eye: all of it in its beam, less and less off it, a little of its glass from anywhere about it. */
export function lampSeen(l: NetLamp, toEye: V3): number {
  if (!l.beam) return 1;
  const c = l.beam[0] * toEye[0] + l.beam[1] * toEye[1] + l.beam[2] * toEye[2];
  const k = Math.min(Math.max((c - 0.3) / ((l.cone ?? 0.97) - 0.3), 0), 1);
  return c <= -0.2 ? 0 : 0.04 + 0.96 * k ** 6;
}
/** Another's lamps on the camera's axes: `S` its axes there (columns: left, top, nose), `at` its place from the eye [m]. */
export function lampsFrom(lamps: readonly NetLamp[], S: readonly V3[], at: V3): { glares: { c: V3; rgb: V3 }[]; beams: CraftBeam[] } {
  const on = (v: V3): V3 => [0, 1, 2].map((r) => S[r]![0]! * v[0] + S[r]![1]! * v[1] + S[r]![2]! * v[2]) as V3;
  const glares: { c: V3; rgb: V3 }[] = [];
  const beams: CraftBeam[] = [];
  for (const l of lamps) {
    const c = on(l.p).map((x, k) => x + at[k]!) as V3;
    const beam = l.beam && on(l.beam);
    const k = lampSeen(beam ? { ...l, beam } : l, norm(c.map((x) => -x) as V3));
    if (k > 0) glares.push({ c, rgb: l.rgb.map((x) => x * k) as V3 });
    if (beam && l.reach) beams.push({ p: c, d: beam, cone: l.cone ?? 0.97, reach: l.reach });
  }
  return { glares, beams };
}
/** Ours as the room is told of them. */
export const lampsSent = (s: { landingLights: boolean; strobeLights: boolean }, search: V3 | null): LampsVisual => ({
  landing: s.landingLights,
  strobes: s.strobeLights,
  search,
});
