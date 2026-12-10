// The flown drone's gyro as Betaflight reads and filters it (PLAN-DRONE-SIM-AAA §4.1, DS1, DS-S2): sensors/gyro.c,
// gyro_init.c, gyro_filter_impl.c, flight/rpm_filter.c and the motor frequencies of drivers/dshot.c, master e1187fde5, written
// from the source in float32 (f32.ts).
//
//   the sensor: the body rates [°/s] (the physics', plus the sensors' noise, sensors.ts) as a 2000 °/s gyro reads them — int16
//   at 16.4 LSB per °/s, so it saturates at ±1998 °/s as a real one does
//   per sample: the second low-pass (gyro_lpf2, 500 Hz), Betaflight's « downsampling » filter
//   per loop: the RPM filter (3 harmonics of each motor's frequency, notches retuned a few per loop as the firmware does, their
//   weight faded near the minimum), the static notches (off by default), the first low-pass (gyro_lpf1, dynamic 250–500 Hz on
//   the throttle, retuned by the mixer), → gyro.gyroADCf, what the PID reads
//   the motors' frequencies: the bidirectional DShot telemetry's eRPM (14 poles, 100 eRPM per unit) through a 150 Hz low-pass
//
// Not ported: the dynamic notch (dyn_notch, an SDFT that tracks the frame's resonances: the sim models no frame resonance for it
// to find; its phase lag at the control frequencies is small) and yaw spin recovery (a lever for DS4's crashes). Said in the
// plan and VOL-DRONES.

import { clampf, f } from "./f32";
import {
  type Pt1,
  type Pt2,
  type Pt3,
  notchQ,
  pt1,
  pt1Apply,
  pt1Gain,
  pt2,
  pt2Apply,
  pt2Gain,
  pt3,
  pt3Apply,
  pt3Gain,
  type RpmNotch,
  rpmNotch,
  rpmNotchApply,
  rpmNotchUpdate,
  type SvfLowpass,
  type SvfNotch,
  svfLowpass,
  svfLowpassApply,
  svfLowpassUpdate,
  svfNotch,
  svfNotchApply,
} from "./filters";
import type { LowpassType } from "./pid";

/** Betaflight's gyro, RPM filter and motor settings (the CLI's numbers). */
export interface GyroConfig {
  lpf1Type: LowpassType;
  lpf1StaticHz: number;
  lpf1DynMinHz: number;
  lpf1DynMaxHz: number;
  lpf1DynExpo: number;
  lpf2Type: LowpassType;
  lpf2StaticHz: number;
  notch1Hz: number;
  notch1Cutoff: number;
  notch2Hz: number;
  notch2Cutoff: number;
  rpmHarmonics: number;
  rpmMinHz: number;
  rpmFadeRangeHz: number;
  /** rpm_filter_q (×0.01) */
  rpmQ: number;
  rpmLpfHz: number;
  rpmWeights: [number, number, number];
  motorPoles: number;
}

/** Betaflight's defaults (gyro.c pgResetFn_gyroConfig, pg/rpm_filter.c, pg/motor.c). */
export function defaultGyroConfig(): GyroConfig {
  return {
    lpf1Type: "pt1",
    lpf1StaticHz: 250,
    lpf1DynMinHz: 250,
    lpf1DynMaxHz: 500,
    lpf1DynExpo: 5,
    lpf2Type: "pt1",
    lpf2StaticHz: 500,
    notch1Hz: 0,
    notch1Cutoff: 0,
    notch2Hz: 0,
    notch2Cutoff: 0,
    rpmHarmonics: 3,
    rpmMinHz: 100,
    rpmFadeRangeHz: 50,
    rpmQ: 500,
    rpmLpfHz: 150,
    rpmWeights: [100, 100, 100],
    motorPoles: 14,
  };
}

/** A 2000 °/s gyro's scale [LSB per °/s] (GYRO_SCALE_2000DPS: 1/16.4). */
export const GYRO_LSB_PER_DPS = 16.4;
const GYRO_SCALE = f(1 / f(16.4));
const RPM_FILTER_DURATION_S = f(0.001);
const ERPM_PER_LSB = 100;

type Lpf =
  | { kind: "none" }
  | { kind: "pt1"; s: Pt1[] }
  | { kind: "pt2"; s: Pt2[] }
  | { kind: "pt3"; s: Pt3[] }
  | { kind: "svf"; s: SvfLowpass[] };

function makeLpf(type: LowpassType, hz: number, dt: number, nyquist: number): Lpf {
  if (!(hz > 0)) return { kind: "none" };
  switch (type) {
    case "pt1":
      return { kind: "pt1", s: [0, 1, 2].map(() => pt1(pt1Gain(hz, dt))) };
    case "pt2":
      return { kind: "pt2", s: [0, 1, 2].map(() => pt2(pt2Gain(hz, dt))) };
    case "pt3":
      return { kind: "pt3", s: [0, 1, 2].map(() => pt3(pt3Gain(hz, dt))) };
    case "svf":
      return hz <= nyquist ? { kind: "svf", s: [0, 1, 2].map(() => svfLowpass(hz, dt)) } : { kind: "none" };
  }
}
function applyLpf(l: Lpf, a: number, x: number): number {
  switch (l.kind) {
    case "none":
      return x;
    case "pt1":
      return pt1Apply(l.s[a]!, x);
    case "pt2":
      return pt2Apply(l.s[a]!, x);
    case "pt3":
      return pt3Apply(l.s[a]!, x);
    case "svf":
      return svfLowpassApply(l.s[a]!, x);
  }
}

/** The gyro and its filters for one drone; `gyroADCf` is what the PID reads. */
export class Gyro {
  /** the raw reading [°/s] after the int16 quantisation (gyro.gyroADC) */
  readonly gyroADC = new Float64Array(3);
  /** the filtered reading [°/s] (gyro.gyroADCf) */
  readonly gyroADCf = new Float64Array(3);
  /** the motors' filtered frequencies [Hz] and the slowest (dshot.c, for the RPM filter and dynamic idle) */
  readonly motorHz = new Float64Array(4);
  minMotorHz = 0;
  /** at least one axis hit the gyro's full scale this loop */
  saturated = false;

  private readonly dt: number;
  private readonly lpf1: Lpf;
  private readonly lpf2: Lpf;
  private readonly notch1: SvfNotch[] | null;
  private readonly notch2: SvfNotch[] | null;
  private readonly dynLpf: boolean;
  private readonly c: GyroConfig;
  private readonly rpm: RpmNotch[][];
  private readonly rpmWeights: number[];
  private readonly rpmMinHz: number;
  private readonly rpmMaxHz: number;
  private readonly rpmFade: number;
  private readonly rpmQ: number;
  private readonly rpmUpdatesPerLoop: number;
  private rpmMotor = 0;
  private rpmHarmonic = 0;
  private readonly motorLpf: Pt1[];
  private readonly erpmToHz: number;
  private readonly vec = new Float64Array(3);

  constructor(config: GyroConfig, looptimeUs: number) {
    this.c = config;
    const dt = f(looptimeUs * f(1e-6));
    this.dt = dt;
    const nyquist = Math.trunc(f(Math.trunc(1000000 / 2 / looptimeUs) * f(0.95)));
    const lpf1Hz = config.lpf1DynMinHz > 0 ? config.lpf1DynMinHz : config.lpf1StaticHz;
    this.lpf1 = makeLpf(config.lpf1Type, lpf1Hz, dt, nyquist);
    this.lpf2 = makeLpf(config.lpf2Type, config.lpf2StaticHz, dt, nyquist);
    this.dynLpf = config.lpf1DynMinHz > 0;
    const notch = (hz: number, cutoff: number): SvfNotch[] | null => {
      // calculateNyquistAdjustedNotchHz
      let h = hz;
      if (h > nyquist) h = cutoff < nyquist ? nyquist : 0;
      return h !== 0 && cutoff !== 0 ? [0, 1, 2].map(() => svfNotch(h, dt, notchQ(h, cutoff))) : null;
    };
    this.notch1 = notch(config.notch1Hz, config.notch1Cutoff);
    this.notch2 = notch(config.notch2Hz, config.notch2Cutoff);
    // rpmFilterInit
    const n = Math.max(0, Math.min(3, config.rpmHarmonics | 0));
    this.rpmMinHz = f(config.rpmMinHz);
    this.rpmMaxHz = f(f(f(0.48) * f(1e6)) / looptimeUs);
    this.rpmFade = f(config.rpmFadeRangeHz);
    this.rpmQ = f(config.rpmQ / 100);
    this.rpmWeights = config.rpmWeights.map((w) => clampf(f(w / 100), 0, 1));
    this.rpm = [0, 1, 2, 3].map(() => Array.from({ length: n }, (_, i) => rpmNotch(f(this.rpmMinHz * (i + 1)), dt, this.rpmQ, 0)));
    const perUpdate = f(RPM_FILTER_DURATION_S / dt);
    this.rpmUpdatesPerLoop = n ? Math.ceil(f(f(4 * n) / perUpdate)) : 0;
    this.motorLpf = [0, 1, 2, 3].map(() => pt1(pt1Gain(config.rpmLpfHz, dt)));
    this.erpmToHz = f(f(ERPM_PER_LSB / 60) / f(config.motorPoles / 2));
  }

  /** The motors' telemetry (dshot.c): each rotor's speed [rad/s] as bidirectional DShot reports it, then filtered. */
  updateMotors(rotorRadPerS: ArrayLike<number>): void {
    let min = Number.MAX_VALUE;
    for (let m = 0; m < 4; m++) {
      const rpm = ((rotorRadPerS[m] ?? 0) * 60) / (2 * Math.PI);
      const erpm = Math.max(0, Math.min(0xffff, Math.round((rpm * (this.c.motorPoles / 2)) / ERPM_PER_LSB)));
      this.motorHz[m] = pt1Apply(this.motorLpf[m]!, f(this.erpmToHz * erpm));
      min = Math.min(min, this.motorHz[m]!);
    }
    this.minMotorHz = min;
  }

  /** One gyro sample and loop: the body rates [°/s] (FLU: roll, pitch, yaw — Betaflight's own axes). */
  step(ratesDps: ArrayLike<number>): Float64Array {
    this.saturated = false;
    for (let a = 0; a < 3; a++) {
      let raw = Math.round(ratesDps[a]! * GYRO_LSB_PER_DPS);
      if (!(raw <= 32767)) raw = 32767;
      if (!(raw >= -32767)) raw = -32767;
      if (Math.abs(raw) >= 32767) this.saturated = true;
      this.gyroADC[a] = f(raw * GYRO_SCALE);
      // the downsampling filter (lpf2), at the sample rate
      this.vec[a] = applyLpf(this.lpf2, a, this.gyroADC[a]!);
    }
    this.rpmUpdate();
    for (let h = 0; h < this.rpm[0]!.length; h++) {
      if (this.rpmWeights[h]! <= 0) continue;
      for (let m = 0; m < 4; m++) rpmNotchApply(this.rpm[m]![h]!, this.vec);
    }
    for (let a = 0; a < 3; a++) {
      let g = this.vec[a]!;
      if (this.notch1) g = svfNotchApply(this.notch1[a]!, g);
      if (this.notch2) g = svfNotchApply(this.notch2[a]!, g);
      g = applyLpf(this.lpf1, a, g);
      this.gyroADCf[a] = g;
    }
    return this.gyroADCf;
  }

  /** rpmFilterUpdate: a few notches retuned per loop, round-robin over motors and harmonics. */
  private rpmUpdate(): void {
    const n = this.rpm[0]!.length;
    if (!n) return;
    for (let i = 0; i < this.rpmUpdatesPerLoop; i++) {
      const w0 = this.rpmWeights[this.rpmHarmonic]!;
      if (w0 > 0) {
        const hz = clampf(f((this.rpmHarmonic + 1) * this.motorHz[this.rpmMotor]!), this.rpmMinHz, this.rpmMaxHz);
        const margin = f(hz - this.rpmMinHz);
        let weight = 1;
        if (margin < this.rpmFade) weight = f(margin / this.rpmFade);
        weight = f(weight * w0);
        rpmNotchUpdate(this.rpm[this.rpmMotor]![this.rpmHarmonic]!, hz, this.dt, this.rpmQ, weight);
      }
      this.rpmHarmonic = (this.rpmHarmonic + 1) % n;
      if (this.rpmHarmonic === 0) this.rpmMotor = (this.rpmMotor + 1) % 4;
    }
  }

  /** dynLpfGyroUpdate: the first low-pass retuned to the (quantised) throttle, by the mixer. */
  dynLpfGyroUpdate(throttle: number): void {
    if (!this.dynLpf || this.lpf1.kind === "none") return;
    const c = this.c;
    let cutoff: number;
    const t = f(throttle);
    if (c.lpf1DynExpo > 0) {
      const expof = f(c.lpf1DynExpo / 10);
      const curve = f(f(f(t * f(1 - t)) * expof) + t);
      cutoff = f(f(f(c.lpf1DynMaxHz - c.lpf1DynMinHz) * curve) + c.lpf1DynMinHz);
    } else {
      const dyn = f(f(t * f(1 - f(f(t * t) / 3))) * f(1.5));
      cutoff = Math.max(f(dyn * c.lpf1DynMaxHz), c.lpf1DynMinHz);
    }
    const l = this.lpf1;
    switch (l.kind) {
      case "pt1":
        for (const s of l.s) s.k = pt1Gain(cutoff, this.dt);
        break;
      case "pt2":
        for (const s of l.s) s.k = pt2Gain(cutoff, this.dt);
        break;
      case "pt3":
        for (const s of l.s) s.k = pt3Gain(cutoff, this.dt);
        break;
      case "svf": {
        const cc = Math.min(cutoff, f(f(0.475) / this.dt));
        for (const s of l.s) svfLowpassUpdate(s, cc, this.dt);
        break;
      }
    }
  }
}
