import type { Guide, Shield } from "./afcs";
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

/** Its protections in the pilot's hands: how low over what is ahead at most [m], for its speed; how far ahead they look [s]. */
export const KEEP = { over: 30, from: 6, full: 26, look: 14, tops: 6 } as const;
/** What they ask of a flight that goes `v` [m/s] over the ground: no less climb than clears the relief and what stands on it, no more speed
 *  than that climb takes. Slow, nothing: it comes down where its pilot wants. */
export function keepClear(i: { v: number; height: number; ahead(d: number): number | null; tops?(d: number): number }): Shield | null {
  if (i.v < KEEP.from) return null;
  const share = clamp((i.v - KEEP.from) / (KEEP.full - KEEP.from), 0, 1);
  const over = KEEP.over * share;
  let climb = Number.NEGATIVE_INFINITY,
    speed = Number.POSITIVE_INFINITY;
  const far = i.v * KEEP.look;
  for (const x of GO.look) {
    if (x > far) break;
    const h = i.ahead(x);
    const top = i.tops ? i.tops(x) : Number.NEGATIVE_INFINITY;
    const least = Math.max(h === null ? Number.NEGATIVE_INFINITY : h + over, top + KEEP.tops * share);
    const rise = least - i.height;
    // (there in so long, a second and a half at the least to answer)
    climb = Math.max(climb, rise / Math.max(x / i.v, 1.5));
    if (rise > 0) speed = Math.min(speed, Math.max(((x + 30) * GO.up * 0.7) / rise, KEEP.from));
  }
  return climb === Number.NEGATIVE_INFINITY ? null : { climb: Math.min(climb, GO.up), speed };
}

/** Round a place: how far from it [m], clockwise (1) or not (−1), how high over the reference [m], its nose to it. */
export interface Tour {
  r: number;
  dir: 1 | -1;
  height: number;
  facing: boolean;
}
/** how fast it goes round [m/s]: banked 15° at most; its nose to the place, aside, slowly */
export const tourSpeed = (T: Pick<Tour, "r" | "facing">) => (T.facing ? 7 : clamp(Math.sqrt(9.81 * 0.268 * T.r), 8, 32));
/** What a turn round a place asks: `east`, `north` the way to its middle, `floor` the ground's highest there about over the reference [m]. */
export function tourStep(
  T: Tour,
  i: {
    east: number;
    north: number;
    height: number;
    floor: number | null;
    /** its nose off its way over the ground, for the wind [rad] */ crab?: number;
  },
): Guide {
  const d = Math.max(Math.hypot(i.east, i.north), 1e-3);
  const [ue, un] = [i.east / d, i.north / d];
  const v = tourSpeed(T);
  // (clockwise: the place on its right; the gap to the circle closed as it goes)
  const toIn = clamp(0.2 * (d - T.r), -0.75 * v, 0.95 * v);
  const along = Math.sqrt(Math.max(v * v - toIn * toIn, 0)) * T.dir;
  const e = -un * along + ue * toIn,
    n = ue * along + un * toIn;
  const want = Math.max(T.height, i.floor === null ? Number.NEGATIVE_INFINITY : i.floor + GO.wide);
  // (its nose where it goes, ahead of the turn by what the bank takes)
  const near = clamp(1 - Math.abs(d - T.r) / Math.max(0.4 * T.r, 30), 0, 1);
  const lead = (Math.atan((v * v) / (9.81 * T.r)) / 1.1) * near * T.dir;
  return {
    east: e,
    north: n,
    heading: T.facing ? Math.atan2(ue, un) : Math.atan2(e, n) + lead + clamp(i.crab ?? 0, -0.5, 0.5),
    climb: clamp(0.4 * (want - i.height), -4, GO.up),
  };
}

/** Down without engines, to the clearest strip in its reach: its airspeed and its sink down, the sink its full turn adds [m/s], how it turns to a
 *  heading (heli/afcs.ts `fallen`) and how fast [rad/s], where it flares [m over the ground], how far its flare and its slide go, the step they are looked at by [m]. */
export const STRIP = {
  ...{ speed: 33, sink: 11, banked: 2.8, turns: 1.1, bank: 0.5, rate: 0.14 },
  ...{ from: 33, flare: 150, slide: 60, step: 12, tries: 24 },
  /** its skids and its tail, nose up, under its middle, and the flare's own spread [m] */
  under: 4.5,
} as const;
/** looked at on each side of its way [m]: its rotor's width; a margin, for less */
const LOOKS: readonly (readonly [number, number])[] = [
  [-20, 0.25],
  [-9, 1],
  [-4.5, 1],
  [4.5, 1],
  [9, 1],
  [20, 0.25],
];
export interface StripSeen {
  /** its height over the ground [m], its heading [rad], the wind it is carried by [m/s, east, north] */
  height: number;
  heading: number;
  wind?: readonly [number, number];
  /** at a place from it, east and north [m]: the ground's height over the reference (null: not known, or water), what stands there (−∞: nothing; null:
   *  not read yet) */
  floor(e: number, n: number): number | null;
  top(e: number, n: number): number | null;
}
/** Its way down: a heading first, then — once under that height over the ground [m] — the strip's own [rad]. */
export interface StripPlan {
  first: number;
  turn: number;
  then: number;
}
const wrapped = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** Where that plan brings it to its flare: the place from here [m], its heading then; `drop`: how much lower the ground is there. */
function glidesTo(i: StripSeen, p: StripPlan, drop: number) {
  let [e, n, h, at] = [0, 0, i.height + drop, i.heading];
  while (h > STRIP.from) {
    const bank = clamp(STRIP.turns * wrapped((h > p.turn ? p.first : p.then) - at), -STRIP.bank, STRIP.bank);
    const sink = STRIP.sink + STRIP.banked * (bank / STRIP.bank) ** 2;
    const dt = Math.min(1, (h - STRIP.from) / sink);
    const mid = at + (STRIP.rate * (bank / STRIP.bank) * dt) / 2;
    e += (STRIP.speed * Math.sin(mid) + (i.wind?.[0] ?? 0)) * dt;
    n += (STRIP.speed * Math.cos(mid) + (i.wind?.[1] ?? 0)) * dt;
    at = 2 * mid - at;
    h -= sink * dt;
  }
  return { e, n, at };
}

/** What is in the way of that plan's flare and slide (0: nothing): what stands higher than it comes over, water, a bank, a turn not finished. */
export function stripCost(i: StripSeen, p: StripPlan): number {
  const here = i.floor(0, 0);
  let to = glidesTo(i, p, 0);
  const there = i.floor(to.e, to.n);
  // (the ground lower or higher there: that much more or less of its glide)
  const drop = here !== null && there !== null ? here - there : 0;
  if (Math.abs(drop) > 5) to = glidesTo(i, p, drop);
  const [s, c] = [Math.sin(to.at), Math.cos(to.at)];
  // (into the wind, slower over the ground)
  const w = i.wind ? i.wind[0] * s + i.wind[1] * c : 0;
  const long = clamp(1 + w / STRIP.speed, 0.5, 1.5);
  let cost = 12 * Math.max(Math.abs(wrapped(p.then - to.at)) - 0.15, 0) + 0.05 * w;
  let last: number | null = null;
  for (let x = -5 * STRIP.step; x <= STRIP.flare + STRIP.slide + 5 * STRIP.step; x += STRIP.step) {
    const d = x * long;
    // (shorter or longer than told: less)
    const sure = x < -STRIP.step || x > STRIP.flare + STRIP.slide ? 0.25 : 1;
    // (how high it comes over there: down through the flare, on its skids after)
    const over = STRIP.from * Math.max(1 - x / STRIP.flare, 0) - STRIP.under;
    const [e, n] = [to.e + d * s, to.n + d * c];
    const f = i.floor(e, n);
    if (f === null) cost += over < 6 ? 2 * sure : 0;
    else {
      if (last !== null && over < 6 && Math.abs(f - last) > 0.15 * STRIP.step) cost += sure;
      // (its rotor's width, and a little of a margin)
      for (const [y, much] of LOOKS) {
        const t = i.top(e + y * c, n - y * s);
        if (t === null || t > f + over) cost += sure * much * (t === null ? 0.5 : 1);
      }
    }
    last = f;
  }
  return cost;
}

/** The best way down of a few more tried this frame, `k` how many before them: the one held kept unless another is plainly better. */
export function clearStrip(i: StripSeen, was: StripPlan | null, k = 0): { plan: StripPlan; cost: number } {
  const plan = was ?? { first: i.heading, turn: 0, then: i.heading };
  let best = { plan, cost: stripCost(i, plan) };
  // (what is given up by leaving the one held: less the higher it is)
  let least = best.cost - 0.7;
  const room = Math.max(i.height - STRIP.from, 0);
  for (let j = k; j < k + STRIP.tries && least > 0; j++) {
    // (headings and heights spread evenly: a low-discrepancy sequence)
    const [a, b, c] = [(j * 0.8191725134) % 1, (j * 0.6710436067) % 1, (j * 0.5497004779) % 1];
    const p =
      j % 4 === 0
        ? { first: i.heading, turn: Number.POSITIVE_INFINITY, then: i.heading + 2 * Math.PI * (a - 0.5) }
        : j % 4 === 1
          ? { first: best.plan.first + 0.6 * (a - 0.5), turn: best.plan.turn + 60 * (c - 0.5), then: best.plan.then + 0.6 * (b - 0.5) }
          : { first: 2 * Math.PI * a, turn: STRIP.from + room * c, then: 2 * Math.PI * b };
    const cost = stripCost(i, p);
    if (cost < least) (least = cost), (best = { plan: p, cost });
  }
  return best;
}
