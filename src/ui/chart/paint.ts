// The chart's ground painted (docs/PLAN-CARTES-AAA.md C1): one tile of a map in the game's own hand — the relief shaded and tinted by
// height (Terrarium), the seas by depth, the forests, towns, roads, airports and borders from OpenStreetMap's vector tiles (OpenFreeMap, the
// scenery's own source) —, its names handed apart: the page writes them upright however the map is turned. Pure but for a 2D context:
// the same in the worker (chart/worker.ts) and, where there is none, on the page.

import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import { TileReader } from "../../system/tile-reader";
import type { ChartBody } from "./urls";

export type ChartBase = "night" | "relief" | "satellite";
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type LabelKind = "country" | "state" | "city" | "town" | "village" | "water" | "peak" | "road" | "street";
export interface ChartLabel {
  k: LabelKind;
  /** its name; a peak's height under it [m] */
  text: string;
  ele?: number;
  /** its place (Mercator 0…1) */
  x: number;
  y: number;
  /** the smaller, the more it matters */
  rank: number;
}

/** A tile's heights kept for the page (the elevation under the pointer, the terrain's warning): n × n. */
export const HEIGHTS_N = 64;

interface Shape {
  /** 1 a point, 2 lines, 3 a polygon */
  type: number;
  cls: string;
  /** lines, or a polygon's rings: x, y, x, y … in the tile's units (0…1) */
  parts: Float32Array[];
  box: [number, number, number, number];
  p: Record<string, unknown>;
}
export type Parsed = Record<string, Shape[]>;

const LAYERS = ["water", "waterway", "landcover", "landuse", "park", "aeroway", "boundary", "transportation", "building"];

/** A vector tile read once: its shapes in floats, its names as points. */
export function parseVector(bytes: Uint8Array): Parsed {
  const out: Parsed = {};
  const vt = new VectorTile(new TileReader(bytes) as never);
  for (const name of [...LAYERS, "place", "water_name", "mountain_peak", "transportation_name"]) {
    const L = vt.layers[name];
    if (!L) continue;
    const list: Shape[] = [];
    for (let i = 0; i < L.length; i++) {
      const f = L.feature(i);
      const p = f.properties as Record<string, unknown>;
      const e = f.extent;
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      const parts = f.loadGeometry().map((r) => {
        const a = new Float32Array(r.length * 2);
        r.forEach((q, j) => {
          const x = q.x / e,
            y = q.y / e;
          a[2 * j] = x;
          a[2 * j + 1] = y;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        });
        return a;
      });
      list.push({ type: f.type, cls: String(p.class ?? ""), parts, box: [x0, y0, x1, y1], p });
    }
    out[name] = list;
  }
  return out;
}

type RGB = [number, number, number];
const hex = (s: string): RGB => [
  Number.parseInt(s.slice(1, 3), 16),
  Number.parseInt(s.slice(3, 5), 16),
  Number.parseInt(s.slice(5, 7), 16),
];

export interface Style {
  land: [number, RGB][];
  sea: [number, RGB][];
  /** the relief's shading: how much light, how much dark */
  lit: number;
  dark: number;
  wood: string;
  grass: string;
  ice: string;
  sand: string;
  town: string;
  industry: string;
  park: string;
  building: string;
  shore: string;
  river: string;
  casing: string;
  motorway: string;
  primary: string;
  secondary: string;
  minor: string;
  rail: string;
  border: string;
  state: string;
  apron: string;
  runway: string;
  taxi: string;
}
const ramp = (l: [number, string][]): [number, RGB][] => l.map(([h, c]) => [h, hex(c)]);

export const STYLES: Record<Exclude<ChartBase, "satellite">, Style> = {
  // (the cockpit's: slate land, blue water, amber motorways — bright enough to read, dark enough for the symbols over it)
  night: {
    land: ramp([
      [0, "#18242a"],
      [250, "#1d2b30"],
      [800, "#263538"],
      [1600, "#334042"],
      [2600, "#46504f"],
      [3600, "#6c7473"],
      [4800, "#a9b0ae"],
    ]),
    sea: ramp([
      [-6000, "#04131f"],
      [-3000, "#061a2a"],
      [-400, "#092538"],
      [-60, "#0b3048"],
      [0, "#0e3a56"],
    ]),
    lit: 0.55,
    dark: 0.72,
    wood: "rgba(46, 92, 70, 0.34)",
    grass: "rgba(70, 100, 70, 0.16)",
    ice: "rgba(196, 220, 232, 0.4)",
    sand: "rgba(150, 128, 88, 0.22)",
    town: "rgba(150, 160, 170, 0.2)",
    industry: "rgba(150, 140, 170, 0.16)",
    park: "rgba(110, 170, 120, 0.35)",
    building: "rgba(150, 168, 182, 0.28)",
    shore: "rgba(96, 178, 216, 0.55)",
    river: "#17537a",
    casing: "rgba(8, 14, 18, 0.75)",
    motorway: "#d09a52",
    primary: "#8b9aa3",
    secondary: "#66757e",
    minor: "#4a5860",
    rail: "#5d6a72",
    border: "rgba(228, 214, 190, 0.6)",
    state: "rgba(200, 210, 220, 0.24)",
    apron: "rgba(120, 136, 150, 0.32)",
    runway: "#c3d0d9",
    taxi: "#7c8c97",
  },
  // (a paper chart's: to prepare a flight)
  relief: {
    land: ramp([
      [0, "#c4d4ac"],
      [250, "#d6dcb0"],
      [800, "#e2d3a4"],
      [1600, "#cfac7e"],
      [2600, "#b8967c"],
      [3600, "#d6cbc4"],
      [4800, "#fbfafa"],
    ]),
    sea: ramp([
      [-6000, "#3f7dac"],
      [-3000, "#5a95c0"],
      [-400, "#7fb2d4"],
      [-60, "#a2cbe2"],
      [0, "#b4d6e8"],
    ]),
    lit: 0.4,
    dark: 0.62,
    wood: "rgba(92, 140, 84, 0.34)",
    grass: "rgba(140, 180, 100, 0.2)",
    ice: "rgba(240, 248, 252, 0.75)",
    sand: "rgba(236, 216, 160, 0.4)",
    town: "rgba(150, 120, 110, 0.32)",
    industry: "rgba(150, 130, 150, 0.28)",
    park: "rgba(60, 120, 60, 0.4)",
    building: "rgba(110, 90, 84, 0.45)",
    shore: "rgba(50, 110, 150, 0.7)",
    river: "#5a9cc4",
    casing: "rgba(90, 70, 50, 0.6)",
    motorway: "#d9772e",
    primary: "#efc56a",
    secondary: "#f6e6b2",
    minor: "#ffffff",
    rail: "#6a625c",
    border: "rgba(110, 40, 80, 0.75)",
    state: "rgba(110, 60, 90, 0.35)",
    apron: "rgba(120, 120, 130, 0.35)",
    runway: "#4a4f58",
    taxi: "#8d929a",
  },
};
/** Over the satellites' photographs: roads, borders and airports alone, light. */
const PHOTO: Partial<Style> = {
  river: "rgba(0,0,0,0)",
  casing: "rgba(0, 0, 0, 0.35)",
  motorway: "rgba(255, 200, 120, 0.75)",
  primary: "rgba(255, 255, 255, 0.45)",
  secondary: "rgba(255, 255, 255, 0.3)",
  minor: "rgba(255, 255, 255, 0.2)",
  rail: "rgba(255, 255, 255, 0.18)",
  border: "rgba(255, 238, 200, 0.75)",
  state: "rgba(255, 255, 255, 0.25)",
};

function rampAt(r: [number, RGB][], h: number, out: Float32Array) {
  let k = 1;
  while (k < r.length - 1 && r[k]![0] < h) k++;
  const [h0, a] = r[k - 1]!,
    [h1, b] = r[k]!;
  const f = Math.min(1, Math.max(0, (h - h0) / (h1 - h0)));
  for (let i = 0; i < 3; i++) out[i] = a[i]! + (b[i]! - a[i]!) * f;
}

/** Terrarium's pixels to heights [m]. */
export function heightsOf(px: Uint8ClampedArray): Float32Array {
  const h = new Float32Array(px.length / 4);
  for (let i = 0; i < h.length; i++) h[i] = px[4 * i]! * 256 + px[4 * i + 1]! + px[4 * i + 2]! / 256 - 32768;
  return h;
}

/** A part of a heights' tile (its corner, its side: shares of it) read at n × n, the edges one-sided. */
export function cropHeights(src: Float32Array, N: number, u0: number, v0: number, side: number, n: number): Float32Array {
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const y = Math.min(N - 1.001, Math.max(0, (v0 + ((j + 0.5) / n) * side) * N - 0.5));
    const y0 = y | 0,
      fy = y - y0;
    for (let i = 0; i < n; i++) {
      const x = Math.min(N - 1.001, Math.max(0, (u0 + ((i + 0.5) / n) * side) * N - 0.5));
      const x0 = x | 0,
        fx = x - x0;
      const a = src[y0 * N + x0]!,
        b = src[y0 * N + x0 + 1]!,
        c = src[(y0 + 1) * N + x0]!,
        d = src[(y0 + 1) * N + x0 + 1]!;
      out[j * n + i] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    }
  }
  return out;
}

/** The land's and the sea's pictures (n × n RGBA) from the heights: tinted by height, lit from the north-west. */
export function shade(h: Float32Array, n: number, mpp: number, z: number, st: Style): { land: ImageData; sea: ImageData } {
  const land = new ImageData(n, n),
    sea = new ImageData(n, n);
  const L = land.data,
    S = sea.data;
  // (small scales: the slopes are averaged away — drawn stronger, as an atlas does)
  const ex = (1.6 + Math.max(0, 12 - z) * 1.15) / (2 * mpp);
  const c = new Float32Array(3);
  // (the light: from the north-west, 42° up)
  const lx = -0.525,
    ly = -0.525,
    lz = 0.669;
  for (let j = 0; j < n; j++) {
    const jm = Math.max(0, j - 1),
      jp = Math.min(n - 1, j + 1);
    const ky = 2 / (jp - jm);
    for (let i = 0; i < n; i++) {
      const im = Math.max(0, i - 1),
        ip = Math.min(n - 1, i + 1);
      const v = h[j * n + i]!;
      const gx = (h[j * n + ip]! - h[j * n + im]!) * (2 / (ip - im)) * ex,
        gy = (h[jp * n + i]! - h[jm * n + i]!) * ky * ex;
      const d = (-gx * lx - gy * ly + lz) / Math.sqrt(1 + gx * gx + gy * gy) / lz;
      const o = 4 * (j * n + i);
      rampAt(st.land, v, c);
      const k = d > 1 ? 1 + (d - 1) * st.lit * 1.6 : 1 - (1 - Math.max(0, d)) * st.dark;
      L[o] = c[0]! * k;
      L[o + 1] = c[1]! * k;
      L[o + 2] = c[2]! * k;
      L[o + 3] = 255;
      rampAt(st.sea, Math.min(v, 0), c);
      const w = 1 + (d - 1) * 0.16;
      S[o] = c[0]! * w;
      S[o + 1] = c[1]! * w;
      S[o + 2] = c[2]! * w;
      S[o + 3] = 255;
    }
  }
  return { land, sea };
}

/** A width [CSS px] by the zoom: stops, straight between. */
const width = (z: number, s: [number, number][]) => {
  if (z <= s[0]![0]) return z < s[0]![0] ? 0 : s[0]![1];
  for (let k = 1; k < s.length; k++)
    if (z <= s[k]![0]) return s[k - 1]![1] + ((s[k]![1] - s[k - 1]![1]) * (z - s[k - 1]![0])) / (s[k]![0] - s[k - 1]![0]);
  return s.at(-1)![1];
};
const ROADS: { cls: string[]; col: keyof Style; w: [number, number][]; casing: boolean }[] = [
  {
    cls: ["path", "track", "pedestrian"],
    col: "minor",
    w: [
      [15, 0.6],
      [18, 1.6],
    ],
    casing: false,
  },
  {
    cls: ["service", "raceway"],
    col: "minor",
    w: [
      [14, 0.5],
      [16, 2.4],
      [18, 6],
    ],
    casing: false,
  },
  {
    cls: ["minor", "residential", "unclassified"],
    col: "minor",
    w: [
      [12, 0.4],
      [14, 1.4],
      [16, 5],
      [18, 11],
    ],
    casing: false,
  },
  {
    cls: ["tertiary"],
    col: "secondary",
    w: [
      [11, 0.5],
      [14, 2],
      [16, 6],
      [18, 13],
    ],
    casing: true,
  },
  {
    cls: ["secondary"],
    col: "secondary",
    w: [
      [9, 0.5],
      [12, 1.4],
      [14, 2.8],
      [16, 7],
      [18, 15],
    ],
    casing: true,
  },
  {
    cls: ["primary"],
    col: "primary",
    w: [
      [7, 0.4],
      [10, 1.1],
      [12, 1.9],
      [14, 3.4],
      [16, 8.5],
      [18, 17],
    ],
    casing: true,
  },
  {
    cls: ["trunk"],
    col: "primary",
    w: [
      [5, 0.4],
      [8, 1],
      [12, 2.2],
      [14, 4],
      [16, 9],
      [18, 18],
    ],
    casing: true,
  },
  {
    cls: ["motorway"],
    col: "motorway",
    w: [
      [4, 0.5],
      [7, 1.1],
      [10, 1.8],
      [12, 2.6],
      [14, 4.4],
      [16, 10],
      [18, 20],
    ],
    casing: true,
  },
];

export interface PaintJob {
  z: number;
  x: number;
  y: number;
  /** the tile's side [device px] */
  px: number;
  base: ChartBase;
  lang: "fr" | "en";
  /** the world (the Earth when not given) */
  body?: ChartBody;
  /** its radius [m] (Gargantua's worlds: their ground is a function of it) */
  radius?: number;
}
export interface PaintParts {
  vector: Parsed | null;
  /** the vector tile's own level and place */
  vz: number;
  /** the heights over this tile, n × n (null: none) */
  heights: Float32Array | null;
  hn: number;
  /** a photograph and the part of it over this tile [its px] */
  photo: { img: CanvasImageSource; sx: number; sy: number; s: number } | null;
}
export type MakeCanvas = (w: number, h: number) => OffscreenCanvas | HTMLCanvasElement;

const C_EQ = 40_075_016.7;

/** One tile painted on `g` (px × px), its names given back. */
export function paintTile(g: Ctx, job: PaintJob, parts: PaintParts, make: MakeCanvas): ChartLabel[] {
  const { z, x, y, px, base } = job;
  const n = 2 ** z;
  const latC = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180) / Math.PI;
  const st: Style = base === "satellite" ? { ...STYLES.night, ...PHOTO } : STYLES[base];
  /** device px a CSS px */
  const k = px / 256;
  g.lineJoin = g.lineCap = "round";
  let seaPic: CanvasImageSource | null = null;
  // the ground: the photograph, or the relief
  if (base === "satellite" && parts.photo) {
    const f = parts.photo;
    g.imageSmoothingQuality = "high";
    g.drawImage(f.img, f.sx, f.sy, f.s, f.s, 0, 0, px, px);
  } else if (parts.heights) {
    const hn = parts.hn;
    const mpp = (C_EQ * Math.cos((latC * Math.PI) / 180)) / n / hn;
    const s = shade(parts.heights, hn, mpp, z, st);
    const put = (d: ImageData) => {
      const c = make(hn, hn);
      (c.getContext("2d") as CanvasRenderingContext2D).putImageData(d, 0, 0);
      return c;
    };
    g.imageSmoothingQuality = "high";
    g.drawImage(put(s.land), 0, 0, px, px);
    seaPic = put(s.sea);
  } else {
    g.fillStyle = `rgb(${st.land[0]![1].join(",")})`;
    g.fillRect(0, 0, px, px);
  }
  const V = parts.vector;
  if (!V) return [];
  // (this tile within its vector tile: the parent cut down past level 14, and at the smallest scales)
  const over = 2 ** (z - parts.vz);
  const ox = x - Math.floor(x / over) * over,
    oy = y - Math.floor(y / over) * over;
  const S = px * over,
    X0 = -ox * px,
    Y0 = -oy * px;
  const pad = 12 / S;
  const bx0 = ox / over - pad,
    by0 = oy / over - pad,
    bx1 = (ox + 1) / over + pad,
    by1 = (oy + 1) / over + pad;
  const seen = (s: Shape) => s.box[0] <= bx1 && s.box[2] >= bx0 && s.box[1] <= by1 && s.box[3] >= by0;
  const trace = (s: Shape, close: boolean) => {
    for (const a of s.parts) {
      g.moveTo(X0 + a[0]! * S, Y0 + a[1]! * S);
      for (let i = 2; i < a.length; i += 2) g.lineTo(X0 + a[i]! * S, Y0 + a[i + 1]! * S);
      if (close) g.closePath();
    }
  };
  /** every shape of a layer that passes, in one path */
  const path = (layer: string, ok: (s: Shape) => boolean, type: number) => {
    let any = false;
    g.beginPath();
    for (const s of V[layer] ?? [])
      if (s.type === type && ok(s) && seen(s)) {
        trace(s, type === 3);
        any = true;
      }
    return any;
  };
  const fill = (layer: string, ok: (s: Shape) => boolean, col: string) => {
    if (!path(layer, ok, 3)) return;
    g.fillStyle = col;
    g.fill("evenodd");
  };
  const stroke = (layer: string, ok: (s: Shape) => boolean, col: string, w: number, dash: number[] = [], type = 2) => {
    if (w <= 0 || !path(layer, ok, type)) return;
    g.strokeStyle = col;
    g.lineWidth = w * k;
    g.setLineDash(dash.map((d) => d * k));
    g.stroke();
    if (dash.length) g.setLineDash([]);
  };
  if (base !== "satellite") {
    fill("landcover", (s) => s.cls === "wood" || s.cls === "forest", st.wood);
    fill("landcover", (s) => s.cls === "grass", st.grass);
    fill("landcover", (s) => s.cls === "sand", st.sand);
    fill("landcover", (s) => s.cls === "ice", st.ice);
    fill(
      "landuse",
      (s) => s.cls === "residential" || s.cls === "suburb" || s.cls === "neighbourhood" || s.cls === "commercial" || s.cls === "retail",
      st.town,
    );
    fill("landuse", (s) => s.cls === "industrial" || s.cls === "railway", st.industry);
    if (z >= 8) stroke("park", () => true, st.park, 0.9, [4, 3], 3);
    // the water: the sea's depths where there is water, its shore
    if (path("water", (s) => s.p.intermittent !== 1 && s.cls !== "swimming_pool", 3)) {
      if (seaPic) {
        g.save();
        g.clip("evenodd");
        g.drawImage(seaPic, 0, 0, px, px);
        g.restore();
      } else {
        g.fillStyle = `rgb(${st.sea.at(-1)![1].join(",")})`;
        g.fill("evenodd");
      }
      g.strokeStyle = st.shore;
      g.lineWidth = (z < 6 ? 0.6 : 1) * k;
      g.stroke();
      // (its cut at the tile's edge is not a shore: a tile's neighbour covers that line — the buffer lies outside)
    }
    stroke(
      "waterway",
      (s) => s.cls === "river" || s.cls === "canal",
      st.river,
      width(z, [
        [7, 0.5],
        [10, 1],
        [14, 2.2],
        [18, 6],
      ]),
    );
    stroke(
      "waterway",
      (s) => s.cls === "stream",
      st.river,
      width(z, [
        [12, 0.4],
        [15, 1.1],
        [18, 3],
      ]),
    );
  }
  // the airport's ground, under the roads
  const mPx = (n * 256) / (C_EQ * Math.cos((latC * Math.PI) / 180));
  if (z >= 10) {
    fill("aeroway", (s) => s.cls === "apron" || s.cls === "aerodrome" || s.cls === "helipad", st.apron);
    fill("aeroway", (s) => s.cls === "taxiway", st.taxi);
    stroke("aeroway", (s) => s.cls === "taxiway", st.taxi, Math.max(z >= 12 ? 0.7 : 0, 16 * mPx));
    fill("aeroway", (s) => s.cls === "runway", st.runway);
    stroke("aeroway", (s) => s.cls === "runway", st.runway, Math.max(1.2, 42 * mPx));
  }
  if (z >= 14) fill("building", () => true, st.building);
  stroke(
    "transportation",
    (s) => s.cls === "rail",
    st.rail,
    width(z, [
      [9, 0.6],
      [14, 1.3],
      [18, 3],
    ]),
    z >= 12 ? [5, 3] : [],
  );
  // the roads: every casing, then every road, the greatest last
  for (const pass of [0, 1])
    for (const r of ROADS) {
      const w = width(z, r.w);
      if (w <= 0) continue;
      const ok = (s: Shape) => r.cls.includes(s.cls) && s.p.brunnel !== "tunnel";
      if (pass === 0) {
        if (r.casing && z >= 9) stroke("transportation", ok, st.casing, w + (z >= 13 ? 1.6 : 1));
      } else stroke("transportation", ok, st[r.col] as string, w);
    }
  // the borders
  const land = (s: Shape) => s.p.maritime !== 1;
  if (z >= 5) stroke("boundary", (s) => s.p.admin_level === 4 && land(s), st.state, 0.8, [3, 3]);
  stroke("boundary", (s) => s.p.admin_level === 2 && land(s), "rgba(0, 0, 0, 0.35)", z < 6 ? 1.8 : 3.2);
  stroke("boundary", (s) => s.p.admin_level === 2 && land(s), st.border, z < 6 ? 0.8 : 1.4, z < 6 ? [] : [8, 3, 2, 3]);
  return labelsOf(V, job, { over, ox, oy });
}

/** The names of a tile: those standing in it, the most telling first. */
export function labelsOf(V: Parsed, job: PaintJob, at: { over: number; ox: number; oy: number }): ChartLabel[] {
  const { z, x, y, lang } = job;
  const n = 2 ** z;
  const out: ChartLabel[] = [];
  const name = (p: Record<string, unknown>) =>
    String((lang === "fr" ? (p["name:fr"] ?? p["name:latin"]) : (p["name:en"] ?? p.name_en ?? p["name:latin"])) ?? p.name ?? "");
  const add = (px: number, py: number, k: LabelKind, text: string, rank: number, ele?: number) => {
    const u = px * at.over - at.ox,
      v = py * at.over - at.oy;
    if (!text || u < 0 || u >= 1 || v < 0 || v >= 1) return;
    out.push({ k, text, x: (x + u) / n, y: (y + v) / n, rank, ...(ele !== undefined ? { ele } : {}) });
  };
  for (const s of V.place ?? []) {
    const q = s.parts[0];
    if (!q) continue;
    const r = Number(s.p.rank ?? 20);
    const t = name(s.p);
    if (s.cls === "country" && z <= 7) add(q[0]!, q[1]!, "country", t, r);
    else if ((s.cls === "state" || s.cls === "province") && z >= 4 && z <= 8) add(q[0]!, q[1]!, "state", t, 40 + r);
    else if (s.cls === "city" && (z >= 5 || r <= z + 1)) add(q[0]!, q[1]!, "city", t, 10 + r + (s.p.capital === 2 ? -8 : 0));
    else if (s.cls === "town" && z >= 8) add(q[0]!, q[1]!, "town", t, 30 + r);
    else if (["village", "suburb", "quarter", "hamlet", "neighbourhood", "island"].includes(s.cls) && z >= 11)
      add(q[0]!, q[1]!, "village", t, 50 + r);
  }
  for (const s of V.water_name ?? []) {
    const q = s.parts[0];
    if (!q) continue;
    const m = (q.length >> 2) << 1;
    const big = s.cls === "ocean" || s.cls === "sea";
    if (big ? z <= 9 : z >= 9) add(q[m]!, q[m + 1]!, "water", name(s.p), big ? 8 : 36);
  }
  if (z >= 9)
    for (const s of V.mountain_peak ?? []) {
      const q = s.parts[0];
      const e = Number(s.p.ele);
      if (q && Number.isFinite(e) && (z >= 11 || e > 2500)) add(q[0]!, q[1]!, "peak", name(s.p), 54 - e / 350, Math.round(e));
    }
  if (z >= 8) {
    const had = new Set<string>();
    for (const s of V.transportation_name ?? []) {
      // (« A 1;A 9 »: the first; a junction's number is no road's)
      const ref = String(s.p.ref ?? "").split(";")[0]!;
      if (
        !ref ||
        s.p.subclass === "junction" ||
        ref.length > 7 ||
        had.has(ref) ||
        !(s.cls === "motorway" || (z >= 11 && (s.cls === "trunk" || s.cls === "primary")))
      )
        continue;
      const q = s.parts.reduce((a, b) => (b.length > a.length ? b : a), s.parts[0]!);
      const m = (q.length >> 2) << 1;
      const was = out.length;
      add(q[m]!, q[m + 1]!, "road", ref, s.cls === "motorway" ? 34 : 60);
      if (out.length > was) had.add(ref);
    }
  }
  // the streets, close in (a walker's map): each name once a tile, where its street passes nearest the tile's middle
  if (z >= 15) {
    const best = new Map<string, { d: number; px: number; py: number; rank: number }>();
    for (const s of V.transportation_name ?? []) {
      const t = name(s.p);
      if (!t || s.p.subclass === "junction") continue;
      for (const q of s.parts)
        for (let i = 0; i + 3 < q.length; i += 2) {
          // (a straight street has but its two ends: the point of the segment nearest the tile's middle)
          const ax = q[i]!,
            ay = q[i + 1]!,
            bx = q[i + 2]! - ax,
            by = q[i + 3]! - ay;
          const mx = (at.ox + 0.5) / at.over - ax,
            my = (at.oy + 0.5) / at.over - ay;
          const k = Math.min(1, Math.max(0, (mx * bx + my * by) / Math.max(bx * bx + by * by, 1e-12)));
          const d = Math.hypot(mx - k * bx, my - k * by) * at.over;
          const had = best.get(t);
          if (d < 0.5 && (!had || d < had.d))
            best.set(t, {
              ...{ d, px: ax + k * bx, py: ay + k * by },
              rank: ["primary", "secondary", "tertiary"].includes(s.cls) ? 64 : 68,
            });
        }
    }
    for (const [t, b] of best) add(b.px, b.py, "street", t, b.rank);
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, 48);
}

/** (the polygons' winding is OpenMapTiles' own: even-odd fills need none — kept for a reader that does) */
export { classifyRings };
