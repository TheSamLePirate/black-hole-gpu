// The flown drone's gyro as its chip and its frame make it (PLAN-DRONE-SIM-AAA §4.1, DS1): what the flight controller reads is
// not the body's true rates but those plus the sensor's noise and the frame's vibration — what Betaflight's filters (gyro.ts: the
// RPM notches, the low-passes) exist for. Pure, deterministic (its own seeded generator).
//
// Sourced (docs/analyse-drone-sim/CAPTEURS-2026-12-10.md):
//   - the noise: white, 0.0028 °/s/√Hz (TDK ICM-42688-P, DS-000347 Table 1), sampled at the gyro's rate, through the chip's
//     2nd-order anti-alias low-pass at 258 Hz (Betaflight's setting for the ICM-426xx: accgyro_spi_icm426xx.c);
//   - the vibration: one line per motor at its rotation frequency (Betaflight's RPM-filter notes: « the vast majority of the
//     noise is directly rpm related »), its imbalance a force turning with the rotor (Ghalamchi et al. 2020: f = m·r·ω²) — on roll
//     and pitch a quarter-turn apart; a weaker line at 2× and one at 3× (Betaflight 4.5 notes, tri-blade props: « the first
//     is strongest, the second almost invisible, the third a bit less than the first »).
// Estimated (« à établir », written so): the amplitudes are set on one public 5″ 4S Betaflight log (its gyro before Betaflight's
// filters but after the chip's 256 Hz low-pass: ≈ 3 °/s RMS per axis at hover, 4–12 °/s at 70–100 % throttle — the research's
// own measure), the reference raised by the chip filter's loss at the hover's 175 Hz (÷ 0.91) since the chip filter is applied
// here; they grow as ω² — the imbalance's force (f = m·r·ω²) with a flat rate response: the exponent that lands on the log's
// levels at 70–100 % once the chip filter cuts them (ω alone gives half); the 2× and 3× shares, the yaw's share; the four
// motors' phases independent; no frame resonance; no bias (the power-up calibration removes it), no temperature drift; the
// accelerometer not modelled (the flight controller here reads the true attitude: fc/imu.ts).

import type { SimState } from "./dynamics";

export interface ImuSpec {
  /** the gyro's rate noise density [°/s/√Hz] */
  noiseDensity: number;
  /** the chip's anti-alias low-pass (2nd order) [Hz] */
  chipLpfHz: number;
  /** each motor's 1× line on roll and pitch [°/s amplitude] at the reference rotor speed, and on yaw */
  vibRollPitch: number;
  vibYaw: number;
  /** the rotor speed the amplitudes are given at [rad/s] (the hover's), the amplitude growing as (ω / it)^vibExponent */
  vibRefOmega: number;
  vibExponent: number;
  /** the 2× and 3× lines' amplitudes as shares of the 1× */
  harmonic2: number;
  harmonic3: number;
  /** the broadband vibration above 100 Hz (bearings, the props' turbulence) [RMS, as a share of the four lines' RMS as the
   *  chip's filter passes them — the log's measure] */
  broadband: number;
}

/**
 * A clean 5-inch build: ICM-42688-P, frame vibration ≈ 3 °/s RMS per axis at hover after the chip's filter. Four motors at
 * random phases add as √4·a/√2 RMS per axis: a = 3.2·√2/2 / 0.91 ≈ 2.48 °/s on roll/pitch, 2.4·√2/2 / 0.91 ≈ 1.87 on yaw
 * (the log's 2.7 / 3.7 / 2.4 at 25–35 %).
 */
export const CLEAN_5IN_IMU: ImuSpec = {
  noiseDensity: 0.0028,
  chipLpfHz: 258,
  vibRollPitch: 2.48,
  vibYaw: 1.87,
  vibRefOmega: 1097,
  vibExponent: 2,
  harmonic2: 0.1,
  harmonic3: 0.25,
  // (the log: the total above 100 Hz 1.1–1.5 × the lines' → a broadband share √(T² − 1) of 0.46–1.1: its middle, estimated)
  broadband: 0.7,
};

/** A biquad high-pass (Butterworth, Q 1/√2). */
class Highpass2 {
  private b0: number;
  private b1: number;
  private b2: number;
  private a1: number;
  private a2: number;
  private z1 = 0;
  private z2 = 0;
  constructor(fc: number, fs: number) {
    const w = Math.tan((Math.PI * fc) / fs);
    const q = Math.SQRT1_2;
    const n = 1 / (1 + w / q + w * w);
    this.b0 = n;
    this.b1 = -2 * n;
    this.b2 = n;
    this.a1 = 2 * (w * w - 1) * n;
    this.a2 = (1 - w / q + w * w) * n;
  }
  apply(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}
/** the broadband's lower edge [Hz] */
const BROAD_HZ = 100;
/** a damaged prop's imbalance (DS4): a broken one shakes DAMAGE_VIB + 1 times a whole one's lines — ESTIMATED (« à établir »:
 *  a log of a chipped prop), chosen so that a broken prop's lines are plainly felt in the gyro */
export const DAMAGE_VIB = 4;

/** A biquad low-pass (Butterworth, Q 1/√2), direct form II transposed. */
class Lowpass2 {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z1 = 0;
  private z2 = 0;
  constructor(fc: number, fs: number) {
    const w = Math.tan((Math.PI * Math.min(fc, 0.45 * fs)) / fs);
    const q = Math.SQRT1_2;
    const n = 1 / (1 + w / q + w * w);
    this.b0 = w * w * n;
    this.b1 = 2 * this.b0;
    this.b2 = this.b0;
    this.a1 = 2 * (w * w - 1) * n;
    this.a2 = (1 - w / q + w * w) * n;
  }
  apply(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

/** The gyro as the chip reads it, the frame shaking it. */
export class GyroSensor {
  readonly spec: ImuSpec;
  /** the last reading [°/s] (roll, pitch, yaw: FLU) */
  readonly reading = new Float64Array(3);
  private readonly sigma: number;
  private readonly lpf: Lowpass2[];
  private readonly hpf: Highpass2[];
  /** a unit-RMS broadband sample's per-sample deviation before its high-pass and the chip's low-pass */
  private readonly broadSigma: number;
  private readonly phase = new Float64Array(4);
  /** each motor's imbalance direction and yaw phase offset (fixed per build: its props' own) */
  private readonly theta0 = new Float64Array(4);
  private readonly psi = new Float64Array(4);
  private seed: number;
  private spare: number | null = null;

  constructor(spec: ImuSpec, sampleHz: number, seed = 1) {
    this.spec = spec;
    this.sigma = spec.noiseDensity * Math.sqrt(sampleHz / 2);
    this.lpf = [0, 1, 2].map(() => new Lowpass2(spec.chipLpfHz, sampleHz));
    this.hpf = [0, 1, 2].map(() => new Highpass2(BROAD_HZ, sampleHz));
    // (white noise of density d over the band the two filters leave, ≈ 1.11·fc_chip − BROAD_HZ wide: RMS 1 when
    // d = 1 / √band — its per-sample deviation d·√(fs/2))
    const band = Math.max(1.11 * Math.min(spec.chipLpfHz, 0.45 * sampleHz) - BROAD_HZ, 20);
    this.broadSigma = Math.sqrt(sampleHz / 2 / band);
    this.seed = seed >>> 0 || 1;
    for (let m = 0; m < 4; m++) {
      this.theta0[m] = this.uniform() * 2 * Math.PI;
      this.psi[m] = this.uniform() * 2 * Math.PI;
      this.phase[m] = this.uniform() * 2 * Math.PI;
    }
  }

  private uniform(): number {
    // xorshift32
    let x = this.seed;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    this.seed = x;
    return x / 4294967296;
  }

  private gauss(): number {
    if (this.spare !== null) {
      const s = this.spare;
      this.spare = null;
      return s;
    }
    const u = Math.max(this.uniform(), 1e-12);
    const v = this.uniform();
    const r = Math.sqrt(-2 * Math.log(u));
    this.spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  }

  /** One sample over `dt` [s]: the true rates [rad/s] of the drone, its rotors' speeds; the reading [°/s]. */
  sample(s: SimState, dt: number): Float64Array {
    const S = this.spec;
    let vr = 0;
    let vp = 0;
    let vy = 0;
    let k2 = 0;
    let wSum = 0;
    for (let m = 0; m < 4; m++) {
      const w = s.rotor[m] ?? 0;
      const ph = (this.phase[m] = (this.phase[m]! + w * dt) % (2 * Math.PI));
      if (!(w > 0)) continue;
      // (a chipped or broken prop: its imbalance DAMAGE_VIB times a whole one's at its worst — DS4)
      const k = (w / S.vibRefOmega) ** S.vibExponent * (1 + DAMAGE_VIB * (1 - (s.propHealth?.[m] ?? 1)));
      k2 += k * k;
      wSum += w;
      const a = S.vibRollPitch * k;
      const ay = S.vibYaw * k;
      // the imbalance's force turning with the rotor: roll and pitch a quarter-turn apart; its harmonics
      const t = ph + this.theta0[m]!;
      const h1 = Math.cos(t);
      const h1q = Math.sin(t);
      const h2 = S.harmonic2 * Math.cos(2 * t);
      const h3 = S.harmonic3 * Math.cos(3 * t);
      vr += a * (h1 + h2 + h3);
      vp += a * (h1q + h2 + h3);
      vy += ay * (Math.cos(t + this.psi[m]!) + h3);
    }
    // the broadband: the four lines' RMS (each motor's a/√2, added in quadrature) as the chip's filter passes them at the
    // motors' mean frequency, times its share, above 100 Hz
    const fm = wSum / 4 / (2 * Math.PI);
    const pass = 1 / Math.sqrt(1 + (fm / S.chipLpfHz) ** 4);
    const lines = Math.sqrt(k2 / 2) * pass;
    const bs = S.broadband * this.broadSigma;
    const br = this.hpf[0]!.apply(bs * S.vibRollPitch * lines * this.gauss());
    const bp = this.hpf[1]!.apply(bs * S.vibRollPitch * lines * this.gauss());
    const by = this.hpf[2]!.apply(bs * S.vibYaw * lines * this.gauss());
    const D = 180 / Math.PI;
    const r = this.reading;
    r[0] = this.lpf[0]!.apply(s.w[0]! * D + vr + br + this.sigma * this.gauss());
    r[1] = this.lpf[1]!.apply(s.w[1]! * D + vp + bp + this.sigma * this.gauss());
    r[2] = this.lpf[2]!.apply(s.w[2]! * D + vy + by + this.sigma * this.gauss());
    return r;
  }
}
