// The launch's own director (docs/PLAN-NAVETTE-HELICOPTERES.md N6e): a list of cameras about the pad and on the vehicle, each with its
// moment — the water, the sparks, the engines, the lean, the lift-off, the tower, the roll, the beach, Mach 1, the tank's camera, the
// boosters let go, the cut-off —, cut on the count's clock and the climb's as a broadcast's. Another vehicle brings its own list. Pure:
// the pad's frame (layout.ts: e, n, u [m]), the climb's clock [s] in, an eye, what it looks at and a field out — controller/cine.ts places them.
import { FSS, type V3 } from "./layout";

export interface LaunchScene {
  /** the count's clock, then the climb's [s]: 0 the boosters' ignition; null: no count */
  t: number | null;
  /** off its posts */
  climbing: boolean;
  /** the boosters still there; when the main engines were cut (null: they run); the tank gone */
  boosters: boolean;
  cut: number | null;
  /** the vehicle: its origin, its axes (left, top, nose), how fast it goes [m/s] */
  at: V3;
  ax: readonly V3[];
  /** the camera's own clock [s] */
  clock: number;
  /** the sky's closed layers: their bases and tops over the pad [m] */
  decks?: readonly (readonly [base: number, top: number])[];
}
export interface LaunchPose {
  eye: V3;
  aim: V3;
  up: V3;
  fov: number;
  /** on the vehicle: shaken by it, heard through it; flying along with it: heard as from beside it, not late */
  aboard: boolean;
  along?: boolean;
}
interface LaunchCam {
  id: string;
  pose: (s: LaunchScene, age: number) => LaunchPose;
}

const D = Math.PI / 180;
const RE = 6_371_000;
const add = (a: readonly number[], b: readonly number[], k = 1): V3 => [a[0]! + b[0]! * k, a[1]! + b[1]! * k, a[2]! + b[2]! * k];
const sub = (a: readonly number[], b: readonly number[]): V3 => add(a, b, -1);
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const len = (a: readonly number[]) => Math.hypot(a[0]!, a[1]!, a[2]!);
const unit = (a: readonly number[]): V3 => {
  const l = len(a) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
const mix = (a: readonly number[], b: readonly number[], u: number): V3 => add(a, sub(b, a), u);
const ease = (x: number) => {
  const u = Math.min(Math.max(x, 0), 1);
  return u * u * (3 - 2 * u);
};

/** the vertical where the vehicle is: a thousand kilometres down the range, not the pad's */
export const upAt = (p: readonly number[]): V3 => unit([p[0]!, p[1]!, p[2]! + RE]);
/** a place on the vehicle, in its own axes (left, top, nose) [m] */
const on = (s: LaunchScene, l: readonly number[]): V3 => add(add(add(s.at, s.ax[0]!, l[0]!), s.ax[1]!, l[1]!), s.ax[2]!, l[2]!);
/** its middle, and its length [m] */
const MIDDLE = [0, -5, 4] as const;
const SIZE = 56;
/** the field in which `size` metres at `d` fill `part` of the image's height [°] */
export const fieldFor = (size: number, d: number, part: number, lo: number, hi: number): number =>
  Math.min(Math.max((2 * Math.atan(size / 2 / (Math.max(d, 1) * part))) / D, lo), hi);

/** A camera standing on the ground, held on the vehicle (or a little under it: its flame, its smoke). */
const track =
  (eye: V3, part: number, o: { lo?: number; hi?: number; under?: number; size?: number } = {}): LaunchCam["pose"] =>
  (s) => {
    const aim = add(on(s, MIDDLE), s.ax[2]!, -(o.under ?? 0));
    return { eye, aim, up: [0, 0, 1], fov: fieldFor(o.size ?? SIZE, len(sub(aim, eye)), part, o.lo ?? 2, o.hi ?? 65), aboard: false };
  };
/** A still frame, moving slowly from one place to another. */
const still =
  (a: V3, at: V3, fov: number, b: V3 = a, over = 12): LaunchCam["pose"] =>
  (_, age) => ({ eye: mix(a, b, ease(age / over)), aim: at, up: [0, 0, 1], fov, aboard: false });
/** From the air: about the vehicle, over the world's horizon — `yaw` from ahead of its way, to its right [°]. */
const air =
  (yaw: number, pitch: number, dist: number, part: number, drift = 0): LaunchCam["pose"] =>
  (s, age) => {
    const c = on(s, MIDDLE);
    const up = upAt(c);
    // (its way over the ground: the nose's own, its belly's climbing straight up; from the one to the other little by little as it leans
    // over — at one stroke, the camera leapt round the vehicle eight tenths of a second into its shot: ATLANTIS, 28 Dec 2026)
    const flat = (a: V3) => add(a, up, -dot(a, up));
    const nose = flat(s.ax[2]!);
    const ahead = unit(mix(unit(flat(s.ax[1]!)), unit(nose), ease((len(nose) - 0.1) / 0.4)));
    const right = cross(ahead, up);
    const y = (yaw + drift * age) * D,
      p = pitch * D;
    const dir = add(add(add([0, 0, 0], ahead, Math.cos(y) * Math.cos(p)), right, Math.sin(y) * Math.cos(p)), up, Math.sin(p));
    const eye = add(c, dir, dist);
    return { eye, aim: c, up, fov: fieldFor(SIZE, dist, part, 2, 70), aboard: false, along: true };
  };
/** Bolted to the vehicle: at a place on it, looking at another. */
const aboard =
  (eye: V3, aim: V3, up: V3, fov: number): LaunchCam["pose"] =>
  (s) => {
    const dir = (l: V3) => sub(on(s, l), s.at);
    return { eye: on(s, eye), aim: on(s, aim), up: unit(dir(up)), fov, aboard: true };
  };

/** From the beach: the whole column in the picture, from the sea to the vehicle. */
const column =
  (eye: V3): LaunchCam["pose"] =>
  (s) => {
    const c = on(s, MIDDLE);
    const el = Math.atan2(c[2] - eye[2], Math.hypot(c[0] - eye[0], c[1] - eye[1]));
    // (a tenth of the picture over it, as much sea under the horizon)
    const fov = Math.min(Math.max((el / D) * 1.28, 12), 62) * D;
    const mid = el - 0.39 * fov;
    const flat = unit([c[0] - eye[0], c[1] - eye[1], 0]);
    const aim: V3 = [eye[0] + flat[0] * 1000, eye[1] + flat[1] * 1000, eye[2] + Math.tan(mid) * 1000];
    return { eye, aim, up: [0, 0, 1], fov: fov / D, aboard: false };
  };

/** the tower's top, where a camera looks over the deck: its north-east corner — the crane's counterweight hangs over the other one */
const TOWER: V3 = [FSS.e + 7.2, FSS.n + 7.2, FSS.top + 3];

/** the cameras of a Shuttle's launch from Complex 39 */
export const LAUNCH_CAMS = {
  // ---- before the count's last seconds: a slow round of the vehicle
  wide: { id: "wide", pose: still([210, -260, 22], [-6, 0, 36], 26, [150, -300, 34], 16) },
  hatch: { id: "hatch", pose: still([18, -26, 62], [-3, -2, 41], 42, [8, -30, 58], 16) },
  crown: { id: "crown", pose: still([-14, 30, 84], [0, 4, 66], 46, [6, 34, 82], 16) },
  engines: { id: "engines", pose: still([24, -34, 19], [0, -8, 24], 44, [16, -38, 18], 16) },
  // ---- the count's end
  deck: { id: "deck", pose: still([38, -46, 26], [0, 0, 20], 52, [34, -42, 24], 6) },
  nozzles: { id: "nozzles", pose: still([15, -31, 17.5], [0, -8.5, 23], 40) },
  lean: { id: "lean", pose: still([96, -70, 20], [-4, 0, 38], 40) },
  cabin: { id: "cabin", pose: still([-21, -22, 73], [0, -3, 52], 46) },
  // ---- the lift-off
  liftoff: { id: "liftoff", pose: track([230, 120, 34], 0.42, { lo: 18, under: 6 }) },
  tower: { id: "tower", pose: track(TOWER, 0.62, { lo: 26, hi: 78, under: 12 }) },
  roll: { id: "roll", pose: track([620, -780, 4], 0.36, { lo: 3, under: 22 }) },
  helicopter: { id: "helicopter", pose: air(150, -8, 620, 0.3, 2) },
  beach: { id: "beach", pose: column([3200, 3600, -9]) },
  sonic: { id: "sonic", pose: air(82, 4, 420, 0.5, -1) },
  // ---- the climb
  tank: { id: "tank", pose: aboard([1.5, 1.1, 28], [0, 0.9, -10], [0, 1, 0], 70) },
  chase: { id: "chase", pose: air(200, -14, 210, 0.42, 1.5) },
  apart: { id: "apart", pose: air(172, 30, 150, 0.42, 0) },
  limb: { id: "limb", pose: air(95, 5, 150, 0.4, 1.2) },
  ahead: { id: "ahead", pose: air(24, 14, 140, 0.44, -1.5) },
  farewell: { id: "farewell", pose: air(120, -16, 130, 0.44, 1) },
} satisfies Record<string, LaunchCam>;
export type LaunchCamId = keyof typeof LAUNCH_CAMS;

/** The cuts on the clock: from when [s] each camera is on, until the next. */
export const LAUNCH_CUTS: readonly (readonly [number, LaunchCamId])[] = [
  [-31, "wide"],
  [-16.8, "deck"],
  [-10.6, "nozzles"],
  [-5.6, "lean"],
  [-2.6, "cabin"],
  [-0.4, "liftoff"],
  [3.6, "tower"],
  [8.2, "roll"],
  [17, "helicopter"],
  [28, "beach"],
  [41, "sonic"],
  [57, "tank"],
  [78, "chase"],
  [100, "limb"],
  [117, "apart"],
  [137, "tank"],
];
/** before the last seconds, and on the main engines alone: one after another, so long each [s] */
const WAITING: readonly LaunchCamId[] = ["wide", "hatch", "crown", "engines"];
const CLIMBING: readonly LaunchCamId[] = ["limb", "ahead", "tank", "chase"];
const HOLD = 16;
const CLIMB_FROM = 158;

/** The camera on now, how long it has been [s]: the clock's — one flying in a closed layer of clouds, blind, left for the beach's, where the
 *  sky lights up over the column. */
export function launchCut(s: LaunchScene): { id: LaunchCamId; age: number } {
  const cut = cutAt(s);
  if (!s.decks?.length) return cut;
  const p = launchPose(cut.id, s, cut.age);
  const h = p.eye[2];
  return p.along && s.decks.some(([base, top]) => h > base - 80 && h < top + 80) ? { id: "beach", age: cut.age } : cut;
}
function cutAt(s: LaunchScene): { id: LaunchCamId; age: number } {
  const round = (list: readonly LaunchCamId[], x: number) => ({
    id: list[Math.floor(Math.max(x, 0) / HOLD) % list.length]!,
    age: Math.max(x, 0) % HOLD,
  });
  if (s.t === null || s.t < LAUNCH_CUTS[0]![0]) return round(WAITING, s.clock);
  if (s.climbing && s.cut !== null) return { id: "farewell", age: s.t - s.cut };
  // (the boosters gone and seen off: the climb's own round)
  if (s.climbing && s.t >= CLIMB_FROM) return round(CLIMBING, s.t - CLIMB_FROM);
  let k = 0;
  while (k + 1 < LAUNCH_CUTS.length && LAUNCH_CUTS[k + 1]![0] <= s.t) k++;
  // (a count held with its engines cut: the lift-off's cameras wait for a lift-off)
  if (!s.climbing && LAUNCH_CUTS[k]![0] >= 0) return round(WAITING, s.clock);
  return { id: LAUNCH_CUTS[k]![1], age: s.t - LAUNCH_CUTS[k]![0] };
}
export const launchPose = (id: LaunchCamId, s: LaunchScene, age: number): LaunchPose => LAUNCH_CAMS[id].pose(s, age);
