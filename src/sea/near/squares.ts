// The sea bed's nested squares of heights kept about the eye (bed.ts draws them): what an eye that moves brings in is read, not the whole square
// again, and a few milliseconds a frame. Until 30 December 2026 a square was read whole, at once, each time the eye had gone 24 of its cells: 66 000
// heights every 12 m for the finest — nine times a second under an aircraft, the images at 85 ms instead of 20. Pure: no Three, no GPU.
import type { NearGround } from "./frame";

/** x0, z0, x1, z1 [m] */
export type BedBox = readonly [number, number, number, number];
/** cells of a square: i0, j0, i1, j1, the last ones out */
type Cells = [number, number, number, number];
export interface BedSquare {
  /** its first sample's place [m] */
  x: number;
  z: number;
  cell: number;
  /** its heights stand for the ground: shown */
  shown: boolean;
}
/** a square as it is being read: shown once whole, and with the others when the ground has changed */
interface Draft {
  heights: Float32Array;
  x: number;
  z: number;
  read: boolean;
  /** other heights than the ones shown */
  news: boolean;
}

/** a square follows the eye when it has gone so many of its cells from its middle */
const SLACK = 24;
/** its corners lie on the world's lattice of so many cells: a square that moves shows the same ones again */
const LATTICE = 8;
/** what the readings may take of a frame [ms] */
const FRAME_MS = 2.5;
/** heights between two looks at the clock */
const PIECE = 256;

/** What a square that moves by (di, dj) cells does not hold yet, and where it holds what a change touched. */
export function missing(n: number, di: number, dj: number, dirty: readonly Cells[] = []): Cells[] {
  if (Math.abs(di) >= n || Math.abs(dj) >= n) return [[0, 0, n, n]];
  // (its rows whole, then its columns beside them)
  const j0 = dj > 0 ? 0 : -dj,
    j1 = dj > 0 ? n - dj : n,
    i0 = di > 0 ? 0 : -di,
    i1 = di > 0 ? n - di : n;
  const out: Cells[] = [
    [0, 0, n, j0],
    [0, j1, n, n],
    [0, j0, i0, j1],
    [i1, j0, n, j1],
    ...dirty.map((d): Cells => [Math.max(d[0], i0), Math.max(d[1], j0), Math.min(d[2], i1), Math.min(d[3], j1)]),
  ];
  return out.filter((c) => c[2] > c[0] && c[3] > c[1]);
}

/**
 * How much of a water tile's bed (`region`, in millimetres) lies elsewhere than the ground does now, by a metre and a half and more, sea or land
 * become the other: a share of the tile (0 … 1), of 512 m of it at most. A place every 64 m or closer: with sixty-four of them on the widest
 * tiles, 2 km, one alone fell on a hill of the coarse relief, 200 m wide and 16 high — a dark spike of water at the end of the Almanarre's
 * beach (30 Dec 2026).
 */
export function tileAstray(
  r: { origin: readonly number[]; cell: number; width: number; height: number; bed: ArrayLike<number> },
  height: (x: number, z: number) => number,
): number {
  const step = Math.max(Math.min(r.height >> 3, Math.round(64 / r.cell)), 1);
  let off = 0;
  for (let j = step >> 1; j < r.height; j += step)
    for (let i = step >> 1; i < r.width; i += step) {
      const has = r.bed[j * r.width + i]! / 1000,
        is = height(r.origin[0]! + (i + 0.5) * r.cell, r.origin[1]! + (j + 0.5) * r.cell);
      if (Math.min(has, is) < 0.5 && Math.abs(has - is) > 1.5) off++;
    }
  return Math.min((off * (step * r.cell) ** 2) / Math.min(r.height * r.cell, 512) ** 2, 1);
}

/**
 * Whether the waves of a square were bent on another ground than it has now: a hundredth of its places under the water by a metre and a half
 * and more off. `depth`: metres under `level`, a cell each. (The relief came in finer while the water was being made, on a Mac under load:
 * the swell broke, a hundred metres of white water, on a bank that was gone — 30 Dec 2026.)
 */
export function bentElsewhere(
  chart: {
    level: number;
    maps: readonly { origin: readonly number[]; cell: number; width: number; height: number; depth: ArrayLike<number> }[];
  },
  height: (x: number, z: number) => number,
): boolean {
  // (the fine square: the wide one's cells are sixteen metres, their mean no ground's)
  const m = chart.maps.find((map) => map.cell <= 4);
  if (!m) return false;
  const step = Math.max(m.width >> 5, 1);
  let off = 0,
    all = 0;
  for (let j = step >> 1; j < m.height; j += step)
    for (let i = step >> 1; i < m.width; i += step) {
      const had = chart.level - m.depth[j * m.width + i]!,
        has = height(m.origin[0]! + (i + 0.5) * m.cell, m.origin[1]! + (j + 0.5) * m.cell);
      all++;
      if (Math.min(had, has) < chart.level + 0.5 && Math.abs(had - has) > 1.5) off++;
    }
  return off > 0.01 * all;
}

export class BedSquares {
  /** level after level, row after row: a height [m], how much of it is rock; as shown */
  readonly heights: Float32Array<ArrayBuffer>;
  readonly squares: BedSquare[];
  private drafts: Draft[];
  /** what changed since a square was read; null: all of it */
  private dirty: (BedBox[] | null)[];
  private busy = false;
  private waiting: (() => void) | null = null;
  private since = 0;
  private budget = FRAME_MS;
  private last: { x: number; z: number; at: number } | null = null;
  private pace = 0;
  private gone = false;

  constructor(
    private readonly ground: NearGround,
    readonly cells: readonly number[],
    readonly side: number,
    /** a square is another one: its heights, its place, or whether it is shown */
    private readonly onShow: (level: number) => void,
    private readonly clock: () => number = () => performance.now(),
  ) {
    this.heights = new Float32Array(2 * side * side * cells.length).fill(-60);
    this.squares = cells.map((cell) => ({ x: 0, z: 0, cell, shown: false }));
    this.drafts = cells.map(() => ({ heights: new Float32Array(2 * side * side), x: 0, z: 0, read: false, news: false }));
    this.dirty = cells.map(() => null);
  }

  /** every square read on the ground as it is now */
  get settled() {
    return !this.busy && this.dirty.every((d) => d !== null && !d.length);
  }

  /** the ground is another one there; no box: everywhere */
  changed(box?: BedBox | null) {
    this.dirty = this.dirty.map((d) => (d && box ? [...d, box] : null));
  }

  private stale(level: number) {
    const d = this.dirty[level];
    return !d || d.length > 0;
  }
  /** the eye crosses it in less than a second: read, it would be out of its sight already */
  private outrun(level: number) {
    return this.pace > (this.cells[level]! * this.side) / 2;
  }

  /**
   * What is read shown: a square that only moved at once; after a change of the ground all of them in one image — one after the other, the
   * edge of a square of the new ground stood in the old one's (30 Dec 2026). One that is outrun gives way to the wider ones meanwhile.
   */
  private show() {
    for (const level of this.cells.keys()) if (this.stale(level) && !this.outrun(level)) return;
    for (const [level, s] of this.squares.entries()) {
      const d = this.drafts[level]!;
      if (this.stale(level)) {
        if (!s.shown) continue;
        s.shown = false;
      } else {
        if (!d.read || (!d.news && s.shown)) continue;
        this.heights.set(d.heights, 2 * level * this.side * this.side);
        s.x = d.x;
        s.z = d.z;
        s.shown = true;
        d.news = false;
      }
      this.onShow(level);
    }
  }

  /** the square to read next for an eye there, if any */
  private next(x: number, z: number): number | null {
    // (the finest first where nothing is known yet)
    for (const [level, d] of this.drafts.entries()) if (!d.read) return level;
    // (what the ground's change left first: nothing else is shown before)
    for (const level of this.cells.keys()) if (this.stale(level) && !this.outrun(level)) return level;
    // (then the widest: an eye that runs leaves the finest behind over and over, and nothing else would have its turn)
    for (let level = this.cells.length - 1; level >= 0; level--) {
      const cell = this.cells[level]!,
        d = this.drafts[level]!,
        half = ((this.side - 1) / 2) * cell;
      if (this.outrun(level)) continue;
      if (Math.max(Math.abs(x - d.x - half), Math.abs(z - d.z - half)) >= SLACK * cell) return level;
    }
    return null;
  }

  /** the eye is there now: the frame's share of the reading [ms] */
  follow(x: number, z: number, ms = FRAME_MS) {
    this.budget = ms;
    const now = this.clock();
    if (this.last && now > this.last.at) {
      const v = Math.hypot(x - this.last.x, z - this.last.z) / ((now - this.last.at) / 1000);
      this.pace += (v - this.pace) * Math.min((now - this.last.at) / 500, 1);
    }
    this.last = { x, z, at: now };
    if (this.busy) {
      this.waiting?.();
      return;
    }
    this.show();
    const level = this.next(x, z);
    if (level !== null) void this.read(level, x, z);
  }

  /** all of them read about a place, before anything is drawn: `ms` at a time, the page's own work between */
  async first(x: number, z: number, ms = 5) {
    this.budget = ms;
    while (!this.gone) {
      const level = this.drafts.findIndex((d) => !d.read);
      if (level < 0) break;
      const done = this.read(level, x, z);
      while (this.busy && !this.gone) {
        await new Promise((go) => setTimeout(go, 8));
        this.waiting?.();
      }
      await done;
    }
    this.budget = FRAME_MS;
  }

  dispose() {
    this.gone = true;
    this.waiting?.();
  }

  private work = {
    turn: async () => {
      if (this.clock() - this.since < this.budget) return;
      // (the next frame's, or, an image that stands still asking for none, a while later)
      await new Promise<void>((go) => {
        this.waiting = go;
        setTimeout(go, 100);
      });
      this.waiting = null;
      this.since = this.clock();
    },
  };

  private async read(level: number, x: number, z: number) {
    this.busy = true;
    this.since = this.clock();
    try {
      const n = this.side,
        s = this.drafts[level]!,
        cell = this.cells[level]!,
        step = LATTICE * cell,
        half = ((n - 1) / 2) * cell;
      const x0 = Math.round(x / step) * step - half,
        z0 = Math.round(z / step) * step - half;
      const di = Math.round((x0 - s.x) / cell),
        dj = Math.round((z0 - s.z) / cell),
        dirty = this.dirty[level]!;
      // (what changes from here on is for the next reading)
      this.dirty[level] = [];
      const known = s.read && dirty !== null;
      const boxes = (dirty ?? []).map(
        (b): Cells => [
          Math.floor((b[0] - x0) / cell),
          Math.floor((b[1] - z0) / cell),
          Math.ceil((b[2] - x0) / cell) + 1,
          Math.ceil((b[3] - z0) / cell) + 1,
        ],
      );
      const out = new Float32Array(2 * n * n);
      // (what it holds already goes along)
      if (known)
        for (let j = Math.max(0, -dj); j < Math.min(n, n - dj); j++) {
          const from = 2 * ((j + dj) * n + Math.max(0, di)),
            wide = 2 * Math.max(n - Math.abs(di), 0);
          out.set(s.heights.subarray(from, from + wide), 2 * (j * n + Math.max(0, -di)));
        }
      for (const [i0, j0, i1, j1] of missing(n, known ? di : n, known ? dj : n, boxes)) {
        const w = i1 - i0,
          h = await this.ground.read(
            { origin: [x0 + (i0 - 0.5) * cell, z0 + (j0 - 0.5) * cell], cell, width: w, height: j1 - j0 },
            this.work,
          );
        if (this.gone) return;
        let since = 0;
        for (let j = j0, c = 0; j < j1; j++) {
          for (let i = i0; i < i1; i++, c++) {
            const o = 2 * (j * n + i);
            out[o] = h[c]!;
            out[o + 1] = this.ground.rock?.(x0 + i * cell, z0 + j * cell) ?? 0;
          }
          since += w;
          if (since < PIECE) continue;
          since = 0;
          await this.work.turn();
        }
      }
      if (this.gone) return;
      s.heights = out;
      s.x = x0;
      s.z = z0;
      s.read = s.news = true;
      this.show();
    } finally {
      this.busy = false;
    }
  }
}
