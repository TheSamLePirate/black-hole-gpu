// The far buildings set on the ground as it is drawn (Sam, 1 Jan 2027; docs/PROBLEMES-A-REGLER.md): those whose data give no altitude
// (Overture's, OSM's) stood on one plane a cell of 900 m, sampled once. Round Zermatt 37 % of them hung over 5 m in the air and 52 % lay over
// 5 m under the ground, unseen. Each has now its own foot: the lowest of its four corners and its centre on the triangles drawn at its
// distance (drawn-ground.ts) — on a slope its downhill side a little in the ground, never a gap under it —, written where the IGN's altitude
// goes in its record (RecordFlag.GroundKnown): nothing changed on the GPU.
//
// The IGN's buildings (RecordFlag.GroundKnown) stand on their own altitude, the survey's, as long as the ground is drawn with a node every 38 m;
// past it, every 153 m, they come down onto the triangles as the others do, and back (2 Jan 2027: round Chamonix one in six hung over 2 m in the
// air beyond 10 km). A cell whose altitudes lie on one plane is not held for it: the wide triangles are that plane.
//
// When: a cell comes in (it is shown once placed, with its fade-in), the grid that draws it changes (the eye moved, a zoom), or the relief under
// it does. Never more than FEET_MS of the page a frame, the nearest first; nothing at all while nothing changes. How a foot moves: it glides over
// FEET_GLIDE_MS — as the ground's own new heights fade in — unless it moves by less than a pixel.

import { fromCell, RECORD_WORDS, RecordFlag } from "./building-cells";
import { type DrawnGrid, drawnGrid, drawnHeight, type NodeHeight, rad, steady } from "./drawn-ground";

/** the page's time the feet take a frame [ms]: no building begun past it — one and its nodes, a few tenths more at worst */
export const FEET_MS = 0.7;
/** a foot's glide to its new height [ms], and the time between two of its steps */
export const FEET_GLIDE_MS = 800;
const STEP_MS = 80;
/** a whole cell is written (a dense one: half a millisecond) only this early in the frame's share, else at the next [ms] */
const WRITE_BY_MS = 0.25;
/** the relief's changes left to calm before a cell is placed again [ms] */
export const FEET_QUIET_MS = 300;
/** the finest grid read: under it (9.6 m between nodes) the near meshes draw the buildings, and a cell would take thousands of nodes */
const FINEST = 2;
/** feet closer than this to where they are: left [m] */
const SAME_M = 0.25;
/** the first grid that the IGN's own altitudes do not suit (153 m between nodes) */
const OWN_UNDER = 4;
/** altitudes this close to one plane [m]: its cell left as it is */
const FLAT_M = 1.5;

const FLAGS = RecordFlag.GroundKnown << 24;

/** a change of the relief: where [rad]; z < 0: everywhere (earth-tiles.ts TileChange) */
export interface ReliefChange {
  z: number;
  lon0: number;
  lon1: number;
  lat0: number;
  lat1: number;
  seq: number;
}
/** a cell to place: its origin [°], its records (its own copy: their ground written in it), what to do when they have changed */
export interface FeetCell {
  key: string;
  origin: { lat: number; lon: number };
  words: Uint32Array;
  /** the records uploaded again; `first`: for the first time (never for a cell whose buildings all have an altitude: shown already) */
  write: (words: Uint32Array, first: boolean) => void;
}
interface Held extends FeetCell {
  f32: Float32Array;
  /** the records without an altitude of their own */
  unknown: number[];
  /** the records placed here — those, then the ones with an altitude —, and these ones' altitudes, NaN for the others */
  moves: number[];
  own: Float32Array;
  /** [rad] a metre east, a metre north; its corners [rad] */
  dLon: number;
  dLat: number;
  corners: [number, number][];
  placed: boolean;
  /** to be placed again from then on [ms] (0: no) */
  due: number;
  /** the level that drew it when it was placed (levelsOf) */
  levels: number;
  /** `k`: how far it has gone, 0 … 1 */
  glide: { from: Float32Array; to: Float32Array; k: number; last: number } | null;
}

/** each building's foot [m over the ellipsoid], one at a time; the feet of `unknown` in order — `own`, its altitude if it has one: kept as long
 *  as the grid that draws it there suits it */
export function* feetOf(
  f32: Float32Array,
  words: Uint32Array,
  unknown: readonly number[],
  origin: { lat: number; lon: number },
  dLat: number,
  dLon: number,
  grids: readonly DrawnGrid[],
  node: NodeHeight,
  own: Float32Array | null = null,
): Generator<undefined, Float32Array> {
  const memo = new Map<number, number>();
  const out = new Float32Array(unknown.length);
  const la0 = rad(origin.lat),
    lo0 = rad(origin.lon);
  const foot = (lat: number, lon: number) => {
    const k = drawnGrid(grids, lat, lon);
    return drawnHeight(grids, k < 0 ? grids.length - 1 : k, lat, lon, node, memo);
  };
  for (let n = 0; n < unknown.length; n++) {
    const o = unknown[n]! * RECORD_WORDS;
    const e = f32[o]!,
      nn = f32[o + 1]!,
      sides = words[o + 5]!,
      a = ((words[o + 6]! & 0xffff) / 65535) * Math.PI;
    const l = (sides & 0xffff) * 0.1,
      w = (sides >>> 16) * 0.1,
      c = Math.cos(a),
      s = Math.sin(a);
    if (own && !Number.isNaN(own[n]!)) {
      const k = drawnGrid(grids, la0 + nn * dLat, lo0 + e * dLon);
      if (k >= 0 && grids[k]!.level < OWN_UNDER) {
        out[n] = own[n]!;
        yield;
        continue;
      }
    }
    let low = Number.POSITIVE_INFINITY;
    for (const [x, y] of [
      [0, 0],
      [l, w],
      [l, -w],
      [-l, w],
      [-l, -w],
    ] as const)
      low = Math.min(low, foot(la0 + (nn + s * x + c * y) * dLat, lo0 + (e + c * x - s * y) * dLon));
    out[n] = low;
    yield;
  }
  return out;
}

/** whether nothing of a cell moves under the grid of a level: its buildings all on their own altitudes */
const atHome = (c: Held, level: number) => !c.unknown.length && level >= 0 && level < OWN_UNDER;

/** whether a cell's altitudes lie on one plane, FLAT_M off it at most (least squares) */
export function oneplane(words: Uint32Array): boolean {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length),
    n = words.length / RECORD_WORDS;
  if (n < 1) return true;
  let [e, m, z] = [0, 0, 0];
  for (let o = 0; o < f.length; o += RECORD_WORDS) (e += f[o]!), (m += f[o + 1]!), (z += f[o + 2]!);
  (e /= n), (m /= n), (z /= n);
  let [ee, em, mm, ez, mz] = [0, 0, 0, 0, 0];
  for (let o = 0; o < f.length; o += RECORD_WORDS) {
    const x = f[o]! - e,
      y = f[o + 1]! - m,
      h = f[o + 2]! - z;
    (ee += x * x), (em += x * y), (mm += y * y), (ez += x * h), (mz += y * h);
  }
  const det = ee * mm - em * em,
    flat = det > 1e-6 * (ee + mm) ** 2;
  const a = flat ? (ez * mm - mz * em) / det : 0,
    b = flat ? (mz * ee - ez * em) / det : 0;
  for (let o = 0; o < f.length; o += RECORD_WORDS)
    if (Math.abs(f[o + 2]! - z - a * (f[o]! - e) - b * (f[o + 1]! - m)) > FLAT_M) return false;
  return true;
}

export class FarFeet {
  private cells = new Map<string, Held>();
  /** `to`: its feet all known, to be written */
  private job: { cell: Held; run: Generator<undefined, Float32Array>; levels: number; to: Float32Array | null } | null = null;
  private gridsKey = "";
  private seen = 0;
  /** whether anything waits: read at each frame, nothing else done when not */
  private idle = true;
  readonly counts = { placed: 0, moved: 0, glided: 0, jobs: 0, ms: 0, worstMs: 0 };

  constructor(private clock: () => number = () => performance.now()) {}

  /** whether some of a cell's records have no altitude of their own: not shown before they are placed */
  static missing(words: Uint32Array): boolean {
    for (let o = 6; o < words.length; o += RECORD_WORDS) if (!(words[o]! & FLAGS)) return true;
    return false;
  }
  /** whether a cell's records need a foot: some without an altitude, or altitudes that are not one plane's */
  static needed(words: Uint32Array): boolean {
    return FarFeet.missing(words) || !oneplane(words);
  }

  add(c: FeetCell) {
    const unknown: number[] = [],
      known: number[] = [];
    for (let i = 0; i < c.words.length / RECORD_WORDS; i++) (c.words[i * RECORD_WORDS + 6]! & FLAGS ? known : unknown).push(i);
    const f32 = new Float32Array(c.words.buffer, c.words.byteOffset, c.words.length);
    const moves = [...unknown, ...known];
    const own = Float32Array.from(moves, (i, n) => (n < unknown.length ? Number.NaN : f32[i * RECORD_WORDS + 2]!));
    const far = fromCell(c.origin, 1000, 1000);
    const dLat = rad(far.lat - c.origin.lat) / 1000,
      dLon = rad(far.lon - c.origin.lon) / 1000;
    const R = 500;
    const corners = [-1, 1].flatMap((x) =>
      [-1, 1].map((y): [number, number] => [rad(c.origin.lat) + y * R * dLat, rad(c.origin.lon) + x * R * dLon]),
    );
    this.cells.set(c.key, {
      ...c,
      ...{ f32, unknown, moves, own, dLat, dLon, corners, placed: !unknown.length, due: 1, levels: -1, glide: null },
    });
    this.idle = false;
  }
  drop(key: string) {
    if (this.job?.cell.key === key) this.job = null;
    this.cells.delete(key);
  }
  clear() {
    this.job = null;
    this.cells.clear();
  }
  /** whether a cell still waits for its first place (not shown yet) */
  waits(key: string): boolean {
    return this.cells.get(key)?.placed === false;
  }
  /** one word of a cell's record changed by another (a tint): kept when it is next written */
  word(key: string, k: number, value: number) {
    const c = this.cells.get(key);
    if (c) c.words[k] = value >>> 0;
  }
  /** the cells not shown yet, those to be placed again, those gliding; the records' bytes held */
  stats() {
    let waiting = 0,
      due = 0,
      gliding = 0,
      bytes = 0;
    for (const c of this.cells.values()) {
      if (!c.placed) waiting++;
      else if (c.due) due++;
      if (c.glide) gliding++;
      bytes += c.words.byteLength;
    }
    return { cells: this.cells.size, waiting, due, gliding, bytes, ...this.counts };
  }

  /** what draws a cell's corners: one grid's own nodes — its level —, or −1 (several, or a grid's edge: placed again when a window moves).
   *  Read for every cell as a window moves, two thousand in a dense city: nothing allocated */
  private levelsOf(c: Held, grids: readonly DrawnGrid[]): number {
    let level = -1;
    for (const [la, lo] of c.corners) {
      const k = drawnGrid(grids, la, lo);
      if (k < 0 || !steady(grids[k]!, la, lo)) return -1;
      if (level >= 0 && grids[k]!.level !== level) return -1;
      level = grids[k]!.level;
    }
    return level;
  }

  /**
   * A frame. `grids`: what draws the ground now, the finest first (none: nothing placed). `changes`: the relief's, in order. `far(key)`: a cell's
   * distance from the eye [m] (+∞: last). `pixel`: a pixel's angle [rad]. `whole`: a film's frame — everything placed at once, no glide.
   */
  step(
    drawn: readonly DrawnGrid[],
    changes: readonly ReliefChange[],
    node: NodeHeight | null,
    far: (key: string) => number,
    pixel: number,
    whole = false,
  ) {
    const t0 = this.clock();
    const grids = drawn.filter((g) => g.level >= FINEST);
    const last = changes.length ? changes[changes.length - 1]!.seq : this.seen;
    if (last > this.seen) {
      for (const ch of changes) {
        if (ch.seq <= this.seen) continue;
        for (const c of this.cells.values())
          if (c.placed && !atHome(c, c.levels) && this.under(c, ch)) (c.due = t0 + FEET_QUIET_MS), (this.idle = false);
      }
      this.seen = last;
    }
    const key = grids.map((g) => `${g.level}:${g.window.i}:${g.window.j}`).join("|");
    if (key !== this.gridsKey) {
      this.gridsKey = key;
      // (the cell being placed: begun again on the new grids)
      if (this.job) (this.job.cell.due = t0), (this.job = null), (this.idle = false);
      // (only where the grid drawn is another: the nodes of one grid stand where they stood)
      for (const c of this.cells.values())
        if (c.placed && !c.due) {
          const levels = this.levelsOf(c, grids);
          if (atHome(c, levels) && atHome(c, c.levels)) c.levels = levels;
          else if (levels < 0 || levels !== c.levels) (c.due = t0), (this.idle = false);
        }
    }
    if (this.idle || !node || !grids.length) return;
    const over = () => !whole && this.clock() - t0 >= FEET_MS;
    const late = () => !whole && this.clock() - t0 >= WRITE_BY_MS;
    let waiting = false;
    // (a cell whose feet are known since the last frame: first — a whole city gliding never keeps a new one from being shown)
    const landed = () => {
      const { cell, levels, to } = this.job!;
      this.job = null;
      cell.levels = levels;
      this.land(cell, to!, far(cell.key), pixel, t0, whole);
    };
    if (this.job?.to) landed();
    // (the glides under way: a step each STEP_MS, the nearest first. Many at once — a city as a window moves —: the others wait where they
    // stand, then go the same way: a step is never longer for having waited)
    const steps: { c: Held; d: number }[] = [];
    for (const c of this.cells.values()) {
      if (!c.glide) continue;
      waiting = true;
      if (whole || t0 - c.glide.last >= STEP_MS) steps.push({ c, d: far(c.key) });
    }
    steps.sort((a, b) => a.d - b.d);
    for (const { c } of steps) {
      if (late()) break;
      const g = c.glide!;
      g.k = whole ? 1 : Math.min(1, g.k + Math.min(t0 - g.last, 1.5 * STEP_MS) / FEET_GLIDE_MS);
      const e = g.k * g.k * (3 - 2 * g.k);
      this.put(c, (n) => g.from[n]! + e * (g.to[n]! - g.from[n]!));
      g.last = t0;
      if (g.k >= 1) c.glide = null;
      c.write(c.words, false);
    }
    while (!over()) {
      if (this.job?.to) {
        if (late()) break;
        landed();
        continue;
      }
      if (!this.job) {
        let best: Held | null = null,
          at = Number.POSITIVE_INFINITY;
        for (const c of this.cells.values()) {
          if (!c.due) continue;
          waiting = true;
          if (c.due > t0 && !whole) continue;
          // (what is not shown yet before what only moves)
          const d = far(c.key) + (c.placed ? 1e7 : 0);
          if (!best || d < at) (best = c), (at = d);
        }
        if (!best) break;
        best.due = 0;
        this.counts.jobs++;
        this.job = {
          cell: best,
          run: feetOf(best.f32, best.words, best.moves, best.origin, best.dLat, best.dLon, grids, node, best.own),
          levels: this.levelsOf(best, grids),
          to: null,
        };
      }
      const r = this.job.run.next();
      if (r.done) this.job.to = r.value;
    }
    const ms = this.clock() - t0;
    this.counts.ms += ms;
    this.counts.worstMs = Math.max(this.counts.worstMs, ms);
    this.idle = !waiting && !this.job && ![...this.cells.values()].some((c) => c.due || c.glide);
  }

  private under(c: Held, ch: ReliefChange): boolean {
    if (ch.z < 0) return true;
    const [la0, lo0] = c.corners[0]!,
      [la1, lo1] = c.corners[3]!;
    const turn = Math.round(((ch.lon0 + ch.lon1) / 2 - lo0) / (2 * Math.PI)) * 2 * Math.PI;
    return ch.lon1 - turn >= lo0 && ch.lon0 - turn <= lo1 && ch.lat1 >= la0 && ch.lat0 <= la1;
  }
  private put(c: Held, at: (n: number) => number) {
    for (let n = 0; n < c.moves.length; n++) {
      const o = c.moves[n]! * RECORD_WORDS;
      c.f32[o + 2] = at(n);
      c.words[o + 6] = c.words[o + 6]! | FLAGS;
    }
  }
  /** a cell's feet known: placed for the first time; or moved — glided where it would show */
  private land(c: Held, to: Float32Array, d: number, pixel: number, now: number, whole: boolean) {
    if (!c.placed) {
      this.put(c, (n) => to[n]!);
      c.placed = true;
      this.counts.placed++;
      c.write(c.words, true);
      return;
    }
    const from = Float32Array.from(c.moves, (i) => c.f32[i * RECORD_WORDS + 2]!);
    let most = 0;
    for (let n = 0; n < to.length; n++) most = Math.max(most, Math.abs(to[n]! - from[n]!));
    if (most < SAME_M) return;
    this.counts.moved++;
    if (whole || most < d * pixel) {
      c.glide = null;
      this.put(c, (n) => to[n]!);
      c.write(c.words, false);
      return;
    }
    this.counts.glided++;
    c.glide = { from, to, k: 0, last: now };
  }
}
