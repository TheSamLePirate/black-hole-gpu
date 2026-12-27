import type { Guide } from "./afcs";
import { ASKED } from "./afcs";

// Where the H145 flies itself (docs/PLAN-NAVETTE-HELICOPTERES.md, H3): to a place — climbing first, cruising over the relief ahead, slowing in
// time to come to a hover over it —, down on it if asked, or straight up to a hover. What it asks each step is a velocity over the ground, a
// heading, a climb (afcs.ts Guide), its control system flies them. Pure: the ground through one callback.

export type GoPhase = "climb" | "cruise" | "slow" | "over" | "down" | "done";
export interface Go {
  /** the place, in the flight's local frame when asked each step [m east, north of the craft]; how high to hover over it [m], land there */
  hover: number;
  land: boolean;
  /** only passed, on the way to the next one: neither slowed to a stop nor come down to */
  through: boolean;
  phase: GoPhase;
  /** the heading kept over the place [rad]; null: the one it came with */
  heading: number | null;
  /** how fast it cruises [m/s] */
  speed: number;
  /** the speed it asks now: eased, never a jump */
  v: number;
}
export interface GoSensed {
  /** the place from the craft: east, north [m]; the ground's height there over the reference [m] (null: not known) */
  east: number;
  north: number;
  there: number | null;
  /** its height over the same reference, over the ground under it [m] */
  height: number;
  radar: number;
  /** its velocity over the ground, its heading */
  ve: number;
  vn: number;
  heading: number;
  onGround: boolean;
  /** the relief on the way: a height over the reference `d` metres ahead towards the place (null: not known) */
  ahead(d: number): number | null;
  /** what stands there higher than the relief — a building, trees, a ship's island —: its top, over the same reference (−∞: nothing) */
  tops?(d: number): number;
}
export const newGo = (o: Partial<Go> = {}): Go => ({
  hover: 12,
  land: false,
  through: false,
  phase: "climb",
  heading: null,
  speed: 62,
  v: 0,
  ...o,
});

/** how it slows [m/s²], how near is there [m], the clearance it keeps over the relief [m], how fast it climbs, comes down flying, comes down
 *  over a place [m/s] */
export const GO = {
  slow: 0.7,
  near: 1.5,
  clear: 60,
  /** a place only passed: turned away from this far before it [m], at this speed at most [m/s] */
  ...{ turn: 350, pass: 38 },
  up: 6,
  down: 7,
  sink: 3.5,
  look: [0, 10, 20, 30, 45, ...Array.from({ length: 19 }, (_, k) => 60 * 1.24 ** k)],
  /** over what stands on its way [m]: at the least, cruising; stopped this far from it while it is not over it */
  ...{ over: 5, wide: 40, off: 18 },
} as const;
/** how far what stands on its way is looked for [m] */
export const GO_TOPS = 720;
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);

/** What it asks now; `G`'s phase moved on. */
export function goStep(G: Go, i: GoSensed, dt: number): Guide {
  const d = Math.hypot(i.east, i.north);
  const to = d > 1e-3 ? [i.east / d, i.north / d] : [0, 0];
  const bearing = Math.atan2(i.east, i.north);
  const floor = (i.there ?? i.height - i.radar) + G.hover;
  // ---- how high: over the place its hover's height; on the way the relief ahead cleared, down again as the slowing down goes on
  const far = G.through ? 1 : clamp((d - 150) / 450, 0, 1);
  let want = floor;
  const end = G.through ? Math.sqrt(GO.pass ** 2 + 2 * GO.slow * Math.max(d - GO.turn, 0)) : Math.sqrt(2 * GO.slow * d);
  let speed: number = Math.min(G.speed, end);
  // (what stands there read closer: no gap a tower goes through)
  if (i.tops)
    for (let x = 0; x <= Math.min(d, GO_TOPS); x += 12) {
      const top = i.tops(x);
      if (top === Number.NEGATIVE_INFINITY) continue;
      want = Math.max(want, top + GO.over + (GO.wide - GO.over) * far);
      const rise = top + GO.over - i.height;
      if (rise > 0) speed = Math.min(speed, (Math.max(x - GO.off, 0) * GO.up * 0.7) / rise);
    }
  for (const x of GO.look) {
    if (x > d) break;
    const h = i.ahead(x);
    if (h === null) continue;
    const over = h + G.hover + (GO.clear - G.hover) * far;
    want = Math.max(want, over);
    // (a slope steeper than it climbs: slower)
    const rise = over - i.height;
    if (rise > 0) speed = Math.min(speed, Math.max(((x + 40) * GO.up * 0.75) / rise, x < 60 ? 0 : 4));
  }
  // (still high: the time to come down before being there)
  const high = i.height - floor;
  if (high > 40 && !G.through) speed = Math.min(speed, Math.max((d * GO.down * 0.9) / high, 14));
  // (gathered gently, lost no faster than it can)
  speed = G.v = clamp(speed, G.v - 1.6 * dt, G.v + 2.6 * dt);
  const low = i.radar < Math.min(8, G.hover * 0.8);
  if (G.phase === "climb" && !low && i.height > Math.min(want, i.height + 5) - 6) G.phase = "cruise";
  if (G.phase === "climb" && low) speed = G.v = 0;
  if (G.phase === "cruise" && !G.through && end < G.speed - 1 && G.v > end - 1.5) G.phase = "slow";
  const still = Math.hypot(i.ve, i.vn) < 0.6;
  if ((G.phase === "slow" || G.phase === "cruise") && d < GO.near && still && Math.abs(i.height - floor) < 2) {
    G.phase = "over";
    G.heading ??= i.heading;
  }
  if (G.phase === "over" && G.land && d < GO.near) G.phase = "down";
  if (G.phase === "over" && !G.land) G.phase = "done";
  if (G.phase === "down" && i.onGround) G.phase = "done";

  // ---- how fast: along the way; near, gently onto the place
  const flown = Math.hypot(i.ve, i.vn);
  const near = d < 30;
  const v = near ? Math.min(speed, 0.3 * d) : speed;
  const climb =
    G.phase === "down" || (G.phase === "done" && G.land)
      ? -ASKED.sink
      : clamp(0.4 * (want - i.height), flown > 14 ? -GO.down : -GO.sink, GO.up);
  return {
    ...{ east: to[0]! * v, north: to[1]! * v },
    // (its nose where it goes; over the place the way it came, or the one asked)
    heading: d > 25 ? bearing : (G.heading ?? i.heading),
    climb,
  };
}
