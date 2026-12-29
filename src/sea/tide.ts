// The Earth's tide (docs/PLAN-MER-PROCHE-AAA.md, MP10): the sea's level over the mean one, at a place and a time. Open-Meteo's marine
// model gives it hour by hour for the days about now (sea_level_height_msl: the tide, the weather's surge, the currents'); a month of
// those hours is taken apart into the tide's own constituents — their periods are the Moon's and the Sun's, known to eight digits —, and
// they give the tide of any date, the game's far ones too, and of the player's « high » and « low » water. The surge and the mean are left
// out: the relief's heights count from a mean sea.
//
// One level for all who read the sea: `seaTide()`, moved by steps (follow below). The shaders have it in P.wake[0].z and in the geoid's
// table; the ground, the ships and the near sea ask it here.

import { cellOf } from "../openmeteo";

const HOUR = 3600e3,
  DAY = 86400e3;

/** the constituents: their speed [degrees an hour] — the Moon's and the Sun's half-days, the days', the shallow water's */
export const CONSTITUENTS = {
  M2: 28.9841042,
  S2: 30,
  N2: 28.4397295,
  K1: 15.0410686,
  O1: 13.9430356,
  M4: 57.9682084,
  MS4: 58.9841042,
  M6: 86.9523127,
} as const;
const SPEEDS = Object.values(CONSTITUENTS).map((d) => (d * Math.PI) / 180 / HOUR);
/** the phases count from here [ms] */
const EPOCH = Date.UTC(2026, 0, 1);

/** A place's tide: each constituent's cosine and sine [m] from EPOCH. */
export interface Tide {
  cos: number[];
  sin: number[];
}

/** The tide in hours of sea level (least squares); null: too few of them to tell the constituents apart. */
export function fitTide(times: readonly number[], levels: readonly (number | null)[]): Tide | null {
  const at = times.map((t, i) => [t, levels[i]] as const).filter((p): p is readonly [number, number] => Number.isFinite(p[1]));
  if (at.length < 480 || at[at.length - 1]![0] - at[0]![0] < 24 * DAY) return null;
  const n = 1 + 2 * SPEEDS.length,
    A = Array.from({ length: n }, () => new Float64Array(n + 1)),
    row = new Float64Array(n + 1);
  for (const [t, h] of at) {
    row[0] = 1;
    for (const [k, w] of SPEEDS.entries()) {
      row[1 + 2 * k] = Math.cos(w * (t - EPOCH));
      row[2 + 2 * k] = Math.sin(w * (t - EPOCH));
    }
    row[n] = h;
    for (let i = 0; i < n; i++) for (let j = 0; j <= n; j++) A[i]![j]! += row[i]! * row[j]!;
  }
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(A[j]![i]!) > Math.abs(A[p]![i]!)) p = j;
    [A[i], A[p]] = [A[p]!, A[i]!];
    if (Math.abs(A[i]![i]!) < 1e-6) return null;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const f = A[j]![i]! / A[i]![i]!;
      for (let k = i; k <= n; k++) A[j]![k]! -= f * A[i]![k]!;
    }
  }
  const x = A.map((r, i) => r[n]! / r[i]!);
  return { cos: SPEEDS.map((_, k) => x[1 + 2 * k]!), sin: SPEEDS.map((_, k) => x[2 + 2 * k]!) };
}
/** The tide at a time [m over the mean sea]. */
export function tideAt(tide: Tide, ms: number): number {
  let h = 0;
  for (const [k, w] of SPEEDS.entries()) h += tide.cos[k]! * Math.cos(w * (ms - EPOCH)) + tide.sin[k]! * Math.sin(w * (ms - EPOCH));
  return h;
}
let ranged: { tide: Tide; hour: number; range: [number, number] } | null = null;
/** The lowest and the highest water of the fortnight about a time [m]. */
export function tideRange(tide: Tide, ms: number): [number, number] {
  // (asked every frame: worked out once a place and an hour)
  const hour = Math.floor(ms / HOUR);
  if (ranged?.tide === tide && ranged.hour === hour) return ranged.range;
  ms = hour * HOUR;
  let low = 0,
    high = 0;
  for (let t = ms - 7.4 * DAY; t <= ms + 7.4 * DAY; t += HOUR / 4) {
    const h = tideAt(tide, t);
    low = Math.min(low, h);
    high = Math.max(high, h);
  }
  ranged = { tide, hour, range: [low, high] };
  return ranged.range;
}

/** the player's choice (settings.ts tide) */
export type TidePick = "auto" | "high" | "low" | "mean";
/** The level a choice asks for [m]; null: the place's tide is not known yet. */
export function pickedTide(pick: TidePick, tide: Tide | null | undefined, ms: number): number | null {
  if (pick === "mean") return 0;
  if (!tide) return tide === null ? 0 : null;
  return pick === "auto" ? tideAt(tide, ms) : tideRange(tide, ms)[pick === "high" ? 1 : 0];
}

/** The hours of sea level about now for a cell: a month back, three days on. */
export const tideUrl = (lat: number, lon: number) =>
  `https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&past_days=30&forecast_days=3&hourly=sea_level_height_msl&timezone=GMT`;
export function parseTide(json: unknown): Tide | null {
  const h = (json as { hourly?: { time?: unknown; sea_level_height_msl?: unknown } })?.hourly;
  if (!Array.isArray(h?.time) || !Array.isArray(h.sea_level_height_msl)) return null;
  return fitTide(
    h.time.map((t) => Date.parse(`${t}:00Z`)),
    h.sea_level_height_msl as (number | null)[],
  );
}
/** The tides asked, a cell of 0.25° once (a failure tried again in ten minutes); one request at a time. */
export class TideFeed {
  private cells = new Map<string, { job: Promise<Tide | null>; tide?: Tide | null; until: number }>();
  private last: Promise<unknown> = Promise.resolve();
  constructor(
    private get: (url: string) => Promise<unknown> = (url) =>
      fetch(url, { signal: AbortSignal.timeout(15_000) }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
    private now: () => number = () => Date.now(),
  ) {}
  private cell(lat: number, lon: number) {
    const c = cellOf(lat, lon),
      key = `${c.lat},${c.lon}`,
      hit = this.cells.get(key);
    if (hit && this.now() < hit.until) return hit;
    const made: { job: Promise<Tide | null>; tide?: Tide | null; until: number } = {
      until: Number.POSITIVE_INFINITY,
      job: this.last
        .then(() => this.get(tideUrl(c.lat, c.lon)))
        .then(
          (j) => (made.tide = parseTide(j)),
          () => {
            made.until = this.now() + 600e3;
            return null;
          },
        ),
    };
    this.last = made.job;
    this.cells.set(key, made);
    return made;
  }
  /** The tide of a place [°]; null: the model has none there (inland); undefined: not known yet — asked for. */
  peek(lat: number, lon: number): Tide | null | undefined {
    return this.cell(lat, lon).tide;
  }
  /** The same, waited for; null too when nothing answers. */
  ask(lat: number, lon: number): Promise<Tide | null> {
    return this.cell(lat, lon).job;
  }
}
/** the page's one feed */
export const tides = new TideFeed();
/** How far the tide goes either way of the mean sea at the most [m]: the lowest astronomical tide, which the charts' depths count from. */
export const tideReach = (tide: Tide | null) => (tide ? tide.cos.reduce((sum, c, k) => sum + Math.hypot(c, tide.sin[k]!), 0) : 0);

/** where the tide goes farther than this either way [m] it bares and floods the shore (the shaders': P.wake[0].w > 1) */
export const TIDAL_M = 1;

let level = 0;
/** The sea's level now over the mean one [m], about the camera: what the ground, the ships and the water stand on. */
export const seaTide = (): number => level;
/** Set the level (the renderer, with its own tables; a test). */
export function setSeaTide(m: number) {
  level = m;
}

/** the level moves by so much at least [m], no sooner than this after the last [ms]: each step bakes the relief about the camera again */
export const TIDE_STEP_M = 0.1,
  TIDE_STEP_MS = 4000,
  /** so far off, at once: another place, another date, the player's choice */
  TIDE_JUMP_M = 0.6;
/** The level to take now for the one wanted; null: stay. */
export function tideStep(now: number, want: number, since: number): number | null {
  const off = Math.abs(want - now);
  if (off < TIDE_STEP_M / 2 && !(want === 0 && off > 0)) return null;
  if (off < TIDE_JUMP_M && since < TIDE_STEP_MS) return null;
  return want === 0 ? 0 : Math.round(want / (TIDE_STEP_M / 2)) * (TIDE_STEP_M / 2);
}

/** a relief coarser than this [m a texel] does not know its sea's bed: flat there, at 0 (trace.wgsl SHORE_RES_M) */
const BED_RES_M = 40;
/**
 * What stands at a place whose relief is `h` [m over the mean sea], the sea at `tide`: its ground, or the water over it. A land the map has
 * dry — a polder, a marsh behind its dune — keeps its own height under a high sea. The shaders': trace.wgsl overSea, seaClamp.
 */
export function standsAt(h: number, res: number, tide: number, dry: () => boolean): number {
  if (tide === 0) return Math.max(h, 0);
  if (h < Math.max(tide, 0) && dry()) return Math.max(h, 0);
  if (tide < 0 && res > BED_RES_M && h <= 0.1) return tide;
  return Math.max(h, tide);
}
