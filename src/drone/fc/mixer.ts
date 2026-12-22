// The flown drone's mixer, faithful to Betaflight (PLAN-DRONE-SIM-AAA §4.1, DS1, DS-S2): flight/mixer.c mixTable and its
// endpoints (mixer_init.c, drivers/dshot.c), master e1187fde5, the quad-X path, written from the source in float32 (f32.ts).
//
//   the throttle: rcCommand[THROTTLE] (after the throttle curve, rates.ts), the throttle limit, anti-gravity and TPA fed back to
//   the PID (pid.ts), the D-term's dynamic low-pass on a quantised throttle (every 1 %, at most every 5 ms), the throttle
//   boost, dynamic idle (from the motors' measured speed: the sim knows it exactly), thrust linearization
//   the PID sums limited (pidsum_limit), scaled 1/1000, through the quad-X table (yaw reversed unless yaw_motors_reversed)
//   the mixer types: legacy (Betaflight's default), linear, dynamic, ez-landing; airmode keeps the full authority at zero
//   throttle, without it the authority fades to 50 % below half throttle
//   the outputs in DShot units between idle (motor_idle, 5.5 %) and the output limit; disarmed: motor stop
//   crash flip (« turtle »): the motors reversed, driven by the stick's direction, attenuated by the tilt change and the rate
//   FEATURE_3D (`set3d`, 21 Dec 2026): the throttle's middle is no thrust (idle), above it the motors forwards, below it reversed
//   (DShot 3D's two ranges, the mix negated, the I-terms held at zero 250 ms after a reversal) — the reversible ESCs of 3D
//   freestyle, flown by a pad's spring-centred stick (input/dronepad.ts « centre »)
//
// The ESC's duty a motor command asks for is (motor − 48) / 1999 (DShot throttle 48…2047), `dutyOf`. Its numbers are
// Betaflight's own: tests/dronesim-mixer.test.ts compares them with Betaflight's mixTable on scripted inputs.

import { clampf, f } from "./f32";
import { type Pt1, pt1, pt1Apply, pt1Gain } from "./filters";
import type { PidAxis, PidController } from "./pid";

export type MixerType = "legacy" | "linear" | "dynamic" | "ezlanding";
export type ThrottleLimitType = "off" | "scale" | "clip";

/** The mixer's and motors' settings, Betaflight's numbers (the CLI's). */
export interface MixerConfig {
  /** motor_idle [0.01 %] (550 = 5.5 %) */
  motorIdle: number;
  /** motor_output_limit [%] */
  motorOutputLimit: number;
  mixerType: MixerType;
  yawMotorsReversed: boolean;
  /** throttle_boost (×0.1) and its cutoff [Hz] */
  throttleBoost: number;
  throttleBoostCutoff: number;
  /** thrust_linear [%] */
  thrustLinearization: number;
  throttleLimitType: ThrottleLimitType;
  throttleLimitPercent: number;
  /** dyn_idle_min_rpm [×100 rpm] (0: off), its gains and its max increase */
  dynIdleMinRpm: number;
  dynIdlePGain: number;
  dynIdleIGain: number;
  dynIdleDGain: number;
  dynIdleMaxIncrease: number;
  crashflipMotorPercent: number;
  crashflipRate: number;
  ezLandingThreshold: number;
  ezLandingLimit: number;
  ezLandingSpeed: number;
  pidSumLimit: number;
  pidSumLimitYaw: number;
}

/** Betaflight's defaults (mixer_init.c, pg/motor.c, pid.c resetPidProfile, controlrate_profile.c). */
export function defaultMixerConfig(): MixerConfig {
  return {
    motorIdle: 550,
    motorOutputLimit: 100,
    mixerType: "legacy",
    yawMotorsReversed: false,
    throttleBoost: 5,
    throttleBoostCutoff: 15,
    thrustLinearization: 0,
    throttleLimitType: "off",
    throttleLimitPercent: 100,
    dynIdleMinRpm: 0,
    dynIdlePGain: 50,
    dynIdleIGain: 50,
    dynIdleDGain: 50,
    dynIdleMaxIncrease: 150,
    crashflipMotorPercent: 0,
    crashflipRate: 0,
    ezLandingThreshold: 25,
    ezLandingLimit: 15,
    ezLandingSpeed: 50,
    pidSumLimit: 500,
    pidSumLimitYaw: 400,
  };
}

/** The quad-X table (mixerQuadX): throttle, roll, pitch, yaw per motor — 1 rear right, 2 front right, 3 rear left, 4 front left. */
export const QUAD_X: readonly (readonly [number, number, number, number])[] = [
  [1, -1, 1, -1],
  [1, -1, -1, 1],
  [1, 1, 1, 1],
  [1, 1, -1, -1],
];

export const DSHOT_MIN_THROTTLE = 48;
export const DSHOT_MAX_THROTTLE = 2047;
export const DSHOT_RANGE = DSHOT_MAX_THROTTLE - DSHOT_MIN_THROTTLE;
export const DSHOT_CMD_MOTOR_STOP = 0;
/** DShot 3D: 48…1047 the motor reversed (its speed rising with the value), 1048…2047 forwards (dshot.h) */
export const DSHOT_3D_FORWARD_MIN_THROTTLE = 1048;
/** (3D) 3d_deadband_throttle [µs] (rc_controls.c's default: 50) — the throttle's middle ± this is no thrust — and the middle
 *  (mid_rc 1500 µs) as rcCommand[THROTTLE] [0, 1] */
export const DEADBAND3D_THROTTLE_US = 50;
export const RC_MID_THROTTLE = 0.5;
const PID_MIXER_SCALING = f(1000);
const CRASHFLIP_MOTOR_DEADBAND = f(0.02);
const CRASHFLIP_STICK_DEADBAND = f(0.15);
const DYN_LPF_THROTTLE_STEPS = 100;
const DYN_LPF_THROTTLE_UPDATE_DELAY_US = 5000;
const FLT_MIN = f(1.17549435e-38);
const FLT_MAX = f(3.40282347e38);

/** C's lrintf in the default rounding mode: to nearest, ties to even. */
export function lrintf(x: number): number {
  const r = Math.round(x);
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** The ESC duty [0, 1] a DShot motor command asks for (0 below the throttle range: stopped). */
export function dutyOf(motor: number): number {
  const v = Math.round(motor);
  return v < DSHOT_MIN_THROTTLE ? 0 : Math.min(1, (v - DSHOT_MIN_THROTTLE) / DSHOT_RANGE);
}

/** (3D) The duty [0, 1] of a DShot 3D command — either half its own range (dshotConvertToExternal's 3D scales) — and its sense:
 *  `dutyOf3d(v) < 0` is a reversed motor's duty, negated (0: stopped). */
export function dutyOf3d(motor: number): number {
  const v = Math.round(motor);
  if (v < DSHOT_MIN_THROTTLE) return 0;
  const half = DSHOT_3D_FORWARD_MIN_THROTTLE - 1 - DSHOT_MIN_THROTTLE;
  if (v < DSHOT_3D_FORWARD_MIN_THROTTLE) return -Math.min(1, (v - DSHOT_MIN_THROTTLE) / half);
  return Math.min(1, (v - DSHOT_3D_FORWARD_MIN_THROTTLE) / (DSHOT_MAX_THROTTLE - DSHOT_3D_FORWARD_MIN_THROTTLE));
}

/** One mixer loop's inputs. */
export interface MixerInput {
  /** the PID sums (pidData[].Sum) */
  pid: readonly PidAxis[];
  /** rcCommand[THROTTLE] after the throttle curve [0, 1] */
  rcThrottle: number;
  armed: boolean;
  airmode: boolean;
  launchControl: boolean;
  launchControlPitchOnly: boolean;
  crashFlip: boolean;
  /** stick deflections [-1, 1] (crash flip) and the max deflection (ez-landing) */
  rcDeflection: ArrayLike<number>;
  /** the filtered gyro [°/s] (crash flip's rate attenuation) */
  gyro: ArrayLike<number>;
  /** cos of the tilt from upright (+1 flat, −1 inverted: getCosTiltAngle) */
  cosTilt: number;
  /** the slowest motor's measured rotation [Hz] (dynamic idle) */
  minMotorHz: number;
  /** the throttle was raised since arming (wasThrottleRaised) */
  throttleRaised: boolean;
  /** the loop's time [µs] (the dynamic low-pass's holdoff) */
  timeUs: number;
  /** (DS13) the altitude hold's throttle [0, 1] while it flies it (getAutopilotThrottle; null: the pilot's) */
  autopilotThrottle?: number | null;
}

/** Betaflight's mixer for one quad; holds the motor outputs of the last loop. */
export class Mixer {
  readonly motor = new Float64Array(4);
  /** the mixer's throttle after boost (mixerGetThrottle) and the rc throttle (mixerGetRcThrottle) */
  mixerThrottle = 0;
  rcThrottle = 0;
  /** motorMixRange: > 1 means the motors saturate */
  motorMixRange = 0;
  crashflipSuccess = false;

  private readonly c: MixerConfig;
  private readonly dT: number;
  private readonly pidFrequency: number;
  private motorOutputLow = 0;
  private motorOutputHigh = 0;
  /** (3D) the DShot endpoints of the deadband's two sides (dshotInitEndpoints with FEATURE_3D) */
  private deadbandMotor3dHigh = 0;
  private deadbandMotor3dLow = 0;
  /** FEATURE_3D (`set3d`): the throttle's middle is no thrust, its lower half the motors reversed */
  feature3d = false;
  /** (3D) the motors' direction the last loop asked: −1 reversed (DShot 3D's 48…1047), +1 forwards (motorOutputMixSign) */
  mixSign = 1;
  private rcThrottlePrevious = 0;
  private reversalTimeUs = 0;
  private itermHoldActive = false;
  private readonly launchMixer: (readonly [number, number, number, number])[];
  private readonly throttleBoost: number;
  private readonly throttleLpf: Pt1;
  private readonly thrustLin: number;
  private readonly dynIdleMinRps: number;
  private readonly dynIdleP: number;
  private readonly dynIdleI: number;
  private readonly dynIdleD: number;
  private readonly dynIdleMax: number;
  private readonly dynIdleStart: number;
  private readonly minRpsDelayK: number;
  private dynIdleIntegral = 0;
  private prevMinRps = 0;
  private motorRangeMin = 0;
  private motorRangeMax = 0;
  private motorOutputMin = 0;
  private motorOutputRange = 0;
  private throttle = 0;
  private dynLpfHoldoff = false;
  private dynLpfLastUs = 0;
  private dynLpfPrevQ = -1;
  private tiltAtStartSet = false;
  private tiltAtStart = 1;
  private readonly mix = new Float64Array(4);

  constructor(config: MixerConfig, looptimeUs: number) {
    this.c = config;
    this.dT = f(looptimeUs * f(1e-6));
    this.pidFrequency = f(1 / this.dT);
    this.launchMixer = QUAD_X.map((m) => (m[2] < 0 ? ([0, m[1], 0, m[3]] as const) : m));
    this.throttleBoost = f(config.throttleBoost * f(0.1));
    this.throttleLpf = pt1(pt1Gain(config.throttleBoostCutoff, this.dT));
    this.thrustLin = f(config.thrustLinearization / 100);
    // mixerInitProfile (dynamic idle needs the motors' telemetry: the sim has it)
    this.dynIdleMinRps = f(f(config.dynIdleMinRpm * f(100)) / f(60));
    this.dynIdleP = f(config.dynIdlePGain * f(0.00015));
    this.dynIdleI = f(f(config.dynIdleIGain * f(0.01)) * this.dT);
    this.dynIdleD = f(f(config.dynIdleDGain * f(0.0000003)) * this.pidFrequency);
    this.dynIdleMax = f(config.dynIdleMaxIncrease * f(0.001));
    this.dynIdleStart = f(config.motorIdle * f(0.0001));
    this.minRpsDelayK = f(f(800 * this.dT) / f(20));
    this.set3d(false);
  }

  /**
   * FEATURE_3D on or off (Betaflight takes a feature at its reboot: the game's flight controller while disarmed —
   * controller.ts setFeature3d): dshotInitEndpoints's two sets of endpoints, mixer_init.c's dynamic idle (not in 3D).
   */
  set3d(on: boolean): void {
    const config = this.c;
    this.feature3d = on;
    const limit = config.motorOutputLimit < 100 ? f(config.motorOutputLimit / 100) : 1;
    const limitOffset = f(DSHOT_RANGE * f(1 - limit));
    const idle = f(f(config.motorIdle * f(0.01)) * f(0.01));
    if (on) {
      this.motorOutputLow = f(DSHOT_MIN_THROTTLE + f(idle * f(DSHOT_3D_FORWARD_MIN_THROTTLE - 1 - DSHOT_MIN_THROTTLE)));
      this.motorOutputHigh = f(DSHOT_MAX_THROTTLE - f(limitOffset / 2));
      this.deadbandMotor3dHigh = f(DSHOT_3D_FORWARD_MIN_THROTTLE + f(idle * f(DSHOT_MAX_THROTTLE - DSHOT_3D_FORWARD_MIN_THROTTLE)));
      this.deadbandMotor3dLow = f(DSHOT_3D_FORWARD_MIN_THROTTLE - 1 - f(limitOffset / 2));
    } else {
      this.motorOutputLow = f(DSHOT_MIN_THROTTLE + f(idle * DSHOT_RANGE));
      this.motorOutputHigh = f(DSHOT_MAX_THROTTLE - limitOffset);
      if (this.dynIdleMinRps) this.motorOutputLow = DSHOT_MIN_THROTTLE;
    }
    this.mixSign = 1;
    this.rcThrottlePrevious = RC_MID_THROTTLE;
    this.itermHoldActive = false;
  }

  /**
   * calculateThrottleAndCurrentMotorEndpoints's FEATURE_3D part (switched_mode3d off, no BOX3D): the throttle's middle ± its
   * deadband (3d_deadband_throttle, 50 µs) holds the motors at idle in the direction they last had; above, forwards; below, the
   * motors reversed (DShot 3D's lower range), the throttle measured down from the deadband. A reversal keeps the I-terms at zero
   * for 250 ms. (Not Betaflight's, the game's: ALT HOLD flying — `autopilot` — keeps the motors forwards, its hover throttle under
   * the deadband; Betaflight leaves 3D and the altitude hold together undefined.)
   */
  private endpoints3d(rc: number, armed: boolean, crashFlip: boolean, autopilot: boolean, timeUs: number, pid: PidController | null) {
    if (!armed) this.rcThrottlePrevious = RC_MID_THROTTLE;
    const db = f(DEADBAND3D_THROTTLE_US / 1000);
    const low = f(RC_MID_THROTTLE - db);
    const high = f(RC_MID_THROTTLE + db);
    const rangeLow = low;
    const rangeHigh = f(1 - high);
    let range: number;
    let sign: number;
    let throttle: number;
    if (autopilot && !crashFlip) {
      sign = this.range3d(false);
      this.rcThrottlePrevious = high;
      throttle = 0;
      range = rangeHigh;
    } else if (rc <= low || crashFlip) {
      sign = this.range3d(true);
      this.rcThrottlePrevious = rc;
      throttle = f(low - rc);
      range = rangeLow;
    } else if (rc >= high) {
      sign = this.range3d(false);
      this.rcThrottlePrevious = rc;
      throttle = f(rc - high);
      range = rangeHigh;
    } else if (this.rcThrottlePrevious <= low) {
      sign = this.range3d(true);
      throttle = 0;
      range = rangeLow;
    } else {
      sign = this.range3d(false);
      throttle = 0;
      range = rangeHigh;
    }
    if (sign !== this.mixSign) {
      this.mixSign = sign;
      this.reversalTimeUs = timeUs;
      this.itermHoldActive = true;
    }
    if (this.itermHoldActive) {
      if (timeUs - this.reversalTimeUs < 250000) pid?.resetIterm();
      else this.itermHoldActive = false;
    }
    return clampf(f(throttle / range), 0, 1);
  }

  /** (3D) the motors' range: reversed (INVERTED — DShot's 3D, its lower range rising with the reverse speed) or forwards
   *  (NORMAL); returns motorOutputMixSign */
  private range3d(reversed: boolean): number {
    if (reversed) {
      this.motorRangeMin = this.motorOutputLow;
      this.motorRangeMax = this.deadbandMotor3dLow;
      this.motorOutputMin = this.motorOutputLow;
      this.motorOutputRange = f(this.deadbandMotor3dLow - this.motorOutputLow);
      return -1;
    }
    this.motorRangeMin = this.deadbandMotor3dHigh;
    this.motorRangeMax = this.motorOutputHigh;
    this.motorOutputMin = this.deadbandMotor3dHigh;
    this.motorOutputRange = f(this.motorOutputHigh - this.deadbandMotor3dHigh);
    return 1;
  }

  private applyThrustLinearization(out: number): number {
    const e = this.thrustLin;
    const inv = f(1 - out);
    return f(out * f(1 + f(f(e * inv) * f(1 + f(e * f(inv - out))))));
  }

  /** One loop (mixTable): writes `motor` [DShot units]. `pid` receives anti-gravity, TPA and the D-term's dynamic low-pass. */
  step(inp: MixerInput, pid: PidController | null): Float64Array {
    const airmode = inp.airmode || inp.launchControl;
    // calculateThrottleAndCurrentMotorEndpoints
    if (this.feature3d) {
      this.throttle = this.rcThrottle = this.endpoints3d(
        f(inp.rcThrottle),
        inp.armed,
        inp.crashFlip,
        inp.autopilotThrottle != null,
        inp.timeUs,
        pid,
      );
      return this.mixTable(inp, pid, airmode);
    }
    let throttle = f(inp.rcThrottle);
    let rangeMinIncrease = 0;
    if (this.dynIdleMinRps > 0) {
      const maxIncrease = inp.throttleRaised ? this.dynIdleMax : this.dynIdleStart;
      let minRps = f(inp.minMotorHz);
      let err = f(this.dynIdleMinRps - minRps);
      minRps = f(this.prevMinRps + f(this.minRpsDelayK * f(minRps - this.prevMinRps)));
      const dTerm = f(f(this.prevMinRps - minRps) * this.dynIdleD);
      this.prevMinRps = minRps;
      const pTerm = f(err * this.dynIdleP);
      err = Math.max(f(-0.1), err);
      this.dynIdleIntegral = clampf(f(this.dynIdleIntegral + f(err * this.dynIdleI)), 0, maxIncrease);
      rangeMinIncrease = clampf(f(f(pTerm + this.dynIdleIntegral) + dTerm), 0, maxIncrease);
    }
    this.motorRangeMax = this.motorOutputHigh;
    this.motorRangeMin = f(this.motorOutputLow + f(rangeMinIncrease * f(this.motorOutputHigh - this.motorOutputLow)));
    this.motorOutputMin = this.motorRangeMin;
    this.motorOutputRange = f(this.motorRangeMax - this.motorRangeMin);
    throttle = clampf(f(throttle / 1), 0, 1);
    this.rcThrottle = throttle;
    this.throttle = throttle;
    this.mixSign = 1;
    return this.mixTable(inp, pid, airmode);
  }

  /** mixTable past its endpoints: the crash flip, the PID's mix, the throttle's adjustments, applyMixToMotors. */
  private mixTable(inp: MixerInput, pid: PidController | null, airmode: boolean): Float64Array {
    const c = this.c;
    if (this.crashFlip(inp)) return this.motor;

    const table = inp.launchControl && inp.launchControlPitchOnly ? this.launchMixer : QUAD_X;
    const lim = c.pidSumLimit;
    const r = f(clampf(f(inp.pid[0]!.Sum), -lim, lim) / PID_MIXER_SCALING);
    const p = f(clampf(f(inp.pid[1]!.Sum), -lim, lim) / PID_MIXER_SCALING);
    const yl = c.pidSumLimitYaw;
    let y = f(clampf(f(inp.pid[2]!.Sum), -yl, yl) / PID_MIXER_SCALING);
    if (!c.yawMotorsReversed) y = -y;
    if (c.throttleLimitType !== "off" && c.throttleLimitPercent < 100) {
      const k = f(c.throttleLimitPercent / 100);
      this.throttle = c.throttleLimitType === "scale" ? f(this.throttle * k) : Math.min(this.throttle, k);
    }
    if (pid) pid.updateThrottle(this.throttle);
    this.updateDynLpf(inp.timeUs, this.throttle, pid);
    if (this.throttleBoost > 0) {
      const hpf = f(this.throttle - pt1Apply(this.throttleLpf, this.throttle));
      this.throttle = clampf(f(this.throttle + f(this.throttleBoost * hpf)), 0, 1);
    }
    this.mixerThrottle = this.throttle;
    if (this.dynIdleMinRps > 0) this.throttle = Math.max(this.throttle, f(0.01));
    if (this.thrustLin !== 0) {
      const e = this.thrustLin;
      this.throttle = f(this.throttle * f(1 - f(e * f(1 - this.throttle))));
    }
    let mixMax = 0;
    let mixMin = 0;
    for (let i = 0; i < 4; i++) {
      const m = table[i]!;
      const v = f(f(f(r * m[1]) + f(p * m[2])) + f(y * m[3]));
      if (v > mixMax) mixMax = v;
      else if (v < mixMin) mixMin = v;
      this.mix[i] = v;
    }
    if (inp.launchControl) this.throttle = 0;
    // (DS13: ALT_HOLD_MODE with a valid autopilot throttle replaces it — after the pilot's curve, limit, boost and linearisation,
    // as mixer.c does)
    if (inp.autopilotThrottle != null) this.throttle = inp.autopilotThrottle;
    this.motorMixRange = f(mixMax - mixMin);
    switch (c.mixerType) {
      case "linear":
      case "dynamic":
        this.adjustLinear(airmode);
        break;
      case "ezlanding":
        this.adjustEzLand(mixMin, mixMax, inp);
        break;
      default:
        this.adjustLegacy(mixMin, mixMax, airmode);
    }
    // applyMixToMotors (motor stop off by default)
    for (let i = 0; i < 4; i++) {
      // (motorOutputMixSign: 3D's motors reversed take the mix negated — each one's thrust and torque the other way)
      let out = f(f(this.mixSign * this.mix[i]!) + f(this.throttle * table[i]![0]));
      if (this.thrustLin !== 0) out = this.applyThrustLinearization(out);
      out = f(this.motorOutputMin + f(this.motorOutputRange * out));
      this.motor[i] = clampf(out, this.motorRangeMin, this.motorRangeMax);
    }
    if (!inp.armed) this.motor.fill(DSHOT_CMD_MOTOR_STOP);
    return this.motor;
  }

  private airmodeTransition(airmode: boolean): number {
    // scaleAirmodeTransition: 0…0.5 → 0.5…1
    return !airmode && this.throttle < 0.5 ? f(f(this.throttle * 1) + f(0.5)) : 1;
  }

  private adjustLegacy(mixMin: number, mixMax: number, airmode: boolean): void {
    const t = this.airmodeTransition(airmode);
    const k = this.motorMixRange > 1 ? f(t / this.motorMixRange) : t;
    for (let i = 0; i < 4; i++) this.mix[i] = f(this.mix[i]! * k);
    const nMin = f(mixMin * k);
    const nMax = f(mixMax * k);
    this.throttle = clampf(this.throttle, -nMin, f(1 - nMax));
  }

  private adjustLinear(airmode: boolean): void {
    const t = this.airmodeTransition(airmode);
    let deltaScale = f(0.5);
    if (!airmode && this.throttle < 0.5) deltaScale = f(deltaScale * t);
    const k = this.motorMixRange > 1 ? f(t / this.motorMixRange) : t;
    const delta = f(deltaScale * this.motorMixRange);
    let minM = FLT_MAX;
    let maxM = FLT_MIN;
    const linear = this.c.mixerType === "linear";
    for (let i = 0; i < 4; i++) {
      const m = this.mix[i]!;
      const from = linear ? f(m + delta) : f(m + Math.abs(m));
      const to = linear ? f(m - delta) : f(m - Math.abs(m));
      // scaleRangef(throttle, 0, 1, from, to)
      let v = f(f(f(f(to - from) * f(this.throttle - 0)) / f(1 - 0)) + from);
      v = f(v * k);
      this.mix[i] = v;
      maxM = Math.max(v, maxM);
      minM = Math.min(v, minM);
    }
    this.throttle = clampf(this.throttle, -minM, f(1 - maxM));
  }

  private adjustEzLand(mixMin: number, mixMax: number, inp: MixerInput): void {
    const c = this.c;
    const base = this.motorMixRange > 1 ? f(1 / this.motorMixRange) : 1;
    const nMax = f(mixMax * base);
    const nMin = f(mixMin * base);
    const threshold = f(f(2 * c.ezLandingThreshold) / 100);
    const limit = f(c.ezLandingLimit / 100);
    const speedLim = f(f(2 * c.ezLandingSpeed) / 10);
    let maxDefl = 0;
    for (let a = 0; a < 3; a++) maxDefl = Math.max(maxDefl, Math.abs(f(inp.rcDeflection[a]!)));
    const deflLimit = threshold > 0 ? Math.min(1, f(maxDefl / threshold)) : 0;
    const speedLimit = speedLim > 0 ? Math.min(1, f(0 / speedLim)) : 0;
    const ezLimit = Math.max(limit, Math.max(deflLimit, speedLimit));
    let upper = Math.max(ezLimit, this.throttle);
    upper = Math.min(upper, f(1 - nMax));
    const absMin = f(Math.abs(nMin) + f(1.0e-6));
    const lower = Math.min(upper, absMin);
    const ezFactor = f(upper / absMin);
    const k = f(base * Math.min(1, ezFactor));
    for (let i = 0; i < 4; i++) this.mix[i] = f(this.mix[i]! * k);
    this.motorMixRange = f(this.motorMixRange * base);
    this.motorMixRange = Math.max(this.motorMixRange, f(1 / ezFactor));
    this.throttle = clampf(this.throttle, lower, upper);
  }

  /** updateDynLpfCutoffs: the dynamic low-passes retuned on a 1 % throttle step, at most every 5 ms. */
  private updateDynLpf(timeUs: number, throttle: number, pid: PidController | null): void {
    if (this.dynLpfHoldoff && timeUs - this.dynLpfLastUs >= DYN_LPF_THROTTLE_UPDATE_DELAY_US) this.dynLpfHoldoff = false;
    if (this.dynLpfHoldoff) return;
    const q = lrintf(f(throttle * DYN_LPF_THROTTLE_STEPS));
    if (q !== this.dynLpfPrevQ) {
      const t = f(q / DYN_LPF_THROTTLE_STEPS);
      this.onDynLpf?.(t);
      pid?.dynLpfDTermUpdate(t);
      this.dynLpfPrevQ = q;
      this.dynLpfLastUs = timeUs;
      this.dynLpfHoldoff = true;
    }
  }

  /** The gyro's dynamic low-pass (gyro.ts) listens here: dynLpfGyroUpdate. */
  onDynLpf: ((throttle: number) => void) | null = null;

  /** applyCrashFlipModeToMotors; true when it drove the motors. */
  private crashFlip(inp: MixerInput): boolean {
    if (!inp.crashFlip) {
      this.tiltAtStartSet = false;
      return false;
    }
    const c = this.c;
    const d = inp.rcDeflection;
    const pitchAbs = Math.abs(f(d[1]!));
    const rollAbs = Math.abs(f(d[0]!));
    const yawAbs = Math.abs(f(d[2]!));
    let signPitch = f(d[1]!) < 0 ? 1 : -1;
    let signRoll = f(d[0]!) < 0 ? 1 : -1;
    let signYaw = (f(d[2]!) < 0 ? 1 : -1) * (c.yawMotorsReversed ? 1 : -1);
    let len = f(Math.sqrt(f(f(pitchAbs * pitchAbs) + f(rollAbs * rollAbs))));
    if (yawAbs > Math.max(pitchAbs, rollAbs)) {
      len = yawAbs;
      signRoll = 0;
      signPitch = 0;
    } else signYaw = 0;
    const cosPhi = len > 0 ? f(f(pitchAbs + rollAbs) / f(f(Math.SQRT2) * len)) : 0;
    const cosThreshold = f(f(Math.sqrt(3)) / 2);
    if (cosPhi < cosThreshold) {
      if (rollAbs > pitchAbs) signPitch = 0;
      else signRoll = 0;
    }
    let power = len > CRASHFLIP_STICK_DEADBAND ? len : 0;
    const rateLimit = f(c.crashflipRate * 10);
    const half = f(0.5);
    if (rateLimit > 0) {
      const tilt = f(inp.cosTilt);
      if (!this.tiltAtStartSet) {
        this.tiltAtStart = tilt;
        this.tiltAtStartSet = true;
        this.crashflipSuccess = false;
      }
      const needed = Math.max(f(1 - Math.abs(f(tilt - this.tiltAtStart))), 0);
      const attAtt = needed > half ? 1 : f(needed / half);
      this.crashflipSuccess = needed === 0;
      const rate = Math.max(Math.abs(f(inp.gyro[0]!)), Math.abs(f(inp.gyro[1]!)));
      const change = Math.min(f(rate / rateLimit), 1);
      const rateAtt = change < half ? 1 : f(f(1 - change) / half);
      power = f(power * f(attAtt * rateAtt));
    }
    for (let i = 0; i < 4; i++) {
      const m = QUAD_X[i]!;
      let n = f(f(f(signPitch * m[2]) + f(signRoll * m[1])) + f(signYaw * m[3]));
      if (n < 0) n = c.crashflipMotorPercent > 0 ? f(f(-n * c.crashflipMotorPercent) / 100) : 0;
      n = Math.min(1, f(power * n));
      const out = f(this.motorOutputMin + f(n * this.motorOutputRange));
      this.motor[i] = n < CRASHFLIP_MOTOR_DEADBAND ? DSHOT_CMD_MOTOR_STOP : out;
    }
    return true;
  }
}
