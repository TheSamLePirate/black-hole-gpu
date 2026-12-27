// The launch pads the game has (docs/PLAN-NAVETTE-HELICOPTERES.md N5): their places on the Earth and their frames. Pure — the ground's
// grading (game/sites.ts PAD_GRADES), the drawing and the platform (controller/launchpad.ts) all read them here.
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import type { V3 } from "./layout";

export type LaunchSiteId = "lc39a" | "lc39b";
export interface LaunchSite<Id extends string = LaunchSiteId> {
  id: Id;
  name: string;
  /** the pad's origin (layout.ts: on the flame trench's axis) [° WGS84] */
  lat: number;
  lon: number;
  /** the hardstand's level, and the ground's the relief is brought to about the mound [m over the sea] (USGS lidar) */
  deck: number;
  ground: number;
}
/** Launch Complex 39's two pads. Their trenches' axes read on the lidar and the photograph: 39A's 20 m east of the point usually given.
 *  (39A stands here as the Shuttle left it, 39B as it was before 2011.) */
export const LAUNCH_SITES: readonly LaunchSite[] = [
  { id: "lc39a", name: "Kennedy — Launch Pad 39A", lat: 28.6083, lon: -80.604124, deck: 14.1, ground: 1.1 },
  { id: "lc39b", name: "Kennedy — Launch Pad 39B", lat: 28.62716, lon: -80.62085, deck: 15.5, ground: 2.3 },
];
export const launchSite = (id: string): LaunchSite | undefined => LAUNCH_SITES.find((s) => s.id === id);

/** The levelled ground's strip under a mound, as a runway's (game/runway-grade.ts): from the ramp's foot north, how long, how wide. */
export const PAD_STRIP = { south: 430, length: 530, half: 75 } as const;
/** a pad's flag among the graded runways (trace.wgsl runwayFlags): levelled, nothing painted nor lit on it */
export const PAD_FLAG = 256;

export interface PadFrame<Id extends string = LaunchSiteId> {
  site: LaunchSite<Id>;
  /** its origin [m, body-fixed WGS84], and east, north, up there */
  o: V3;
  E: V3;
  N: V3;
  U: V3;
}
/** A pad's frame: `geoid` the geoid's height there over the ellipsoid [m] (system/geoid-grid.ts geoidDeg — the levels are over the sea). */
export function padFrame<Id extends string>(site: LaunchSite<Id>, geoid: number): PadFrame<Id> {
  const la = (site.lat * Math.PI) / 180,
    lo = (site.lon * Math.PI) / 180;
  return {
    site,
    o: geodeticToCart(WGS84_A, WGS84_F, la, lo, site.deck + geoid) as V3,
    E: [-Math.sin(lo), Math.cos(lo), 0],
    N: [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)],
    U: [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)],
  };
}
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** a direction of the pad's frame on the Earth's axes, and back */
export const dirToEarth = (F: PadFrame<string>, d: readonly number[]): V3 =>
  [0, 1, 2].map((i) => F.E[i]! * d[0]! + F.N[i]! * d[1]! + F.U[i]! * d[2]!) as V3;
export const dirToPad = (F: PadFrame<string>, d: readonly number[]): V3 => [dot(d, F.E), dot(d, F.N), dot(d, F.U)];
export const toEarth = (F: PadFrame<string>, p: readonly number[]): V3 => dirToEarth(F, p).map((x, i) => x + F.o[i]!) as V3;
export const toPad = (F: PadFrame<string>, q: readonly number[]): V3 => dirToPad(F, [q[0]! - F.o[0], q[1]! - F.o[1], q[2]! - F.o[2]]);
