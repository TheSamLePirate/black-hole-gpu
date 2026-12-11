// The flown drone's PID controller, faithful to Betaflight (PLAN-DRONE-SIM-AAA §4.1, DS1, decision DS-S2): flight/pid.c and
// flight/pid_init.c of master e1187fde5, the multirotor path, written from the source in float32 (f32.ts) — no GPL code here.
//
//   P on the rate error (×TPA when tpa_mode is PD; yaw's P through its low-pass), anti-gravity's P boost (roll, pitch)
//   I with its windup limit (a fraction of the PID sum's limit), I-term relax (setpoint or gyro, RP/RPY, _INC), anti-gravity's
//   I accelerator, I-term rotation (off by default)
//   D on the measurement (−dgyro/dt, through the D-term notch and its two low-passes, the first dynamic with the throttle),
//   D-max's boost, ×TPA
//   F = Kf · the feedforward the stick processing computes (rc.c; here an input)
//   the self-levelling modes: Angle (the sticks command an attitude), Horizon (levels at the centre, lets the drone flip at full
//   stick, its strength smoothed), Acro Trainer (acro bounded in angle), and launch control (the race start, pitch only)
//
// Left out, as on a quad with Betaflight's defaults they are off or belong elsewhere: the wing's S-term, SPA and TPA by speed,
// GPS rescue and the position/altitude holds (DS-S3: the camera drone has its own controller, DS7), crash recovery (off by
// default), the chirp, ez-landing (off by default). Yaw spin recovery belongs to the gyro (gyro.ts).
//
// One instance per drone; `step` runs one PID loop at the loop's period dT (its rate: a lever, §4.2). Its numbers are
// Betaflight's own: tests/dronesim-pid.test.ts compares them with Betaflight's pidController on scripted inputs.

import { clampf, cosApprox, f, RAD_F, sinApprox } from "./f32";
import {
  type Pt1,
  type Pt2,
  type Pt3,
  pt1,
  pt1Apply,
  pt1Gain,
  pt2,
  pt2Apply,
  pt2Gain,
  pt3,
  pt3Apply,
  pt3Gain,
  notchQ,
  type SvfLowpass,
  type SvfNotch,
  svfLowpass,
  svfLowpassApply,
  svfLowpassUpdate,
  svfNotch,
  svfNotchApply,
} from "./filters";

export type LowpassType = "pt1" | "svf" | "pt2" | "pt3";
export type ItermRelax = "off" | "rp" | "rpy" | "rp_inc" | "rpy_inc";
export type ItermRelaxType = "gyro" | "setpoint";
export type TpaMode = "pd" | "d";
export type LaunchControlMode = "normal" | "pitchonly" | "full";

/** Betaflight's PID profile, its numbers as it stores them (the CLI's). */
export interface PidProfile {
  /** [P, I, D, F] per axis: roll, pitch, yaw */
  pid: [[number, number, number, number], [number, number, number, number], [number, number, number, number]];
  /** the level's [P (angle strength), I (horizon strength), D (horizon transition), F (angle feedforward)] */
  level: [number, number, number, number];
  dMax: [number, number, number];
  dMaxGain: number;
  dMaxAdvance: number;
  pidSumLimit: number;
  pidSumLimitYaw: number;
  itermWindup: number;
  yawLowpassHz: number;
  dtermNotchHz: number;
  dtermNotchCutoff: number;
  dtermLpf1Type: LowpassType;
  dtermLpf1StaticHz: number;
  dtermLpf1DynMinHz: number;
  dtermLpf1DynMaxHz: number;
  dtermLpf1DynExpo: number;
  dtermLpf2Type: LowpassType;
  dtermLpf2StaticHz: number;
  antiGravityGain: number;
  antiGravityCutoffHz: number;
  antiGravityPGain: number;
  itermRelax: ItermRelax;
  itermRelaxType: ItermRelaxType;
  itermRelaxCutoff: number;
  itermRotation: boolean;
  angleLimit: number;
  angleEarthRef: number;
  angleFeedforwardSmoothingMs: number;
  horizonLimitDegrees: number;
  horizonIgnoreSticks: boolean;
  horizonDelayMs: number;
  levelRaceMode: boolean;
  acroTrainerAngleLimit: number;
  acroTrainerLookaheadMs: number;
  acroTrainerGain: number;
  tpaMode: TpaMode;
  tpaRate: number;
  tpaBreakpoint: number;
  tpaLowRate: number;
  tpaLowBreakpoint: number;
  tpaLowAlways: boolean;
  rateAccelLimit: number;
  yawRateAccelLimit: number;
  launchControlMode: LaunchControlMode;
  launchControlThrottlePercent: number;
  launchControlAngleLimit: number;
  launchControlGain: number;
}

/** Betaflight's defaults (pid.c resetPidProfile, pid.h): the drone flies its firmware's out-of-the-box tune. */
export function defaultPidProfile(): PidProfile {
  return {
    pid: [
      [45, 80, 30, 120],
      [47, 84, 34, 125],
      [45, 80, 0, 120],
    ],
    level: [50, 75, 75, 50],
    dMax: [40, 46, 0],
    dMaxGain: 0,
    dMaxAdvance: 35,
    pidSumLimit: 500,
    pidSumLimitYaw: 400,
    itermWindup: 80,
    yawLowpassHz: 100,
    dtermNotchHz: 0,
    dtermNotchCutoff: 0,
    dtermLpf1Type: "pt1",
    dtermLpf1StaticHz: 75,
    dtermLpf1DynMinHz: 75,
    dtermLpf1DynMaxHz: 150,
    dtermLpf1DynExpo: 5,
    dtermLpf2Type: "pt1",
    dtermLpf2StaticHz: 150,
    antiGravityGain: 80,
    antiGravityCutoffHz: 5,
    antiGravityPGain: 100,
    itermRelax: "rp",
    itermRelaxType: "setpoint",
    itermRelaxCutoff: 15,
    itermRotation: false,
    angleLimit: 60,
    angleEarthRef: 100,
    angleFeedforwardSmoothingMs: 80,
    horizonLimitDegrees: 135,
    horizonIgnoreSticks: false,
    horizonDelayMs: 500,
    levelRaceMode: false,
    acroTrainerAngleLimit: 20,
    acroTrainerLookaheadMs: 50,
    acroTrainerGain: 75,
    tpaMode: "d",
    tpaRate: 65,
    tpaBreakpoint: 1350,
    tpaLowRate: 20,
    tpaLowBreakpoint: 1050,
    tpaLowAlways: false,
    rateAccelLimit: 0,
    yawRateAccelLimit: 0,
    launchControlMode: "pitchonly",
    launchControlThrottlePercent: 20,
    launchControlAngleLimit: 0,
    launchControlGain: 40,
  };
}

const PTERM_SCALE = f(0.032029);
const ITERM_SCALE = f(0.244381);
const DTERM_SCALE = f(0.000529);
const FEEDFORWARD_SCALE = f(0.013754);
const ANTIGRAVITY_KI = f(0.34);
const ANTIGRAVITY_KP = f(0.0034);
const ITERM_RELAX_SETPOINT_THRESHOLD = f(40);
const D_MAX_RANGE_HZ = 85;
const D_MAX_LOWPASS_HZ = 35;
const D_MAX_GYRO_GAIN_FACTOR = f(0.00008);
const D_MAX_SETPOINT_GAIN_FACTOR = f(0.00008);
const ATTITUDE_CUTOFF_HZ = 50;
const ACRO_TRAINER_LOOKAHEAD_RATE_LIMIT = f(500);
const ACRO_TRAINER_SETPOINT_LIMIT = f(1000);
const LAUNCH_CONTROL_MAX_RATE = f(100);
const LAUNCH_CONTROL_MIN_RATE = f(5);
const LAUNCH_CONTROL_ANGLE_WINDOW = f(10);
const LAUNCH_CONTROL_YAW_ITERM_LIMIT = 50;
const PI_F = f(Math.PI);

/** The flight modes the PID reads (Betaflight's FLIGHT_MODE flags and the acro trainer / launch control states). */
export interface PidModes {
  angle: boolean;
  horizon: boolean;
  acroTrainer: boolean;
  launchControl: boolean;
}

/** One PID loop's inputs. */
export interface PidInput {
  /** the rate setpoints [°/s] (rc.c getSetpointRate) */
  setpoint: ArrayLike<number>;
  /** the feedforward deltas (rc.c getFeedforward) */
  feedforward: ArrayLike<number>;
  /** the sticks' deflections after their deadband [-1, 1] (getRcDeflection) */
  rcDeflection: ArrayLike<number>;
  /** each axis's full-stick rate [°/s] (getMaxRcRate) */
  maxRcRate: ArrayLike<number>;
  /** the filtered gyro [°/s] (gyro.gyroADCf) */
  gyro: ArrayLike<number>;
  /** the attitude, roll and pitch [decidegrees, integers] (attitude.raw) */
  attitude: ArrayLike<number>;
  modes: PidModes;
}

/** One axis's terms after a loop (pidData). */
export interface PidAxis {
  P: number;
  I: number;
  D: number;
  F: number;
  Sum: number;
}

const ITERM_RELAX: Record<ItermRelax, number> = { off: 0, rp: 1, rpy: 2, rp_inc: 3, rpy_inc: 4 };

type DtermLpf =
  | { kind: "none" }
  | { kind: "pt1"; s: Pt1[] }
  | { kind: "pt2"; s: Pt2[] }
  | { kind: "pt3"; s: Pt3[] }
  | { kind: "svf"; s: SvfLowpass[] };

function makeLpf(type: LowpassType, hz: number, dT: number, nyquist: number): DtermLpf {
  if (!(hz > 0)) return { kind: "none" };
  switch (type) {
    case "pt1":
      return { kind: "pt1", s: [0, 1, 2].map(() => pt1(pt1Gain(hz, dT))) };
    case "pt2":
      return { kind: "pt2", s: [0, 1, 2].map(() => pt2(pt2Gain(hz, dT))) };
    case "pt3":
      return { kind: "pt3", s: [0, 1, 2].map(() => pt3(pt3Gain(hz, dT))) };
    case "svf":
      return hz < nyquist ? { kind: "svf", s: [0, 1, 2].map(() => svfLowpass(hz, dT)) } : { kind: "none" };
  }
}
function applyLpf(l: DtermLpf, axis: number, x: number): number {
  switch (l.kind) {
    case "none":
      return x;
    case "pt1":
      return pt1Apply(l.s[axis]!, x);
    case "pt2":
      return pt2Apply(l.s[axis]!, x);
    case "pt3":
      return pt3Apply(l.s[axis]!, x);
    case "svf":
      return svfLowpassApply(l.s[axis]!, x);
  }
}

/** Betaflight's PID controller for one drone. */
export class PidController {
  readonly dT: number;
  readonly pidFrequency: number;
  readonly data: [PidAxis, PidAxis, PidAxis] = [0, 1, 2].map(() => ({ P: 0, I: 0, D: 0, F: 0, Sum: 0 })) as [PidAxis, PidAxis, PidAxis];
  /** the stabilisation's state: off at low throttle without airmode (core.c), the PIDs then zero */
  stabilisationEnabled = true;
  /** zero-throttle I reset (core.c pidSetItermReset) */
  zeroThrottleItermReset = false;
  /** the TPA factor and the anti-gravity throttle derivative, set by the mixer after each loop (for the next); the TPA starts
   *  at 0 as Betaflight's does at boot (pidRuntime zeroed, its first update after the first loop) */
  tpaFactor = 0;
  antiGravityThrottleD = 0;
  antiGravityEnabled = true;
  itermAccelerator = 0;
  /** the last loop's setpoints [°/s] (pidGetPreviousSetpoint: the blackbox's « setpoint ») */
  readonly previousSetpoint = new Float64Array(3);

  private p: PidProfile;
  /** the gains flown (pidInitConfig's, scaled): read by DSIM-6, which proves the gains set are those flown */
  readonly Kp = new Float64Array(3);
  readonly Ki = new Float64Array(3);
  readonly Kd = new Float64Array(3);
  readonly Kf = new Float64Array(3);
  private angleGain = 0;
  private angleFeedforwardGain = 0;
  private angleEarthRefGain = 0;
  private horizonGain = 0;
  private horizonIgnoreSticks = 0;
  private horizonLimitSticks = 0;
  private horizonLimitSticksInv = 0;
  private horizonLimitDegrees = 0;
  private horizonLimitDegreesInv = 0;
  private itermLimit = 0;
  private itermLimitYaw = 0;
  private antiGravityGain = 0;
  private antiGravityPGain = 0;
  private itermRelax = 0;
  private dMaxPercent = new Float64Array(3);
  private dMaxGyroGain = 0;
  private dMaxSetpointGain = 0;
  private tpaBreakpoint = 0;
  private tpaMultiplier = 0;
  private tpaLowBreakpoint = 0;
  private tpaLowMultiplier = 0;
  private tpaLowFaded = false;
  private maxVelocity = new Float64Array(3);
  private acroTrainerAngleLimit = 0;
  private acroTrainerLookahead = 0;
  private acroTrainerGain = 0;
  private acroTrainerState = new Int8Array(2);
  private launchControlKi = 0;
  private dynLpf: LowpassType | "none" = "none";

  private dtermNotch: SvfNotch[] | null = null;
  private dtermLpf1: DtermLpf;
  private dtermLpf2: DtermLpf;
  private ptermYaw: Pt1 | null;
  private windupLpf: Pt1[];
  private dMaxRange: Pt2[];
  private dMaxLowpass: Pt2[];
  private attitudeFilter: Pt3[];
  private angleFeedforwardPt3: Pt3[];
  private horizonSmoothing: Pt1 | null;
  private antiGravityLpf: Pt2;
  private angleTarget = new Float64Array(2);
  private angleYawSetpoint = 0;
  private previousGyroRateDterm = new Float64Array(3);
  private previousAccelSetpoint = new Float64Array(3);
  private previousThrottle = 0;
  private readonly gyroRateDterm = new Float64Array(3);

  constructor(profile: PidProfile, looptimeUs: number) {
    this.p = profile;
    this.dT = f(looptimeUs * f(1e-6)); // targetPidLooptime * 1e-6f
    this.pidFrequency = f(1 / this.dT);
    this.setGains(profile);
    const p = profile;
    const dT = this.dT;
    // pidInitFilters
    const nyquist = Math.trunc(f(f(this.pidFrequency / 2) * f(0.95)));
    let notchHz = 0;
    if (p.dtermNotchHz <= nyquist) notchHz = p.dtermNotchHz;
    else if (p.dtermNotchCutoff < nyquist) notchHz = nyquist;
    if (notchHz !== 0 && p.dtermNotchCutoff !== 0) {
      const q = notchQ(notchHz, p.dtermNotchCutoff);
      this.dtermNotch = [0, 1, 2].map(() => svfNotch(notchHz, dT, q));
    }
    const lpf1Hz = p.dtermLpf1DynMinHz ? p.dtermLpf1DynMinHz : p.dtermLpf1StaticHz;
    this.dtermLpf1 = makeLpf(p.dtermLpf1Type, lpf1Hz, dT, nyquist);
    this.dtermLpf2 = makeLpf(p.dtermLpf2Type, p.dtermLpf2StaticHz, dT, nyquist);
    this.ptermYaw = p.yawLowpassHz ? pt1(pt1Gain(p.yawLowpassHz, dT)) : null;
    this.windupLpf = [0, 1, 2].map(() => pt1(pt1Gain(p.itermRelaxCutoff, dT)));
    this.dMaxRange = [0, 1, 2].map(() => pt2(pt2Gain(D_MAX_RANGE_HZ, dT)));
    this.dMaxLowpass = [0, 1, 2].map(() => pt2(pt2Gain(D_MAX_LOWPASS_HZ, dT)));
    const k = pt3Gain(ATTITUDE_CUTOFF_HZ, dT);
    const angleCutoffHz = f(1000 / f(f(2 * PI_F) * p.angleFeedforwardSmoothingMs));
    const k2 = pt3Gain(angleCutoffHz, dT);
    this.horizonSmoothing = p.horizonDelayMs ? pt1(pt1Gain(f(f(1e3) / f(f(2 * PI_F) * p.horizonDelayMs)), dT)) : null;
    this.attitudeFilter = [pt3(k), pt3(k)];
    this.angleFeedforwardPt3 = [pt3(k2), pt3(k2)];
    this.antiGravityLpf = pt2(pt2Gain(p.antiGravityCutoffHz, dT));
  }

  /**
   * pidInitConfig: the gains, limits and breakpoints from a profile — Betaflight's own path for a value changed in flight (its
   * OSD menus, MSP, the in-flight adjustments: cms_menu_imu.c, msp.c, rc_adjustments.c). The filters and their states are kept:
   * a filter's cutoff (I-term relax, D-term, anti-gravity) is pidInitFilters', taken only by a new controller (DS6).
   */
  setGains(profile: PidProfile): void {
    this.p = profile;
    const p = profile;
    const dT = this.dT;
    // pidInitConfig
    for (let a = 0; a < 3; a++) {
      const g = p.pid[a]!;
      this.Kp[a] = f(PTERM_SCALE * g[0]);
      this.Ki[a] = f(ITERM_SCALE * g[1]);
      this.Kd[a] = f(DTERM_SCALE * g[2]);
      this.Kf[a] = f(FEEDFORWARD_SCALE * f(g[3] * f(0.01)));
    }
    this.Ki[2] = f(this.Ki[2]! * f(2.5));
    this.angleGain = f(p.level[0] / 10);
    this.angleFeedforwardGain = f(p.level[3] / 100);
    this.angleEarthRefGain = f(p.angleEarthRef / 100);
    this.horizonGain = Math.min(f(p.level[1] / 100), 1);
    this.horizonIgnoreSticks = p.horizonIgnoreSticks ? 1 : 0;
    this.horizonLimitSticks = f(p.level[2] / 100);
    this.horizonLimitSticksInv = p.level[2] ? f(1 / this.horizonLimitSticks) : 1;
    this.horizonLimitDegrees = f(p.horizonLimitDegrees);
    this.horizonLimitDegreesInv = p.horizonLimitDegrees ? f(1 / this.horizonLimitDegrees) : 1;
    this.maxVelocity[0] = this.maxVelocity[1] = f(f(p.rateAccelLimit * 100) * dT);
    this.maxVelocity[2] = f(f(p.yawRateAccelLimit * 100) * dT);
    this.antiGravityGain = p.antiGravityGain;
    this.itermLimit = f(f(f(0.01) * p.itermWindup) * p.pidSumLimit);
    this.itermLimitYaw = f(f(f(0.01) * p.itermWindup) * p.pidSumLimitYaw);
    this.antiGravityPGain = f(f(p.antiGravityPGain / 100) * ANTIGRAVITY_KP);
    this.itermRelax = ITERM_RELAX[p.itermRelax];
    this.acroTrainerAngleLimit = p.acroTrainerAngleLimit;
    this.acroTrainerLookahead = f(p.acroTrainerLookaheadMs / 1000);
    this.acroTrainerGain = f(p.acroTrainerGain / 10);
    this.launchControlKi = f(ITERM_SCALE * p.launchControlGain);
    this.dynLpf = p.dtermLpf1DynMinHz > 0 ? p.dtermLpf1Type : "none";
    for (let a = 0; a < 3; a++) {
      const dMax = p.dMax[a]!;
      const D = p.pid[a]![2];
      this.dMaxPercent[a] = D > 0 && dMax > D ? f(dMax / D) : 1;
    }
    const dmaxLpfInv = f(1 / D_MAX_LOWPASS_HZ);
    this.dMaxGyroGain = f(f(D_MAX_GYRO_GAIN_FACTOR * p.dMaxGain) * dmaxLpfInv);
    this.dMaxSetpointGain = f(f(D_MAX_SETPOINT_GAIN_FACTOR * p.dMaxAdvance) * dmaxLpfInv);
    this.tpaBreakpoint = clampf(f(f(p.tpaBreakpoint - 1000) / 1000), 0, f(0.99));
    this.tpaMultiplier = f(f(p.tpaRate / 100) / f(1 - this.tpaBreakpoint));
    this.tpaLowBreakpoint = Math.min(clampf(f(f(p.tpaLowBreakpoint - 1000) / 1000), f(0.01), 1), this.tpaBreakpoint);
    this.tpaLowMultiplier = f(p.tpaLowRate / f(100 * this.tpaLowBreakpoint));
  }

  /** pidResetIterm */
  resetIterm(): void {
    for (const d of this.data) d.I = 0;
  }

  /** The acro trainer switched on (pidSetAcroTrainerState → pidAcroTrainerInit). */
  resetAcroTrainer(): void {
    this.acroTrainerState[0] = 0;
    this.acroTrainerState[1] = 0;
  }

  /** pidSetAntiGravityState */
  setAntiGravity(on: boolean): void {
    if (on !== this.antiGravityEnabled) this.itermAccelerator = 0;
    this.antiGravityEnabled = on;
  }

  /** What the mixer feeds back after its loop (mixTable): anti-gravity and TPA from the throttle [0, 1]. */
  updateThrottle(throttle: number): void {
    // pidUpdateAntiGravityThrottleFilter
    const thr = f(throttle);
    const inv = f(1 - thr);
    let d = f(f(Math.abs(f(thr - this.previousThrottle))) * this.pidFrequency);
    d = f(d * f(inv * inv));
    if (thr > this.previousThrottle) d = f(d * f(inv * f(0.5)));
    this.previousThrottle = thr;
    this.antiGravityThrottleD = pt2Apply(this.antiGravityLpf, d);
    // pidUpdateTpaFactor (classic curve)
    const arg = clampf(thr, 0, 1);
    const pastLow = arg >= this.tpaLowBreakpoint || this.tpaLowBreakpoint <= f(0.01);
    let rate = 0;
    if (pastLow || this.tpaLowFaded) {
      rate = f(this.tpaMultiplier * Math.max(f(arg - this.tpaBreakpoint), 0));
      if (!this.p.tpaLowAlways && !this.tpaLowFaded) this.tpaLowFaded = true;
    } else rate = f(this.tpaLowMultiplier * f(this.tpaLowBreakpoint - arg));
    this.tpaFactor = f(1 - rate);
  }

  /** dynLpfDTermUpdate: the D-term's first low-pass retuned to the throttle (the mixer calls it on a quantised throttle). */
  dynLpfDTermUpdate(dynLpfThrottle: number): void {
    if (this.dynLpf !== "none" && this.dtermLpf1.kind !== "none") {
      const p = this.p;
      let cutoff: number;
      if (p.dtermLpf1DynExpo > 0) {
        const expof = f(p.dtermLpf1DynExpo / 10);
        const t = f(dynLpfThrottle);
        const curve = f(f(f(t * f(1 - t)) * expof) + t);
        cutoff = f(f(f(p.dtermLpf1DynMaxHz - p.dtermLpf1DynMinHz) * curve) + p.dtermLpf1DynMinHz);
      } else {
        // sensors/gyro.c dynThrottle: t·(1 − t²/3)·1.5
        const t = f(dynLpfThrottle);
        const dyn = f(f(t * f(1 - f(f(t * t) / 3))) * f(1.5));
        cutoff = Math.max(f(dyn * p.dtermLpf1DynMaxHz), p.dtermLpf1DynMinHz);
      }
      const l = this.dtermLpf1;
      switch (l.kind) {
        case "pt1":
          for (const s of l.s) s.k = pt1Gain(cutoff, this.dT);
          break;
        case "pt2":
          for (const s of l.s) s.k = pt2Gain(cutoff, this.dT);
          break;
        case "pt3":
          for (const s of l.s) s.k = pt3Gain(cutoff, this.dT);
          break;
        case "svf": {
          const c = Math.min(cutoff, f(f(0.475) / this.dT));
          for (const s of l.s) svfLowpassUpdate(s, c, this.dT);
          break;
        }
      }
    }
  }

  private getTpa(term: "P" | "D"): number {
    if (term === "D") return this.tpaFactor;
    return this.p.tpaMode === "pd" ? this.tpaFactor : 1;
  }

  /** calcHorizonLevelStrength */
  private horizonLevelStrength(inp: PidInput): number {
    const inclination = f(Math.max(Math.abs(inp.attitude[0]!), Math.abs(inp.attitude[1]!)) * f(0.1));
    const stick = Math.max(Math.abs(f(inp.rcDeflection[0]!)), Math.abs(f(inp.rcDeflection[1]!)));
    let s = Math.max(f(f(this.horizonLimitDegrees - inclination) * this.horizonLimitDegreesInv), 0);
    s = f(s * Math.max(f(f(this.horizonLimitSticks - stick) * this.horizonLimitSticksInv), this.horizonIgnoreSticks));
    s = f(s * this.horizonGain);
    if (this.horizonSmoothing) s = Math.min(s, pt1Apply(this.horizonSmoothing, s));
    return s;
  }

  /** pidLevel (no trims, no GPS rescue / position hold) */
  private level(axis: 0 | 1, inp: PidInput, setpoint: number, horizonStrength: number): number {
    const angleLimit = f(this.p.angleLimit);
    const maxInv = f(1 / f(inp.maxRcRate[axis]!));
    let angleFf = f(f(f(angleLimit * f(inp.feedforward[axis]!)) * this.angleFeedforwardGain) * maxInv);
    angleFf = pt3Apply(this.angleFeedforwardPt3[axis]!, angleFf);
    let angleTarget = f(f(angleLimit * f(setpoint)) * maxInv);
    angleTarget = clampf(angleTarget, -angleLimit, angleLimit);
    const currentAngle = f(inp.attitude[axis]! / 10);
    const errorAngle = f(angleTarget - currentAngle);
    let angleRate = f(f(errorAngle * this.angleGain) + angleFf);
    // earth-referenced yaw: the other axis's target turns yaw into roll/pitch
    let sinAngle = sinApprox(f(this.angleTarget[axis === 0 ? 1 : 0]! * RAD_F));
    sinAngle = f(sinAngle * (axis === 0 ? -1 : 1));
    angleRate = f(angleRate + f(f(this.angleYawSetpoint * sinAngle) * this.angleEarthRefGain));
    this.angleTarget[axis] = angleTarget;
    angleRate = pt3Apply(this.attitudeFilter[axis]!, angleRate);
    if (inp.modes.angle) return angleRate;
    return f(f(f(setpoint) * f(1 - horizonStrength)) + f(angleRate * horizonStrength));
  }

  /** applyAcroTrainer */
  private acroTrainer(axis: 0 | 1, inp: PidInput, setpoint: number): number {
    let ret = setpoint;
    if (inp.modes.angle || inp.modes.horizon) return ret;
    let resetIterm = false;
    const sign = (x: number) => (x > 0 ? 1 : -1);
    const spSign = sign(setpoint);
    const currentAngle = f(inp.attitude[axis]! / 10);
    const angleSign = sign(currentAngle);
    const lim = this.acroTrainerAngleLimit;
    if (this.acroTrainerState[axis] !== 0 && this.acroTrainerState[axis] !== spSign) this.acroTrainerState[axis] = 0;
    if (Math.abs(currentAngle) > lim && this.acroTrainerState[axis] === 0 && angleSign === spSign) {
      this.acroTrainerState[axis] = angleSign;
      resetIterm = true;
    }
    if (this.acroTrainerState[axis] !== 0) {
      ret = clampf(
        f(f(f(lim * angleSign) - currentAngle) * this.acroTrainerGain),
        -ACRO_TRAINER_SETPOINT_LIMIT,
        ACRO_TRAINER_SETPOINT_LIMIT,
      );
    } else {
      const g = f(inp.gyro[axis]!);
      const check = f(clampf(f(Math.abs(g) / ACRO_TRAINER_LOOKAHEAD_RATE_LIMIT), 0, 1) * this.acroTrainerLookahead);
      const projected = f(f(g * check) + currentAngle);
      const pSign = sign(projected);
      if (Math.abs(projected) > lim && pSign === spSign) {
        ret = f(f(f(lim * pSign) - projected) * this.acroTrainerGain);
        resetIterm = true;
      }
    }
    if (resetIterm) this.data[axis].I = 0;
    return ret;
  }

  /** applyLaunchControl */
  private launchControl(axis: number, inp: PidInput): number {
    let ret = 0;
    if (axis === 1 || this.p.launchControlMode !== "pitchonly") {
      const stick = clampf(f(inp.rcDeflection[axis]!), f(-0.5), f(0.5));
      ret = f(f(LAUNCH_CONTROL_MAX_RATE * stick) * 2);
    }
    const lim = this.p.launchControlAngleLimit;
    if (axis === 1 && lim > 0 && ret > 0) {
      const currentAngle = f(inp.attitude[axis]! / 10);
      if (currentAngle >= lim) ret = 0;
      else {
        const delta = f(lim - currentAngle);
        if (delta <= LAUNCH_CONTROL_ANGLE_WINDOW) {
          // scaleRangef(delta, 0, WINDOW, MIN_RATE, ret)
          ret = f(f(f(f(ret - LAUNCH_CONTROL_MIN_RATE) * f(delta - 0)) / f(LAUNCH_CONTROL_ANGLE_WINDOW - 0)) + LAUNCH_CONTROL_MIN_RATE);
        }
      }
    }
    return ret;
  }

  /** One loop: pidController. Returns the three axes' terms (this.data). */
  step(inp: PidInput): [PidAxis, PidAxis, PidAxis] {
    const p = this.p;
    const modes = inp.modes;
    const launch = modes.launchControl;
    const isLevel = modes.angle || modes.horizon;
    const levelRP = isLevel && !p.levelRaceMode;
    const levelR = isLevel && p.levelRaceMode;
    const horizonStrength = isLevel && modes.horizon ? this.horizonLevelStrength(inp) : 0;
    // anti-gravity
    let agD = 0;
    if (this.antiGravityEnabled) {
      agD = f(this.antiGravityThrottleD * this.antiGravityGain);
      this.itermAccelerator = f(agD * ANTIGRAVITY_KI);
    } else {
      this.antiGravityThrottleD = 0;
      this.itermAccelerator = 0;
    }
    // the D-term's gyro: notch, low-pass 1, low-pass 2
    for (let a = 0; a < 3; a++) {
      let g = f(inp.gyro[a]!);
      if (this.dtermNotch) g = svfNotchApply(this.dtermNotch[a]!, g);
      g = applyLpf(this.dtermLpf1, a, g);
      g = applyLpf(this.dtermLpf2, a, g);
      this.gyroRateDterm[a] = g;
    }
    if (p.itermRotation) this.rotateIterm(inp.gyro);

    for (let axis = 0; axis < 3; axis++) {
      const d = this.data[axis]!;
      let sp = f(inp.setpoint[axis]!);
      if (this.maxVelocity[axis]) {
        const v = f(sp - this.previousAccelSetpoint[axis]!);
        if (Math.abs(v) > this.maxVelocity[axis]!)
          sp =
            v > 0
              ? f(this.previousAccelSetpoint[axis]! + this.maxVelocity[axis]!)
              : f(this.previousAccelSetpoint[axis]! - this.maxVelocity[axis]!);
        this.previousAccelSetpoint[axis] = sp;
      }
      let inAngle = false;
      if (axis < 2) {
        if (levelRP || (levelR && axis === 0)) {
          inAngle = true;
          sp = this.level(axis as 0 | 1, inp, sp, horizonStrength);
        }
      } else if (levelRP) {
        // earth-referenced yaw in a level mode
        const gain = this.angleEarthRefGain;
        if (gain) {
          this.angleYawSetpoint = sp;
          let maxAngle = f(gain * Math.max(Math.abs(this.angleTarget[0]!), Math.abs(this.angleTarget[1]!)));
          if (modes.horizon) maxAngle = f(maxAngle * horizonStrength);
          sp = f(sp * cosApprox(f(maxAngle * RAD_F)));
        }
      }
      if (axis !== 2 && modes.acroTrainer && !launch) sp = this.acroTrainer(axis as 0 | 1, inp, sp);
      if (launch) sp = this.launchControl(axis, inp);

      const gyroRate = f(inp.gyro[axis]!);
      let errorRate = f(sp - gyroRate);
      const previousIterm = d.I;
      let itermErrorRate = errorRate;
      if (!launch) {
        // applyItermRelax
        const lpf = pt1Apply(this.windupLpf[axis]!, sp);
        const hpf = Math.abs(f(sp - lpf));
        if (this.itermRelax && (axis < 2 || this.itermRelax === 2 || this.itermRelax === 4)) {
          let threshold = ITERM_RELAX_SETPOINT_THRESHOLD;
          if (modes.angle) threshold = f(threshold * f(0.2));
          const factor = Math.max(0, f(1 - f(hpf / threshold)));
          const decreasing = (previousIterm > 0 && itermErrorRate < 0) || (previousIterm < 0 && itermErrorRate > 0);
          if (this.itermRelax >= 3 && decreasing) {
            // the I may always shrink
          } else if (p.itermRelaxType === "setpoint") itermErrorRate = f(itermErrorRate * factor);
          else {
            const x = f(lpf - gyroRate);
            itermErrorRate = Math.abs(x) < hpf ? 0 : x >= 0 ? f(x - hpf) : f(x + hpf);
          }
        }
        errorRate = f(sp - gyroRate);
      }
      // P
      d.P = f(f(this.Kp[axis]! * errorRate) * this.getTpa("P"));
      if (axis === 2 && this.ptermYaw) d.P = pt1Apply(this.ptermYaw, d.P);
      // I
      let Ki = this.Ki[axis]!;
      let itermLimit = this.itermLimit;
      if (launch) Ki = this.launchControlKi;
      else if (axis === 2) {
        itermLimit = this.itermLimitYaw;
        this.itermAccelerator = 0;
      }
      const change = f(f(f(Ki + this.itermAccelerator) * this.dT) * itermErrorRate);
      d.I = clampf(f(previousIterm + change), -itermLimit, itermLimit);
      // D (feedforward first: D-max reads its setpoint factor)
      let spDelta = 0;
      if (modes.angle && inAngle) spDelta = 0;
      else spDelta = f(inp.feedforward[axis]!);
      this.previousSetpoint[axis] = sp;
      if (this.Kd[axis]! > 0 && !launch) {
        const delta = f(-f(f(this.gyroRateDterm[axis]! - this.previousGyroRateDterm[axis]!) * this.pidFrequency));
        let preTpaD = f(this.Kd[axis]! * delta);
        let mult = 1;
        if (this.dMaxPercent[axis]! > 1) {
          let gyroFactor = pt2Apply(this.dMaxRange[axis]!, delta);
          gyroFactor = f(Math.abs(gyroFactor) * this.dMaxGyroGain);
          const spFactor = f(Math.abs(spDelta) * this.dMaxSetpointGain);
          const boost = Math.max(gyroFactor, spFactor);
          mult = f(mult + f(f(this.dMaxPercent[axis]! - 1) * boost));
          mult = pt2Apply(this.dMaxLowpass[axis]!, mult);
          mult = Math.min(mult, this.dMaxPercent[axis]!);
        }
        preTpaD = f(preTpaD * mult);
        d.D = f(preTpaD * this.getTpa("D"));
      } else d.D = 0;
      this.previousGyroRateDterm[axis] = this.gyroRateDterm[axis]!;
      // F
      d.F = f((launch ? 0 : this.Kf[axis]!) * spDelta);
      if (launch) {
        const yawLim = p.launchControlMode === "full" ? LAUNCH_CONTROL_YAW_ITERM_LIMIT : 0;
        this.data[2].I = clampf(this.data[2].I, 0 - yawLim, yawLim); // C's int −0 is +0: never −0 here
        if (p.launchControlMode === "pitchonly") {
          this.data[0].P = 0;
          this.data[0].I = 0;
          this.data[2].P = 0;
          this.data[1].I = Math.max(0, this.data[1].I);
        }
      }
      // anti-gravity's P boost
      if (axis !== 2) {
        const att = Math.max(f(Math.abs(sp) / 50), 1);
        const boost = f(1 + f(f(agD / att) * this.antiGravityPGain));
        d.P = f(d.P * boost);
      }
      d.Sum = f(f(f(f(d.P + d.I) + d.D) + d.F) + 0);
    }
    if (!this.stabilisationEnabled) {
      for (const d of this.data) {
        d.P = 0;
        d.I = 0;
        d.D = 0;
        d.F = 0;
        d.Sum = 0;
      }
    } else if (this.zeroThrottleItermReset) this.resetIterm();
    return this.data;
  }

  /** rotateItermAndAxisError */
  private rotateIterm(gyro: ArrayLike<number>): void {
    const k = f(this.dT * RAD_F);
    const rot = [f(f(gyro[0]!) * k), f(f(gyro[1]!) * k), f(f(gyro[2]!) * k)];
    const v = [this.data[0].I, this.data[1].I, this.data[2].I];
    for (let i = 0; i < 3; i++) {
      const i1 = (i + 1) % 3;
      const i2 = (i + 2) % 3;
      const nv = f(v[i1]! + f(v[i2]! * rot[i]!));
      v[i2] = f(v[i2]! - f(v[i1]! * rot[i]!));
      v[i1] = nv;
    }
    this.data[0].I = v[0]!;
    this.data[1].I = v[1]!;
    this.data[2].I = v[2]!;
  }
}
