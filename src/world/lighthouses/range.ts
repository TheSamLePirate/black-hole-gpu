// A lighthouse's range (docs/PLAN-PHARES-AAA.md PH1): how bright it arrives at the eye, and whether it is above the horizon.
//
// Luminous range (IALA Recommendation E-200-2, Allard's law): the lists give the NOMINAL range D — the distance [nmi] the light
// is seen at night by an observer in a meteorological visibility of 10 nmi, its illuminance there the threshold E_t = 0.2 µlux.
// That fixes its intensity I = 3.43·10⁶ · E_t · D² · 0.05^(−D/10) [cd] (D in nmi; 3.43·10⁶ = 1852², the nmi in metres squared).
// At a distance d [m] in a visibility V [m] the eye then receives E = I · 0.05^(d/V) / d² [lux] (Koschmieder's 5 % contrast for
// the visibility — the IALA's — Allard's T = 0.05^(1/V)). Under the threshold the light is not seen; well over it, it dazzles.
//
// Geographic range: the light hidden below the sea's horizon. With the atmosphere's mean refraction (k ≈ 0.13: the lists' own
// 2.03 √h nmi, h in m), the horizon of a height h lies at √(2 R h / (1 − k)). The game culls by it with a margin; the image's own
// depth (the drawn sea, relief, capes, buildings) is what hides a lamp in the end (traffic-lights.wgsl `hidden`).
//
// Pure (tests/lighthouses-range.test.ts).

/** the night threshold of illuminance at the eye [lux] (IALA E-200-2) */
export const E_THRESHOLD = 2e-7;
/** the nautical mile [m] */
export const NMI = 1852;
/** the visibility the nominal range is defined for [m] (10 nmi) */
export const NOMINAL_VISIBILITY = 10 * NMI;
/** the Earth's mean radius for the horizon [m] and the mean refraction's coefficient */
const R_EARTH = 6_371_000;
export const K_REFRACTION = 0.13;

/** The intensity [cd] of a light of nominal range D [nmi]. */
export function intensityOfNominal(Dnmi: number): number {
  if (!(Dnmi > 0)) return 0;
  return 3.43e6 * E_THRESHOLD * Dnmi * Dnmi * 0.05 ** (-Dnmi / 10);
}

/** The nominal range [nmi] of a light of intensity I [cd] (the inverse, by bisection: monotone in D). */
export function nominalOfIntensity(I: number): number {
  if (!(I > 0)) return 0;
  let lo = 0,
    hi = 200;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (intensityOfNominal(m) < I) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** The illuminance at the eye [lux] of a light of intensity I [cd] at d [m] in a visibility V [m]. */
export function illuminanceAt(I: number, d: number, V: number): number {
  const dd = Math.max(d, 1);
  return (I * 0.05 ** (dd / Math.max(V, 1))) / (dd * dd);
}

/** The luminous range [m]: where the illuminance falls to the threshold in a visibility V [m] (bisection). */
export function luminousRange(I: number, V: number, threshold = E_THRESHOLD): number {
  if (!(I > 0)) return 0;
  let lo = 1,
    hi = 400_000;
  if (illuminanceAt(I, hi, V) >= threshold) return hi;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (illuminanceAt(I, m, V) >= threshold) lo = m;
    else hi = m;
  }
  return lo;
}

/** The distance to the sea's horizon [m] of a height h [m over the sea], with the mean refraction. */
export function horizonDistance(h: number): number {
  return Math.sqrt((2 * R_EARTH * Math.max(h, 0)) / (1 - K_REFRACTION));
}

/** The geographic range [m]: the light's focal height H and the eye's h, both over the sea [m]. */
export function geographicRange(H: number, h: number): number {
  return horizonDistance(H) + horizonDistance(h);
}

/** An illuminance [lux] as a star's apparent magnitude (the Sun's −26.74 at 1 AU for 127 000 lux: 1 lux ≈ −13.98). */
export function magnitudeOf(E: number): number {
  return -13.98 - 2.5 * Math.log10(Math.max(E, 1e-30));
}
