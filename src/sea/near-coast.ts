// The coast as the near sea runs over it (docs/PLAN-MER-PROCHE-AAA.md MP2): the ground's height over the mean sea, land and bed, about
// the camera — the game's Earth draws no bed, its sea is flat on its relief. On land, the relief the game draws and lands on
// (our-surface.ts groundRelief); under the sea, a depth from the distance to the shore (Dean's equilibrium profile, a sand bar where the
// shore is gentle, steeper off a steep one), given over to the measured bathymetry offshore; between them, the strand: the land's edge
// carried down under the water.
//
// Axes: x east, z south [m] from an anchor (`local`), heights over the geoid. Pure: what it reads is handed in.
import { WGS84_A, WGS84_F } from "../system/ellipsoid";

export interface CoastAnchor {
  /** its place [rad] */
  lat: number;
  lon: number;
  /** metres a radian of longitude and of latitude there */
  east: number;
  north: number;
}
/** The anchor's metres a radian, on its world's figure — the Earth's ellipsoid, else its radius and flattening — (the radii of curvature there). */
export function coastAnchor(lat: number, lon: number, a = WGS84_A, f = WGS84_F): CoastAnchor {
  const e2 = f * (2 - f),
    w = 1 - e2 * Math.sin(lat) ** 2;
  return { lat, lon, east: (a / Math.sqrt(w)) * Math.cos(lat), north: (a * (1 - e2)) / w ** 1.5 };
}
export const toLocal = (a: CoastAnchor, lat: number, lon: number): [number, number] => {
  let d = lon - a.lon;
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d < -Math.PI) d += 2 * Math.PI;
  return [d * a.east, -(lat - a.lat) * a.north];
};
export const toGeodetic = (a: CoastAnchor, x: number, z: number): [number, number] => [a.lat - z / a.north, a.lon + x / a.east];

/** a land node stands so high over the sea [m] (the shore's rule everywhere: earth-shore.ts) */
export const LAND_M = 0.6;
/** a chunk's samples a side, its cell [m] */
export const CHUNK = 32;
export const CELL = 4;
/** a window's cells a side: 2 km, the shore's distance true to half of it less the eye's way */
export const SIDE = 512;
/** the distance past which the shore does not count [m] */
const REACH = 900;
/** the strand's edge: land carried under the water from no higher than so much [m] */
const STRAND_MOST = 2.4;

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much of a rock's shore it is (0 sand, 1 rock), by its land's rise over 40 m [m]. */
export const rocky = (steep: number) => smooth(2, 14, steep);
/**
 * The bed's depth [m] so far off the shore [m], under a land so steep (its rise over 40 m [m]): Dean 1991, h = A x^(2/3), A of fine sand
 * 0.13; off rocks the deep comes at once — 5 m of water 10 m out, 8 at 20, 15 at 50 (Cap Nègre, by one who knows it: "rocks, and soon
 * deep"; no survey is read) —, no steeper than the slope at the water's edge; a bar near 90 m where the shore is gentle — where a swell breaks —, a trough within it.
 */
export function bedDepth(d: number, steep: number, bar = 1): number {
  if (d <= 0) return 0;
  const k = rocky(steep);
  const A = 0.13 + 1.02 * k;
  let depth = Math.min((0.075 + 1.5 * k) * d, A * d ** (2 / 3) + 0.02);
  const sand = (1 - k) * bar;
  if (sand > 0) depth += sand * (0.45 * Math.exp(-(((d - 46) / 16) ** 2)) - 0.95 * Math.exp(-(((d - 88) / 20) ** 2)));
  return Math.max(depth, 0.02 * Math.min(d, 1));
}

/** Exact squared distances along one line (Felzenszwalb & Huttenlocher 2012), and the nearest site of each cell. */
function line(f: Float64Array, n: number, d: Float64Array, from: Int32Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s: number;
    do {
      const p = v[k]!;
      s = (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
    } while (s <= z[k]! && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    const p = v[k]!;
    d[q] = (q - p) * (q - p) + f[p]!;
    from[q] = p;
  }
}
/** For each cell of an n × n mask, the distance to the nearest set cell [cells], and that cell. */
export function nearest(mask: Uint8Array, n: number): { distance: Float32Array; cell: Int32Array } {
  const INF = 1e12,
    f = new Float64Array(n),
    d = new Float64Array(n),
    from = new Int32Array(n),
    v = new Int32Array(n),
    z = new Float64Array(n + 1);
  const column = new Float64Array(n * n),
    row = new Int32Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) f[j] = mask[j * n + i] ? 0 : INF;
    line(f, n, d, from, v, z);
    for (let j = 0; j < n; j++) {
      column[j * n + i] = d[j]!;
      row[j * n + i] = from[j]!;
    }
  }
  const distance = new Float32Array(n * n),
    cell = new Int32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) f[i] = column[j * n + i]!;
    line(f, n, d, from, v, z);
    for (let i = 0; i < n; i++) {
      const c = j * n + i;
      distance[c] = Math.min(Math.sqrt(d[i]!), 1e5);
      cell[c] = row[j * n + from[i]!]! * n + from[i]!;
    }
  }
  return { distance, cell };
}

/** The inland waters' cells no way over water leads to from the sea: `mask` the land's, `lake` the inland waters'. */
export function shut(mask: Uint8Array, lake: Uint8Array, n: number): number[] {
  const seen = Uint8Array.from(mask),
    way: number[] = [];
  for (let c = 0; c < n * n; c++)
    if (!seen[c] && !lake[c]) {
      seen[c] = 1;
      way.push(c);
    }
  while (way.length) {
    const c = way.pop()!,
      i = c % n;
    for (const [ok, d] of [
      [i > 0, c - 1],
      [i < n - 1, c + 1],
      [c >= n, c - n],
      [c < n * (n - 1), c + n],
    ] as const)
      if (ok && !seen[d]) {
        seen[d] = 1;
        way.push(d);
      }
  }
  const out: number[] = [];
  for (let c = 0; c < n * n; c++) if (!seen[c]) out.push(c);
  return out;
}

/** Boulders and ledges: −1 … 1, the same at a place for everyone. */
export function ledges(x: number, z: number): number {
  let sum = 0;
  for (const [size, share] of [
    [7.3, 0.65],
    [2.6, 0.35],
  ] as const) {
    const u = x / size,
      v = z / size,
      i = Math.floor(u),
      j = Math.floor(v),
      f = smooth(0, 1, u - i),
      g = smooth(0, 1, v - j);
    const at = (a: number, b: number) => {
      let h = (Math.imul(i + a, 0x27d4eb2d) ^ Math.imul(j + b, 0x165667b1)) >>> 0;
      h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
      return ((h ^ (h >>> 13)) >>> 0) / 2147483648 - 1;
    };
    sum += share * ((at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - g) + (at(0, 1) * (1 - f) + at(1, 1) * f) * g);
  }
  return sum;
}

export interface CoastSource {
  /** the land's height over the sea as the game draws it, at a footprint [m]; 0 on the sea */
  land(lat: number, lon: number): number;
  /** whether the map has an inland water there: a lake, a canal — the sea's only where it joins it */
  inland?(lat: number, lon: number): boolean;
  /** whether the tide bares and floods the shore there: `land` is then the ground itself, under the water too, and the bed is it */
  tidal?(): boolean;
  /** what stands so high over the level is land [m], where `land` knows it better than a survey does */
  dry?: number;
  /** the measured depth [m], and how sure it is (0 … 1) */
  depth(lat: number, lon: number): { depth: number; sure: number };
}
/** x0, z0, x1, z1 [m] */
export type Box = [number, number, number, number];
interface Window {
  /** its first cell on the world's lattice */
  i: number;
  j: number;
  land: Float32Array;
  /** to the shore [m]: over nothing at sea, under it on land */
  signed: Float32Array;
  /** at sea: the land's edge nearest [m over the sea], and its rise over the next 40 m */
  edge: Float32Array;
  steep: Float32Array;
  /** how much of a rock's shore the nearest one is, on both its sides (0 … 1) */
  rock: Float32Array;
  offshore: Float32Array;
  sure: Float32Array;
  /** where nothing is measured but a depth is within some 300 m: that one, in `offshore`, and how near it is (0 … 1) */
  hinted: Float32Array;
  sea: number;
}

/** The coast about the camera: chunks of the land's heights kept as they are read, a window over them. */
export class Coast {
  private chunks = new Map<string, Float32Array>();
  /** the chunks' cells as low as the sea that the map has for an inland water; none: no entry */
  private lakes = new Map<string, Uint8Array>();
  private window: Window | null = null;
  private job: Generator<void, Window> | null = null;
  private stale = false;
  /** where the last window in brought other heights than the one before [x0, z0, x1, z1]: where the two differ by more than a hand, and
   *  all it holds that the old one did not */
  changed: Box[] = [];
  private source: CoastSource;
  /** the tide bares and floods this shore: the relief knows its flats, its channels, its marsh — no beach of ours laid over them */
  readonly tidal: boolean;
  /** what stands so high over the level is land [m]: a survey's own water stands some decimetres over the mean sea, a flat's edge does not */
  private readonly dryAt: number;
  /** `level`: the sea's over the mean one [m] (the tide): its heights, its depths and its shore count from there */
  constructor(
    readonly anchor: CoastAnchor,
    source: CoastSource,
    readonly level = 0,
  ) {
    this.tidal = source.tidal?.() ?? false;
    this.dryAt = source.dry ?? (this.tidal ? 0.12 : LAND_M);
    this.source = {
      land: (lat, lon) => source.land(lat, lon) - level,
      inland: source.inland && ((lat, lon) => source.inland!(lat, lon)),
      depth: (lat, lon) => {
        const { depth, sure } = source.depth(lat, lon);
        // (a flat the tide bares: no depth there)
        return { depth: Math.max(depth + level, 0), sure: depth + level > 0.3 ? sure : 0 };
      },
    };
  }
  /** the window in: heights can be asked */
  get ready() {
    return !!this.window;
  }
  /** the share of the window that is sea */
  get sea() {
    return this.window?.sea ?? 0;
  }
  /** nothing being read */
  get idle() {
    return !this.job;
  }
  /** the way to the shore of each cell [m] (see toShore), and the window's corner [m] */
  get signed() {
    return this.window!.signed;
  }
  get rocks() {
    return this.window!.rock;
  }
  get corner(): [number, number] {
    return this.window ? [this.window.i * CELL, this.window.j * CELL] : [0, 0];
  }
  /** the ground may have changed: read again, the window kept until the new one is in */
  again() {
    this.chunks.clear();
    this.lakes.clear();
    this.stale = true;
  }
  private news(a: Window, b: Window): Box[] {
    const box = (w: Window): Box => [w.i * CELL, w.j * CELL, (w.i + SIDE) * CELL, (w.j + SIDE) * CELL],
      [x0, z0, x1, z1] = box(a),
      [u0, v0, u1, v1] = box(b),
      differs = this.differs(a, b);
    // (what the new one holds and the old one did not)
    const fresh: Box[] = [
      [u0, v0, Math.min(x0, u1), v1],
      [Math.max(x1, u0), v0, u1, v1],
      [Math.max(x0, u0), v0, Math.min(x1, u1), Math.min(z0, v1)],
      [Math.max(x0, u0), Math.max(z1, v0), Math.min(x1, u1), v1],
    ];
    return [...(differs ? [differs] : []), ...fresh.filter((r) => r[2] > r[0] && r[3] > r[1])];
  }
  private differs(a: Window, b: Window): Box | null {
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    const di = b.i - a.i,
      dj = b.j - a.j;
    for (let j = Math.max(0, -dj); j < Math.min(SIDE, SIDE - dj); j++)
      for (let i = Math.max(0, -di); i < Math.min(SIDE, SIDE - di); i++) {
        const p = j * SIDE + i,
          q = (j + dj) * SIDE + i + di;
        // (the depths too: read a cell in eight each way, they may come in after the land)
        const deep =
          (i + b.i) & 7 || (j + b.j) & 7
            ? 0
            : Math.abs(a.offshore[q]! * (a.sure[q]! + a.hinted[q]!) - b.offshore[p]! * (b.sure[p]! + b.hinted[p]!));
        if (Math.abs(a.land[q]! - b.land[p]!) < 0.1 && a.signed[q]! > 0 === b.signed[p]! > 0 && deep < 0.4) continue;
        x0 = Math.min(x0, i);
        x1 = Math.max(x1, i);
        z0 = Math.min(z0, j);
        z1 = Math.max(z1, j);
      }
    if (x1 < x0) return null;
    // (the bed follows the shore: as far as its profile reaches)
    const far = 160 / CELL;
    return [(b.i + x0 - far) * CELL, (b.j + z0 - far) * CELL, (b.i + x1 + 1 + far) * CELL, (b.j + z1 + 1 + far) * CELL];
  }
  /** The window kept about a place, at most `ms` of work now; true when a new one is in. */
  follow(x: number, z: number, ms: number, now: () => number = () => performance.now()): boolean {
    const w = this.window,
      ci = Math.floor(x / CELL / CHUNK) * CHUNK,
      cj = Math.floor(z / CELL / CHUNK) * CHUNK;
    const off = w ? Math.max(Math.abs(ci - w.i - SIDE / 2), Math.abs(cj - w.j - SIDE / 2)) : 1e9;
    if (!this.job && (off > 2 * CHUNK || this.stale)) {
      this.stale = false;
      this.job = this.make(ci - SIDE / 2, cj - SIDE / 2);
    }
    if (!this.job) return false;
    const stop = now() + ms;
    do {
      const step = this.job.next();
      if (step.done) {
        this.changed = w ? this.news(w, step.value) : [];
        this.window = step.value;
        this.job = null;
        // (the chunks far behind are given back)
        if (this.chunks.size > 900)
          for (const key of this.chunks.keys()) {
            const [a, b] = key.split(",").map(Number) as [number, number];
            if (Math.abs(a - ci) <= SIDE && Math.abs(b - cj) <= SIDE) continue;
            this.chunks.delete(key);
            this.lakes.delete(key);
          }
        return true;
      }
    } while (now() < stop);
    return false;
  }
  private chunk(i: number, j: number): Float32Array {
    const key = `${i},${j}`;
    let c = this.chunks.get(key);
    if (c) return c;
    c = new Float32Array(CHUNK * CHUNK);
    for (let v = 0, k = 0; v < CHUNK; v++)
      for (let u = 0; u < CHUNK; u++, k++) {
        const at = toGeodetic(this.anchor, (i + u + 0.5) * CELL, (j + v + 0.5) * CELL);
        c[k] = this.source.land(...at);
        if (c[k]! > this.dryAt || !this.source.inland?.(...at)) continue;
        let l = this.lakes.get(key);
        if (!l) this.lakes.set(key, (l = new Uint8Array(CHUNK * CHUNK)));
        l[k] = 1;
      }
    this.chunks.set(key, c);
    return c;
  }
  private *make(i0: number, j0: number): Generator<void, Window> {
    const n = SIDE,
      land = new Float32Array(n * n),
      mask = new Uint8Array(n * n),
      lake = new Uint8Array(n * n);
    let lakes = false;
    for (let j = 0; j < n; j += CHUNK)
      for (let i = 0; i < n; i += CHUNK) {
        const c = this.chunk(i0 + i, j0 + j);
        for (let v = 0; v < CHUNK; v++) land.set(c.subarray(v * CHUNK, (v + 1) * CHUNK), (j + v) * n + i);
        const l = this.lakes.get(`${i0 + i},${j0 + j}`);
        if (l) for (let v = 0; v < CHUNK; v++) lake.set(l.subarray(v * CHUNK, (v + 1) * CHUNK), (j + v) * n + i);
        lakes ||= !!l;
        yield;
      }
    // (a lone wet cell inland is no sea, nor a lone dry one an island: a cell goes with most of the nine about it)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let dry = 0;
        for (let v = -1; v <= 1; v++)
          for (let u = -1; u <= 1; u++)
            if (land[Math.min(Math.max(j + v, 0), n - 1) * n + Math.min(Math.max(i + u, 0), n - 1)]! > this.dryAt) dry++;
        mask[j * n + i] = dry >= 5 ? 1 : 0;
      }
    yield;
    // (a polder's canal lies as low as the sea behind its dyke: no swell runs there, no sand lies along it. A river's mouth joins it)
    if (lakes) {
      // (a corner of its bank, wet by its neighbours alone, is no sea's)
      for (let c = 0; c < n * n; c++) if (land[c]! > this.dryAt) lake[c] = 1;
      for (const c of shut(mask, lake, n)) {
        mask[c] = 1;
        land[c] = Math.max(land[c]!, this.dryAt + 0.05);
      }
      yield;
    }
    const toLand = nearest(mask, n);
    yield;
    const wet = mask.map((m) => 1 - m);
    const toSea = nearest(wet, n);
    yield;
    const signed = new Float32Array(n * n),
      edge = new Float32Array(n * n),
      steep = new Float32Array(n * n),
      rock = new Float32Array(n * n),
      offshore = new Float32Array(n * n),
      sure = new Float32Array(n * n),
      hinted = new Float32Array(n * n);
    const high = highest(land, n, 28 / CELL);
    yield;
    let sea = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const c = j * n + i;
        if (mask[c]) {
          signed[c] = -(toSea.distance[c]! - 0.5) * CELL;
          continue;
        }
        sea++;
        const d = (toLand.distance[c]! - 0.5) * CELL;
        signed[c] = d;
        const at = toLand.cell[c]!,
          ai = at % n,
          aj = (at / n) | 0;
        edge[c] = d < 1e4 ? land[at]! : 0;
        // (the land behind its edge, on the way that leads there)
        const l = Math.hypot(ai - i, aj - j) || 1,
          behind = (m: number) =>
            Math.min(Math.max(Math.round(aj + ((aj - j) / l) * (m / CELL)), 0), n - 1) * n +
            Math.min(Math.max(Math.round(ai + ((ai - i) / l) * (m / CELL)), 0), n - 1);
        // (its rise over 40 m; a wall's shows over 12 already, with the sea again behind it. And what the sea has on every side within
        // some metres is a rock: sand does not stand there)
        let inland = 0;
        for (let m = 0; m <= 48; m += 8) inland = Math.max(inland, toSea.distance[behind(m)]!);
        steep[c] = d < 1e4 ? (inland < 14 / CELL ? 14 : Math.max(land[behind(40)]!, 2.5 * land[behind(12)]! - 3, land[at]!)) : 0;
        // (a cove among rocks is rocks too: what stands within 28 m of its edge counts, unless a beach lies behind it — low for 40 m)
        if (d < 1e4 && !(land[behind(28)]! < 2.5 && land[behind(40)]! < 3.5)) steep[c] = Math.max(steep[c]!, high[at]!);
        if (!(i & 7) && !(j & 7)) {
          const m = this.source.depth(...toGeodetic(this.anchor, (i0 + i + 4) * CELL, (j0 + j + 4) * CELL));
          offshore[c] = m.depth;
          sure[c] = m.sure;
        }
      }
      if (!(j & 7)) yield;
    }
    hint(offshore, sure, hinted);
    // (the edges and the slopes jump where one nearest point gives way to another: evened out over some cells)
    yield* even(edge, mask, n, 3);
    yield* even(steep, mask, n, 5);
    for (let c = 0; c < n * n; c++) if (!mask[c]) rock[c] = rocky(steep[c]!);
    for (let c = 0; c < n * n; c++) if (mask[c]) rock[c] = toSea.distance[c]! < 1e4 ? rock[toSea.cell[c]!]! : 0;
    yield;
    return { i: i0, j: j0, land, signed, edge, steep, rock, offshore, sure, hinted, sea: sea / (n * n) };
  }
  /** To the shore [m]: over nothing at sea, under it on land. */
  toShore(x: number, z: number): number {
    const w = this.window;
    return w ? read(w.signed, x / CELL - 0.5 - w.i, z / CELL - 0.5 - w.j) : REACH;
  }
  /** How much of the bed is rock (0 … 1): a rock's shore, less and less of it out on the sand. */
  rock(x: number, z: number): number {
    const w = this.window;
    if (!w) return 0;
    const u = x / CELL - 0.5 - w.i,
      v = z / CELL - 0.5 - w.j;
    return read(w.rock, u, v) * (1 - 0.85 * smooth(25, 110, read(w.signed, u, v)));
  }
  /** Out of the window: the land and the depths as they are given, no shore between them. */
  private beyond(x: number, z: number): number {
    const place = toGeodetic(this.anchor, x, z),
      land = this.source.land(...place);
    if (land > this.dryAt || this.tidal) return land;
    const { depth, sure } = this.source.depth(...place);
    return -(sure > 0 ? Math.max(depth, 0.8) : 3);
  }
  /** The ground's height over the coast's level [m]. fine: the land asked of the game itself, not of the window's cells. */
  height(x: number, z: number, fine = false): number {
    const w = this.window;
    if (!w) return -20;
    const u = x / CELL - 0.5 - w.i,
      v = z / CELL - 0.5 - w.j;
    const inside = Math.min(u, v, SIDE - 1 - u, SIDE - 1 - v);
    if (inside < 0) return this.beyond(x, z);
    const d = read(w.signed, u, v);
    if (this.tidal) return fine && Math.abs(d) < 40 && inside > 0 ? this.source.land(...toGeodetic(this.anchor, x, z)) : read(w.land, u, v);
    const land = fine && d < 6 && inside > 0 ? this.source.land(...toGeodetic(this.anchor, x, z)) : read(w.land, u, v);
    if (d <= -CELL) return Math.max(land, 0.05);
    const off = Math.max(d, 0),
      s = read(w.steep, u, v),
      e = Math.min(read(w.edge, u, v), STRAND_MOST - 1.6 * rocky(s));
    // the strand: the land's edge runs down to the water within a few times its height — a rock's falls into it
    const k0 = rocky(s),
      carried = e * Math.exp(-off / ((6 - 5.4 * k0) * e + 2 - 1.2 * k0)),
      depth = bedDepth(off, s);
    let bed = -depth + carried;
    // boulders and ledges at a rock's foot, under the water
    const r = this.rock(x, z);
    if (r > 0.02) bed += r * Math.min(0.4 * depth, 1.5) * ledges(x, z);
    // the bathymetry offshore, on its own cells of 32 m, soon the only one
    const gi = Math.min(Math.max(u / 8 - 0.5, 0), SIDE / 8 - 1.001),
      gj = Math.min(Math.max(v / 8 - 0.5, 0), SIDE / 8 - 1.001);
    const far = coarse(w.offshore, w.sure, gi, gj);
    // (measured: EMODnet's 115 m, NOAA's 60 to 450 — nothing of the first tens of metres, right from there: cap Nègre 16 m at 100,
    // Cavalière 9 at 200 and 20 at 300, Bora Bora's lagoon a metre or two for a kilometre)
    // (shallower than a shore of this kind makes: at once — a lagoon under a mountain is no cape's foot)
    const measured = Math.max(far.depth, 0.8);
    const k = (measured < depth ? smooth(0, 40, off) : smooth(30, 200, off)) * far.sure;

    // (a cove the measure's coarse cells have for land: no deeper than what is measured off it, let alone the 18 m its hills made it — Porquerolles,
    // 30 Dec 2026, a sand bank cut straight where the first measured cell began)
    const near = far.sure < 1 ? coarse(w.offshore, w.hinted, gi, gj) : null,
      both = far.sure + (near?.sure ?? 0),
      most = near && near.sure > 0 ? Math.max((far.depth * far.sure + near.depth * near.sure) / both, 0.8) : depth;
    if (most < depth) bed += (-most - bed) * smooth(0, 40, off) * Math.min(both, 1);
    else if (k > 0) bed += (-measured - bed) * k;
    if (d >= 0) return bed;
    // within a cell of the shore, on its land side: from the one into the other
    const t = smooth(-CELL, 0, d);
    return Math.max(land, 0.05) * (1 - t) + bed * t;
  }
}
/** The highest within so many cells, each way. */
function highest(a: Float32Array, n: number, r: number): Float32Array {
  let from = a;
  for (let pass = 0; pass < 2; pass++) {
    const to = new Float32Array(n * n),
      step = pass ? n : 1;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let most = -1e9;
        const c = pass ? i * n + j : j * n + i;
        for (let q = Math.max(-r, -i); q <= Math.min(r, n - 1 - i); q++) most = Math.max(most, from[c + q * step]!);
        to[c] = most;
      }
    from = to;
  }
  return from;
}
function* even(a: Float32Array, mask: Uint8Array, n: number, r: number): Generator<void> {
  const b = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < n; j++) {
      let sum = 0,
        count = 0;
      const at = (i: number) => (pass ? i * n + j : j * n + i);
      const add = (i: number, k: number) => {
        if (i < 0 || i >= n || mask[at(i)]) return;
        sum += k * a[at(i)]!;
        count += k;
      };
      for (let i = -r; i < n; i++) {
        add(i + r, 1);
        if (i < 0) continue;
        b[at(i)] = count ? sum / count : a[at(i)]!;
        add(i - r, -1);
      }
    }
    a.set(b);
    yield;
  }
}
function read(a: Float32Array, u: number, v: number): number {
  const i = Math.min(Math.max(Math.floor(u), 0), SIDE - 2),
    j = Math.min(Math.max(Math.floor(v), 0), SIDE - 2),
    f = Math.min(Math.max(u - i, 0), 1),
    g = Math.min(Math.max(v - j, 0), 1),
    c = j * SIDE + i;
  return (a[c]! * (1 - f) + a[c + 1]! * f) * (1 - g) + (a[c + SIDE]! * (1 - f) + a[c + SIDE + 1]! * f) * g;
}
/** how far a measured depth speaks for the water beside it that has none [m] */
const HINT_M = 320;
/** The bathymetry's cells without a measure given the nearest one's depth, and how near it is. */
function hint(depth: Float32Array, sure: Float32Array, hinted: Float32Array) {
  const n = SIDE / 8,
    known = new Uint8Array(n * n);
  let any = 0;
  for (let c = 0; c < n * n; c++) any += known[c] = sure[((c / n) | 0) * 8 * SIDE + (c % n) * 8]! > 0 ? 1 : 0;
  if (!any || any === n * n) return;
  const to = nearest(known, n);
  for (let c = 0; c < n * n; c++) {
    if (known[c]) continue;
    const at = ((c / n) | 0) * 8 * SIDE + (c % n) * 8,
      from = to.cell[c]!;
    depth[at] = depth[((from / n) | 0) * 8 * SIDE + (from % n) * 8]!;
    // (whole over half the way, then given back to the shore's own guess)
    hinted[at] = Math.min(Math.max(2 - (2 * to.distance[c]! * 8 * CELL) / HINT_M, 0), 1);
  }
}
/** the bathymetry's cells, one in eight of the window's each way; those on land, or unknown, do not count */
function coarse(depth: Float32Array, sure: Float32Array, u: number, v: number): { depth: number; sure: number } {
  const i = Math.floor(u),
    j = Math.floor(v),
    f = u - i,
    g = v - j;
  let sum = 0,
    all = 0;
  for (let k = 0; k < 4; k++) {
    const a = k & 1,
      b = k >> 1,
      c = (j + b) * 8 * SIDE + (i + a) * 8,
      w = (a ? f : 1 - f) * (b ? g : 1 - g) * sure[c]!;
    sum += w * depth[c]!;
    all += w;
  }
  return { depth: all > 0 ? sum / all : 0, sure: Math.min(all, 1) };
}
