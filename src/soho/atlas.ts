// SOHO's launcher, the Atlas IIAS AC-121 (Atlas, four Castor IVA, Centaur): what it measures, what it weighs, what pushes it and when.
// Pure data and arithmetic, in SI, read by the ascent's builder (scripts/build-soho-ascent.ts), the model's (build-atlas-model.ts) and
// the game (soho/rocket.ts).
//
// Sources:
//  - AMPG: "Atlas Mission Planner's Guide", rev. 3, General Dynamics (DTIC ADA258845): fig. 1-1 (sizes, masses, thrusts), table 2-2
//    (a typical geostationary transfer flight's sequence), fig. 2-22 (its ascent), fig. 4-1 (the large fairing), 5-8 to 5-13 (pad 36B).
//  - FILM: NASA's film of this very launch (soho.nascom.nasa.gov/about/images/SOHO_launch_320.mov), its commentary the telemetry read
//    aloud: the solids' light and the calls give this flight's own times, to half a second.
//  - NASA's launch page: 47.4 m, 236 268 kg at the lift-off. Photographs KSC-95PC-1746 to 1748, PL95C-11578 to 11596: the look.
//  - Short & Behuncik 1996 (NASA/GSFC): the lift-off's instant; "approximately" 10 min of ascent, 74 min of coast, 118 s of burn.
// The flight's own report (ATS-96-008) is not public: what no source gives is computed, and said to be (SOURCE).

/** Pad 36B: the rocket's place (geodetic, WGS84, within 5 m: NAIP's 2010 aerial against AMPG fig. 5-8); heights over the sea [m]: the ground,
 *  the launch building's deck 20 ft above it (fig. 5-13), the engines' exits — the tower's arms meet the rocket where they do on the photographs
 *  (PL95C-11578) and in fig. 5-10 with 1.8 m under them —; the way its ramp climbs and its flames leave [°] */
export const PAD_36B = { lat: 28.46834, lon: -80.54102, ground: 2.7, deck: 8.8, base: 10.6, axis: 28 };

/** Stations up the rocket from its engines' exits [m] */
export const STATION = {
  srb: 0.5,
  /** the booster section's top, the tank's bottom */
  thrust: 4.6,
  tank: 4.6,
  isa: 24.9,
  centaur: 28.86,
  fairing: 34.74,
  cylinder: 35.81,
  cone: 40.0,
  cap: 45.54,
  nose: 46.96,
};
/** A station's x in the probe's frame (soho/parts.ts: x up the nose): the Centaur's front, 1.6 m under the probe's origin, is station 35.86 */
export const stationX = (s: number) => s - 37.46;
/** Radii [m]: the tanks, the fairing, a Castor; how far a Castor's axis stands from the rocket's, how far from ±z each pair opens [rad] */
export const RADIUS = { tank: 1.525, fairing: 2.12, srb: 0.51, srbAt: 2.22, srbSpread: (20 * Math.PI) / 180 };
export const SRB_LENGTH = 11.28;
/** Its engines' exits [m, station and offsets]: the two boosters on ±y, the sustainer between them, the Castors about ±z, the two pairs lit together
 *  (0 and 2, 1 and 3) each across the rocket */
export const srbAngle = (k: number) => ((k < 2 ? 1 : -1) * Math.PI) / 2 + (k === 0 || k === 2 ? -1 : 1) * RADIUS.srbSpread;

const G0 = 9.80665;
/** The masses [kg]. The lift-off's total is NASA's; what is left of it once the published masses are taken is the empty Atlas, shared
 *  between its booster package and its tank as the acceleration after the package's fall shows (AMPG fig. 2-22: 0.87 g) */
export const MASS = {
  srb: 11_560,
  srbPropellant: 10_100,
  propellant: 156_240,
  boosterPackage: 3_400,
  atlas: 6_900,
  interstage: 480,
  centaurPropellant: 16_780,
  centaur: 2_130,
  fairing: 2_090,
  soho: 1_864,
  adapter: 60,
};
export const LIFTOFF_MASS =
  4 * MASS.srb +
  MASS.propellant +
  MASS.boosterPackage +
  MASS.atlas +
  MASS.interstage +
  MASS.centaurPropellant +
  MASS.centaur +
  MASS.fairing +
  MASS.soho +
  MASS.adapter;

/** An engine: its thrust at the sea's level and in the void [N], its flow [kg/s] — the sea's from the guide, the void's impulse from the
 *  published 2 093 and 386 kN of the MA-5A */
const engine = (sea: number, ispSea: number, ispVac: number) => {
  const flow = sea / (ispSea * G0);
  return { sea, vac: flow * ispVac * G0, flow };
};
export const ENGINES = {
  /** the MA-5A's booster package, its two chambers together */
  booster: engine(1_841e3, 263.8, 299),
  sustainer: engine(269e3, 220.4, 316),
  /** a Castor IVA, its mean (its own curve: castor()) */
  castor: engine(433.6e3, 229, 265),
  /** two RL10A-4 with their extended bells */
  centaur: { sea: 0, vac: 185.1e3, flow: 185.1e3 / (449 * G0) },
};
export type EngineName = keyof typeof ENGINES;
const P0 = 101_325;
/** Its thrust [N] against the pressure outside [Pa] */
export const thrustOf = (e: EngineName, p: number) => {
  const E = ENGINES[e];
  return E.sea ? E.vac - ((E.vac - E.sea) * p) / P0 : E.vac;
};

/** How long a Castor burns before its thrust falls [s], then falls [s] */
export const CASTOR = { burn: 53.5, tail: 3.2 };
/** A Castor's thrust `t` seconds after its lighting, a share of its mean: a quick rise, a slow fall from 1.03 to 0.89, the tail. Its
 *  integral is its propellant's (tests/soho-atlas.test.ts) */
export function castor(t: number): number {
  if (t <= 0 || t >= CASTOR.burn + CASTOR.tail) return 0;
  const body = 1.03 - 0.14 * Math.min(1, t / CASTOR.burn);
  const x = (t - CASTOR.burn) / CASTOR.tail;
  return body * Math.min(1, t / 0.25) * (x > 0 ? (1 - x) ** 2 : 1);
}

/**
 * The flight's instants [s from the lift-off]. `film`: this flight's own, seen or called on NASA's film. The others, with no source for this
 * flight, are computed by its ascent (assets/soho/ascent.bin's head) or keep the typical flight's spacing (AMPG table 2-2).
 */
export const SEQUENCE = {
  /** the liquid engines lit, held down until they push enough; the typical flight's */
  engines: -2.6,
  castor12: -0.5,
  liftoff: 0,
  /** (film: their light falls from 55.7 to 58) */
  castor34: 61.6,
  drop12: 75.1,
  drop34: 121.8,
  /** the booster engines off at 5.2 g, their package gone after it */
  packageAfter: 3.1,
  fairing: 220.6,
  /** the propellant out, then the parting, then the Centaur lit */
  partAfter: 2,
  centaurAfter: 13,
};
/** The booster engines are cut at this acceleration [m/s²] (AMPG § 2.2.1: 5.2 g for the IIAS) */
export const BECO_G = 5.2 * G0;

/** The rocket's drag area [m²] by the Mach number: its fairing's section, the Castors' while they are there. Its coefficients are set so
 *  that the typical ascent of AMPG fig. 2-22 comes out (tests/soho-atlas.test.ts) */
export function dragArea(mach: number, castors: number): number {
  const m = mach;
  const cd = m < 0.7 ? 0.32 : m < 1.15 ? 0.32 + (0.34 * (m - 0.7)) / 0.45 : m < 4 ? 0.66 - (0.38 * (m - 1.15)) / 2.85 : 0.28;
  return cd * (Math.PI * RADIUS.fairing ** 2 + castors * Math.PI * RADIUS.srb ** 2);
}

/** The US Standard Atmosphere 1976 at a height over the sea [m]: pressure [Pa], density [kg/m³], speed of sound [m/s] */
export function air(h: number): { p: number; rho: number; a: number } {
  const L = [
    [0, 288.15, 101325, -6.5e-3],
    [11000, 216.65, 22632.1, 0],
    [20000, 216.65, 5474.89, 1e-3],
    [32000, 228.65, 868.019, 2.8e-3],
    [47000, 270.65, 110.906, 0],
    [51000, 270.65, 66.9389, -2.8e-3],
    [71000, 214.65, 3.95642, -2e-3],
  ] as const;
  const R = 287.053;
  const H = (6356766 * h) / (6356766 + h);
  if (H > 84852) {
    const p = 0.3734 * Math.exp(-(H - 84852) / 5800);
    return { p, rho: p / (R * 187), a: 274 };
  }
  let b: (typeof L)[number] = L[0];
  for (const x of L) if (H >= x[0]) b = x;
  const T = b[1] + b[3] * (H - b[0]);
  const p = b[2] * (b[3] === 0 ? Math.exp((-G0 * (H - b[0])) / (R * b[1])) : (b[1] / T) ** (G0 / (R * b[3])));
  return { p, rho: p / (R * T), a: Math.sqrt(1.4 * R * T) };
}
