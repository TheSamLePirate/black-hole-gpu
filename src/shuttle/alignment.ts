// The Space Shuttle's inertial units kept true (docs/PLAN-NAVETTE-HELICOPTERES.md, N34), from the Shuttle Crew Operations Manual (2.13): the
// three platforms' gyroscopes drift a few hundredths of a degree a day apart, and two star trackers in the nose — one looking out to its
// left (« −Y »), one up (« −Z »), behind their doors — put them right. A tracker looks for one of the hundred brightest stars in its
// field, 10° square; followed for some seconds, the star goes to a table of three. Two of them, far apart, give the attitude: the units
// asked are turned back onto it. Its shutter closes before the Sun, the Moon or the lit Earth. The pages: SPEC 21 IMU ALIGN, SPEC 22
// S TRK/COAS CNTL (du/align.ts).
//
// The game's own: the drift (each unit's, estimated: 0.012 to 0.02° an hour), the times to find a star and to turn a platform. Pure: a state
// and a step in; directions are unit vectors in the fixed stars' frame, degrees, seconds.

export type V3 = [number, number, number];
export type TrackerMode = "idle" | "test" | "star" | "target" | "break";
export interface Star {
  /** its rank among the brightest, from 1 */
  id: number;
  u: Readonly<V3>;
}
export interface Tracker {
  mode: TrackerMode;
  /** the star followed (0: none), for how long [s]; the one asked by the crew (0: any) */
  id: number;
  held: number;
  want: number;
  /** held open by the crew, whatever is before it */
  open: boolean;
  /** what stops it, "" when nothing does */
  status: "" | "DOOR" | "NO PWR" | "BRITE" | "TEST" | "PASS" | "NO STAR";
  /** the self-test's time left; the time since it last found something [s] */
  busy: number;
}
export interface Sighting {
  id: number;
  /** the seconds since it was taken; how far it was measured from its true place [°] */
  age: number;
  err: number;
}
export interface AlignState {
  /** each unit's error about the three fixed axes [°] */
  off: [V3, V3, V3];
  trackers: [Tracker, Tracker];
  table: Sighting[];
  /** the units chosen (ITEM 10 to 12) */
  units: [boolean, boolean, boolean];
  /** the platforms being turned: the seconds left; the last alignment's age [s] (null: none since the pad) */
  turning: number;
  since: number | null;
}
const tracker = (): Tracker => ({ mode: "idle", id: 0, held: 0, want: 0, open: false, status: "", busy: 0 });
export const freshAlign = (): AlignState => ({
  off: [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ],
  trackers: [tracker(), tracker()],
  table: [],
  units: [true, true, true],
  turning: 0,
  since: null,
});

export const ALIGN = {
  /** half the field [°]; how long a star is followed before it is kept, the self-test, the turning of a platform [s] */
  half: 5,
  keep: 12,
  test: 15,
  turn: 60,
  /** a sighting serves no longer than this [s] */
  old: 3600,
  /** two stars this far apart at least [°] (the crew's rule: from 60 to 120, the nearest to 90) */
  apart: 35,
  /** what an alignment leaves [°]; past this the trackers no longer find the star they look for (the manual: 1.4°) */
  leaves: 0.006,
  lost: 1.4,
  /** the flight engineer sets them right past this [°] */
  asks: 0.05,
} as const;
/** the units' drifts about the fixed axes [° an hour] (estimated) */
const DRIFT: readonly V3[] = [
  [0.012, -0.004, 0.006],
  [-0.007, 0.011, 0.005],
  [0.004, 0.008, -0.013],
];
/** the ways the two trackers look, on the ship's axes (left, up, nose): a little off its axes, as they are mounted */
const looks = (a: number, b: number): readonly [V3, V3] => [
  [Math.cos(a), 0, Math.sin(a)],
  [0, Math.cos(b), Math.sin(b)],
];
export const LOOKS = looks(0.185, 0.073);

const D = Math.PI / 180;
const dot = (a: Readonly<V3>, b: Readonly<V3>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const between = (a: Readonly<V3>, b: Readonly<V3>) => Math.acos(Math.min(Math.max(dot(a, b), -1), 1)) / D;
export const sizeOf = (v: Readonly<V3>) => Math.hypot(...v);
/** a way on the ship's axes, on the fixed stars' (`ax`: the ship's left, up and nose there) */
const out = (ax: readonly Readonly<V3>[], v: Readonly<V3>): V3 =>
  [0, 1, 2].map((k) => ax[0]![k]! * v[0] + ax[1]![k]! * v[1] + ax[2]![k]! * v[2]) as V3;

export interface AlignIn {
  dt: number;
  /** the ship's left, up and nose in the fixed stars' frame */
  axes: readonly Readonly<V3>[];
  /** on orbit, the computers' orbit programme running: the trackers' own */
  orbit: boolean;
  /** each tracker's door 0…1; their electricity */
  doors: readonly [number, number];
  power: boolean;
  /** the units at work */
  imus: readonly [boolean, boolean, boolean];
  stars: readonly Star[];
  /** what blinds them: the way to its middle, how near its middle the field may not come [°] */
  bright: readonly { u: Readonly<V3>; keep: number }[];
}

/** a sighting's own error, the same for the same star [°]: a hundredth or two */
const noise = (id: number) => 0.004 + 0.014 * (((id * 7919) % 101) / 101);

function trackerStep(A: AlignState, k: 0 | 1, i: AlignIn) {
  const T = A.trackers[k];
  const drop = (status: Tracker["status"]) => {
    T.status = status;
    T.id = 0;
    T.held = 0;
  };
  if (T.mode === "idle") return drop("");
  if (!i.power || !i.orbit) return drop("NO PWR");
  if (T.mode === "test") {
    T.busy -= i.dt;
    if (T.busy > 0) return drop("TEST");
    T.mode = "idle";
    T.busy = 0;
    return drop("PASS");
  }
  if (i.doors[k] < 0.98) return drop("DOOR");
  const look = out(i.axes, LOOKS[k]);
  if (!T.open && i.bright.some((b) => between(look, b.u) < b.keep)) return drop("BRITE");
  // (« BREAK TRK »: the star followed left, the next one looked for)
  const left = T.mode === "break" ? T.id : 0;
  if (T.mode === "break") T.mode = "star";
  const seen = (s: Star) => between(look, s.u) < ALIGN.half;
  const now = T.id && T.id !== left ? i.stars.find((s) => s.id === T.id) : undefined;
  if (now && seen(now) && (!T.want || T.want === now.id)) {
    T.held += i.dt;
    T.status = "";
  } else {
    const lost = i.imus.every((on, u) => !on || sizeOf(A.off[u]!) > ALIGN.lost);
    // (the brightest of those there; one not in the table yet first)
    const there = lost ? [] : i.stars.filter((s) => s.id !== left && seen(s) && (!T.want || s.id === T.want));
    const s = there.find((x) => !A.table.some((q) => q.id === x.id)) ?? there[0];
    if (!s) return drop("NO STAR");
    T.id = s.id;
    T.held = 0;
    T.status = "";
  }
  if (T.mode === "star" && T.held >= ALIGN.keep) {
    const at = A.table.findIndex((q) => q.id === T.id);
    if (at >= 0) A.table.splice(at, 1);
    A.table.unshift({ id: T.id, age: 0, err: noise(T.id) });
    if (A.table.length > 3) A.table.pop();
    T.held = 0;
  }
}

/** The two stars of the table that serve: the pair nearest to a right angle; null: none far enough apart. */
export function pairOf(A: AlignState, stars: readonly Star[]): { a: number; b: number; angle: number } | null {
  let best: { a: number; b: number; angle: number } | null = null;
  const of = (id: number) => stars.find((s) => s.id === id)?.u;
  for (let a = 0; a < A.table.length; a++)
    for (let b = a + 1; b < A.table.length; b++) {
      const [u, v] = [of(A.table[a]!.id), of(A.table[b]!.id)];
      if (!u || !v) continue;
      const angle = between(u, v);
      if (Math.min(angle, 180 - angle) < ALIGN.apart) continue;
      if (!best || Math.abs(angle - 90) < Math.abs(best.angle - 90)) best = { a, b, angle };
    }
  return best;
}

/** `dt` seconds of it. */
export function stepAlign(A: AlignState, i: AlignIn) {
  if (!(i.dt > 0)) return;
  for (const k of [0, 1, 2] as const) if (i.imus[k]) for (const a of [0, 1, 2] as const) A.off[k][a] += (DRIFT[k]![a] * i.dt) / 3600;
  if (A.since !== null) A.since += i.dt;
  for (const s of A.table) s.age += i.dt;
  A.table = A.table.filter((s) => s.age < ALIGN.old);
  // (a great step of a warp: the trackers read a quarter of a minute at a time, the attitude taken as held)
  const n = Math.min(Math.max(Math.ceil(i.dt / 5), 1), 12);
  for (let q = 0; q < n; q++) for (const k of [0, 1] as const) trackerStep(A, k, { ...i, dt: Math.min(i.dt / n, 15) });
  if (A.turning > 0) {
    A.turning -= i.dt;
    if (!i.orbit || !i.power) A.turning = 0;
    else if (A.turning <= 0) {
      A.turning = 0;
      A.since = 0;
      // (what is left: the sightings' own errors, some hundredths of a degree at the most)
      for (const k of [0, 1, 2] as const) if (A.units[k] && i.imus[k]) A.off[k] = DRIFT[k]!.map((x) => (x / 0.02) * ALIGN.leaves) as V3;
    }
  }
}

/** « ITEM 16 EXEC » of SPEC 21: the units chosen turned onto the two stars. Why not, or null. */
export function beginAlign(A: AlignState, stars: readonly Star[]): "pair" | "units" | null {
  if (!A.units.some(Boolean)) return "units";
  if (!pairOf(A, stars)) return "pair";
  A.turning = ALIGN.turn;
  return null;
}
/** A tracker's mode asked (SPEC 22's items). */
export function setTracker(A: AlignState, k: 0 | 1, mode: TrackerMode) {
  const T = A.trackers[k];
  T.mode = mode;
  T.busy = mode === "test" ? ALIGN.test : 0;
  if (mode !== "break") {
    T.id = 0;
    T.held = 0;
  }
  T.status = "";
}
const cross = (a: Readonly<V3>, b: Readonly<V3>): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => v.map((x) => x / Math.hypot(...v)) as V3;
/** two ways' own frame: between them, from one to the other, square to both */
const frameOf = (a: Readonly<V3>, b: Readonly<V3>): [V3, V3, V3] => {
  const m = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]),
    d = unit([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
  return [m, d, cross(m, d)];
};
/** The attitude nearest to the ship's that puts a star in each tracker, off its edges, with nothing bright near for the time to turn there:
 *  the ship's left, up and nose; null: none. */
export function towardsStars(axes: AlignIn["axes"], stars: readonly Star[], bright: AlignIn["bright"]): V3[] | null {
  const L = frameOf(...LOOKS);
  const square = between(...LOOKS);
  // (kept clear of what moves meanwhile: the Earth goes round at 4° a minute)
  const clear = stars.filter((s) => bright.every((b) => between(s.u, b.u) > b.keep + ALIGN.half + 7));
  let best: V3[] | null = null,
    most = -2;
  for (const a of clear)
    for (const b of clear) {
      if (a === b || Math.abs(between(a.u, b.u) - square) > ALIGN.half) continue;
      const S = frameOf(a.u, b.u);
      const to = [0, 1, 2].map((k) => [0, 1, 2].map((i) => L.reduce((s, l, q) => s + l[k]! * S[q]![i]!, 0)) as V3);
      // (the least turn: the greatest trace)
      const trace = to.reduce((s, v, k) => s + dot(v, axes[k]!), 0);
      if (trace > most) (most = trace), (best = to);
    }
  return best;
}
/** What is left to turn to an attitude, about the ship's left, up and nose [rad]. */
export function turnLeft(axes: AlignIn["axes"], to: readonly Readonly<V3>[]): V3 {
  const c = [0, 1, 2].map((k) => cross(axes[k]!, to[k]!)).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]] as V3);
  const on = axes.map((a) => dot(a, c) / 2) as V3;
  const s = Math.hypot(...on);
  const cos = (axes.reduce((x, a, k) => x + dot(a, to[k]!), 0) - 1) / 2;
  // (turned right round: about any axis square to none of them — its nose's)
  if (s < 1e-6) return cos > 0 ? on : [0, 0, Math.PI];
  const k = Math.atan2(s, cos) / s;
  return on.map((x) => x * k) as V3;
}
/** The units too far off for the trackers: the crew takes two stars in its own sight, by hand; they find theirs again. */
export function coarse(A: AlignState) {
  for (const o of A.off) {
    const far = sizeOf(o);
    if (far > 1) for (const k of [0, 1, 2] as const) o[k] /= far;
  }
}

/** The worst of the units at work [°]. */
export const worstOf = (A: AlignState, imus: readonly boolean[]) => Math.max(0, ...A.off.map((o, k) => (imus[k] ? sizeOf(o) : 0)));

const num = (x: unknown, most: number) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= most;
/** A state read from a save. */
export function checkAlign(x: unknown): x is AlignState {
  const A = x as AlignState;
  const modes = ["idle", "test", "star", "target", "break"];
  return (
    !!A &&
    typeof A === "object" &&
    Array.isArray(A.off) &&
    A.off.length === 3 &&
    A.off.every((o) => Array.isArray(o) && o.length === 3 && o.every((v) => num(v, 180))) &&
    Array.isArray(A.trackers) &&
    A.trackers.length === 2 &&
    A.trackers.every(
      (T) =>
        !!T &&
        modes.includes(T.mode) &&
        [T.id, T.want].every((v) => num(v, 1000)) &&
        num(T.held, 1e6) &&
        num(T.busy, 1e3) &&
        typeof T.open === "boolean" &&
        typeof T.status === "string" &&
        T.status.length < 12,
    ) &&
    Array.isArray(A.table) &&
    A.table.length <= 3 &&
    A.table.every((s) => !!s && num(s.id, 1000) && num(s.age, 1e6) && num(s.err, 90)) &&
    Array.isArray(A.units) &&
    A.units.length === 3 &&
    A.units.every((u) => typeof u === "boolean") &&
    num(A.turning, 1e3) &&
    (A.since === null || num(A.since, 1e9))
  );
}
