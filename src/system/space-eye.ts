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
