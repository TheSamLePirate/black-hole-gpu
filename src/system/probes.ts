// The space probes of the game, in one table: JWST at the Sun–Earth L2, SOHO at L1. Targeting, the maps, the voyages, the flight
// computer, the station keeping and the camera read it — a probe is added here, not in each of them.

import type { Vec3 } from "../physics";
import type { Settings } from "../settings";
import type { HaloParams } from "./lagrange";
import { JWST_HALO, JWST_RADIUS_M, jwstAxes, jwstHaloLoop, jwstOrbit, jwstStart, jwstTrack } from "./jwst";
import type { ProbeState, ProbeTracker } from "./probe-track";
import { SOHO_HALO, SOHO_RADIUS_M, sohoAxes, sohoLoop, sohoOrbit, sohoStart, sohoTrack } from "./soho";

export type ProbeId = "jwst" | "soho";
type Axes = [Vec3, Vec3, Vec3];

export interface Probe {
  id: ProbeId;
  name: string;
  /** where it is, in a few words (the flight computer's list, the voyage's word) */
  place: string;
  /** the Lagrange point it flies about */
  lagrange: "lag:earth:1" | "lag:earth:2";
  halo: HaloParams;
  /** the side of it worth seeing, in its own axes: where a rendezvous stops */
  side: Vec3;
  radiusM: number;
  /** the length the views about it frame [m], how far off the voyage stops, how far the camera comes [m] */
  lengthM: number;
  standoffM: number;
  startM: number;
  /** its period about the point [days], its colour on the maps */
  periodDays: number;
  colour: string;
  /** its own orbit (null: not in flight at that time), its place as flown near the craft */
  orbit: (t: number) => ProbeState | null;
  track: ProbeTracker;
  axes: (X: Vec3, V: Vec3, t: number) => Axes;
  /** the axes a craft's views take (left, up, nose): behind the nose, the camera sees what it should */
  view: (A: Axes) => Axes;
  loop: (t: number, n?: number) => Vec3[];
  start: (t: number, dist?: number) => { X: Vec3; fwd: Vec3; up: Vec3; vel: Vec3 } | null;
}

const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];

export const PROBES: Record<ProbeId, Probe> = {
  jwst: {
    id: "jwst",
    name: "JWST",
    place: "Sun–Earth L2",
    lagrange: "lag:earth:2",
    halo: JWST_HALO,
    // (the mirrors' side: the boresight is +Z — the secondary stands in front of the primary along it)
    side: [0.55, 0.35, 0.76],
    radiusM: JWST_RADIUS_M,
    lengthM: 24,
    standoffM: 120,
    startM: 38,
    periodDays: 178,
    colour: "255, 212, 95",
    orbit: jwstOrbit,
    track: jwstTrack,
    axes: jwstAxes,
    // (behind ax[2] and slightly above ax[1]: the 6.5 m gold primary mirror (+z) and the sunshield (+y) head-on)
    view: ([x, y, z]) => [x, y, neg(z)],
    loop: jwstHaloLoop,
    start: jwstStart,
  },
  soho: {
    id: "soho",
    name: "SOHO",
    place: "Sun–Earth L1",
    lagrange: "lag:earth:1",
    halo: SOHO_HALO,
    // (the instruments' side, sunlit)
    side: [0.55, 0.62, 0.56],
    radiusM: SOHO_RADIUS_M,
    lengthM: 9.5,
    standoffM: 60,
    startM: 16,
    periodDays: 178,
    colour: "255, 158, 92",
    orbit: sohoOrbit,
    track: sohoTrack,
    axes: sohoAxes,
    // (its nose away from the Sun: the camera behind it is on the Sun's side, before the instruments, lit)
    view: ([x, y, z]) => [neg(y), z, neg(x)],
    loop: sohoLoop,
    start: sohoStart,
  },
};
export const PROBE_IDS = Object.keys(PROBES) as ProbeId[];

export const isProbe = (b: string): b is ProbeId => b === "jwst" || b === "soho";
/** The probes the settings show */
export const probesShown = (s: Settings): ProbeId[] => PROBE_IDS.filter((id) => s[id]);
