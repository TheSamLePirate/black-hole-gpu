// The lighthouses' beams in the air (docs/PLAN-PHARES-AAA.md PH5; Sam, 19 Dec 2026: « allumés », on by default): the light of a
// turning optic scattered once by the air's haze towards the eye. Each beam: a horizontal shaft from the lantern along the bearing its
// lens panel faces now (tower.ts beamAzimuths — the same instant lightAt shows the flash there), Gaussian across — its horizontal
// width the flash's share of the turn, ±2.5° in height —, its intensity the light's (its nominal range read by Allard's law, cd).
// The radiance along a ray of the eye (shaders/lighthouse-beams.wgsl, this file its reference): σ ∫ I(dir)·p(θ)·T / r² dt — σ = 3.912/V
// the haze's extinction (all of it scattering), p Henyey–Greenstein, T the transmittance from the lantern to the point and on to the
// eye. Integrated in the horizontal plane by the angle seen from the lantern (equiangular — Kulla & Fajardo 2012 —), only over ±3
// widths of the beam's axis: its few samples where the beam is, no noise. The relief's shadow on the beam not drawn; the Earth flat
// over the beams' reach (BEAM_REACH). Pure.

import { geodeticToCart, WGS84_A, WGS84_F } from "../../system/ellipsoid";
import { COLOUR_RGB } from "./character";
import { type LampView, lightFacing, lightPlace, unitLuminance } from "./lamps";
import type { Lighthouse } from "./tiles";
import { beamAzimuths } from "./tower";

type V3 = [number, number, number];

/** the lighthouses whose beams are drawn: the MAX_BEAM_LIGHTHOUSES seen brightest within BEAM_REACH [m]; MAX_BEAMS beams at most */
export const BEAM_REACH = 40_000;
export const MAX_BEAM_LIGHTHOUSES = 4;
export const MAX_BEAMS = 12;
/** the beam's half-height (Gaussian σ) [rad]: a Fresnel lens's vertical spread */
export const BEAM_SIGMA_V = (2.5 * Math.PI) / 180;
/** its narrowest half-width [rad] */
export const BEAM_SIGMA_H_MIN = (0.5 * Math.PI) / 180;
/** the haze's asymmetry (Henyey–Greenstein) */
export const HAZE_G = 0.6;
/** samples a beam a ray */
export const BEAM_SAMPLES = 8;
/** a ray meeting nothing: its reach [m] */
export const SKY_REACH = 60_000;

/** A beam: on the camera's axes (relative to the view's origin [m], as the lamps), its lantern, its axis and the up there (unit), its
 *  intensity [cd], its colour (luminance 1), its Gaussian half-width and half-height [rad]. */
export interface Beam {
  id: string;
  o: V3;
  axis: V3;
  up: V3;
  intensity: number;
  rgb: V3;
  sh: number;
  sv: number;
  /** the lantern's height over the sea [m] (the sea under the beam: a plane there, BEAM_REACH being short) */
  h: number;
}

/** the extinction of the haze [1/m] from the meteorological visibility [m] (Koschmieder: 2 % contrast) */
export const hazeSigma = (visibility: number) => 3.912 / Math.max(visibility, 50);

const D = Math.PI / 180;

/** The beams now of the lighthouses about the eye: their turning optics' (a fixed or occulting light sends none), each beam kept
 *  where its light shows (a sector's, not an obscured one). `t` the game's clock [s]. */
export function lighthouseBeams(about: readonly { l: Lighthouse; d: number }[], V: LampView, o: { t: number; visibility: number }): Beam[] {
  const sigma = hazeSigma(o.visibility);
  const picked: { l: Lighthouse; score: number; beams: { azimuth: number; colour: number; width: number }[]; I: number }[] = [];
  for (const { l, d } of about) {
    if (!l.lit || d > BEAM_REACH) continue;
    const main = l.lights.find((x) => !x.obscured && x.ch.rotating);
    if (!main) continue;
    const beams = beamAzimuths(main.ch, o.t + l.phase).filter((b) => lightFacing(l.lights, b.azimuth) === main);
    if (!beams.length) continue;
    const r = Math.max(d, 50);
    picked.push({ l, beams, I: main.intensity, score: (main.intensity * Math.exp(-sigma * r)) / (r * r) });
  }
  picked.sort((a, b) => b.score - a.score);
  const out: Beam[] = [];
  for (const p of picked.slice(0, MAX_BEAM_LIGHTHOUSES)) {
    const l = p.l;
    const T = V.tower?.(l.id);
    const P = lightPlace(l, V.geoid, T?.focal ?? l.focal);
    const la = l.lat * D,
      lo = l.lon * D;
    const up: V3 = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    const east: V3 = [-Math.sin(lo), Math.cos(lo), 0];
    const north: V3 = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
    const ch = l.lights.find((x) => !x.obscured && x.ch.rotating)!.ch;
    for (const b of p.beams) {
      if (out.length >= MAX_BEAMS) break;
      const c = Math.cos(b.azimuth * D),
        s = Math.sin(b.azimuth * D);
      const axis: V3 = [north[0] * c + east[0] * s, north[1] * c + east[1] * s, north[2] * c + east[2] * s];
      out.push({
        id: l.id,
        o: V.toCam([P[0] - V.p0[0], P[1] - V.p0[1], P[2] - V.p0[2]]),
        axis: V.toCam(axis),
        up: V.toCam(up),
        intensity: p.I,
        rgb: unitLuminance(COLOUR_RGB[ch.colours[b.colour] ?? ch.colours[0] ?? "W"]),
        // (the flash's width the beam's full width at its 1/e² — the light seen « on » while it passes)
        sh: Math.max(((b.width / 2) * D) / 1.2, BEAM_SIGMA_H_MIN),
        sv: BEAM_SIGMA_V,
        h: T?.focal ?? l.focal,
      });
    }
  }
  return out;
}

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** Henyey–Greenstein's phase [1/sr] */
export function phaseHG(cos: number, g = HAZE_G): number {
  return (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * cos) ** 1.5);
}

/** The beams' radiance [cd/m²] along a ray of the eye (from the camera's origin, unit direction `d`, up to `tmax` [m] — the scene's
 *  depth), per colour — what lighthouse-beams.wgsl computes a pixel. `sigma` the haze's extinction [1/m]; `eye` the eye's offset from
 *  the view's origin. The sea under each beam met analytically (a plane at its level under the lantern): the depth stops the ray
 *  only where what it meets stands over the sea (3 m, and 0.3 % of its distance) — land, a ship —; the sea's own depth, coarse far
 *  out and on the curved sea, cut the beam in blocks along the horizon (e2e phares-nuit, 19 Dec 2026). Two steps (the e2e's black wedge over the lamp, a beam along the ray): the beam's window seen from the lantern
 *  in the horizontal plane (±3 widths) as a stretch of the ray, then over it equiangular samples about the lantern in space (its
 *  1/r² where it peaks); the beam's profile read from the true angles. */
export function beamRadiance(beams: readonly Beam[], d: V3, tmax: number, sigma: number, eye: V3 = [0, 0, 0]): V3 {
  const out: V3 = [0, 0, 0];
  for (const b of beams) {
    const O: V3 = [b.o[0] - eye[0], b.o[1] - eye[1], b.o[2] - eye[2]];
    const U = b.up;
    // (the ray and the lantern in the horizontal plane at the lantern)
    const du = dot(d, U);
    const dh: V3 = [d[0] - U[0] * du, d[1] - U[1] * du, d[2] - U[2] * du];
    const s = Math.hypot(...dh);
    if (s < 1e-4) continue;
    const e: V3 = [dh[0] / s, dh[1] / s, dh[2] / s];
    const ou = dot(O, U);
    // (the sea's reach on this ray, under the beam)
    const heye = b.h - ou;
    const tSea = du < -1e-6 && heye > 0 ? heye / -du : Infinity;
    // (what the depth meets: over the sea's plane by 3 m and 0.3 % of its distance, and half the eye's height (a coarse texel of the sea, its depth a nearer row's, meets the plane at most at the eye's height) — land, a ship —, it stops the ray; else it is the
    // sea — curving away under the plane far out —, met on the plane)
    const over = heye + du * tmax > Math.max(3 + 0.003 * tmax, 0.5 * heye);
    const tb = tmax < SKY_REACH && over ? tmax : Math.min(tSea, SKY_REACH);
    const Ph: V3 = [-O[0] + U[0] * ou, -O[1] + U[1] * ou, -O[2] + U[2] * ou];
    const tau0 = -dot(Ph, e);
    const N: V3 = [Ph[0] + tau0 * e[0], Ph[1] + tau0 * e[1], Ph[2] + tau0 * e[2]];
    const nl = Math.hypot(...N);
    const Dh = Math.max(nl, 1e-3);
    // (its side: the perpendicular's, else — the line through the lantern — the right of the ray)
    const n: V3 =
      nl > 1e-3 ? [N[0] / nl, N[1] / nl, N[2] / nl] : [U[1] * e[2] - U[2] * e[1], U[2] * e[0] - U[0] * e[2], U[0] * e[1] - U[1] * e[0]];
    const thA = Math.atan2(dot(b.axis, e), dot(b.axis, n));
    // (1) the window: ±3 widths about the axis seen from the lantern, as a stretch [tA, tB] of the ray (its ends clamped — a line
    // through the lantern sends them to ±∞)
    const E = Math.PI / 2 - 1e-6;
    const w0 = Math.max(thA - 3 * b.sh, -E),
      w1 = Math.min(thA + 3 * b.sh, E);
    if (!(w1 > w0)) continue;
    // (a window reaching ±90°: the ray's end that way)
    const tA = w0 <= -E ? 0 : Math.max((tau0 + Dh * Math.tan(w0)) / s, 0),
      tB = w1 >= E ? tb : Math.min((tau0 + Dh * Math.tan(w1)) / s, tb);
    if (!(tB > tA)) continue;
    // (2) the beam's height: ±3 heights seen from the lantern — |vu| ≤ k·|vh|, a quadratic in t: one stretch, two (the ray over or
    // under the lantern, steep there) or none
    const k = Math.tan(3 * b.sv);
    const Oh: V3 = [O[0] - U[0] * ou, O[1] - U[1] * ou, O[2] - U[2] * ou];
    const qa = du * du - k * k * s * s,
      qb = -2 * (du * ou - k * k * dot(dh, Oh)),
      qc = ou * ou - k * k * dot(Oh, Oh);
    const pieces = heightStretches(qa, qb, qc, tA, tB);
    // (3) over each, equiangular samples about the lantern in space: the 1/r² sampled where it peaks (the beam along the ray)
    const delta = dot(O, d);
    const D3 = Math.max(Math.hypot(O[0] - delta * d[0], O[1] - delta * d[1], O[2] - delta * d[2]), 1);
    let L = 0;
    for (const [p0, p1] of pieces) {
      const a0 = Math.atan((p0 - delta) / D3),
        a1 = Math.atan((p1 - delta) / D3);
      const K = BEAM_SAMPLES / pieces.length;
      let acc = 0;
      for (let j = 0; j < K; j++) {
        const al = a0 + ((j + 0.5) / K) * (a1 - a0);
        const t = delta + D3 * Math.tan(al);
        const v: V3 = [t * d[0] - O[0], t * d[1] - O[1], t * d[2] - O[2]];
        const r = Math.max(Math.hypot(...v), 1);
        const vu = dot(v, U);
        const el = Math.asin(Math.min(Math.max(vu / r, -1), 1));
        // (the azimuth off the axis: the true one)
        const vh = Math.max(Math.hypot(v[0] - U[0] * vu, v[1] - U[1] * vu, v[2] - U[2] * vu), 1e-6);
        const az = Math.acos(Math.min(Math.max(dot(v, b.axis) / vh, -1), 1));
        const prof = Math.exp(-((az / b.sh) ** 2) - (el / b.sv) ** 2);
        acc += prof * phaseHG(-dot(v, d) / r) * Math.exp(-sigma * (r + t));
      }
      // (∫ f/r² dt = ∫ f dα / D3)
      L += (sigma * b.intensity * acc * (a1 - a0)) / K / D3;
    }
    out[0] += b.rgb[0] * L;
    out[1] += b.rgb[1] * L;
    out[2] += b.rgb[2] * L;
  }
  return out;
}

/** Where a·t² + b·t + c ≤ 0 within [t0, t1]: no stretch, one, or two (the BEAM_SAMPLES shared between them). */
export function heightStretches(a: number, b: number, c: number, t0: number, t1: number): [number, number][] {
  const out: [number, number][] = [];
  const add = (x: number, y: number) => {
    const p = Math.max(x, t0),
      q = Math.min(y, t1);
    if (q > p) out.push([p, q]);
  };
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) < 1e-12) {
      if (c <= 0) add(t0, t1);
    } else if (b > 0) add(-Infinity, -c / b);
    else add(-c / b, Infinity);
    return out;
  }
  const disc = b * b - 4 * a * c;
  if (disc <= 0) {
    if (a < 0) add(t0, t1);
    return out;
  }
  const sq = Math.sqrt(disc);
  const r1 = Math.min((-b - sq) / (2 * a), (-b + sq) / (2 * a)),
    r2 = Math.max((-b - sq) / (2 * a), (-b + sq) / (2 * a));
  if (a > 0) add(r1, r2);
  else {
    add(-Infinity, r1);
    add(r2, Infinity);
  }
  return out;
}

/** a body-fixed point of a place [°] and height over the ellipsoid [m] (the tests' helper) */
export function placeOf(lat: number, lon: number, h: number): V3 {
  return geodeticToCart(WGS84_A, WGS84_F, lat * D, lon * D, h) as V3;
}
