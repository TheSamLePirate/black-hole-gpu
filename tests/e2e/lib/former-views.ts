import { M_SECONDS } from "../../../src/units";

// Scenes framed anew on 31 Dec 2026 (the views without a craft), as they were until then: a measure that reads the ground, the sky or the disc
// at that place keeps it — its figures from before stay comparable (sky-photometry, perf-suite, horizon-discs, plan-views). Spread over the scene's own.
const day = (d: number) => 109.6 + (d * 86400) / M_SECONDS;
export const FORMER = {
  /** the Moon's plains, darker */
  moonPlains: { exposure: 2.3 },
  /** Japan at midnight from 800 km */
  nightSide: { exposure: 0, time: day(14), pose: { at: [35, 137], altKm: 800, look: "earth", off: [0, 40] } },
  /** Paranal, 16 January, looking east */
  atacama: { fov: 80, exposure: 0, earthClouds: 1, time: day(14.4875), pose: { at: [-24.6, -70.4], off: [0, 28] } },
  /** Brest, 1 January 15:00, looking east */
  brittany: { fov: 70, time: day(0), pose: { at: [48.4, -4.5], off: [0, 12] } },
  /** the Himalaya, the Sun 11° up */
  himalaya: { time: day(-0.1931) },
  /** the first quarter alone in the field, beside Aconcagua */
  firstQuarter: { fov: 7, time: day(22.382), pose: { at: [-32.65, -70.01], look: "moon" } },
} as const;
