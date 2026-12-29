// The lighthouses' lights on the sea (docs/PLAN-PHARES-AAA.md, Sam 19 Dec 2026: « la lumière des phares doit se refléter sur la
// mer »): each lamp's glitter path — its light mirrored by the wave facets between it and the eye, a streak drawn out towards the
// eye, broad in a wind, narrow on a calm sea —, as the Sun's glint on the sea is modelled: Cox and Munk's slopes (isotropic
// Gaussian, variance 0.003 + 0.00512·U₁₀, the weather's wind at 10 m), Schlick's Fresnel for water, Smith's shadowing of the
// Beckmann slopes. A lamp is a point: its intensity I [cd] lights the facets at E = I/R²; the radiance sent to the eye
//   L = ρ(v·h) · E · p(h) · G / (4 μv cos⁴β)       [cd/m²]
// (h the half vector of the eye's and the lamp's directions, β its tilt from the sea's normal, μv the eye's cosine), dimmed by the
// haze on both legs (e^{−σ(R + t)}). The sea: a sphere through the sea level under the eye (its local radius of curvature) met
// analytically; the scene's depth stops the ray only where what it meets stands over the sea (land, a ship) — as the beams'.
// A lamp in its eclipse sends nothing (its flashes reflected in step); its intensity is the one it sends the eye (the glitter path
// lies between the two: within a few degrees of that bearing). lighthouse-glints.wgsl is its mirror, but for the waves
// it reads in the scene's depth near the eye (waveAt); tests/lighthouses-glints.test.ts.

import { WGS84_A, WGS84_F } from "../../system/ellipsoid";
import { BEAM_SIGMA_V } from "./beams";
import type { Lamp } from "./lamps";

type V3 = [number, number, number];

/** the lamps reflected at most (the brightest at the eye) */
export const MAX_GLINTS = 8;
/** the scene's depth beyond this is the sky's [m] (lighthouse-beams.wgsl SKY_REACH) */
export const GLINT_SKY_REACH = 60_000;

export interface Glint {
  /** the lamp on the camera's axes, relative to the view's origin [m] */
  o: V3;
  /** its intensity towards the eye now [cd] (0: not kept) */
  cd: number;
  /** its colour, luminance 1 */
  rgb: V3;
}

/** The sea under the eye: its normal on the camera's axes, the eye's height over it [m], its radius [m], the slopes' variance. */
export interface GlintSea {
  up: V3;
  h: number;
  R: number;
  slope2: number;
}

/** Cox and Munk's slope variance (isotropic, clean sea) for the wind at 10 m [m/s]; a dead calm keeps a little swell. */
export function slopeVariance(u10: number): number {
  return 0.003 + 0.00512 * Math.max(u10, 1);
}

/** The sea's local radius of curvature at a geodetic latitude [m] (Gauss: √(M·N) on WGS84). */
export function seaRadius(latDeg: number): number {
  const e2 = WGS84_F * (2 - WGS84_F);
  const s = Math.sin((latDeg * Math.PI) / 180);
  const w = 1 - e2 * s * s;
  return (WGS84_A * Math.sqrt(1 - e2)) / w;
}

/** The lamps reflected: the brightest MAX_GLINTS showing now, their intensity [cd] from their illuminance at the eye (the haze
 *  taken back out: E·d²·e^{σd}). */
export function lighthouseGlints(lamps: readonly Lamp[], sigma: number): Glint[] {
  const out: Glint[] = [];
  for (const l of lamps) {
    if (!(l.lux > 0)) continue;
    out.push({ o: l.at, cd: l.lux * l.distance * l.distance * Math.exp(Math.min(sigma * l.distance, 60)), rgb: l.rgb });
    if (out.length >= MAX_GLINTS) break;
  }
  return out;
}

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** Smith's Λ for Beckmann slopes of variance m² at cosine μ (Walter et al.'s rational fit). */
function smithLambda(mu: number, m2: number): number {
  const a = mu / Math.sqrt(m2 * Math.max(1 - mu * mu, 1e-9));
  return a >= 1.6 ? 0 : (1 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);
}

/** What a Fresnel lens sends down at an angle of sine `s` under its level sheet, of what goes level: a hundredth at the least, strayed. */
export const sheetShare = (s: number) => Math.max(Math.exp(-0.5 * (s / BEAM_SIGMA_V) ** 2), 0.01);

/** Where a ray of the eye meets the sea: its distance [m], or Infinity (over the horizon). `eye` the eye's offset from the view's
 *  origin. Written without the Earth's radius squared (f32 in the shader): c = 2R·h' + h'², b = (R + h')·(d·up) + d·eye. */
export function seaHit(sea: GlintSea, d: V3, eye: V3 = [0, 0, 0]): number {
  const hp = sea.h + dot(eye, sea.up);
  if (!(hp > 0)) return Infinity;
  const du = dot(d, sea.up);
  const b = (sea.R + hp) * du;
  const c = 2 * sea.R * hp + hp * hp;
  const disc = b * b - c;
  if (!(b < 0) || disc < 0) return Infinity;
  return c / (-b + Math.sqrt(disc));
}

/** The glitter's radiance [cd/m²] along a ray of the eye (unit `d` on the camera's axes) whose scene depth is `tmax` [m] — what
 *  lighthouse-glints.wgsl computes a pixel. */
export function glintRadiance(glints: readonly Glint[], sea: GlintSea, d: V3, tmax: number, sigma: number, eye: V3 = [0, 0, 0]): V3 {
  const out: V3 = [0, 0, 0];
  const t = seaHit(sea, d, eye);
  if (!Number.isFinite(t)) return out;
  // (what the depth meets nearer stops the ray where it stands over the sea: 3 m and 0.3 % of its distance — the sea's own depth,
  // coarse far out, is the sea)
  const du = dot(d, sea.up);
  const hp = sea.h + dot(eye, sea.up);
  if (tmax < GLINT_SKY_REACH && tmax < t) {
    const over = hp + du * tmax + (tmax * tmax) / (2 * sea.R);
    if (over > 3 + 0.003 * tmax) return out;
  }
  // (the point met, the sea's normal there — the up of the eye's sea turned by the arc —, the eye's direction)
  const P: V3 = [eye[0] + t * d[0], eye[1] + t * d[1], eye[2] + t * d[2]];
  const nr: V3 = [
    sea.up[0] + (P[0] + sea.up[0] * sea.h) / sea.R,
    sea.up[1] + (P[1] + sea.up[1] * sea.h) / sea.R,
    sea.up[2] + (P[2] + sea.up[2] * sea.h) / sea.R,
  ];
  const nl = Math.hypot(...nr);
  const n: V3 = [nr[0] / nl, nr[1] / nl, nr[2] / nl];
  const v: V3 = [-d[0], -d[1], -d[2]];
  const mv = dot(v, n);
  if (!(mv > 0)) return out;
  const m2 = sea.slope2;
  for (const g of glints) {
    const Lv: V3 = [g.o[0] - P[0], g.o[1] - P[1], g.o[2] - P[2]];
    const R = Math.hypot(...Lv);
    if (!(R > 1)) continue;
    const l: V3 = [Lv[0] / R, Lv[1] / R, Lv[2] / R];
    const ml = dot(l, n);
    if (!(ml > 0)) continue;
    const hs: V3 = [v[0] + l[0], v[1] + l[1], v[2] + l[2]];
    const hl = Math.hypot(...hs);
    if (!(hl > 1e-6)) continue;
    const h: V3 = [hs[0] / hl, hs[1] / hl, hs[2] / hl];
    const cb = dot(h, n);
    if (!(cb > 0)) continue;
    const cb2 = cb * cb;
    const tan2 = (1 - cb2) / cb2;
    const p = Math.exp(-tan2 / m2) / (Math.PI * m2);
    const vh = Math.max(dot(v, h), 0);
    const rho = 0.02 + 0.98 * (1 - vh) ** 5;
    const G = 1 / (1 + smithLambda(mv, m2) + smithLambda(ml, m2));
    const L = (rho * ((g.cd * sheetShare(ml)) / (R * R)) * p * G * Math.exp(-sigma * (R + t))) / (4 * mv * cb2 * cb2);
    out[0] += g.rgb[0] * L;
    out[1] += g.rgb[1] * L;
    out[2] += g.rgb[2] * L;
  }
  return out;
}

/** The sea under the eye for the glints: the geodetic up on the camera's axes (`toCam` of a body-fixed direction), the eye's
 *  height over the sea [m], the wind at 10 m [m/s]. Null with the eye under the sea. */
export function glintSea(latDeg: number, lonDeg: number, eyeMsl: number, u10: number, toCam: (v: V3) => V3): GlintSea | null {
  if (!(eyeMsl > 0.5)) return null;
  const la = (latDeg * Math.PI) / 180,
    lo = (lonDeg * Math.PI) / 180;
  const up = toCam([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]);
  const ul = Math.hypot(...up);
  return { up: [up[0] / ul, up[1] / ul, up[2] / ul], h: eyeMsl, R: seaRadius(latDeg), slope2: slopeVariance(u10) };
}
