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

/** The beams' radiance [cd/m²] along a ray of the eye (from the camera's origin, unit direction `d`, up to `tmax` [m]), per colour —
 *  what lighthouse-beams.wgsl computes a pixel. `sigma` the haze's extinction [1/m]; `eye` the eye's offset from the view's origin. */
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
    const Ph: V3 = [-O[0] + U[0] * ou, -O[1] + U[1] * ou, -O[2] + U[2] * ou];
    const tau0 = -dot(Ph, e);
    const N: V3 = [Ph[0] + tau0 * e[0], Ph[1] + tau0 * e[1], Ph[2] + tau0 * e[2]];
    const Dh = Math.max(Math.hypot(...N), 1);
    const n: V3 = [N[0] / Dh, N[1] / Dh, N[2] / Dh];
    const thA = Math.atan2(dot(b.axis, e), dot(b.axis, n));
    const lo = Math.max(Math.atan(-tau0 / Dh), thA - 3 * b.sh),
      hi = Math.min(Math.atan((tmax * s - tau0) / Dh), thA + 3 * b.sh);
    if (!(hi > lo)) continue;
    let acc = 0;
    for (let k = 0; k < BEAM_SAMPLES; k++) {
      const th = lo + ((k + 0.5) / BEAM_SAMPLES) * (hi - lo);
      const t = (tau0 + Dh * Math.tan(th)) / s;
      const v: V3 = [t * d[0] - O[0], t * d[1] - O[1], t * d[2] - O[2]];
      const r = Math.max(Math.hypot(...v), 1);
      const el = Math.asin(Math.min(Math.max(dot(v, U) / r, -1), 1));
      const prof = Math.exp(-(((th - thA) / b.sh) ** 2) - (el / b.sv) ** 2);
      const ph = phaseHG(-dot(v, d) / r);
      const ct = Math.cos(th);
      acc += ((prof * ph * Math.exp(-sigma * (r + t))) / (r * r)) * (Dh / (s * ct * ct));
    }
    const L = (sigma * b.intensity * acc * (hi - lo)) / BEAM_SAMPLES;
    out[0] += b.rgb[0] * L;
    out[1] += b.rgb[1] * L;
    out[2] += b.rgb[2] * L;
  }
  return out;
}

/** a body-fixed point of a place [°] and height over the ellipsoid [m] (the tests' helper) */
export function placeOf(lat: number, lon: number, h: number): V3 {
  return geodeticToCart(WGS84_A, WGS84_F, lat * D, lon * D, h) as V3;
}
