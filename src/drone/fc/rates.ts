// The flown drone's stick shaping, faithful to Betaflight to the bit (PLAN-DRONE-SIM-AAA §4.1, DS0, decision DS-S2).
//
// What it is: the five kinds of rates (Betaflight, RaceFlight, KISS, Actual, Quick) that turn a stick's deflection into the
// rotation rate the flight controller holds [°/s], the stick's deadband, and the throttle curve (mid, expo, hover: two
// quadratic Béziers sampled into a 12-point table, read by linear interpolation).
//
// How it is faithful: written from Betaflight's src/main/fc/rc.c (master e1187fde5, 8 Dec 2026) — read, not copied: no GPL code
// here (DS-S2). Every operation is rounded to an IEEE float32 (`f`) in the order C evaluates it, so the results equal those of
// the source compiled without contraction (-ffp-contract=off), bit for bit: tests/dronesim-rates.test.ts compares them with
// vectors printed by Betaflight's own functions (tests/fixtures/dronesim/betaflight-rates-vectors.json). A firmware built with
// -ffast-math (as the flight controllers are) may reorder them: measured, ≤ 0.09 °/s apart (3.6 ppm) on the same vectors.
//
// The settings' ranges are Betaflight's (cli/settings.c, rc_controls.h, controlrate_profile.c `ratesSettingLimits`): a value out
// of range is clamped as Betaflight's config validation does, never refused.

const f = Math.fround;

export type RatesType = "betaflight" | "raceflight" | "kiss" | "actual" | "quick";
export const RATES_TYPES: readonly RatesType[] = ["betaflight", "raceflight", "kiss", "actual", "quick"];

/** One axis's three numbers, as Betaflight stores them (uint8): what each means depends on the kind (see `describeAxis`). */
export interface RateAxis {
  /** rc_rate (Betaflight, KISS, Quick: ×0.01; RaceFlight: ×10 °/s; Actual: centre sensitivity ×10 °/s) */
  rcRate: number;
  /** expo [%] */
  expo: number;
  /** super rate / max rate (Betaflight, KISS: ×0.01; RaceFlight: acro+ %; Actual, Quick: max rate ×10 °/s) */
  rate: number;
}

/** A rate profile: the stick shaping of roll, pitch and yaw, and the throttle curve. */
export interface RatesProfile {
  type: RatesType;
  /** [roll, pitch, yaw] */
  axes: [RateAxis, RateAxis, RateAxis];
  /** Quick rates' expo applied to the command, not to its magnitude (quickrates_rc_expo) */
  quickRcExpo: boolean;
  /** the setpoint's limit per axis [°/s] (rate_limit, 200…1998) */
  rateLimit: [number, number, number];
  /** throttle curve: thr_mid, thr_expo, thr_hover [%] */
  thrMid: number;
  thrExpo: number;
  thrHover: number;
}

/** Betaflight's defaults (controlrate_profile.c): Actual, centre 70 °/s, max 670 °/s, no expo; throttle linear. */
export function defaultRatesProfile(): RatesProfile {
  const axis = (): RateAxis => ({ rcRate: 7, expo: 0, rate: 67 });
  return {
    type: "actual",
    axes: [axis(), axis(), axis()],
    quickRcExpo: false,
    rateLimit: [1998, 1998, 1998],
    thrMid: 50,
    thrExpo: 0,
    thrHover: 50,
  };
}

/** The setting limits per kind: [rc_rate max, rate max, expo max] (controlrate_profile.c `ratesSettingLimits`). */
export const RATES_LIMITS: Record<RatesType, readonly [number, number, number]> = {
  betaflight: [255, 100, 100],
  raceflight: [200, 255, 100],
  kiss: [255, 99, 100],
  actual: [200, 200, 100],
  quick: [255, 200, 100],
};
/** rc_rate's floor (CONTROL_RATE_CONFIG_RC_RATES_MIN) and the rate limit's range (CONTROL_RATE_CONFIG_RATE_LIMIT_MIN/MAX). */
export const RC_RATE_MIN = 1;
export const RATE_LIMIT_MIN = 200;
export const RATE_LIMIT_MAX = 1998;
/** Betaflight's absolute setpoint limit [°/s] (SETPOINT_RATE_LIMIT_MIN/MAX). */
export const SETPOINT_RATE_LIMIT = 1998;
/** The stick deadbands' maxima [µs] (RC_DEADBAND_MAX, RC_YAW_DEADBAND_MAX). */
export const DEADBAND_MAX = 32;
export const YAW_DEADBAND_MAX = 100;

const u8 = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));

/** A profile brought inside Betaflight's ranges (integers, per-kind limits), as its config validation does. Returns a copy. */
export function clampRatesProfile(p: RatesProfile): RatesProfile {
  const type: RatesType = RATES_TYPES.includes(p.type) ? p.type : "actual";
  const [rcMax, rateMax, expoMax] = RATES_LIMITS[type];
  const axis = (a: RateAxis): RateAxis => ({
    rcRate: u8(a.rcRate, RC_RATE_MIN, rcMax),
    expo: u8(a.expo, 0, expoMax),
    rate: u8(a.rate, 0, rateMax),
  });
  const lim = (v: number) => u8(v, RATE_LIMIT_MIN, RATE_LIMIT_MAX);
  return {
    type,
    axes: [axis(p.axes[0]), axis(p.axes[1]), axis(p.axes[2])],
    quickRcExpo: !!p.quickRcExpo,
    rateLimit: [lim(p.rateLimit[0]), lim(p.rateLimit[1]), lim(p.rateLimit[2])],
    thrMid: u8(p.thrMid, 0, 100),
    thrExpo: u8(p.thrExpo, 0, 100),
    thrHover: u8(p.thrHover, 0, 100),
  };
}

const clampf = (a: number, lo: number, hi: number) => (a < lo ? lo : a > hi ? hi : a);
const p3 = (x: number) => f(f(x * x) * x);
const p5 = (x: number) => f(f(f(f(x * x) * x) * x) * x);

const F_001 = f(0.01);
const F_RC_RATE_INCREMENTAL = f(14.54);
const F_LIM = SETPOINT_RATE_LIMIT;

function betaflightRate(a: RateAxis, cmd: number, abs: number): number {
  let c = cmd;
  if (a.expo) {
    const expof = f(a.expo / 100);
    c = f(f(f(c * p3(abs)) * expof) + f(c * f(1 - expof)));
  }
  let rcRate = f(a.rcRate / 100);
  if (rcRate > 2) rcRate = f(rcRate + f(F_RC_RATE_INCREMENTAL * f(rcRate - 2)));
  let angleRate = f(f(200 * rcRate) * c);
  if (a.rate) {
    const superfactor = f(1 / clampf(f(1 - f(abs * f(a.rate / 100))), F_001, 1));
    angleRate = f(angleRate * superfactor);
  }
  return angleRate;
}

function raceflightRate(a: RateAxis, cmd: number, abs: number): number {
  const c = f(f(1 + f(f(F_001 * a.expo) * f(f(cmd * cmd) - 1))) * cmd);
  let angleRate = f(f(10 * a.rcRate) * c);
  angleRate = f(angleRate * f(1 + f(f(abs * a.rate) * F_001)));
  return angleRate;
}

function kissRate(a: RateAxis, cmd: number, abs: number): number {
  const curve = f(a.expo / 100);
  const useRates = f(1 / clampf(f(1 - f(abs * f(a.rate / 100))), F_001, 1));
  const kissCmd = f(f(f(p3(cmd) * curve) + f(cmd * f(1 - curve))) * f(a.rcRate / 1000));
  return clampf(f(f(2000 * useRates) * kissCmd), -F_LIM, F_LIM);
}

function actualRate(a: RateAxis, cmd: number, abs: number): number {
  let expof = f(a.expo / 100);
  expof = f(abs * f(f(p5(cmd) * expof) + f(cmd * f(1 - expof))));
  const center = f(a.rcRate * 10);
  const stick = Math.max(0, f(f(a.rate * 10) - center));
  return f(f(cmd * center) + f(stick * expof));
}

function quickRate(a: RateAxis, cmd: number, abs: number, rcExpo: boolean): number {
  const rcRate = (a.rcRate * 2) & 0xffff;
  const maxDPS = Math.max(a.rate * 10, rcRate) & 0xffff;
  const expof = f(a.expo / 100);
  const ratio = f(maxDPS / rcRate);
  const superCfg = f(f(ratio - 1) / ratio);
  if (rcExpo) {
    const curve = f(f(p3(cmd) * expof) + f(cmd * f(1 - expof)));
    const sf = f(1 / clampf(f(1 - f(abs * superCfg)), F_001, 1));
    return clampf(f(f(curve * rcRate) * sf), -F_LIM, F_LIM);
  }
  const curve = f(f(p3(abs) * expof) + f(abs * f(1 - expof)));
  const sf = f(1 / clampf(f(1 - f(curve * superCfg)), F_001, 1));
  return clampf(f(f(cmd * rcRate) * sf), -F_LIM, F_LIM);
}

/**
 * The rotation rate [°/s] one axis asks for, before the rate limit — Betaflight's `applyRates(axis, rcCommandf, |rcCommandf|)`.
 * `cmd` is the stick after its deadband, in [-1, 1].
 */
export function applyRates(type: RatesType, a: RateAxis, cmd: number, quickRcExpo = false): number {
  const c = f(clampf(Number.isFinite(cmd) ? cmd : 0, -1, 1));
  const abs = Math.abs(c);
  switch (type) {
    case "betaflight":
      return betaflightRate(a, c, abs);
    case "raceflight":
      return raceflightRate(a, c, abs);
    case "kiss":
      return kissRate(a, c, abs);
    case "actual":
      return actualRate(a, c, abs);
    case "quick":
      return quickRate(a, c, abs, quickRcExpo);
  }
}

/** The setpoint of one axis [°/s]: the rates, then the axis's rate limit (rc.c `rawSetpoint`). */
export function setpointRate(p: RatesProfile, axis: 0 | 1 | 2, cmd: number): number {
  const lim = p.rateLimit[axis];
  return clampf(applyRates(p.type, p.axes[axis], cmd, p.quickRcExpo), -lim, lim);
}

/** The full-stick rate of one axis [°/s] (rc.c `maxRcRate`, what the configurator shows as « max vel »). */
export function maxRate(p: RatesProfile, axis: 0 | 1 | 2): number {
  return applyRates(p.type, p.axes[axis], 1, p.quickRcExpo);
}

/**
 * A centred stick [-1, 1] after the deadband [µs] (rc.c `updateRcCommands`): the stick inside ±deadband reads 0, the rest is
 * rescaled to reach ±1 at full deflection.
 */
export function stickToCommand(stick: number, deadbandUs: number): number {
  const rc = clampf(f(Number.isFinite(stick) ? stick : 0), -1, 1);
  const db = f(f(deadbandUs * 2) / 1000);
  const v = Math.abs(rc) < db ? 0 : rc >= 0 ? f(rc - db) : f(rc + db);
  return f(v / f(1 - db));
}

/** The throttle curve's sampled table (THROTTLE_LOOKUP_LENGTH = 12), rc.c `initRcProcessing`. */
export const THROTTLE_LOOKUP_LENGTH = 12;

function quadraticBezier(x: number, p0x: number, p1x: number, p2x: number, p0y: number, p1y: number, p2y: number): number {
  const a = f(f(p0x - f(2 * p1x)) + p2x);
  const b = f(f(2 * p1x) - f(2 * p0x));
  const c = f(p0x - x);
  let t = 0;
  const eps = f(1e-6);
  if (Math.abs(a) < eps) {
    if (Math.abs(b) > eps) t = f(-c / b);
  } else {
    const disc = f(f(b * b) - f(f(4 * a) * c));
    if (disc >= 0) {
      const sq = f(Math.sqrt(disc));
      const t1 = f(f(-b + sq) / f(2 * a));
      const t2 = f(f(-b - sq) / f(2 * a));
      t = t1 >= 0 && t1 <= 1 ? t1 : t2;
    }
  }
  t = clampf(t, 0, 1);
  const u = f(1 - t);
  return f(f(f(f(u * u) * p0y) + f(f(f(2 * u) * t) * p1y)) + f(f(t * t) * p2y));
}

/** The throttle curve's table from thr_mid, thr_expo and thr_hover [%] (rc.c `initRcProcessing`). */
export function throttleTable(thrMid8: number, thrExpo8: number, thrHover8: number): Float32Array {
  const mid = f(thrMid8 / 100);
  const expo = f(thrExpo8 / 100);
  const hover = f(thrHover8 / 100);
  const cp1x = f(mid * 0.5);
  const cp1y = f(f(hover * 0.5) * f(1 + expo));
  const cp2x = f(f(1 + mid) * 0.5);
  const cp2y = f(1 + f(f(f(hover - 1) * 0.5) * f(1 + expo)));
  const out = new Float32Array(THROTTLE_LOOKUP_LENGTH);
  for (let i = 0; i < THROTTLE_LOOKUP_LENGTH; i++) {
    const x = f(i / (THROTTLE_LOOKUP_LENGTH - 1));
    out[i] = x <= mid ? quadraticBezier(x, 0, cp1x, mid, 0, cp1y, hover) : quadraticBezier(x, mid, cp2x, 1, hover, cp2y, 1);
  }
  return out;
}

/** The throttle stick [0, 1] through the curve's table (rc.c `rcLookupThrottle`). */
export function lookupThrottle(table: Float32Array, throttle: number): number {
  const scaled = f(clampf(f(Number.isFinite(throttle) ? throttle : 0), 0, 1) * (THROTTLE_LOOKUP_LENGTH - 1));
  const i = Math.min(Math.trunc(scaled), THROTTLE_LOOKUP_LENGTH - 2);
  const y0 = table[i]!;
  return f(y0 + f(f(scaled - i) * f(table[i + 1]! - y0)));
}

/** What the three numbers of an axis mean for a kind, for the settings' labels (DS6). */
export function describeAxis(type: RatesType): { rcRate: string; rate: string; expo: string } {
  switch (type) {
    case "actual":
      return { rcRate: "Center sensitivity", rate: "Max rate", expo: "Expo" };
    case "quick":
      return { rcRate: "RC rate", rate: "Max rate", expo: "Expo" };
    case "raceflight":
      return { rcRate: "Rate", rate: "Acro+", expo: "Expo" };
    default:
      return { rcRate: "RC rate", rate: "Super rate", expo: "RC expo" };
  }
}
