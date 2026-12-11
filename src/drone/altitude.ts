// The flight controller's altitude (PLAN-DRONE-SIM-AAA DS13): a barometer's reading — the drone's true height, a slow drift (the
// weather's pressure, the board's heating: a Gauss-Markov wander) and its noise (the props' wash over the sensor) — fused at the
// altitude task's 100 Hz with the accelerometer's vertical acceleration by an α-β filter (prediction by the acceleration,
// correction by the reading). Betaflight fuses the same two in a Kalman filter (position_estimator.c); this one is simpler, its
// figures **estimated**, not taken from a chip's sheet: σ 0.15 m of noise a reading, 0.3 m of drift over a minute. Pure,
// deterministic (its own seeded generator).

import type { AltitudeSample } from "./fc/controller";

/** The barometer's figures (estimated). */
export interface BaroSpec {
  /** a reading's noise, σ [m] */
  noiseM: number;
  /** the drift's σ [m] and its time constant [s] */
  driftM: number;
  driftTauS: number;
}

export const GAME_BARO: BaroSpec = { noiseM: 0.15, driftM: 0.3, driftTauS: 60 };

/** the fusion's period [s] (the altitude task's) and its gains: the reading's weight on the height, on the speed */
export const ALT_PERIOD_S = 0.01;
export const ALT_ALPHA = 0.08;
export const ALT_BETA = 0.004;

/** A barometer and its fusion with the accelerometer, for one drone. */
export class AltitudeEstimator {
  readonly spec: BaroSpec;
  /** its estimate, as the controller reads it (null before its first reading) */
  sample: AltitudeSample | null = null;
  private seed: number;
  private spare: number | null = null;
  private drift = 0;
  private acc = 0;
  private vzPrev: number | null = null;
  private x = 0;
  private v = 0;

  constructor(spec: BaroSpec = GAME_BARO, seed = 7) {
    this.spec = spec;
    this.seed = seed >>> 0 || 1;
  }

  /** A loop of `dt` seconds: the drone's true height [m, up] and vertical speed [m/s]; every ALT_PERIOD_S, a reading fused. */
  step(dt: number, heightM: number, vzMS: number): AltitudeSample | null {
    this.acc += dt;
    if (this.acc < ALT_PERIOD_S - 1e-9 && this.sample) return this.sample;
    const T = this.sample ? this.acc : ALT_PERIOD_S;
    this.acc = 0;
    // the accelerometer's vertical acceleration over the period (the true one: its own noise is far under the reading's)
    const a = this.vzPrev === null ? 0 : (vzMS - this.vzPrev) / T;
    this.vzPrev = vzMS;
    // the drift: x ← x·e^(−T/τ) + σ·√(1 − e^(−2T/τ))·n
    const k = Math.exp(-T / this.spec.driftTauS);
    this.drift = this.drift * k + this.spec.driftM * Math.sqrt(1 - k * k) * this.gauss();
    const z = heightM + this.drift + this.spec.noiseM * this.gauss();
    if (!this.sample) {
      this.x = z;
      this.v = vzMS;
    } else {
      const xp = this.x + this.v * T + 0.5 * a * T * T;
      const vp = this.v + a * T;
      const r = z - xp;
      this.x = xp + ALT_ALPHA * r;
      this.v = vp + (ALT_BETA * r) / T;
    }
    this.sample = { altCm: this.x * 100, velCmS: this.v * 100, accCmS2: a * 100 };
    return this.sample;
  }

  /** Set down again (a relaunch): its estimate forgotten, its drift kept (the weather's). */
  reset(): void {
    this.sample = null;
    this.vzPrev = null;
    this.acc = 0;
  }

  private uniform(): number {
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
    const w = this.uniform();
    const r = Math.sqrt(-2 * Math.log(u));
    this.spare = r * Math.sin(2 * Math.PI * w);
    return r * Math.cos(2 * Math.PI * w);
  }
}
