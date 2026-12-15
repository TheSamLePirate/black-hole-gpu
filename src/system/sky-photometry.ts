// The sky's photometry (15 Dec 2026, Sam: « rendre la luminosité du ciel réaliste et exposition automatique AAA : le fond du ciel,
// les étoiles, la Lune, les planètes, la Terre vue de la Lune, l'ISS… reproduire la vue de la Terre depuis la Lune d'Apollo 11 »).
//
// Before, the catalogue's stars and the Milky Way were drawn « kept on screen »: their radiance × 2^−EV (renderer.skyScale), the
// same on the image at any exposure — the sky of a dark night over a sunlit Moon, a day side seen from orbit, an Apollo
// photograph's black sky full of stars, ~10⁶ times (15 magnitudes) brighter than they are in daylight. The planets, drawn at their
// true flux beside them, were then 15 magnitudes too faint for them: Venus under Sirius.
//
// Now, in our universe, the sky has one absolute scale: the stars and the Milky Way exactly as the eye adapted to a dark night sees
// them (the exposure the meter gives the night's floor — NIGHT_ILLUMINANCE + EYE_ADAPTATION, ~1 lux — draws them as they were
// drawn), and with that one scale under any other exposure: 2^(EV − anchor) of their night's look — gone in daylight, in a sunlit
// scene (the Apollo and ISS photographs), appearing through the twilight, Venus first. The planets (sub-pixel points) get the same
// point gain as the catalogue's stars (POINT_GAIN: the night look's ratio to the physical flux, ~14 — a display's pixel spreads a
// point the eye's fovea gathers), faded out as a planet grows to half a pixel, where it is drawn as a resolved disc. Gargantua's
// universe keeps its sky on screen (the film's look; its exposures the disk's).
//
// The airless worlds' regolith (the Moon, Mercury, the rocky and icy moons, Mars): Lommel–Seeliger's local law with a phase
// function fitted to the Moon's measured integrated phase curve (Allen: V(α) = V(0) + 0.026 α + 4·10⁻⁹ α⁴, α in degrees): the
// full Moon −12.7, the quarter −10.1, as seen. Before: Hapke's opposition surge normalised at the quarter on top of the
// geometric albedo — the full Moon 0.7 mag, the quarter 1.5 mag too bright.
//
// The Earth's light on the Moon (earthshine): the Earth seen from the Moon, a Lambert sphere of geometric albedo EARTH_P at its
// phase, lights the Moon's night: ~10⁻⁴ of the sunlight near the new Moon (~10 lux) — the ashen light, the night side's ground seen
// from the Earth's sky and on the Moon.
//
// Pure functions (tests/sky-photometry.test.ts); the WGSL twins in trace.wgsl (regolithPhase, earthshine).

/** the light at the eye the sky's scale is set for: the night's floor, the eye's adaptation limit (renderer.ts NIGHT_ILLUMINANCE +
 *  EYE_ADAPTATION, over the full sunlight's) */
export const SKY_EYE_INCIDENT = 1e-7 + 1e-5;
/** the meter's grey: a 0.3 albedo under the light falling here shown at this (renderer.ts readMeter: m = 0.4 / incident) */
export const METER_GREY = 0.4;
export const METER_ALBEDO = 0.3;
/** the Sun's apparent V magnitude at 1 AU */
export const SUN_V_1AU = -26.74;
/** the catalogue's flux per 10^(−0.4 m), in the Milky Way map's units (renderer.ts STAR_FLUX_SCALE, scripts/build-sky.ts) */
export const STAR_FLUX_SCALE = 1 / 4250;

/**
 * The sky's scale in our universe [× the radiance it is drawn at]: the 2^−EV the sky was drawn « kept on screen » with, at the
 * exposure of the eye adapted to a dark night — lumSun the Sun's radiance in the scene's units (10^(logY(5772 K) − logY_ref)),
 * rSunOverAU (R☉ / 1 AU)² the dilution at 1 AU. The night's exposure is log2(METER_GREY / (METER_ALBEDO · E☉ · SKY_EYE_INCIDENT)),
 * E☉ = lumSun (R☉/AU)² the white's irradiance over π.
 */
export function skyAnchorScale(lumSun: number, dilution1AU: number): number {
  return (METER_ALBEDO * lumSun * dilution1AU * SKY_EYE_INCIDENT) / METER_GREY;
}
/** that exposure [EV] (log2 of the meter's m) */
export function skyAnchorEV(lumSun: number, dilution1AU: number): number {
  return -Math.log2(skyAnchorScale(lumSun, dilution1AU));
}

/**
 * The point gain [×]: the catalogue stars' drawn flux over their physical one under the sky's scale (renderer.ts pointScale at the
 * anchor) — independent of the scene's units: ½ · STAR_FLUX_SCALE · 10^(−0.4 SUN_V_1AU) · METER_ALBEDO · SKY_EYE_INCIDENT /
 * (METER_GREY · π) ≈ 14.1. bg, stars: the user's sky and stars brightness (1 by default).
 */
export function pointGain(bg = 1, stars = 1): number {
  return (0.5 * bg * stars * STAR_FLUX_SCALE * 10 ** (-0.4 * SUN_V_1AU) * METER_ALBEDO * SKY_EYE_INCIDENT) / (METER_GREY * Math.PI);
}

/** The stars' splat skipped under this exposure below the anchor [EV] (a day's sky, a sunlit scene: Sirius at 2^−13.5 of its
 *  night look, ~10⁻⁴ — nothing on the image); the old rule's 15.5 EV against the night's ~29 */
export const STARS_HIDDEN_BELOW = 13.5;

/** Lommel–Seeliger's integrated phase function (the disc's flux over the full disc's, α the phase angle [rad]) */
export function lsPhase(a: number): number {
  if (a <= 1e-6) return 1;
  if (a >= Math.PI - 1e-6) return 0;
  const h = a / 2;
  return 1 - Math.sin(h) * Math.tan(h) * Math.log(1 / Math.tan(a / 4));
}

/** The Moon's measured integrated phase curve over the full Moon's [×] (Allen: 0.026 α + 4·10⁻⁹ α⁴ mag, α in degrees) */
export function moonPhaseCurve(aDeg: number): number {
  const a = Math.min(Math.max(aDeg, 0), 170);
  return 10 ** (-0.4 * (0.026 * a + 4e-9 * a ** 4));
}

/**
 * The regolith's phase function [×, 1 at α = 0]: what Lommel–Seeliger's local law is multiplied by at the phase angle α [rad]
 * (the angle at the ground between the light's way and the eye's) for the disc's flux to follow the Moon's measured curve.
 */
export function regolithPhase(a: number): number {
  // (held at 170°: past it Allen's curve is not measured, and both go to 0 — the ground lit from behind, grazing)
  const c = Math.min(Math.max(a, 0), (170 * Math.PI) / 180);
  return moonPhaseCurve((c * 180) / Math.PI) / lsPhase(c);
}

/** the Earth's geometric albedo (V) */
export const EARTH_P = 0.367;

/** A Lambert sphere's integrated phase function (α [rad]) */
export function lambertPhase(a: number): number {
  return (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI;
}

/**
 * The Earth's light on the Moon over the sunlight there [×]: the Earth a Lambert sphere of geometric albedo EARTH_P at its phase
 * angle α [rad] (seen from the Moon: the angle at the Earth between the Sun and the Moon), of radius R at the distance D.
 */
export function earthshine(a: number, R: number, D: number): number {
  return EARTH_P * lambertPhase(a) * (R / D) ** 2;
}

// The ISS as a point (15 Dec 2026): its mesh (station.ts) drawn while it is half a pixel or more; smaller — from the ground, a few
// hundred km away and more —, a point of its magnitude among the catalogue's stars (renderer.ts issPoint: their spare slot, drawn
// by trace.wgsl shadeStars with their refraction, the air's and the clouds' dimming, the ground before it): −1.8 at 1 000 km half
// lit (photo/iss-pass.ts), a Lambert sphere's phase; at the point gain, faded as the stars' points are (ourPointGain) — the mesh
// takes over at half a pixel with the same flux.

/** the station's half size [m] (its truss 109 m) */
export const ISS_HALF = 54;

/** The ISS's V magnitude at range rangeKm [km], α [rad] the phase angle (at the station, between the Sun and the eye) */
export function issMagnitude(rangeKm: number, a: number): number {
  return -1.8 + 5 * Math.log10(rangeKm / 1000) - 2.5 * Math.log10(Math.max(Math.PI * lambertPhase(a), 1e-3));
}

/** How much fainter a point is drawn than at the full point gain [mag], ratio its radius over the pixel's (trace.wgsl
 *  ourPointGain: the gain faded out from ¼ to ½ pixel) */
export function pointFadeMag(ratio: number): number {
  const t = Math.min(Math.max((ratio - 0.25) / 0.25, 0), 1);
  return 2.5 * Math.log10(pointGain()) * t * t * (3 - 2 * t);
}

/** A float's IEEE half bits (round to nearest; the catalogue's magnitude and temperature words) */
export function halfBits(v: number): number {
  const f = new Float32Array([v]);
  const x = new Uint32Array(f.buffer)[0]!;
  const sign = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 0xff) - 127 + 15;
  const m = x & 0x7fffff;
  if (e <= 0) return sign | (e < -10 ? 0 : ((m | 0x800000) >> (1 - e + 13)) & 0x3ff);
  if (e >= 31) return sign | 0x7c00;
  const r = sign | (e << 10) | (m >> 13);
  return m & 0x1000 ? r + 1 : r;
}
/** WGSL's pack2x16float: x in the low half */
export function packHalf2(x: number, y: number): number {
  return (halfBits(x) | (halfBits(y) << 16)) >>> 0;
}

/** trace.wgsl pointFlux's points over a point's disc as seen, at a phase angle a: the lit part of the unit disc (x along the Sun's
 *  way, from the terminator −h cos a to the limb h, h = √(1 − y²)), 4 × 4 — Chebyshev across (y = −cos θ, θ even), even along —,
 *  each with its share of the area (Σ w = the lit part's area). A planet's flux × D² is then R² Σ L w — its sub-observer point alone
 *  is on its night side past a phase of 90° (a crescent Venus was black). `[x, y, w]`, the sphere's near side under (x, y). */
export function pointFluxLune(a: number): [number, number, number][] {
  const ca = Math.cos(a);
  const out: [number, number, number][] = [];
  for (let i = 0; i < 4; i++) {
    const th = (i + 0.5) * (Math.PI / 4);
    const y = -Math.cos(th),
      h = Math.sin(th),
      w = h * (1 + ca);
    for (let s = 0; s < 4; s++) out.push([-h * ca + (s + 0.5) * 0.25 * w, y, h * (Math.PI / 4) * 0.25 * w]);
  }
  return out;
}
