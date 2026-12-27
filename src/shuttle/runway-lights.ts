// The runway the Space Shuttle lands on, as it was lit for it (docs/PLAN-NAVETTE-HELICOPTERES.md, N18): the xenon lights at the end behind
// it by night, the two sets of path lights under its steep slope, the ball and the bar of its shallow one. Pure.
//
// NASA's fact sheet « Landing the Space Shuttle Orbiter at KSC » (IS-2000-03-007-KSC): « 16 powerful xenon lights, each of which produces up
// to one billion candlepower. Flatbed trailers hold eight lights, in two groups of four, at each end of the runway. To avoid blinding the
// crew, workers only turn on the xenon lights at the end of the runway that will be behind the orbiter ». PAPI « at 7,500 feet and another
// at 6,500 feet to delineate an outer glide slope of between 18 and 20 degrees ». The ball-bar: « 24 red lamps in horizontal sets of four
// each, 2,200 feet from the runway threshold; 500 feet closer to the runway threshold are three white lights — the ball — at a higher
// elevation »; superimposed on the inner glide slope of 1.5°. Its photographs: the trailers off the runway's edges, the ball-bar on the left.

export type V3 = [number, number, number];
const FT = 0.3048;

/** a runway's place: along it from the threshold landed over, across it to the right, over its surface [m] */
export type Place = V3;

/** the xenon lights' two groups: before the threshold, out from the runway's edge, over the ground [m]; how far their light holds [m] */
export const XENON = { back: 30, out: 30, high: 5, reach: 600 } as const;
export const xenonAt = (halfWidth: number): [Place, Place] => [
  [-XENON.back, -(halfWidth + XENON.out), XENON.high],
  [-XENON.back, halfWidth + XENON.out, XENON.high],
];
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** the beam's edges: cosines from the runway's direction (runway-flood.wgsl BEAM) */
export const BEAM = [Math.cos((34 * Math.PI) / 180), Math.cos((6 * Math.PI) / 180)] as const;
/** A group's light at a place, 0 … 1: within its beam, down the runway (its fall apart: 1 / (1 + (d / reach)²)). */
export function beamAt(lamp: Place, p: Place): number {
  const d = [p[0] - lamp[0], p[1] - lamp[1], p[2] - lamp[2]];
  return smooth(BEAM[0], BEAM[1], d[0]! / Math.max(Math.hypot(...d), 1e-3));
}

/** the path lights' sets: before the threshold [m]; the slopes [°] over which each of a set's four is seen white */
export const PAPI_AT = [-7500 * FT, -6500 * FT] as const;
export const PAPI_WHITE = [16.5, 17.8, 20.6, 22] as const;
/** the bar of red lights and the ball: past the threshold, over the surface [m] — the ball the higher by the inner slope's rise */
export const INNER = (1.5 * Math.PI) / 180;
export const BAR = { at: 2200 * FT, high: 0.6, sets: 6, each: 4, step: 0.9, gap: 2.4 } as const;
export const BALL = { at: 1700 * FT, high: BAR.high + 500 * FT * Math.tan(INNER), n: 3, step: 0.9 } as const;
/** both stand off the runway's left edge [m] */
const ASIDE = 12;

/** A light as the eye sees it: its place, its size [m], its colour (display-referred); `small`: a point, not a flare. */
export interface RunwayLight {
  at: Place;
  r: number;
  rgb: V3;
  small?: boolean;
}

const RED: V3 = [1, 0.07, 0.04];
const WHITE: V3 = [1, 0.96, 0.88];
const times = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

/**
 * The lights an eye at `eye` sees: the path lights and the ball-bar shine up the approach alone, by day as by night (`night` 0 … 1); the
 * xenon's lenses, lit by night (`xenon` 0 … 1), blind from within their beam and barely show from behind.
 */
export function runwayLights(eye: Place, halfWidth: number, night: number, xenon: number): RunwayLight[] {
  const out: RunwayLight[] = [];
  const k = 0.7 + 0.8 * night;
  /** how much of a light turned up the approach reaches the eye */
  const toEye = (p: Place) => {
    const d = [eye[0] - p[0], eye[1] - p[1], eye[2] - p[2]];
    const r = Math.hypot(...d);
    return r < 1 ? 0 : smooth(0.55, 0.8, -d[0]! / r) * smooth(14e3, 11e3, r);
  };
  for (const a of PAPI_AT) {
    const el = (Math.atan2(eye[2], Math.max(a - eye[0], 1)) * 180) / Math.PI;
    for (let i = 0; i < 4; i++) {
      const at: Place = [a, 9 * (i - 1.5), 1];
      const s = toEye(at);
      if (s > 0) out.push({ at, r: 0.35, rgb: times(el > PAPI_WHITE[i]! ? WHITE : RED, k * s), small: true });
    }
  }
  const left = -(halfWidth + ASIDE);
  const bar = toEye([BAR.at, left, BAR.high]);
  if (bar > 0) {
    const wide = (BAR.each - 1) * BAR.step + BAR.gap;
    for (let s = 0; s < BAR.sets; s++)
      for (let i = 0; i < BAR.each; i++) {
        out.push({ at: [BAR.at, left - s * wide - i * BAR.step, BAR.high], r: 0.18, rgb: times(RED, 0.5 * k * bar), small: true });
      }
    const mid = left - ((BAR.sets - 1) * wide + (BAR.each - 1) * BAR.step) / 2;
    for (let i = 0; i < BALL.n; i++)
      out.push({ at: [BALL.at, mid + (i - 1) * BALL.step, BALL.high], r: 0.18, rgb: times(WHITE, 0.7 * k * bar), small: true });
  }
  if (xenon > 0)
    for (const at of xenonAt(halfWidth)) {
      const b = beamAt(at, eye);
      out.push({ at, r: 2 + 7 * b, rgb: times([0.95, 0.98, 1.08], xenon * (0.25 + 7 * b)) });
    }
  return out;
}
