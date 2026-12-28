// The Shuttle's arm (docs/PLAN-NAVETTE-HELICOPTERES.md, N11 — Shuttle Crew Operations Manual, 2.21 « Payload Deployment and Retrieval
// System »): fifteen metres on the bay's left sill, six joints — shoulder yaw and pitch, elbow, wrist pitch, yaw and roll —, an end that
// snares a pin. Where each joint puts it, what joints put its end somewhere (exact: the elbow and the two pitches lie in one plane), its
// limits, its rates. Pure: the ship's frame (x its left, y its top, z its nose) [m], angles in degrees as the model's.

export type V3 = [number, number, number];
export type M3 = [V3, V3, V3];
/** shoulder yaw, shoulder pitch, elbow pitch, wrist pitch, wrist yaw, wrist roll [deg] */
export type Joints = [number, number, number, number, number, number];
export const JOINTS = ["sy", "sp", "ep", "wp", "wy", "wr"] as const;

export const ARM = {
  /** the shoulder with its pedestals rolled in (doors shut over it) and out; the roll between [deg] */
  stowed: [2.0877, 4.2072, 8.5865] as V3,
  out: [2.743, 4.2072, 8.5865] as V3,
  roll: 31.36,
  /** shoulder to elbow, elbow to wrist pitch, to wrist yaw, to the snare's plane */
  upper: 6.2388,
  lower: 6.246,
  wrist: 0.8734,
  hand: 1.848,
  /** the joints' ends [deg] */
  lo: [-177.4, 0.6 - 2.6, -157.6, -116.4, -116.6, -442] as Joints,
  hi: [177.4, 142.4, 2.4, 116.4, 116.6, 442] as Joints,
  /** their fastest, the arm empty [deg/s]; a tenth of it with a load of fourteen tons */
  rate: [2.29, 2.29, 3.21, 4.76, 4.76, 4.76] as Joints,
  /** its end's fastest [m/s], its turn [deg/s], empty; loaded a tenth */
  speed: 0.6,
  turn: 4.76,
} as const;
/** what the snare takes: the pin within 10 cm of the end's middle, 10 cm deep, 15° askew [m, deg] */
export const SNARE = { off: 0.1, deep: 0.1, askew: 15, seconds: 3, rigid: 12 } as const;

const D = Math.PI / 180;
const IN = 0.0254;
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
export const len = (a: V3) => Math.hypot(...a);
/** `v` turned about the unit axis `k` by `a` [rad] */
export function spin(v: V3, k: V3, a: number): V3 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return add(add([v[0] * c, v[1] * c, v[2] * c], cross(k, v), s), k, dot(k, v) * (1 - c));
}

/** The arm's end: the snare's middle, the way it points, the top of its own camera's picture. */
export interface End {
  at: V3;
  dir: V3;
  up: V3;
}
export interface ArmPose extends End {
  shoulder: V3;
  elbow: V3;
  /** the wrist's pitch and yaw */
  wrist: V3;
  wrist2: V3;
}

/** The pedestals' turn about the sill: 0 in — it leans inboard, clear of the doors —, 1 out, upright. */
export function shoulderAt(out: number): { at: V3; lean: number } {
  const r = ARM.roll * D;
  const half = (ARM.out[0] - ARM.stowed[0]) / 2;
  const deep = half / Math.tan(r / 2);
  const a = r * (clamp(out, 0, 1) - 0.5);
  const R = Math.hypot(half, deep);
  return { at: [ARM.stowed[0] + half + R * Math.sin(a), ARM.stowed[1] - deep + R * Math.cos(a), ARM.stowed[2]], lean: r / 2 - a };
}

/** Where the joints put it (`out`: its pedestals). A pitch > 0 raises what is beyond it; a yaw > 0 turns it to the right. */
export function armPose(q: Joints, out = 1): ArmPose {
  const S = shoulderAt(out);
  const lean = (v: V3): V3 => spin(v, [0, 0, 1], S.lean);
  const yaw = lean([0, 1, 0]);
  const pitch0 = lean([1, 0, 0]);
  const pitch = spin(pitch0, yaw, q[0] * D);
  const along = (deg: number): V3 => spin(spin(lean([0, 0, -1]), yaw, q[0] * D), pitch, deg * D);
  const a1 = along(q[1]),
    a2 = along(q[1] + q[2]),
    a3 = along(q[1] + q[2] + q[3]);
  const elbow = add(S.at, a1, ARM.upper);
  const wrist = add(elbow, a2, ARM.lower);
  const wrist2 = add(wrist, a3, ARM.wrist);
  const yawAxis = spin(yaw, pitch, (q[1] + q[2] + q[3]) * D);
  const dir = spin(a3, yawAxis, q[4] * D);
  return { shoulder: S.at, elbow, wrist, wrist2, at: add(wrist2, dir, ARM.hand), dir, up: spin(yawAxis, dir, q[5] * D) };
}

/** Within the joints' ends. */
export const inLimits = (q: Joints) => q.every((x, i) => x >= ARM.lo[i]! - 1e-6 && x <= ARM.hi[i]! + 1e-6);

/** The joints that put its end there, the elbow up, the nearest to `near`; null: out of reach, or past a joint's end. Pedestals out. */
export function armReach(e: End, near: Joints): Joints | null {
  const w = add(e.at, e.dir, -ARM.hand);
  const S = ARM.out;
  const r = add(w, S as V3, -1);
  let best: Joints | null = null,
    cost = Infinity;
  // (towards the wrist, or over the shoulder and backwards)
  for (const back of [0, Math.PI]) {
    const flat = Math.hypot(r[0], r[2]);
    // (sy: −z turned about +y goes to −x: atan2(−x, −z))
    const sy = flat < 1e-6 ? near[0] * D : Math.atan2(-r[0], -r[2]) + back;
    const out: V3 = [-Math.sin(sy), 0, -Math.cos(sy)];
    const side = cross(out, [0, 1, 0]);
    // the way it points: its part across the arm's plane is the wrist's yaw, the rest the pitches' sum
    const s = clamp(-dot(e.dir, side), -1, 1);
    for (const flip of [false, true]) {
      const wy = flip ? Math.PI - Math.asin(s) : Math.asin(s);
      if (Math.abs(wrap(wy / D)) > ARM.hi[4]) continue;
      const c = Math.cos(wy);
      if (Math.abs(c) < 1e-6) continue;
      const sum = Math.atan2(dot(e.dir, [0, 1, 0]) / c, dot(e.dir, out) / c);
      const px = dot(r, out) - ARM.wrist * Math.cos(sum),
        py = r[1] - ARM.wrist * Math.sin(sum);
      const d2 = px * px + py * py;
      const ce = (d2 - ARM.upper ** 2 - ARM.lower ** 2) / (2 * ARM.upper * ARM.lower);
      if (ce > 1 || ce < -1) continue;
      const ep = -Math.acos(ce);
      const sp = Math.atan2(py, px) - Math.atan2(ARM.lower * Math.sin(ep), ARM.upper + ARM.lower * Math.cos(ep));
      const q: Joints = [wrap(sy / D), wrap(sp / D), ep / D, wrap((sum - sp - ep) / D), wrap(wy / D), 0];
      const P = armPose(q);
      // the roll: from its rest to the picture's top asked, the turn nearest where it is
      const roll = Math.atan2(dot(cross(P.up, e.up), e.dir), dot(P.up, e.up)) / D;
      q[5] = roll + 360 * Math.round((near[5] - roll) / 360);
      if (!inLimits(q)) continue;
      const k = q.reduce((a, x, i) => a + Math.abs(x - near[i]!) / ARM.rate[i]!, 0);
      if (k < cost) (cost = k), (best = q);
    }
  }
  return best;
}
export const wrap = (a: number) => a - 360 * Math.round(a / 360);

/** From joints to joints within `dt`, all arriving together, at a share of their fastest. True: there. */
export function armTowards(q: Joints, to: Joints, share: number, dt: number): boolean {
  const need = Math.max(...q.map((x, i) => Math.abs(to[i]! - x) / (ARM.rate[i]! * share)));
  const k = need <= dt ? 1 : dt / need;
  for (let i = 0; i < 6; i++) q[i] = q[i]! + (to[i]! - q[i]!) * k;
  return k === 1;
}

/** Its places the crew knows by name: laid in its cradles, just over them, folded up outboard, over the left door — the way round Hubble. */
export const PLACES = {
  cradle: [0, 0, 0, 0, 0, 0] as Joints,
  above: [0, 25, -25, 5, 0, 0] as Joints,
  up: [-80, 80, -120, 0, 0, 0] as Joints,
} as const;

// ---- what its crew reads of it (the PDRS Operations Checklist): inches in the orbiter's axes, pitch then yaw then roll. The angles are NASA's own —
// four of its positions give them back to the degree, its shoulder leant out as the real one is (tests/shuttle-arm.test.ts) —; the places are told
// from the arm's own rest: this model's shoulder stands upright, its links are the model's.
/** what the crew reads with every joint at zero, its pedestals out [in] */
const ZERO: V3 = [-1282, -108, -445];
const AT0 = armPose([0, 0, 0, 0, 0, 0]).at;

/** Pitch, yaw, roll [°, 0…360] of an end: its way raised from straight aft, turned to the left, then rolled. */
export function porAngles(e: Pick<End, "dir" | "up">): V3 {
  const P = Math.atan2(e.dir[1], -e.dir[2]),
    Y = Math.asin(Math.min(Math.max(e.dir[0], -1), 1));
  const u: V3 = [0, Math.cos(P), Math.sin(P)];
  const R = Math.atan2(dot(cross(u, e.up), e.dir), dot(u, e.up));
  return [P, Y, R].map((x) => ((x / D + 360) % 360) + 0) as V3;
}
/** The point the arm is flown by (« POR »): X, Y, Z [in], pitch, yaw, roll [°]. */
export const porOf = (e: End): [...V3, ...V3] => [
  ZERO[0] + (e.at[2] - AT0[2]) / IN,
  ZERO[1] - (e.at[0] - AT0[0]) / IN,
  ZERO[2] - (e.at[1] - AT0[1]) / IN,
  ...porAngles(e),
];
/** The end those six figures ask for. */
export function endAt(v: readonly number[]): End {
  const [P, Y, R] = [v[3]! * D, v[4]! * D, v[5]! * D];
  const dir: V3 = [Math.sin(Y), Math.cos(Y) * Math.sin(P), -Math.cos(Y) * Math.cos(P)];
  return {
    at: [AT0[0] - (v[1]! - ZERO[1]) * IN, AT0[1] - (v[2]! - ZERO[2]) * IN, AT0[2] + (v[0]! - ZERO[0]) * IN],
    dir,
    up: spin([0, Math.cos(P), Math.sin(P)], dir, R),
  };
}
/** The joints as the crew reads them: the shoulder's and the wrist's yaws to the left. */
export const jointsRead = (q: Readonly<Joints>): Joints => [-q[0] + 0, q[1], q[2], q[3], -q[4] + 0, q[5]];
