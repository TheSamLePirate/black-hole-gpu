// The Shuttle's docking filmed (docs/PLAN-NAVETTE-HELICOPTERES.md, N12): the « director » view's own cameras about the station and the
// orbiter — from the station's windows, its truss, beside its port, from the payload bay —, cut on the approach's phases. Pure: places in
// the station's axes (x its way, y starboard, z the Earth) from its port [m]; the caller turns them to the craft's frame.

export type V3 = [number, number, number];

export interface RdvScene {
  phase: "join" | "flip" | "round" | "axis" | "docked";
  /** since that phase began, on the view's clock [s] */
  age: number;
  /** what is turned of the flip [rad]; the way left along the port's axis [m] */
  turned: number;
  along: number;
  /** the orbiter: its frame's origin, its axes (left, top, nose) */
  at: V3;
  ax: readonly [V3, V3, V3];
}
export interface RdvPose {
  eye: V3;
  aim: V3;
  up: V3;
  fov: number;
}

const D = Math.PI / 180;
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => add(a, b, -1);
const len = (a: V3) => Math.hypot(...a);
const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a: V3, b: V3, k: number): V3 => add(a, sub(b, a), k);
const ease = (x: number) => {
  const k = Math.min(Math.max(x, 0), 1);
  return k * k * (3 - 2 * k);
};
const on = (s: RdvScene, l: V3): V3 => add(add(add(s.at, s.ax[0], l[0]), s.ax[1], l[1]), s.ax[2], l[2]);
/** the orbiter's middle, its length [m] */
const MIDDLE: V3 = [0, 3, 0];
const SIZE = 37;
/** the station's middle from its port */
const STATION: V3 = [-15, 0, -3];
const ZENITH: V3 = [0, 0, -1];
const fieldFor = (size: number, d: number, part: number, lo: number, hi: number) =>
  Math.min(Math.max((2 * Math.atan(size / 2 / (Math.max(d, 1) * part))) / D, lo), hi);

type Pose = (s: RdvScene, age: number) => RdvPose;
/** From a place on the station, its lens on the orbiter. */
const from =
  (eye: V3, part: number, up: V3, lo = 4, hi = 62): Pose =>
  (s) => {
    const aim = on(s, MIDDLE);
    // (straight down on it: its way up the picture)
    const w = unit(sub(aim, eye));
    const steep = Math.abs(w[0] * up[0] + w[1] * up[1] + w[2] * up[2]) > 0.9;
    return { eye, aim, up: steep ? [1, 0, 0] : up, fov: fieldFor(SIZE, len(sub(aim, eye)), part, lo, hi) };
  };
/** Beyond the orbiter, the station behind it: `side` across, `under` the line between them. */
const past =
  (dist: number, side: number, over: number, drift = 0): Pose =>
  (s, age) => {
    const c = on(s, MIDDLE);
    const w = unit(sub(STATION, c));
    const across = unit([w[1] * ZENITH[2] - w[2] * ZENITH[1], w[2] * ZENITH[0] - w[0] * ZENITH[2], w[0] * ZENITH[1] - w[1] * ZENITH[0]]);
    const x = len(across) > 0.5 && Math.abs(w[2]) < 0.97 ? across : ([0, 1, 0] as V3);
    const up = unit([x[1] * w[2] - x[2] * w[1], x[2] * w[0] - x[0] * w[2], x[0] * w[1] - x[1] * w[0]]);
    const a = side + drift * age;
    const eye = add(add(add(c, w, -dist), x, a), up, over);
    return { eye, aim: mix(c, STATION, Math.min(18 / Math.max(len(sub(STATION, c)), 1), 0.45)), up, fov: 58 };
  };

export const RDV_CAMS = {
  // ---- far: the orbiter, the station over it
  arrival: past(62, 24, 9, -0.5),
  // the crew's long lens from Zvezda's window: the tiles, the Earth behind
  window: (s: RdvScene) => {
    const eye: V3 = [-44, 3, 4.5];
    const aim = on(s, MIDDLE);
    return { eye, aim, up: [1, 0, 0] as V3, fov: fieldFor(SIZE, len(sub(aim, eye)), 0.62, 6, 40) };
  },
  // beside the orbiter as it turns over, the Earth's edge behind
  beside: (s: RdvScene, age: number) => {
    const c = on(s, MIDDLE);
    const a = (64 + 1.2 * age) * D;
    const eye = add(c, [Math.cos(a) * 62, Math.sin(a) * 62, -8]);
    return { eye, aim: c, up: ZENITH, fov: 44 };
  },
  // under it, the station a hundred and eighty metres up
  below: (s: RdvScene, age: number) => {
    const c = on(s, MIDDLE);
    const eye = add(c, [-26 + 0.6 * age, 20, 46]);
    return { eye, aim: mix(c, STATION, 0.12), up: [1, 0, 0] as V3, fov: 56 };
  },
  // ---- the way round and down the axis
  truss: from([-7, 13, -6.5], 0.42, ZENITH, 8),
  profile: (s: RdvScene, age: number) => {
    const c = on(s, MIDDLE);
    const m = mix(c, STATION, 0.42);
    // (one over the other: further back, the picture is wider than high)
    const w = sub(c, STATION);
    const d = Math.max((0.95 + (0.75 * Math.abs(w[2])) / Math.max(len(w), 1)) * len(w), 62);
    const a = (74 - 0.8 * age) * D;
    return { eye: add(m, [Math.cos(a) * d, Math.sin(a) * d, -0.12 * d]), aim: m, up: ZENITH, fov: 58 };
  },
  bay: (s: RdvScene) => {
    const dir = (l: V3) => sub(on(s, l), s.at);
    return { eye: on(s, [0.35, 4.5, -5.6]), aim: on(s, [0, 8.6, 8.9]), up: unit(dir([0, 1, 0])), fov: 74 };
  },
  // ---- the last metres
  port: (s: RdvScene, age: number) => {
    const gap = Math.max(s.along, 0);
    // (from the station's side: the bay open towards it, its doors either side)
    const back = 8 + 0.3 * Math.min(gap, 20);
    const eye: V3 = [-3.6, back + 0.05 * age, -4.6];
    return { eye, aim: [0.5 * gap, 0, 0] as V3, up: ZENITH, fov: 52 };
  },
  ring: (s: RdvScene) => {
    const gap = Math.max(s.along, 0);
    return { eye: [-1.7, -3.7, -2.1] as V3, aim: [0.5 * gap + 0.2, 0, 0.1] as V3, up: ZENITH, fov: 48 };
  },
  // ---- docked: a slow round of both
  round: (_: RdvScene, age: number) => {
    const a = (58 + 1.1 * age) * D;
    const m: V3 = [-6, 0, 0];
    return { eye: add(m, [Math.cos(a) * 88, Math.sin(a) * 88, -26 + 14 * ease(age / 60)]), aim: m, up: ZENITH, fov: 50 };
  },
} satisfies Record<string, Pose>;
export type RdvCamId = keyof typeof RDV_CAMS;

const HOLD = 13;
const ROUND: Record<RdvScene["phase"], readonly RdvCamId[]> = {
  join: ["arrival", "below", "truss"],
  flip: ["window", "beside", "window", "below"],
  round: ["profile", "truss", "arrival"],
  axis: ["bay", "truss", "profile", "port"],
  docked: ["port", "round", "bay", "round"],
};

/** The camera on now, how long it has been [s]. */
export function rdvCut(s: RdvScene): { id: RdvCamId; age: number } {
  const age = Math.max(s.age, 0);
  if (s.phase === "axis" && s.along < 2.2) return { id: "ring", age };
  if (s.phase === "axis" && s.along < 7) return { id: s.along > 4.5 ? "bay" : "port", age };
  const list = ROUND[s.phase];
  return { id: list[Math.floor(age / HOLD) % list.length]!, age: age % HOLD };
}
export const rdvPose = (id: RdvCamId, s: RdvScene, age: number): RdvPose => (RDV_CAMS[id] as Pose)(s, age);
