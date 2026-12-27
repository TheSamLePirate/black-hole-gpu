// The landing profile alone — no import: a Web Worker bundles it (the Shuttle's entry law, src/shuttle/taem.ts, in the flight planner's
// worker), and controller/util.ts brings the page's interface with it (tests/build-entries.test.ts holds the workers clear of it).

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/**
 * The final's profile to the touchdown aimed (the Shuttle's, scaled to the Ranger): the steep slope from
 * the craft down to a corner 90 m up, a pull-up at ~0.3 g onto a shallow slope of 1.5° (the speed bled
 * there), and from 12 m a flare — a parabola tangent to the ground at the touchdown, 450 m past the
 * threshold. Along the runway's axis x [m from the threshold], the height h [m] over the ground, the
 * speed v [m/s]: the profile's height and slope there. The steep slope's angle follows the craft (the
 * line from it to the corner, 19° at most — the Shuttle's outer glide slope) until the pull-up nears; then it and the pull-up's length (its
 * radius v² / 0.3 g) are frozen (`fix`): the touchdown no longer drifts with the speed or the float.
 * `goNom` is the steep slope's nominal angle (12.6°): the approach aims for it (`finalGate`).
 */
export const LANDING = { td: 450, gi: (1.5 * Math.PI) / 180, hF: 12, hC: 90, goMax: 0.33, goNom: 0.22 };
export type LandingSpec = typeof LANDING;
export type LandingFix = { go: number; lb: number };
export function landingProfile(
  x: number,
  h: number,
  v = 150,
  fixed?: LandingFix,
  spec: LandingSpec = LANDING,
): {
  h: number;
  slope: number;
  phase: "outer" | "preflare" | "inner" | "flare" | "rollout";
  fix: LandingFix;
  freeze: boolean;
  aim: number;
} {
  const { td, gi, hF, hC, goMax } = spec;
  const tgi = Math.tan(gi);
  const LF = (2 * hF) / tgi;
  const xF = td - LF;
  const xC = xF - (hC - hF) / tgi;
  const go = fixed?.go ?? clamp(Math.atan2(h - hC, Math.max(xC - x, 1)), gi + 0.02, goMax);
  const lb = fixed?.lb ?? clamp(((v * v) / (0.3 * 9.81)) * (go - gi), 300, 3000);
  const fix = { go, lb };
  const tgo = Math.tan(go);
  const x0 = xC - lb / 2,
    x2 = xC + lb / 2;
  const aim = xC + hC / tgo;
  const freeze = x > x0 - 600;
  if (x >= td) return { h: 0, slope: 0, phase: "rollout", fix, freeze, aim };
  if (x >= xF) {
    const u = td - x;
    return { h: hF * (u / LF) ** 2, slope: (-2 * hF * u) / (LF * LF), phase: "flare", fix, freeze, aim };
  }
  if (x >= x2) return { h: hF + (xF - x) * tgi, slope: -tgi, phase: "inner", fix, freeze, aim };
  if (x >= x0) {
    // (a quadratic Bézier from the steep slope to the shallow one, through the corner's control point)
    const h0 = hC + (lb / 2) * tgo,
      h2 = hC - (lb / 2) * tgi;
    const u = (x - x0) / lb;
    return {
      h: (1 - u) ** 2 * h0 + 2 * u * (1 - u) * hC + u * u * h2,
      slope: (2 * (1 - u) * (hC - h0) + 2 * u * (h2 - hC)) / lb,
      phase: "preflare",
      fix,
      freeze,
      aim,
    };
  }
  return { h: hC + (xC - x) * tgo, slope: -tgo, phase: "outer", fix, freeze, aim };
}
