// Betaflight's filters for the flown drone's flight controller (PLAN-DRONE-SIM-AAA DS1): first-, second- and third-order
// low-passes (PT1, PT2, PT3: the gyro's and D-term's low-passes, D-max, anti-gravity, the attitude's smoothing) and the
// state-variable low-pass and notch (SVF: the D-term notch, the RPM filter's notches) — common/filter.c, master e1187fde5,
// written from the source in float32 (f32.ts). Bit-exact with the source: tests/dronesim-fc.test.ts.
//
// A filter is a small mutable record; `apply` returns the new output. No allocation in the loop.

import { f, PI_F, sinApprox, cosApprox } from "./f32";

const TWO_PI_F = f(2 * PI_F);
const CUTOFF_CORRECTION_PT2 = f(1.553773974);
const CUTOFF_CORRECTION_PT3 = f(1.961459177);

/** pt1FilterGain: k of a PT1 of cutoff `fCut` [Hz] stepped at `dT` [s]. */
export function pt1Gain(fCut: number, dT: number): number {
  const omega = f(f(TWO_PI_F * f(fCut)) * f(dT));
  return f(omega / f(omega + 1));
}
/** pt2FilterGain: the PT2's stages' k, its cutoff corrected so the whole has the cutoff asked. */
export const pt2Gain = (fCut: number, dT: number) => pt1Gain(f(f(fCut) * CUTOFF_CORRECTION_PT2), dT);
/** pt3FilterGain */
export const pt3Gain = (fCut: number, dT: number) => pt1Gain(f(f(fCut) * CUTOFF_CORRECTION_PT3), dT);

export interface Pt1 {
  state: number;
  k: number;
}
export interface Pt2 {
  state: number;
  state1: number;
  k: number;
}
export interface Pt3 {
  state: number;
  state1: number;
  state2: number;
  k: number;
}

export const pt1 = (k: number): Pt1 => ({ state: 0, k: f(k) });
export const pt2 = (k: number): Pt2 => ({ state: 0, state1: 0, k: f(k) });
export const pt3 = (k: number): Pt3 => ({ state: 0, state1: 0, state2: 0, k: f(k) });

export function pt1Apply(p: Pt1, input: number): number {
  p.state = f(p.state + f(p.k * f(f(input) - p.state)));
  return p.state;
}
export function pt2Apply(p: Pt2, input: number): number {
  p.state1 = f(p.state1 + f(p.k * f(f(input) - p.state1)));
  p.state = f(p.state + f(p.k * f(p.state1 - p.state)));
  return p.state;
}
export function pt3Apply(p: Pt3, input: number): number {
  p.state1 = f(p.state1 + f(p.k * f(f(input) - p.state1)));
  p.state2 = f(p.state2 + f(p.k * f(p.state1 - p.state2)));
  p.state = f(p.state + f(p.k * f(p.state2 - p.state)));
  return p.state;
}

/** filterGetNotchQ: a notch's Q from its centre and its lower cutoff [Hz]. */
export function notchQ(centre: number, cutoff: number): number {
  const c = f(centre);
  const k = f(cutoff);
  return f(f(c * k) / f(f(c * c) - f(k * k)));
}

/** sincosf_approx(π·freq·dt) → tan, as the SVF filters compute it. */
function svfTan(freq: number, dt: number): number {
  const x = f(f(PI_F * f(freq)) * f(dt));
  return f(sinApprox(x) / cosApprox(x));
}

/** State-variable Butterworth low-pass (svfLowpassFilter). */
export interface SvfLowpass {
  a1: number;
  a2: number;
  f: number;
  ic1: number;
  ic2: number;
}
const INV_BUTTERWORTH_Q = f(1.41421356237);

export function svfLowpass(freq: number, dt: number): SvfLowpass {
  const s: SvfLowpass = { a1: 0, a2: 0, f: 0, ic1: 0, ic2: 0 };
  svfLowpassUpdate(s, freq, dt);
  return s;
}
export function svfLowpassUpdate(s: SvfLowpass, freq: number, dt: number): void {
  const t = svfTan(freq, dt);
  const inv = f(1 / f(1 + f(t * f(t + INV_BUTTERWORTH_Q))));
  s.a1 = inv;
  s.a2 = f(t * inv);
  s.f = t;
}
export function svfLowpassApply(s: SvfLowpass, input: number): number {
  const v3 = f(f(input) - s.ic2);
  const v1 = f(f(s.a1 * s.ic1) + f(s.a2 * v3));
  const v2 = f(s.ic2 + f(s.f * v1));
  s.ic1 = f(f(2 * v1) - s.ic1);
  s.ic2 = f(f(2 * v2) - s.ic2);
  return v2;
}

/** State-variable notch (svfNotchFilter). */
export interface SvfNotch {
  a1: number;
  a2q: number;
  fq: number;
  ic1q: number;
  ic2: number;
}
export function svfNotch(freq: number, dt: number, q: number): SvfNotch {
  const s: SvfNotch = { a1: 0, a2q: 0, fq: 0, ic1q: 0, ic2: 0 };
  svfNotchUpdate(s, freq, dt, q);
  return s;
}
export function svfNotchUpdate(s: SvfNotch, freq: number, dt: number, Q: number): void {
  const t = svfTan(freq, dt);
  const q = f(1 / f(Q));
  const inv = f(1 / f(1 + f(t * f(t + q))));
  s.a1 = inv;
  s.a2q = f(f(t * inv) * q);
  s.fq = f(t * f(Q));
}
export function svfNotchApply(s: SvfNotch, input: number): number {
  const x = f(input);
  const v3 = f(x - s.ic2);
  const v1q = f(f(s.a1 * s.ic1q) + f(s.a2q * v3));
  const v2 = f(s.ic2 + f(s.fq * v1q));
  s.ic1q = f(f(2 * v1q) - s.ic1q);
  s.ic2 = f(f(2 * v2) - s.ic2);
  return f(x - v1q);
}

/** The RPM filter's notch on the three gyro axes at once (rpmNotch), with its weight. */
export interface RpmNotch {
  f: number;
  a1: number;
  a2: number;
  wq: number;
  ic1: Float64Array;
  ic2: Float64Array;
}
export function rpmNotch(freq: number, dt: number, Q: number, weight: number): RpmNotch {
  const s: RpmNotch = { f: 0, a1: 0, a2: 0, wq: 0, ic1: new Float64Array(3), ic2: new Float64Array(3) };
  rpmNotchUpdate(s, freq, dt, Q, weight);
  return s;
}
export function rpmNotchUpdate(s: RpmNotch, freq: number, dt: number, Q: number, weight: number): void {
  const t = svfTan(freq, dt);
  const q = f(1 / f(Q));
  const a1 = f(1 / f(1 + f(t * f(t + q))));
  s.f = t;
  s.a1 = a1;
  s.a2 = f(t * a1);
  s.wq = f(q * f(weight));
}
/** Filters the three values of `v` in place. */
export function rpmNotchApply(s: RpmNotch, v: Float64Array | Float32Array): void {
  for (let i = 0; i < 3; i++) {
    const v3 = f(f(v[i]!) - s.ic2[i]!);
    const v1 = f(f(s.a1 * s.ic1[i]!) + f(s.a2 * v3));
    const v2 = f(s.ic2[i]! + f(s.f * v1));
    s.ic1[i] = f(f(2 * v1) - s.ic1[i]!);
    s.ic2[i] = f(f(2 * v2) - s.ic2[i]!);
    v[i] = f(f(v[i]!) - f(s.wq * v1));
  }
}
