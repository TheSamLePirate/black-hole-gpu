// The photo drone's pilot (PLAN-DRONE-SIM-AAA DS7, §7.2, DS-S3, DS-S10): what sits between the pilot's sticks and the flight
// controller on a stabilised camera drone. The sticks ask speeds, not angles: forward and sideways a ground speed (let go, it
// brakes and holds its place), the throttle stick — centred — a climb rate (let go, it holds its height), the yaw stick a turn
// rate (let go, it holds its heading — 13 Dec 2026). Its modes: slow, normal and sport (the limits of each), and ATTI, chosen by the pilot: the sticks then ask a tilt, it
// still holds its height but drifts with the wind. No « intelligent » mode, no return home, no forced landing (DS-S3, DS-S10).
//
// The inner loop is the game's flight controller (Betaflight's, fc/) flown in Angle: the pilot here gives it each tilt as an
// Angle stick, the turn rate as a yaw stick, the vertical command as a throttle. Its laws — the sticks' curves, the limits, the
// braking and the acceleration — are those measured on the owner's 720 g camera drone over 104 flights
// (docs/analyse-drone-sim/CONSTANTES-PHOTO-2026-12-11.md §3, J4, J17–J22); its loops' gains are tuned here so that the game's
// drone flies them (tests/dronesim-photo.test.ts holds it to those numbers). Its position is a GNSS's (and near the ground a
// vision sensor's): noisy, so it wanders as a real one does (±0.5 m, ±0.1 m; C1-13).
//
// Frames: the flight's local east-north-up (drone/flight.ts), the body forward-left-up. Pure: no clock, no world — the flight
// steps it with its own state.

import { quatToMatrix, type SimState } from "./dynamics";
import { type FcConfig, gameFcConfig, type Radio } from "./fc/controller";

export type PhotoMode = "slow" | "normal" | "sport" | "atti";
export const PHOTO_MODES: readonly PhotoMode[] = ["slow", "normal", "sport", "atti"];

/** One speed mode's limits. */
export interface PhotoLimits {
  /** full stick forward or back [m/s] */
  speed: number;
  /** full stick sideways [m/s] */
  lateral: number;
  /** full throttle up, down [m/s] */
  climb: number;
  descent: number;
  /** the tilt it may take [°] */
  tiltDeg: number;
  /** full yaw stick [°/s] */
  yawDps: number;
}

/** A photo drone's laws: its modes' limits, its sticks' curves, its loops. */
export interface PhotoLaws {
  limits: Readonly<Record<Exclude<PhotoMode, "atti">, PhotoLimits>>;
  /** the sticks' curves: past the deadband, (|s| − db)/(1 − db) to this power — horizontal, vertical, yaw */
  speedPow: number;
  thrPow: number;
  yawPow: number;
  /** the horizontal sticks' and the yaw's deadband, the throttle's */
  deadband: number;
  thrDeadband: number;
  /** its frame's drag as its firmware knows it, per kg: linear [1/s] and quadratic [1/m] — the speed loop's feedforward */
  dragLin: number;
  dragQuad: number;
  /** the speed loop: acceleration per m/s of error [1/s], its integral [1/s²] (the wind's share: integrated only within
   *  ±INTEG_BAND of the speed asked), the acceleration's rate bound [m/s³] */
  kv: number;
  ki: number;
  jerk: number;
  /** the place held: speed per metre off [1/s], at most [m/s] */
  kp: number;
  holdMax: number;
  /** the heading held (the yaw stick centred): turn rate per radian off [1/s]; held once the turn under it is slower than
   *  `headingLatchDps` [°/s] */
  kpsi: number;
  headingLatchDps: number;
  /** the height loop: throttle per m/s of climb error, its integral per m */
  kz: number;
  kzi: number;
  /** the throttle (0–1) its controller hovers at, a first guess (learnt in flight) */
  hoverGuess: number;
  /** its position's noise: GNSS σ [m] and correlation time [s]; a vision sensor's σ below its height [m] */
  gnssSigma: number;
  gnssTau: number;
  visionSigma: number;
  visionAgl: number;
}

/** the 720 g's: its owner's flights (J4, J17–J22) — the stick curves fitted to their medians, the limits their p99s */
const SHAPES = {
  speedPow: 1.7,
  thrPow: 1.8,
  yawPow: 2.4,
  deadband: 0.05,
  thrDeadband: 0.1,
};
/** the loops — tuned so the game's 720 g brakes and accelerates as the flights (J20, J21); not a measure */
const LOOPS = {
  kv: 2.0,
  ki: 0.35,
  jerk: 18,
  kp: 0.8,
  holdMax: 2,
  // (the heading: 10° off asks 30°/s back, within the mode's turn rate; the turn let go stops first, then its heading is held —
  // ESTIMATED: a camera drone holds its heading on its compass and gyro, its loop's gain not published)
  kpsi: 3,
  headingLatchDps: 5,
  kz: 0.12,
  kzi: 0.08,
};
/** GNSS ±0.5 m, vision ±0.1 m (C0-15, C1-13: the hover's accuracy), read as 95 % radii: σ per axis = r / 2.45; the GNSS's wander
 *  ~10 s and the vision's height 10 m ESTIMATED (« à établir ») */
const SENSING = { gnssSigma: 0.5 / 2.45, gnssTau: 10, visionSigma: 0.1 / 2.45, visionAgl: 10 };

export const PHOTO_LAWS: Readonly<Record<string, PhotoLaws>> = {
  "photo-720": {
    limits: {
      // (slow: Cine J4 — its sideways and its tilt not measured apart: ESTIMATED as its forward, J22's 15° p99)
      slow: { speed: 5, lateral: 5, climb: 3, descent: 3, tiltDeg: 15, yawDps: 25 },
      // (normal: J4, J17 — sideways 9.4 m/s at full stick)
      normal: { speed: 15, lateral: 9.4, climb: 6, descent: 6, tiltDeg: 30, yawDps: 60 },
      // (sport: J4, C1-11 (the EU's 19 m/s); sideways ESTIMATED as normal's share)
      sport: { speed: 19, lateral: 12, climb: 10, descent: 10, tiltDeg: 36, yawDps: 100 },
    },
    ...SHAPES,
    ...LOOPS,
    // (J6: c₁ 0.115 N/(m/s), c₂ 0.00484 N/(m/s)² on 0.724 kg)
    dragLin: 0.115 / 0.724,
    dragQuad: 0.00484 / 0.724,
    hoverGuess: 0.43,
    ...SENSING,
  },
  "photo-250": {
    limits: {
      // (C0-12–C0-14; yaw C0-23; the slow mode's tilt and every sideways speed ESTIMATED as the 720 g's shares)
      slow: { speed: 12, lateral: 7.5, climb: 3, descent: 3, tiltDeg: 15, yawDps: 30 },
      normal: { speed: 12, lateral: 7.5, climb: 5, descent: 5, tiltDeg: 30, yawDps: 75 },
      sport: { speed: 16, lateral: 10, climb: 5, descent: 5, tiltDeg: 35, yawDps: 130 },
    },
    // (its sticks' shapes and its loops: the 720 g's — ESTIMATED)
    ...SHAPES,
    ...LOOPS,
    // (its drag: J6's per kg, the areas scaled as m^(2/3) — the preset's own ESTIMATE, CONSTANTES-PHOTO §6.2)
    dragLin: 0.115 / 0.724,
    dragQuad: (0.5 * 1.225 * 0.004) / 0.249,
    hoverGuess: 0.44,
    ...SENSING,
  },
};

/** the Angle limit its controller is given [°] (above every mode's tilt): a stick of 1 asks it */
export const PHOTO_ANGLE_LIMIT = 45;
/** its controller's full-stick yaw [°/s] (linear rates): the pilot's turn rate given as a share of it */
export const PHOTO_FC_YAW_DPS = 150;
/** its loop: 4 kHz (a camera drone's controller needs no 8 kHz; half the cost) */
export const PHOTO_LOOPTIME_US = 250;
/** the pilot's own rate [Hz] (the position and height loops; the controller's at its loop) */
export const PHOTO_NAV_HZ = 100;

/** the speed error within which the speed loop's integral (the wind's share) grows [m/s] */
export const INTEG_BAND = 1.5;
/** the speed loop's integral's bound [m/s·s], on its length */
export const INTEG_MAX = 10;
const G = 9.80665;
const DEG = Math.PI / 180;

/**
 * A horizontal vector `v` (east, north) moved toward (tx, ty) by at most `step`, as a vector: its direction is the request's
 * whatever the heading. (Before 13 Dec 2026 each of east and north was bounded on its own: a sideways request at a heading off
 * the axes turned while it ramped, the drone pitched −6…+9° under it, and that pitch, rolled 36°, swung its heading by 7° a
 * travelling in Sport — e2e drone-photo-yaw, Sam's report.)
 */
export function stepToward(v: Float64Array, tx: number, ty: number, step: number): void {
  const dx = tx - v[0]!;
  const dy = ty - v[1]!;
  const d = Math.hypot(dx, dy);
  const k = d > step ? step / d : 1;
  v[0] = v[0]! + dx * k;
  v[1] = v[1]! + dy * k;
}

/** The heading's error to its hold [rad], wrapped to (−π, π]. */
export function headingError(hold: number, psi: number): number {
  const e = hold - psi;
  return Math.atan2(Math.sin(e), Math.cos(e));
}

/** Its flight controller: the game's, at 4 kHz, linear rates (Actual, centre = max), Angle's limit PHOTO_ANGLE_LIMIT; its
 *  throttle curve Betaflight's default (thr_mid 50, thr_expo 0: linear). */
export function photoFcConfig(): FcConfig {
  const c = gameFcConfig();
  c.looptimeUs = PHOTO_LOOPTIME_US;
  c.rates.type = "actual";
  c.rates.axes = [
    { rcRate: 20, rate: 20, expo: 0 },
    { rcRate: 20, rate: 20, expo: 0 },
    { rcRate: PHOTO_FC_YAW_DPS / 10, rate: PHOTO_FC_YAW_DPS / 10, expo: 0 },
  ];
  c.pid.angleLimit = PHOTO_ANGLE_LIMIT;
  return c;
}

/** A stick past its deadband, to a power: [-1, 1] → [-1, 1]. */
export function stickCurve(s: number, deadband: number, pow: number): number {
  const a = Math.abs(s);
  if (!(a > deadband)) return 0;
  return Math.sign(s) * Math.min(1, (a - deadband) / (1 - deadband)) ** pow;
}

/** A small seeded generator (mulberry32) and its normal draws (Box–Muller). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What the pilot reads of the drone each update (besides its state): on the ground, its height over it [m], null unknown. */
export interface PhotoSense {
  onGround: boolean;
  agl: number | null;
}

/**
 * The photo drone's pilot. `update` (at PHOTO_NAV_HZ) reads the drone and the pilot's sticks and writes the radio its flight
 * controller flies: Angle on, the arm switch passed through.
 */
export class PhotoPilot {
  readonly laws: PhotoLaws;
  mode: PhotoMode = "normal";
  /** the place it holds (local east, north) and the height (local up) — null: none held */
  hold: [number, number] | null = null;
  holdH: number | null = null;
  /** the heading it holds (the yaw stick centred) [rad, clockwise from the local north] — null: none held */
  holdPsi: number | null = null;
  /** its position as its sensors read it (local east, north, up) */
  readonly est = new Float64Array(3);
  /** the acceleration it asks [m/s², east, north] and its speed loop's integral */
  readonly acc = new Float64Array(2);
  readonly integ = new Float64Array(2);
  /** the throttle it hovers at, learnt (0–1) and the height loop's integral */
  hover: number;
  private readonly noise = new Float64Array(3);
  private readonly rand: () => number;
  private readonly R = new Float64Array(9);
  private spare: number | null = null;

  constructor(laws: PhotoLaws, seed = 7) {
    this.laws = laws;
    this.hover = laws.hoverGuess;
    this.rand = rng(seed);
  }

  private normal(): number {
    if (this.spare !== null) {
      const s = this.spare;
      this.spare = null;
      return s;
    }
    const u = Math.max(this.rand(), 1e-12);
    const v = this.rand();
    const r = Math.sqrt(-2 * Math.log(u));
    this.spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  }

  /** Every automatism let go (⌫, DSIM-3): the place, height and heading held, the loops' memory. Its mode stays. */
  release(): void {
    this.hold = null;
    this.holdH = null;
    this.holdPsi = null;
    this.acc.fill(0);
    this.integ.fill(0);
  }

  /** The current mode's limits (ATTI: normal's — its tilt, its climb, its turn). */
  limits(): PhotoLimits {
    return this.laws.limits[this.mode === "atti" ? "normal" : this.mode];
  }

  /**
   * One update of `dt` seconds: the sticks (`sticks`: roll right, pitch forward, yaw right, throttle up — the throttle centred,
   * each [-1, 1]) read against the drone's state, the controller's radio `out` written (its roll and pitch Angle's sticks, its
   * yaw, its throttle; Angle on; `out.switches.arm` left as the caller set it).
   */
  update(dt: number, s: SimState, sense: PhotoSense, sticks: Radio, out: Radio): void {
    const L = this.laws;
    const lim = this.limits();
    // (its position as read: a GNSS's slow wander, a vision sensor's near the ground)
    const sigma = sense.agl !== null && sense.agl < L.visionAgl ? L.visionSigma : L.gnssSigma;
    const a = Math.exp(-dt / L.gnssTau);
    const b = sigma * Math.sqrt(1 - a * a);
    for (let k = 0; k < 3; k++) {
      // (the height: a barometer's and the vision's, a fifth of the horizontal's wander — ESTIMATED)
      const sk = k === 2 ? 0.2 : 1;
      this.noise[k] = a * this.noise[k]! + b * sk * this.normal();
      this.est[k] = s.p[k]! + this.noise[k]!;
    }
    quatToMatrix(s.q, this.R);
    const R = this.R;
    // (its heading's axes on the horizontal: forward, right)
    let fx = R[0]!;
    let fy = R[3]!;
    const fn = Math.hypot(fx, fy) || 1;
    fx /= fn;
    fy /= fn;
    const rx = fy;
    const ry = -fx;
    const vx = s.v[0]!;
    const vy = s.v[1]!;
    const vz = s.v[2]!;

    // --- vertical: the throttle stick asks a climb rate; centred, the height held ---
    const thr = stickCurve(sticks.throttle, L.thrDeadband, L.thrPow);
    let vzAsk = thr * (thr > 0 ? lim.climb : lim.descent);
    if (thr !== 0) this.holdH = null;
    else if (this.holdH === null && Math.abs(vz) < 0.3) this.holdH = this.est[2]!;
    if (thr === 0 && this.holdH !== null) vzAsk = Math.max(-1, Math.min(1, 0.8 * (this.holdH - this.est[2]!)));

    const cosT = Math.max(0.5, R[8]!);
    let u: number;
    if (sense.onGround && vzAsk <= 0.05) {
      // (on the ground, nothing asked up: its motors at idle, the height loop at rest)
      u = 0;
      this.holdH = null;
    } else {
      const e = vzAsk - vz;
      this.hover = Math.max(0.1, Math.min(0.9, this.hover + L.kzi * e * dt));
      u = Math.max(0, Math.min(1, (this.hover + L.kz * e) / cosT));
    }

    // --- horizontal ---
    let pitchDeg: number;
    let rollDeg: number;
    if (this.mode === "atti") {
      // (ATTI: the sticks ask a tilt; no place held, no speed loop — it drifts with the wind)
      this.hold = null;
      this.integ.fill(0);
      this.acc.fill(0);
      pitchDeg = stickCurve(sticks.pitch, L.deadband, 1) * lim.tiltDeg;
      rollDeg = stickCurve(sticks.roll, L.deadband, 1) * lim.tiltDeg;
    } else {
      const sf = stickCurve(sticks.pitch, L.deadband, L.speedPow) * lim.speed;
      const sr = stickCurve(sticks.roll, L.deadband, L.speedPow) * lim.lateral;
      let ax: number;
      let ay: number;
      if (sf === 0 && sr === 0) {
        // (let go: it brakes; once slow, the place where it stopped held)
        if (!this.hold && Math.hypot(vx, vy) < 0.5) this.hold = [this.est[0]!, this.est[1]!];
        if (this.hold) {
          ax = L.kp * (this.hold[0] - this.est[0]!);
          ay = L.kp * (this.hold[1] - this.est[1]!);
          const n = Math.hypot(ax, ay);
          if (n > L.holdMax) {
            ax *= L.holdMax / n;
            ay *= L.holdMax / n;
          }
        } else {
          ax = 0;
          ay = 0;
        }
      } else {
        this.hold = null;
        ax = fx * sf + rx * sr;
        ay = fy * sf + ry * sr;
      }
      // (the speed loop: P and I to an acceleration, bounded by the mode's tilt, its rate bounded)
      const aMax = G * Math.tan(lim.tiltDeg * DEG);
      const ex = ax - vx;
      const ey = ay - vy;
      // (the drag at the speed asked, fed forward: held at speed with no error left; the integral only for the wind)
      const va = Math.hypot(ax, ay);
      const ff = L.dragLin + L.dragQuad * va;
      let tx = L.kv * ex + ff * ax + L.ki * this.integ[0]!;
      let ty = L.kv * ey + ff * ay + L.ki * this.integ[1]!;
      const tn = Math.hypot(tx, ty);
      if (tn > aMax) {
        tx *= aMax / tn;
        ty *= aMax / tn;
      } else if (!sense.onGround && Math.hypot(ex, ey) < INTEG_BAND) {
        // (the integral grows only near the speed asked, unsaturated, off the ground)
        // (bounded on its length, as the acceleration and its rate below: nothing here depends on the heading)
        const ix = this.integ[0]! + ex * dt;
        const iy = this.integ[1]! + ey * dt;
        const inorm = Math.hypot(ix, iy);
        const ik = inorm > INTEG_MAX ? INTEG_MAX / inorm : 1;
        this.integ[0] = ix * ik;
        this.integ[1] = iy * ik;
      }
      stepToward(this.acc, tx, ty, L.jerk * dt);
      if (sense.onGround) this.acc.fill(0);
      const af = this.acc[0]! * fx + this.acc[1]! * fy;
      const ar = this.acc[0]! * rx + this.acc[1]! * ry;
      const th = Math.atan2(af, G);
      pitchDeg = th / DEG;
      rollDeg = Math.atan2(ar * Math.cos(th), G) / DEG;
    }

    // --- the controller's radio ---
    out.pitch = Math.max(-1, Math.min(1, pitchDeg / PHOTO_ANGLE_LIMIT));
    out.roll = Math.max(-1, Math.min(1, rollDeg / PHOTO_ANGLE_LIMIT));
    // --- the heading: the yaw stick asks a turn rate; centred, the heading held (its compass and gyro's: a body yaw rate held at
    // nought lets the heading go whenever the frame pitches while it is rolled — a travelling's turns) ---
    let yawDps = stickCurve(sticks.yaw, L.deadband, L.yawPow) * lim.yawDps;
    const psi = Math.atan2(fx, fy);
    if (yawDps !== 0 || sense.onGround) this.holdPsi = null;
    else {
      // (the turn let go stops first: held from where it stopped, not where the stick was let go — no swing back)
      if (this.holdPsi === null && Math.abs(s.w[2]!) < L.headingLatchDps * DEG) this.holdPsi = psi;
      if (this.holdPsi !== null) yawDps = Math.max(-lim.yawDps, Math.min(lim.yawDps, (L.kpsi * headingError(this.holdPsi, psi)) / DEG));
    }
    out.yaw = Math.max(-1, Math.min(1, yawDps / PHOTO_FC_YAW_DPS));
    out.throttle = 2 * u - 1;
    out.link = sticks.link;
    out.switches.angle = true;
    out.switches.horizon = false;
  }
}
