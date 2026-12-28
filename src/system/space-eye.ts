// The eye in space over the Earth's night side (15 Dec 2026, Sam: « à partir d'une certaine altitude, on voit plus la lumière des
// villes »). The meter exposes for the light falling on the camera (renderer.ts earthSunlight, the calibrated night Q2): over a night
// ground the camera leaves the Earth's shadow from h = R (1/cos e − 1) — e the Sun's depression under the camera, 986 km at −30° —,
// the light it gets is then the day's, ~10⁵ times the night's, and the night side with its cities (2·10⁻⁵ of a sunlit white) went
// black (Sam's view over the Cévennes, 12 Aug 2026 23:32 UTC: 29.1 EV at 1 012 km, 14.3 EV at 1 393 km). An eye or a camera there
// adapts to what it sees, not to the sunlight on its helmet: above the air, when nothing sunlit fills the image — its brightest 2 %
// under SPACE_DARK_LO as the incident meter draws it, a sunlit ground's ~0.01–0.4 —, the exposure is the shadow's, the night's rules
// after it as there; from SPACE_DARK_HI up (the day side, its limb, a bright twilight in view) the incident meter's as before; between,
// in proportion (in log). Pure functions; tests/space-eye.test.ts.

/** below it the air's own sky is the scene [m]: no raise */
export const SPACE_EYE_H0 = 40e3;
/** above it, the raise whole [m] (the air's top for the eye: its sky dark) */
export const SPACE_EYE_H1 = 100e3;
/** the image's brightest 2 % as the incident meter displays it (1: white): under it nothing sunlit — the shadow's exposure */
export const SPACE_DARK_LO = 1e-3;
/** …from it, something sunlit in view: the incident meter's exposure */
export const SPACE_DARK_HI = 1e-2;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * How far the exposure may rise over the incident meter's [×, ≥ 1]: the light at the camera (I, the meter's — its adaptation in)
 * over the light it would get in the Earth's shadow (Idark, the same), weighed in from SPACE_EYE_H0 to SPACE_EYE_H1 of height.
 * In the shadow, or low in the air: 1.
 */
export function spaceDarkRatio(hM: number, I: number, Idark: number): number {
  if (!(I > 0) || !(Idark > 0) || !(I > Idark)) return 1;
  const w = smooth(SPACE_EYE_H0, SPACE_EYE_H1, hM);
  return w > 0 ? (I / Idark) ** w : 1;
}

/**
 * The exposure with the raise [the meter's m]: mInc the incident meter's, ratio spaceDarkRatio's, lit2 the image's brightest 2 %
 * displayed at the exposure 1 (the meter's gain in; 0 or less: nothing lit). mInc · ratio^w, w 1 when the brightest 2 % shows under
 * SPACE_DARK_LO at mInc, 0 from SPACE_DARK_HI: never under mInc, never over the shadow's mInc · ratio.
 */
export function spaceRaise(mInc: number, ratio: number, lit2: number): number {
  if (!(ratio > 1) || !(mInc > 0)) return mInc;
  const d = lit2 * mInc;
  const w = d > 0 ? 1 - smooth(Math.log10(SPACE_DARK_LO), Math.log10(SPACE_DARK_HI), Math.log10(d)) : 1;
  return w > 0 ? mInc * ratio ** w : mInc;
}

// A sunlit craft in view (25 Dec 2026, the Shuttle just off its tank, seen from outside against the black sky): it fills a hundredth of
// the image, under the 2 % above — the exposure opened for the stars and burnt it to a white shape. A photograph of a craft in the Sun
// shows it and a black sky: the raise is held back as the craft grows in the frame — a dot far away changes nothing, the night's cities
// and stars come back as the view leaves it, or from its seat.

/** the image's share a craft fills, from which it holds the exposure, and holds it whole */
export const CRAFT_SHARE_LO = 5e-4;
export const CRAFT_SHARE_HI = 3e-3;
/** A craft's share of the image: r its bounding sphere's radius over the image's half height, as it appears; a hull fills about a fifth of
 *  that disc, the image 16:9. */
export const craftShare = (r: number): number => (0.2 * Math.PI * r * r) / (4 * (16 / 9));
/** What is left of the raise (m over mInc, the incident meter's) with a sunlit craft filling `share` of the image. */
export function craftHold(m: number, mInc: number, share: number): number {
  if (!(m > mInc) || !(mInc > 0)) return m;
  return mInc * (m / mInc) ** (1 - smooth(CRAFT_SHARE_LO, CRAFT_SHARE_HI, share));
}

// The bright rim over the night (15 Dec 2026, Sam: « l'anneau de l'atmosphère est brûlé en blanc »): the Earth before the Sun
// seen from its shadow (59 445 km, 29.15 EV) — its air's ring, the sunlight through it, 6–9 EV over the night's exposure and a
// tenth of a per cent of the image, under the 0.5 % the meter's highlight rule reads and under the night's 3-EV floor: burnt
// white. Above the air, the eye adapted to the night: the image's brightest RIM_SHARE (more than the stars' few pixels, the Sun's
// disc) held at RIM_LEVEL; the night side then darker, as a camera exposing the ring shows it (Kaguya's, Apollo 12's). Weighed in
// from SPACE_EYE_H0 to SPACE_EYE_H1, never past the night's floor in the air.

// Only with the camera in the Earth's shadow (the same day: sunlit 1 393 km over the night, the exposure raised for the cities —
// spaceRaise —, a sunlit limb's sliver entering a wider frame pulled the exposure 12 EV down with them). The image's shares and
// their ratios did not tell the two apart: the meter's histogram is 64 × 64 cells, each a mean of 16 points — a 1-px ring and a
// sliver alike a few cells —, and the sliver's cells over white outnumbered the ring's. Whether the camera itself is in the
// shadow does: there the eye is the night's for its own sake and a bright rim is what it looks at; sunlit, the night side is.

/** the image's share the rim's level is read at — of the meter's 4 096 cells, two: the ring's brightest, not the refracted Sun's
 *  one cell (0.02 % read that one: the ring then dim grey, 17.9 EV) */
export const RIM_SHARE = 5e-4;
/** that share's displayed level, at most (1: white — the tone map's shoulder keeps its hue under it) */
export const RIM_LEVEL = 1;

/** The rim cap's weight [0 … 1]: hM the camera's height [m] (the air's top weighed in), inShadow the camera in the Earth's shadow
 *  (the meter's light at the camera under the night's 3·10⁻⁵ of the sunlight). */
export function rimWeight(hM: number, inShadow: boolean): number {
  return inShadow ? smooth(SPACE_EYE_H0, SPACE_EYE_H1, hM) : 0;
}

/**
 * The exposure with the rim held [the meter's m]: m the meter's so far, lit the image's brightest RIM_SHARE displayed at the
 * exposure 1 (the meter's gain in; 0 or less: nothing lit), w rimWeight's. Only ever less.
 */
export function rimCap(m: number, lit: number, w: number): number {
  if (!(w > 0) || !(lit > 0) || !(m > 0)) return m;
  const top = RIM_LEVEL / lit;
  return top < m ? m * (top / m) ** w : m;
}

// Away from the Earth's air (15 Dec 2026 — sky-photometry.ts, renderer.ts readMeter): anywhere else in our universe the same eye —
// the image's brightest SPACE_LIT_SHARE (two of the meter's 4 096 cells: a sunlit body however small — the Earth from the Moon, a
// crescent — or the Sun's disc) read by spaceRaise; the ratio the light at the camera over the night's floor's.

// A day's landscape in the air (27 Dec 2026, PLAN-BEAUTE-BUDGET-CONSTANT B11): the meter sets a ground of albedo 0.3 at 0.4, a grey well
// placed for a plain curve; "AgX punchy" then deepens the mid-tones (display.wgsl: a power of 1.35) and a noon stood grey — its sunlit
// clouds and snow near 160 of 255, its forests near 40. Measured on six views from the F-35's seat (probes/day-exposure): 0.8 stop more
// takes them to 180–205 with not a pixel burnt; 1.1 greys the shadows. The extended range draws what passes SDR white brighter already
// (agxExt): half a stop there. Only that curve, only the day's landscape (renderer.ts shadowKeep: the Sun over 4–15°, not eclipsed,
// under 20–60 km): dusk, night, totality and space as they were.

/** the day's raise [EV] on an SDR display, and on an extended-range one */
export const DAY_RAISE_SDR = 0.8;
export const DAY_RAISE_HDR = 0.5;

/** A day's landscape's exposure over the meter's [EV]: day its weight [0 … 1]; none under another curve than "AgX punchy". */
export function dayRaise(day: number, tonemap: string, hdr: boolean): number {
  if (!(day > 0) || tonemap !== "AgX punchy") return 0;
  return Math.min(day, 1) * (hdr ? DAY_RAISE_HDR : DAY_RAISE_SDR);
}

/** the image's share read for something sunlit in view away from the Earth */
export const SPACE_LIT_SHARE = 5e-4;
