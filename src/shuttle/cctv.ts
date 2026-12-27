// The Shuttle's television (docs/PLAN-NAVETTE-HELICOPTERES.md, N21 — the Shuttle Crew Operations Manual, 2.3 « Closed circuit television »):
// four cameras on the payload bay's corners (A and D on its front bulkhead, port and starboard, B and C on its aft one) on their pan and
// tilt heads, two on the arm (its elbow, its wrist), one on the docking hatch's axis; panel A3's two monitors, each with its own. Which
// camera, where it looks, how far it zooms. Drawn by cctv-view.ts. Pure: the ship's frame (x left, y up, z the nose) [m].

import type { Props } from "../a320/rig";

type V3 = [number, number, number];
export const CCTV = ["auto", "A", "B", "C", "D", "elbow", "wrist", "centre"] as const;
export type CctvSource = (typeof CCTV)[number];
export type CctvCam = Exclude<CctvSource, "auto">;

/** The bay's four: their places on its bulkheads, where they look with nothing to follow. */
const BAY: Record<"A" | "B" | "C" | "D", { at: V3; rest: V3 }> = {
  A: { at: [2.05, 4.35, 10.1], rest: [-0.6, 2.4, -3] },
  B: { at: [1.55, 4.4, -7.25], rest: [-0.6, 3.4, 9] },
  C: { at: [-1.55, 4.4, -7.25], rest: [0.6, 3.4, 9] },
  D: { at: [-2.05, 4.35, 10.1], rest: [0.6, 2.4, -3] },
};
/** the docking hatch's window, on its port's axis (vessels.ts) */
const HATCH: V3 = [0, 4.5, 8.9];

export interface CctvPose {
  eye: V3;
  aim: V3;
  up?: V3;
  /** the picture's height [deg] */
  fov: number;
}
/** What there is to look at (ship's frame): the station's port, Hubble's middle, the arm's hand once it is out of its cradles; the arm's own
 *  two cameras (controller/arm.ts armCamera). */
export interface CctvScene {
  port: V3 | null;
  docked: boolean;
  load: V3 | null;
  hand: V3 | null;
  elbow: CctvPose;
  wrist: CctvPose;
}

/** The camera a monitor shows: the crew's choice, or — « AUTO » — what the moment asks for: the arm at work, its hand and its elbow; the
 *  station ahead, the hatch and the bay; else the bay from its two front corners. */
export function cctvCam(source: CctvSource, monitor: 0 | 1, s: CctvScene): CctvCam {
  if (source !== "auto") return source;
  if (s.hand) return monitor ? "elbow" : "wrist";
  if (s.port && !s.docked) return monitor ? "B" : "centre";
  return monitor ? "D" : "A";
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(...a);
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
/** its zoom: the picture's height [deg] */
export const ZOOM = { wide: 60, long: 8 } as const;
/** its pan and tilt heads' turn [deg/s] */
export const SLEW = 12;

/** What a bay camera follows — the hand, what the arm works on, the station — and that thing's size [m]; null: the bay itself. */
function subject(at: V3, s: CctvScene): { p: V3; size: number } | null {
  if (s.hand) return { p: s.hand, size: 5 };
  if (s.load) return { p: s.load, size: 15 };
  // (the station's port: its front, twenty metres of it)
  if (s.port && len(sub(s.port, at)) < 400) return { p: s.port, size: 16 };
  return null;
}

/** Where a camera looks now. */
export function cctvPose(cam: CctvCam, s: CctvScene): CctvPose {
  if (cam === "elbow") return s.elbow;
  if (cam === "wrist") return s.wrist;
  // (looking up out of the hatch, the nose at the picture's top)
  if (cam === "centre") return { eye: HATCH, aim: [HATCH[0], HATCH[1] + 10, HATCH[2]], up: [0, 0, 1], fov: 38 };
  const { at, rest } = BAY[cam];
  const S = subject(at, s);
  if (!S) return { eye: at, aim: rest, fov: 52 };
  const d = Math.max(len(sub(S.p, at)), 0.5);
  return { eye: at, aim: S.p, fov: clamp((2 * Math.atan((0.7 * S.size) / d) * 180) / Math.PI, ZOOM.long, ZOOM.wide) };
}

/** A head's turn from where it looks towards where it is asked, `dt` [s] on: its way, its zoom. */
export function slew(from: CctvPose, to: CctvPose, dt: number): CctvPose {
  const a = sub(from.aim, from.eye),
    b = sub(to.aim, to.eye);
  const [la, lb] = [len(a) || 1, len(b) || 1];
  const c = clamp((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / la / lb, -1, 1);
  const off = (Math.acos(c) * 180) / Math.PI;
  const k = off > 1e-3 ? Math.min((SLEW * dt) / off, 1) : 1;
  // (along the great circle; opposite ways: straight there)
  const w = Math.acos(c),
    s = Math.sin(w);
  const [ka, kb] = s > 1e-4 && k < 1 ? [Math.sin((1 - k) * w) / s, Math.sin(k * w) / s] : [0, 1];
  const d = [0, 1, 2].map((i) => (a[i]! / la) * ka + (b[i]! / lb) * kb) as V3;
  const z = Math.log(to.fov / from.fov);
  return {
    eye: to.eye,
    aim: [0, 1, 2].map((i) => to.eye[i]! + d[i]! * lb) as V3,
    up: to.up,
    // (a zoom: a quarter of its field a second)
    fov: from.fov * Math.exp(clamp(z, -0.25 * dt, 0.25 * dt)),
  };
}

const NAME: Record<CctvCam, string> = { A: "A", B: "B", C: "C", D: "D", elbow: "RMS ELBOW", wrist: "RMS WRIST", centre: "CL" };
const signed = (x: number) => `${x < -0.5 ? "-" : "+"}${String(Math.abs(Math.round(x))).padStart(3, "0")}`;
/** The line under the picture: the camera, its pan (from the bay's axis, to the right) and tilt [deg]. */
export function cctvLine(cam: CctvCam, p: CctvPose): string {
  if (!(cam in BAY)) return NAME[cam];
  const d = sub(p.aim, p.eye);
  // (0: along the bay, away from its own bulkhead)
  const aft = cam === "A" || cam === "D" ? -1 : 1;
  const pan = (Math.atan2(-d[0] * aft, d[2] * aft) * 180) / Math.PI;
  const tilt = (Math.atan2(d[1], Math.hypot(d[0], d[2])) * 180) / Math.PI;
  return `${NAME[cam]}   P ${signed(pan)}  T ${signed(tilt)}`;
}

/** panel A3's two monitors' middle (ship frame) */
export const MONITORS_AT: V3 = [0.91, 5.246, 10.513];

export interface CctvKnobs {
  source: CctvSource;
  power: boolean;
  cross: boolean;
  brightness: number;
  contrast: number;
}
/** where a monitor's camera is on the deck */
export const sourceProp = (monitor: 0 | 1) => `kerr/cctv/monitor[${monitor + 1}]/source`;
/** A monitor's own switches on the deck (0: the upper one). */
export function cctvKnobs(P: Props, monitor: 0 | 1): CctvKnobs {
  const at = (k: string, d: number) => Number(P[`kerr/cctv/monitor[${monitor + 1}]/${k}`] ?? d);
  return {
    source: CCTV[at("source", 0)] ?? "auto",
    power: at("power", 1) > 0,
    cross: at("cross-hairs", 0) > 0,
    brightness: at("brightness", 0.75),
    contrast: at("contrast", 0.5),
  };
}
