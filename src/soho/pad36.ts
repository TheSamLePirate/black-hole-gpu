// Pad 36B, where SOHO left the Earth (docs/PLAN-SOHO-AAA.md SO9c): its frame, what stands on it and where, at any instant of the launch — a pure
// function of the seconds from the lift-off, as the rocket is. Its meshes: scripts/build-lc36.ts.
//
// The frame [m]: e along 118° (behind the rocket seen from its emblem), n along 28° (where the flames leave), u up from the launch building's
// deck; the rocket's axis is the origin. (Atlas Mission Planner's Guide fig. 5-8 to 5-13; the photographs of this launch.)
import type { V3 } from "../launch/layout";
import { type PartAt, partAxes } from "../launch/parts";
import { dirToEarth, type PadFrame, padFrame, toEarth, toPad } from "../launch/sites";
import type { Vec3 } from "../physics";
import { geoidDeg, geoidMap } from "../system/geoid-grid";
import { toBodyFixed } from "../system/our-surface";
import { bodyAxes, M_METRES, solarBody } from "../system/solar";
import { onEarth } from "../system/soho-launch";
import { PAD_36B, STATION } from "./atlas";

/** the ground under the deck */
export const GROUND_36 = PAD_36B.ground - PAD_36B.deck;
/** the engines' exits over the deck */
export const BASE_36 = PAD_36B.base - PAD_36B.deck;
/** the umbilical tower's columns, its levels over the deck (fig. 5-10: 20 ft, 30, 41½, 52½, then every ten feet to 162½) */
export const TOWER_36 = { e0: 4.4, e1: 8.2, n0: -16.5, n1: -9.8 };
export const LEVELS_36 = [20, 30, 41.5, 52.5, 62.5, 72.5, 82.5, 92.5, 102.5, 112.5, 122.5, 132.5, 142.5, 152.5, 162.5].map(
  (x) => x * 0.3048,
);
/** the light masts' heads */
export const FLOODS_36: readonly V3[] = [
  [-46, 8, 10],
  [-40, -38, 10],
  [-34, 46, 10],
  [38, 34, 10],
  [44, -40, 10],
  [-70, -8, 8],
];

const HINGE: readonly [number, number] = [TOWER_36.e0 - 0.35, TOWER_36.n1 + 0.45];
/** from a hinge to the rocket's skin on its umbilicals' side: how far, which way */
const reach = (r: number) => {
  const d = [-HINGE[0], -r - HINGE[1]] as const;
  return { length: Math.hypot(...d), yaw: Math.atan2(d[1], d[0]) };
};
const TANK = reach(1.56);
export const BOOM = { length: TANK.length, yaw: TANK.yaw, away: 0.62, up: [LEVELS_36[10]! - 0.4, LEVELS_36[8]! - 0.5] } as const;
export const DAMPER = { length: TANK.length, yaw: TANK.yaw, up: LEVELS_36[7]! - 0.35, fall: 1.25 } as const;
export const DUCT = {
  from: [TOWER_36.e0 - 0.4, TOWER_36.n1 + 0.3, LEVELS_36[13]! - 0.3] as V3,
  to: [-0.2, -2.14, BASE_36 + STATION.cone - 0.7] as V3,
};
/** the service tower rolled back along its rails, its own middle */
export const MST_AT = 106;

export const LC36_MESHES = ["lc36-base", "lc36-field", "lc36-tower", "lc36-boom", "lc36-damper", "lc36-duct", "lc36-mst"] as const;
export type Lc36MeshId = (typeof LC36_MESHES)[number];

const ease = (x: number) => {
  const u = Math.min(Math.max(x, 0), 1);
  return u * u * (3 - 2 * u);
};
/** The pad's parts, `t` seconds from the lift-off: its arms swing clear as the rocket leaves, the damper falls some seconds before. */
export function pad36Parts(t: number): PartAt[] {
  const still = partAxes(0);
  const O: V3 = [0, 0, 0];
  const swing = BOOM.away * ease((t + 0.1) / 2.2);
  const out: PartAt[] = [
    { id: "lc36-base", at: O, axes: still },
    { id: "lc36-field", at: O, axes: still },
    { id: "lc36-tower", at: O, axes: still },
    { id: "lc36-mst", at: [0, MST_AT, GROUND_36], axes: still },
    ...BOOM.up.map((u): PartAt => ({ id: "lc36-boom", at: [...HINGE, u], axes: partAxes(BOOM.yaw + swing) })),
    { id: "lc36-damper", at: [...HINGE, DAMPER.up], axes: partAxes(DAMPER.yaw, DAMPER.fall * ease((t + 6) / 2.4)) },
  ];
  // (the air's duct pulled off by the rocket as it goes)
  if (t < 0.25) out.push({ id: "lc36-duct", at: O, axes: still });
  return out;
}

/** The pad's frame on the Earth: `geoid` its height there over the ellipsoid [m]. */
export function pad36Frame(geoid: number): PadFrame<"lc36b"> {
  const F = padFrame(
    {
      id: "lc36b",
      name: "Cape Canaveral — Launch Complex 36B",
      lat: PAD_36B.lat,
      lon: PAD_36B.lon,
      deck: PAD_36B.deck,
      ground: PAD_36B.ground,
    },
    geoid,
  );
  const a = (PAD_36B.axis * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return {
    ...F,
    E: [0, 1, 2].map((i) => F.E[i]! * c - F.N[i]! * s) as V3,
    N: [0, 1, 2].map((i) => F.N[i]! * c + F.E[i]! * s) as V3,
  };
}

let frame: { geoid: unknown; F: PadFrame<"lc36b"> } | null = null;
/** The frame now: reckoned again when the geoid's map comes in (30 m under or over it). */
export function pad36Now(): PadFrame<"lc36b"> {
  const g = geoidMap();
  if (!frame || frame.geoid !== g) frame = { geoid: g, F: pad36Frame(geoidDeg(PAD_36B.lat, PAD_36B.lon)) };
  return frame.F;
}
/** A place [m] and a way of the pad's frame, in the home frame at the scene's time: [M], and its speed there [c]. */
export function pad36Home(p: V3, time: number): { X: Vec3; V: Vec3 } {
  return onEarth(toEarth(pad36Now(), p), [0, 0, 0], time);
}
export const pad36Dir = (d: V3, time: number): Vec3 => {
  const A = bodyAxes(solarBody("earth")!, time);
  const e = dirToEarth(pad36Now(), d);
  return [0, 1, 2].map((i) => A[0][i]! * e[0] + A[1][i]! * e[1] + A[2][i]! * e[2]) as Vec3;
};
/** An eye kept over the ground and the sea about the pad while SOHO is there [M, home frame]: none under them. */
export function overGround(X: Vec3, time: number): Vec3 {
  const p = toPad(
    pad36Now(),
    toBodyFixed("earth", X, time).map((x) => x * M_METRES),
  );
  const r2 = p[0] * p[0] + p[1] * p[1];
  if (r2 > 4e8) return X;
  const low = (Math.abs(p[0]) < 8.5 && p[1] < 4 && p[1] > -46 ? 0 : GROUND_36) + 1.7 - r2 / 1.2756e7;
  if (p[2] >= low) return X;
  const up = pad36Dir([0, 0, 1], time);
  return [0, 1, 2].map((i) => X[i]! + (up[i]! * (low - p[2])) / M_METRES) as Vec3;
}
