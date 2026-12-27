// A launch complex's rigid parts and where they stand (docs/PLAN-NAVETTE-HELICOPTERES.md N5): the meshes of scripts/build-launch-pad.ts,
// each about its pivot in the pad's frame (layout.ts: e east, n north, u up), placed from the pad's moving parts' state. Pure.
import type { Lc36MeshId } from "../soho/pad36";
import { GOX, OAA, RSS, SKIRT_Z, type V3, VEHICLE, VENT } from "./layout";

/** the pad's meshes (assets/launch), and the Shuttle's stack's two (assets/shuttle/stack.bin) */
export const LAUNCH_MESHES = [
  "lc39-base",
  "lc39-field",
  "lc39-mlp",
  "lc39-fss",
  "lc39-rss",
  "lc39-oaa",
  "lc39-gox",
  "lc39-hood",
  "lc39-vent",
  "lc39-line",
] as const;
/** (pad 36B's: SOHO's — src/soho/pad36.ts) */
export type LaunchMeshId = (typeof LAUNCH_MESHES)[number] | Lc36MeshId;
export type StackMeshId = "shuttle-tank" | "shuttle-srb";

/** the moving parts, 0 against the vehicle … 1 clear of it */
export interface PadPose {
  /** the rotating service structure */
  rss: number;
  /** the crew's access arm */
  oaa: number;
  /** the oxygen vent's hood lifted off the tank's tip, then its arm */
  hood: number;
  gox: number;
  /** the hydrogen vent's line fallen away */
  vent: number;
}
/** ready to launch; under preparation, all against the vehicle */
export const PAD_CLEAR: Readonly<PadPose> = { rss: 1, oaa: 1, hood: 1, gox: 1, vent: 0 };
export const PAD_CLOSED: Readonly<PadPose> = { rss: 0, oaa: 0, hood: 0, gox: 0, vent: 0 };

/** a part placed: its origin and its own x, y, z (ship.ts's mesh axes: x west, y up, z north when unturned) in (e, n, u) */
export interface PartAt {
  id: LaunchMeshId | StackMeshId;
  at: V3;
  axes: [V3, V3, V3];
}

/** a part's axes turned by `yaw` about the vertical (anticlockwise from above), then pitched by `dip` about its own north (its east end down) */
export function partAxes(yaw: number, dip = 0): [V3, V3, V3] {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const [k, d] = [Math.cos(dip), Math.sin(dip)];
  const east: V3 = [c * k, s * k, -d];
  const north: V3 = [-s, c, 0];
  const up: V3 = [c * d, s * d, k];
  return [[-east[0], -east[1], -east[2]], up, north];
}

/** The pad's parts for a state of its moving ones. */
export function padParts(p: PadPose): PartAt[] {
  const still = partAxes(0);
  const O: V3 = [0, 0, 0];
  const gx = GOX.open * p.gox;
  const g: V3 = [...GOX.pivot];
  // (the hood on the arm's end, lifted along the vertical)
  const hood: V3 = [g[0] + GOX.length * Math.cos(gx), g[1] + GOX.length * Math.sin(gx), g[2] + GOX.lift * p.hood];
  const v = VENT.pivot;
  return [
    { id: "lc39-base", at: O, axes: still },
    { id: "lc39-field", at: O, axes: still },
    { id: "lc39-mlp", at: O, axes: still },
    { id: "lc39-fss", at: O, axes: still },
    { id: "lc39-rss", at: [...RSS.pivot], axes: partAxes(RSS.open * p.rss) },
    { id: "lc39-oaa", at: [...OAA.pivot], axes: partAxes(OAA.open * p.oaa) },
    { id: "lc39-gox", at: g, axes: partAxes(gx) },
    { id: "lc39-hood", at: hood, axes: partAxes(gx) },
    { id: "lc39-vent", at: [...v], axes: still },
    { id: "lc39-line", at: [v[0] + VENT.reach - 1.06, v[1], v[2] + 0.7], axes: partAxes(0, p.vent * 1.9) },
  ];
}

/** The tank's and the boosters' places on the orbiter's axes (ship frame, FlightGear's): their meshes' origins and turns — the stack as
 *  built has them nose down, each about its own centre. */
export const STACK: readonly { id: StackMeshId; at: V3; axes: [V3, V3, V3] }[] = [
  {
    id: "shuttle-tank",
    at: [0, -10, 10],
    axes: [
      [-1, 0, 0],
      [0, 1, 0],
      [0, 0, -1],
    ],
  },
  {
    id: "shuttle-srb",
    at: [6.35, -5.3, 5.2],
    axes: [
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, -1],
    ],
  },
  {
    id: "shuttle-srb",
    at: [-6.35, -5.3, 5.2],
    axes: [
      [0, -1, 0],
      [-1, 0, 0],
      [0, 0, -1],
    ],
  },
];

/** The vehicle's axes standing on the pad, in (e, n, u): the orbiter's x (its left) west, its y (its top) south, its z (its nose) up. */
export const VEHICLE_AXES: readonly [V3, V3, V3] = [
  [-1, 0, 0],
  [0, -1, 0],
  [0, 0, 1],
];
export const VEHICLE_AT: Readonly<V3> = VEHICLE;
/** the boosters' feet under the orbiter's origin [m]: what stands on the hold-down posts */
export const STACK_FOOT = -SKIRT_Z;

/** how far the lit main engines bend the bolted stack: its tip some 0.65 m towards the tank's side, 56 m over the posts [rad] */
export const LEAN_MOST = 0.0116;
/** The stack's lean on its posts `s` seconds after its main engines' ignition, `span` before the bolts are blown [rad]: pushed over by
 *  thrust that does not go through its middle, it comes back upright as the boosters light — the lift-off's time was chosen for that. Its
 *  bending drawn as a whole turn about the posts; for the eye alone, the flight knows nothing of it. */
export function stackLean(s: number, span: number): number {
  if (s <= 0 || s >= span) return 0;
  const x = s / span;
  return Math.max(LEAN_MOST * (0.5 - 0.5 * Math.cos(2 * Math.PI * x ** 1.12) + 0.035 * Math.sin(Math.PI * x) * Math.sin(11 * s)), 0);
}
/** A place (or a direction: `dir`) of the orbiter's frame once the whole leans by `a` about the boosters' feet: its nose towards the tank. */
export function leaned(p: readonly number[], a: number, dir = false): V3 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const y = dir ? 0 : STACK[1]!.at[1],
    z = dir ? 0 : SKIRT_Z;
  const [Y, Z] = [p[1]! - y, p[2]! - z];
  return [p[0]!, y + c * Y - s * Z, z + s * Y + c * Z];
}
