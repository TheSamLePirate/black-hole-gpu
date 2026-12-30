// The chart's ground on the page (docs/PLAN-CARTES-AAA.md C1): the tiles asked of the worker nearest first, kept, drawn turned and scaled under
// the view — a tile on its way stood in for by its nearest parent, faded in over it —; the terrain at or above the craft's height coloured
// as a terrain warning colours it; the names written upright, the most telling first, none over another.

import { FONT } from "../font";
import { mercX, mercY } from "../../chart/mercator";
import type { ChartDone, ChartJob } from "../../chart/load";
import { type ChartBase, type ChartLabel, HEIGHTS_N } from "../../chart/paint";

import { BODY_RADIUS, type ChartBody } from "../../chart/urls";
import { isTheirs } from "../../chart/worlds";
import type { ChartView } from "./view";

interface Tile {
  bmp: ImageBitmap | null;
  labels: ChartLabel[];
  heights: Float32Array | null;
  state: "wait" | "ok" | "failed";
  /** when it came (its fade), when it may be asked again [performance.now], how often it failed */
  at: number;
  again: number;
  fails: number;
  used: number;
  /** its terrain's warning, for a height */
  warn: { key: number; cv: HTMLCanvasElement } | null;
}

/** Boxes taken on the screen: a name goes where none is. */
export class Placer {
  private r: [number, number, number, number][] = [];
  clear() {
    this.r.length = 0;
  }
  free(x0: number, y0: number, x1: number, y1: number) {
    return !this.r.some((q) => x0 < q[2] && x1 > q[0] && y0 < q[3] && y1 > q[1]);
  }
  take(x0: number, y0: number, x1: number, y1: number) {
    this.r.push([x0, y0, x1, y1]);
  }
  put(x0: number, y0: number, x1: number, y1: number) {
    if (!this.free(x0, y0, x1, y1)) return false;
    this.take(x0, y0, x1, y1);
    return true;
  }
}

/** The heights the terrain's warning starts from [m over the sea], for a craft at `alt`, `agl` over the ground: amber from a margin under
 *  it — less of one low down, or every field would be lit on the way to a runway —, red from its own height. */
export const warnFrom = (alt: number, agl: number): [number, number] => [alt - Math.min(300, Math.max(0, agl) * 0.6), alt + 15];

const FADE = 200;
const IN_FLIGHT = 6;
/** the Earth's equator [m], the width of its Mercator square */
const C_EARTH = 40_075_016.7;

let workerUrl = "chart-worker.js";
/** Where the worker's script is (relative to the page: the game's root; the crew's console, a level down, says its own). */
export function chartWorker(url: string) {
  workerUrl = url;
}

let worker: Worker | null | undefined;
let seq = 0;
const waiting = new Map<number, (r: ChartDone) => void>();
function ask(job: Omit<ChartJob, "id">): Promise<ChartDone> {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL(workerUrl, location.href), { type: "module" });
      worker.onmessage = (e: MessageEvent<ChartDone>) => {
        waiting.get(e.data.id)?.(e.data);
        waiting.delete(e.data.id);
      };
      // (its script refused — an old page's, offline —: the page paints, and what was asked is asked again)
      worker.onerror = () => {
        worker = null;
        for (const [id, f] of waiting) f({ id, error: "worker" });
        waiting.clear();
      };
    } catch {
      worker = null;
    }
  }
  const id = ++seq;
  // (asked then alone: the crew's console, built in parts, does not carry it from its start)
  if (!worker) return import("../../chart/load").then((m) => m.makeTile(job)).then((r) => ({ id, ...r }));
  return new Promise((ok) => {
    waiting.set(id, ok);
    worker!.postMessage({ ...job, id } satisfies ChartJob);
  });
}

/** Whether the tiles are painted off the page's thread: false once the worker's script was refused, the page painting in its place (a
 *  published site without chart-worker.js would show nothing else: tests/e2e/cartes.e2e.test.ts). */
export const offThread = (): boolean => !!worker;

export class ChartGround {
  base: ChartBase = "night";
  lang: "fr" | "en" = "en";
  /** the world shown, and its names when no tile carries them */
  body: ChartBody = "earth";
  /** its radius [m] */
  radius = BODY_RADIUS.earth;
  places: ChartLabel[] = [];
  /** the craft's height over the sea and over the ground [m]: the terrain's warning drawn for it (null: none) */
  warn: { alt: number; agl: number } | null = null;
  /** a picture laid over each tile — the weather's —, or null */
  skin: ((z: number, x: number, y: number) => CanvasImageSource | null) | null = null;
  /** a tile came: the owner draws again */
  onLoad: () => void = () => {};
  /** the last tile's painting [ms] (measures) */
  paintMs = 0;
  private tiles = new Map<string, Tile>();
  private frame = 0;
  private flying = 0;
  private shown = new Map<string, { a: number; f: number }>();
  /** the tiles of the last draw, what stood for each */
  private seen: { own: boolean; t: Tile | null }[] = [];
  private level = 0;

  get credit() {
    if (isTheirs(this.body)) return { fr: "Relief calculé par le jeu", en: "Relief computed by the game" }[this.lang];
    if (this.body !== "earth") return this.body === "moon" ? "NASA Moon Trek · LRO WAC, LOLA" : "NASA Mars Trek · Viking MDIM 2.1, MOLA";
    return this.base === "satellite"
      ? "© OpenStreetMap · OpenFreeMap · NASA GIBS · Sentinel-2 cloudless by EOX"
      : "© OpenStreetMap · OpenFreeMap · Terrarium";
  }
  /** every tile in view in (tests, captures) */
  get complete() {
    return this.seen.length > 0 && this.seen.every((s) => s.own && s.t?.state === "ok");
  }
  stats() {
    return { level: this.level, tiles: this.tiles.size, inView: this.seen.length, flying: this.flying, paintMs: this.paintMs };
  }

  private key(z: number, x: number, y: number) {
    return `${this.body}${this.base}${this.lang}/${z}/${x}/${y}`;
  }
  private load(z: number, x: number, y: number, px: number, now: number) {
    const k = this.key(z, x, y);
    let t = this.tiles.get(k);
    if (t && (t.state !== "failed" || now < t.again)) return;
    t ??= { bmp: null, labels: [], heights: null, state: "wait", at: 0, again: 0, fails: 0, used: this.frame, warn: null };
    t.state = "wait";
    this.tiles.set(k, t);
    this.flying++;
    const tile = t;
    void ask({ z, x, y, px, base: this.base, lang: this.lang, body: this.body, radius: this.radius })
      .catch((e): ChartDone => ({ id: 0, error: String(e) }))
      .then((r) => {
        this.flying--;
        if (r.bitmap) {
          tile.bmp?.close();
          tile.bmp = r.bitmap;
          tile.labels = r.labels ?? [];
          tile.heights = r.heights ?? null;
          tile.warn = null;
          tile.at = performance.now();
          this.paintMs = r.ms ?? 0;
        }
        if (r.error || r.partial) {
          // (asked again later — 2 s, 4 s … a minute —: a network come back finds its map)
          tile.fails++;
          tile.again = performance.now() + Math.min(60_000, 1000 * 2 ** tile.fails);
          tile.state = "failed";
        } else tile.state = "ok";
        this.onLoad();
      });
  }
  private trim(px: number) {
    const max = px > 400 ? 90 : 140;
    if (this.tiles.size <= max) return;
    const old = [...this.tiles].filter(([, t]) => t.state !== "wait" && t.used < this.frame).sort((a, b) => a[1].used - b[1].used);
    for (const [k, t] of old.slice(0, this.tiles.size - max)) {
      t.bmp?.close();
      this.tiles.delete(k);
    }
  }

  /** The ground under the view; true while a tile still fades in. */
  draw(c: CanvasRenderingContext2D, V: ChartView, dpr: number, now: number): boolean {
    this.frame++;
    const px = dpr > 1.25 ? 512 : 384;
    const z = Math.max(1, Math.min(18, Math.floor(V.zoom + 0.62)));
    this.level = z;
    const n = 2 ** z;
    const S = V.scale;
    const size = S / n;
    const [ax, ay] = V.anchor;
    const cs = Math.cos(V.rot),
      sn = Math.sin(V.rot);
    // (the tiles whose square meets the screen's: by their middles, within half a diagonal)
    const reach = Math.hypot(Math.max(ax, V.w - ax), Math.max(ay, V.h - ay)) / size + 1;
    const cx = V.mx * n,
      cy = V.my * n;
    const m = size * 0.7072 + 1;
    const want: { x: number; y: number; d: number; sx: number; sy: number }[] = [];
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(n - 1, Math.ceil(cy + reach)); y++)
      for (let x = Math.floor(cx - reach); x <= Math.ceil(cx + reach); x++) {
        const dx = (x + 0.5 - cx) * size,
          dy = (y + 0.5 - cy) * size;
        const sx = ax + dx * cs - dy * sn,
          sy = ay + dx * sn + dy * cs;
        if (sx < -m || sx > V.w + m || sy < -m || sy > V.h + m) continue;
        want.push({ x, y, d: Math.hypot(sx - V.w / 2, sy - V.h / 2), sx: dx - size / 2, sy: dy - size / 2 });
      }
    want.sort((a, b) => a.d - b.d);
    let fading = false;
    this.seen = [];
    c.save();
    c.translate(ax, ay);
    c.rotate(V.rot);
    c.imageSmoothingQuality = "low";
    const lap = 0.6;
    for (const q of want) {
      const wx = ((q.x % n) + n) % n;
      const t = this.tiles.get(this.key(z, wx, q.y)) ?? null;
      if (t) t.used = this.frame;
      const a = t?.bmp ? Math.min(1, (now - t.at) / FADE) : 0;
      let stand: Tile | null = t?.bmp ? t : null;
      if (a < 1) {
        // the nearest parent that is in, its part over this tile
        for (let up = 1; up <= Math.min(9, z - 1); up++) {
          const p = this.tiles.get(this.key(z - up, wx >> up, q.y >> up));
          if (!p?.bmp) continue;
          p.used = this.frame;
          const f = 2 ** up,
            s = p.bmp.width / f;
          c.drawImage(p.bmp, (wx % f) * s, (q.y % f) * s, s, s, q.sx, q.sy, size + lap, size + lap);
          stand ??= p;
          break;
        }
        fading ||= a > 0;
      }
      if (t?.bmp) {
        c.globalAlpha = a;
        c.drawImage(t.bmp, q.sx, q.sy, size + lap, size + lap);
        c.globalAlpha = 1;
      }
      this.seen.push({ own: !!t?.bmp, t: stand });
      const cloth = this.skin?.(z, wx, q.y);
      if (cloth) c.drawImage(cloth, q.sx, q.sy, size + lap, size + lap);
      if (this.warn && t?.heights) this.drawWarn(c, t, q.sx, q.sy, size + lap);
    }
    c.restore();
    // (what is missing, the nearest the middle first; then its grandparents: a zoom out finds a map)
    for (const q of want) {
      if (this.flying >= IN_FLIGHT) break;
      this.load(z, ((q.x % n) + n) % n, q.y, px, now);
    }
    for (const q of want) {
      if (this.flying >= IN_FLIGHT || z < 5) break;
      this.load(z - 3, (((q.x % n) + n) % n) >> 3, q.y >> 3, px, now);
    }
    this.trim(px);
    return fading;
  }

  /** What the terrain is warned of for a craft [m over the sea, m over the ground, m/s] — nothing parked, nothing high over another world,
   *  whose relief's zero is not the altitude's: the craft is placed over it by its height on it. */
  warnOver(d: { lat: number; lon: number; alt: number; agl: number; gs: number }): { alt: number; agl: number } | null {
    if (d.agl < 12 && d.gs < 12) return null;
    if (this.body === "earth") return { alt: d.alt, agl: d.agl };
    const under = this.heightAt(d.lat, d.lon);
    return under === null || d.agl > 20_000 ? null : { alt: under + d.agl, agl: d.agl };
  }

  private warnBudget = 0;
  private warnFrame = -1;
  private drawWarn(c: CanvasRenderingContext2D, t: Tile, x: number, y: number, side: number) {
    const [lo, hi] = warnFrom(this.warn!.alt, this.warn!.agl);
    const key = Math.round(lo / 20) * 100_000 + Math.round(hi / 20);
    if (this.warnFrame !== this.frame) (this.warnFrame = this.frame), (this.warnBudget = 5);
    if (t.warn?.key !== key && (!t.warn || this.warnBudget > 0)) {
      this.warnBudget--;
      const N = HEIGHTS_N;
      const cv = t.warn?.cv ?? document.createElement("canvas");
      if (cv.width !== N) cv.width = cv.height = N;
      const g = cv.getContext("2d")!;
      const im = g.createImageData(N, N);
      const d = im.data,
        h = t.heights!;
      for (let i = 0; i < h.length; i++) {
        const v = h[i]!;
        if (v < lo || v < 1) continue;
        const red = v >= hi;
        const o = 4 * i;
        d[o] = red ? 255 : 255;
        d[o + 1] = red ? 48 : 176;
        d[o + 2] = red ? 40 : 40;
        d[o + 3] = red ? 92 : 34 + 58 * ((v - lo) / Math.max(1, hi - lo));
      }
      g.putImageData(im, 0, 0);
      t.warn = { key, cv };
    }
    if (t.warn) c.drawImage(t.warn.cv, x, y, side, side);
  }

  /** The ground's height at a place [m over the sea], from the tiles in (null: not known). */
  heightAt(lat: number, lon: number): number | null {
    const mx = mercX(lon),
      my = mercY(lat);
    for (let z = this.level; z >= Math.max(1, this.level - 6); z--) {
      const n = 2 ** z;
      const x = Math.floor(mx * n) % n,
        y = Math.floor(my * n);
      const h = this.tiles.get(this.key(z, x, y))?.heights;
      if (!h) continue;
      const N = HEIGHTS_N;
      const u = Math.min(N - 1.001, Math.max(0, (mx * n - Math.floor(mx * n)) * N - 0.5)),
        v = Math.min(N - 1.001, Math.max(0, (my * n - y) * N - 0.5));
      const i = u | 0,
        j = v | 0,
        fx = u - i,
        fy = v - j;
      const at = (a: number, b: number) => h[b * N + a]!;
      return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
    }
    return null;
  }

  /** The street written nearest a place, within `reach` [m] (null: none in the tiles shown). */
  streetBy(lat: number, lon: number, reach: number): string | null {
    const x = mercX(lon),
      y = mercY(lat);
    const m = C_EARTH * Math.cos((lat * Math.PI) / 180);
    let best: string | null = null,
      d = reach;
    for (const s of this.seen)
      for (const L of s.t?.labels ?? []) {
        if (L.k !== "street") continue;
        const k = Math.hypot(L.x - x, L.y - y) * m;
        if (k < d) (d = k), (best = L.text);
      }
    return best;
  }

  /** The names over the ground, upright; true while one still fades. `few`: a small map's, the greatest alone. */
  names(c: CanvasRenderingContext2D, V: ChartView, put: Placer, dt: number, o: { few: boolean; alt: (m: number) => string }): boolean {
    const all: ChartLabel[] = [];
    // (a world's named places: those wide enough for the view, or its landing sites)
    for (const p of this.places) if (p.rank < 20 + V.zoom * 12) all.push(p);

    const had = new Set<Tile>();
    for (const s of this.seen)
      if (s.t && !had.has(s.t)) {
        had.add(s.t);
        all.push(...s.t.labels);
      }
    all.sort((a, b) => a.rank - b.rank);
    const day = this.base === "relief";
    const ink = day ? "#26313a" : "#dbe6ee",
      halo = day ? "rgba(255, 255, 255, 0.85)" : "rgba(4, 9, 14, 0.82)";
    const max = o.few ? 9 : 90,
      peaks = o.few ? 3 : 18;
    let n = 0,
      tops = 0;
    c.save();
    c.textBaseline = "middle";
    c.lineJoin = "round";
    let fading = false;
    const places = new Map<string, [number, number][]>();
    for (const L of all) {
      if (n >= max) break;
      if (o.few && (L.k === "road" || L.k === "state" || L.k === "village")) continue;
      if (L.k === "peak" && tops >= peaks) continue;
      const [x, y] = V.projectM(L.x, L.y);
      if (x < 4 || x > V.w - 4 || y < 4 || y > V.h - 4) continue;
      const key = `${L.k}|${L.text}`;
      const same = places.get(key);
      if (same?.some((q) => Math.hypot(q[0] - x, q[1] - y) < (L.k === "road" ? 260 : L.k === "street" ? 320 : L.k === "water" ? 700 : 120)))
        continue;
      const S = LOOK[L.k];
      const size = S.size * (o.few ? 0.92 : 1) + (L.k === "city" && L.rank < 14 ? 2 : 0);
      c.font = `${S.style ? `${S.style} ` : ""}${S.weight} ${size}px ${FONT}`;
      const text = S.caps ? L.text.toLocaleUpperCase() : L.text;
      c.letterSpacing = S.space ? `${S.space}px` : "0px";
      const w = c.measureText(text).width;
      const dot = L.k === "city" || L.k === "town" || L.k === "peak";
      const y1 = y + size * (L.ele !== undefined ? 1.55 : 0.62);
      // (at the right of its dot, else at its left)
      let x0 = dot ? x + 6 : x - w / 2;
      let ok = put.put((dot ? x - 4 : x0) - 3, y - size * 0.62, x0 + w + 3, y1);
      if (!ok && dot && L.ele === undefined && L.rank < 34) {
        x0 = x - 6 - w;
        ok = put.put(x0 - 3, y - size * 0.62, x + 4, y1);
      }
      if (!ok) continue;
      n++;
      if (L.k === "peak") tops++;
      if (same) same.push([x, y]);
      else places.set(key, [[x, y]]);
      const st = this.shown.get(key) ?? { a: 0, f: 0 };
      st.a = Math.min(1, st.a + dt / 0.22);
      st.f = this.frame;
      this.shown.set(key, st);
      fading ||= st.a < 1;
      c.globalAlpha = st.a * S.alpha;
      if (L.k === "road") {
        c.fillStyle = L.rank < 40 ? "#2f5f9e" : "#5c6a74";
        c.beginPath();
        c.roundRect(x0 - 3, y - size * 0.62, w + 6, size * 1.2, 2.5);
        c.fill();
        c.fillStyle = "#ffffff";
        c.fillText(text, x0, y + 0.5);
        continue;
      }
      c.strokeStyle = halo;
      c.lineWidth = 3;
      c.strokeText(text, x0, y);
      c.fillStyle = L.k === "water" ? (day ? "#1f5d86" : "#8cc7e8") : L.k === "peak" ? (day ? "#6b4a2c" : "#d9c7a6") : ink;
      c.fillText(text, x0, y);
      if (L.k === "peak") {
        c.beginPath();
        c.moveTo(x, y - 4);
        c.lineTo(x + 3.6, y + 2.6);
        c.lineTo(x - 3.6, y + 2.6);
        c.closePath();
        c.fill();
        if (L.ele !== undefined) {
          c.font = `600 ${size - 1}px ${FONT}`;
          c.strokeText(o.alt(L.ele), x0, y + size * 0.98);
          c.fillText(o.alt(L.ele), x0, y + size * 0.98);
        }
      } else if (dot) {
        c.beginPath();
        c.arc(x, y, L.k === "city" ? 2.4 : 1.7, 0, 2 * Math.PI);
        c.stroke();
        c.fill();
      }
    }
    c.restore();
    for (const [k, s] of this.shown) if (s.f < this.frame) this.shown.delete(k);
    return fading;
  }
}

const LOOK: Record<ChartLabel["k"], { size: number; weight: number; alpha: number; caps?: boolean; space?: number; style?: string }> = {
  country: { size: 13, weight: 700, alpha: 0.86, caps: true, space: 2.4 },
  state: { size: 11, weight: 600, alpha: 0.6, caps: true, space: 1.6 },
  city: { size: 13, weight: 700, alpha: 0.96 },
  town: { size: 12, weight: 600, alpha: 0.88 },
  village: { size: 11, weight: 500, alpha: 0.72 },
  water: { size: 11.5, weight: 500, alpha: 0.85, style: "italic", space: 0.6 },
  peak: { size: 10.5, weight: 600, alpha: 0.85 },
  road: { size: 9.5, weight: 700, alpha: 0.92 },
  street: { size: 11, weight: 500, alpha: 0.82 },
};
