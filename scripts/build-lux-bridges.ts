// (3 Dec 2026 — Sam: « enrichis les modèles des ponts importants de Luxembourg », then PLAN-LUXEMBOURG-AAA LU-V V2 « tous les ouvrages
// du relevé ») The Luxembourg structures' surveyed meshes for the game (src/system/notable-mesh.ts, KNM1): the ACT's LOD3 bridges
// (Administration du cadastre et de la topographie, « Modèles 3D des ponts », 2019, CityGML in LUREF / EPSG:2169, heights NG-L ≈ the
// mean sea level; CC0 — data.public.lu) — the catalogue's three (bridge-catalogue.ts: the Pont Adolphe, the Passerelle, the Pont Rouge)
// and every other structure of the archive (the Grund's bridges, the A1 under the Findel's runway, the A6, the A13, the dams…).
//
// For each: its polygons (fanned into triangles) and their materials' colours → the paints (BridgePaint: the catalogue's three by
// their table, the others by their colour — autoPaint); each vertex LUREF → WGS84 (cog.ts lurefToWgs84) → east/north [m] about the
// model's centre on the flat map notable-mesh.ts reads back (metresPerDegree), its height kept over the sea.
// Its axis: the catalogue's, or the survey's own (the principal direction of its up-facing faces). A road bridge whose roadway runs
// straight (its centre within 2.5 m of a line, 5 m wide at least over 60 % of its length) gets a drivable deck — a generated catalogue
// entry (src/system/bridge-survey-lux.ts: its axis, width and profile from the survey) — and its surveyed roadway (its up-facing faces
// at the deck's level) is cut out, as the catalogue's Pont Rouge and Passerelle; the others (footbridges, railway bridges, dams, curved
// viaducts) are drawn whole, without a deck (`deck: false`). The Pont Rouge's glass screens (surveyed as red panels 2.3 m over the
// roadway at its edges) are cut at its railing (LU-V V6). Then welded and simplified within 3 cm (meshoptimizer); cut into contact
// pieces — a plan grid along the axis (3 m × 2 m), each cell's lowest and highest surface point (the faces sampled every 0.5 m: an
// arch's opening stays open), runs of like cells merged along the axis, every triangle given to the run of its centroid; the cells under
// a drivable deck topped 0.6 m under it. It prints, per structure, the survey's deck — its centre line off the axis, its width, its
// heights.
//
//   bun scripts/build-lux-bridges.ts       (downloads the ACT's zip once into ~/Documents/DEV/earth-data/, writes
//                                            assets/lux/bridges/lux-bridges-<hash>.bin, src/system/notable-mesh-url.ts and
//                                            src/system/bridge-survey-lux.ts)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { $ } from "bun";
import { MeshoptSimplifier } from "meshoptimizer";
import { NOTABLE_BRIDGES } from "../src/system/bridge-catalogue";
import { BridgePaint } from "../src/system/bridge-notable";
import { lurefToWgs84 } from "../src/system/cog";
import { metresPerDegree, type NotableMesh, type NotableMeshPiece, writeNotableMeshes } from "../src/system/notable-mesh";

await MeshoptSimplifier.ready;

const ZIP_URL = "https://download.data.public.lu/resources/modeles-3d-des-ponts/20260716-115610/act2019-lod3-bridges-citygml.zip";
const ZIP = `${homedir()}/Documents/DEV/earth-data/download.data.public.lu/modeles-3d-des-ponts/act2019-lod3-bridges-citygml.zip`;
const OUT_DIR = "assets/lux/bridges";
const URL_MODULE = "src/system/notable-mesh-url.ts";
const SURVEY_MODULE = "src/system/bridge-survey-lux.ts";
/** the simplifier's error [m] */
const SIMPLIFY_M = 0.03;
/** the contact grid's cell along and across the axis [m] */
const CELL_S = 3,
  CELL_D = 2;

type Kind = "catalogue" | "road" | "rail" | "foot" | "dam";
interface Spec {
  id: string;
  file: string;
  kind: Kind;
  name: string;
  /** (the catalogue's) whether the survey's roadway is cut out — its drivable deck drawn there */
  cutRoad?: boolean;
  /** (the catalogue's) its materials' colours → paints (sRGB as the file gives them) — a colour not in it fails the build */
  paints?: { rgb: [number, number, number]; paint: BridgePaint }[];
  /** (LU-V V6) faces farther than `fromD` from the axis cut at `above` over the roadway (the Pont Rouge's glass screens) */
  screens?: { fromD: number; above: number };
}

/** the catalogue's three, their paints by hand (LU-V V4: the masonry Luxembourg's sandstone, no more the granite) */
const CATALOGUE: Spec[] = [
  {
    id: "pont-adolphe",
    name: "Pont Adolphe",
    file: "ACT_luxembourg_ville_pont_adolphe.gml",
    kind: "catalogue",
    cutRoad: false,
    paints: [
      { rgb: [0.91, 0.87, 0.7], paint: BridgePaint.Sandstone }, // the masonry, its balustrades
      { rgb: [0.94, 0.89, 0.85], paint: BridgePaint.Sandstone }, // lighter stone (copings)
      { rgb: [0.63, 0.53, 0.38], paint: BridgePaint.DarkSteel }, // the two candelabras at mid-span
      { rgb: [0.36, 0.52, 0.49], paint: BridgePaint.GreyGreen }, // the suspended cycle footbridge (2018)
    ],
  },
  {
    id: "viaduc-petrusse-passerelle",
    name: "Passerelle (viaduc de la Pétrusse)",
    file: "ACT_luxembourg_ville_pont_avenue_de_la_gare_mesh.gml",
    kind: "catalogue",
    cutRoad: true,
    paints: [{ rgb: [0.84, 0.78, 0.67], paint: BridgePaint.Sandstone }],
  },
  {
    id: "pont-grande-duchesse-charlotte",
    name: "Pont Grande-Duchesse Charlotte (Pont Rouge)",
    file: "ACT_luxembourg_pont_rouge_high_detail.gml",
    kind: "catalogue",
    cutRoad: true,
    paints: [
      { rgb: [0.76, 0.1, 0.09], paint: BridgePaint.InternationalOrange }, // its red steel
      { rgb: [0.67, 0.67, 0.67], paint: BridgePaint.Concrete },
    ],
    // (its anti-suicide glass screens, 28.5 m apart: their surveyed panels kept to the railing's 1.1 m)
    screens: { fromD: 12.5, above: 1.1 },
  },
];

if (!existsSync(ZIP)) {
  mkdirSync(ZIP.slice(0, ZIP.lastIndexOf("/")), { recursive: true });
  console.log(`downloading ${ZIP_URL}`);
  const r = await fetch(ZIP_URL, { headers: { "User-Agent": "kerr-build/1.0" } });
  if (!r.ok) throw new Error(`${ZIP_URL}: ${r.status}`);
  await Bun.write(ZIP, await r.arrayBuffer());
}

/** the archive's other structures: their id, name and kind from their file's name (cfl: a railway's, pieton(s): a footbridge,
 *  barrage/reservoir: a dam — the rest a road's) */
const zipFiles = (await $`unzip -Z1 ${ZIP}`.text())
  .split("\n")
  .map((s) => s.trim())
  .filter((s) => s.endsWith(".gml"))
  .map((s) => s.replace(/^citygml\//, ""));
const AUTO: Spec[] = zipFiles
  .filter((f) => !CATALOGUE.some((c) => c.file === f))
  .sort()
  .map((file) => {
    const stem = file
      .replace(/^ACT_/, "")
      .replace(/\.gml$/, "")
      .replace(/_mesh$/, "");
    const kind: Kind = /barrage|reservoir/i.test(stem)
      ? "dam"
      : /pieton/i.test(stem)
        ? "foot"
        : /(^|_)cfl(_|$)/i.test(stem)
          ? "rail"
          : "road";
    return { id: `act-${stem.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, name: `ACT ${stem.replace(/_/g, " ")}`, file, kind };
  });

/** an uncatalogued structure's paint from its material's colour — the survey's colours are partly its viewer's (blues on railings):
 *  red steel, green steel, dark parts and fine parts (railings, lamps, fences: many small faces) steel, greys concrete or asphalt, warm
 *  light tones sandstone */
function autoPaint(rgb: number[] | undefined, n: number, area: number): BridgePaint {
  if (!rgb) return BridgePaint.Concrete;
  const [r, g, b] = rgb as [number, number, number];
  const l = (r + g + b) / 3,
    sat = Math.max(r, g, b) - Math.min(r, g, b);
  if (r > 0.6 && g < 0.3 && b < 0.3) return BridgePaint.InternationalOrange;
  if (g > r + 0.15 && g > b + 0.1) return BridgePaint.GreyGreen;
  if (l < 0.2) return BridgePaint.DarkSteel;
  if (n >= 100 && area / n < 0.2) return BridgePaint.DarkSteel;
  if (b > r + 0.15) return BridgePaint.DarkSteel;
  if (sat < 0.08) return l <= 0.3 ? BridgePaint.Asphalt : BridgePaint.Concrete;
  if (r >= g && g >= b && l > 0.45) return BridgePaint.Sandstone;
  return BridgePaint.Concrete;
}

/** a CityGML file's surfaces (each its composite's or its boundary surface's id) and their triangles [E, N, H], its materials */
function parseGml(txt: string) {
  const surfaces: { id: string; tris: number[] }[] = [];
  let cur: { id: string; tris: number[] } | null = null;
  const re = /<gml:CompositeSurface gml:id="([^"]+)"|<brid:[A-Za-z]*Surface gml:id="([^"]+)"|<gml:posList[^>]*>([^<]+)<\/gml:posList>/g;
  for (let m = re.exec(txt); m; m = re.exec(txt)) {
    if (m[1] || m[2]) {
      cur = { id: (m[1] ?? m[2])!, tris: [] };
      surfaces.push(cur);
      continue;
    }
    if (!cur) continue;
    const v = m[3]!.trim().split(/\s+/).map(Number);
    const n = v.length / 3 - 1; // (a closed ring: its last point its first)
    for (let k = 1; k + 1 < n; k++)
      cur.tris.push(
        v[0]!,
        v[1]!,
        v[2]!,
        v[k * 3]!,
        v[k * 3 + 1]!,
        v[k * 3 + 2]!,
        v[(k + 1) * 3]!,
        v[(k + 1) * 3 + 1]!,
        v[(k + 1) * 3 + 2]!,
      );
  }
  const colours: { rgb: number[]; targets: Set<string> }[] = [];
  const app = txt.indexOf("<app:Appearance");
  if (app >= 0)
    for (const blk of txt.slice(app).split("<app:X3DMaterial>").slice(1)) {
      const rgb = (/<app:diffuseColor>([^<]+)</.exec(blk)?.[1] ?? "0.5 0.5 0.5").trim().split(/\s+/).map(Number);
      colours.push({ rgb, targets: new Set([...blk.matchAll(/<app:target>#?([^<]+)</g)].map((x) => x[1]!)) });
    }
  return { surfaces: surfaces.filter((s) => s.tris.length), colours };
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1]! : Number.NaN;
};
const triNormal = (p: number[]) => {
  const e1 = [p[3]! - p[0]!, p[4]! - p[1]!, p[5]! - p[2]!],
    e2 = [p[6]! - p[0]!, p[7]! - p[1]!, p[8]! - p[2]!];
  const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
  const l = Math.hypot(n[0]!, n[1]!, n[2]!);
  return { nz: l > 0 ? n[2]! / l : 0, area: l / 2 };
};

/** an axis on the map: its first end, its unit direction, its length; s along it from A, d across it (+ to the left) */
interface Axis {
  A: [number, number];
  t: [number, number];
  L: number;
}
const sOf = (ax: Axis, e: number, n: number) => (e - ax.A[0]) * ax.t[0] + (n - ax.A[1]) * ax.t[1];
const dOf = (ax: Axis, e: number, n: number) => -(e - ax.A[0]) * ax.t[1] + (n - ax.A[1]) * ax.t[0];
const at = (ax: Axis, s: number, d: number): [number, number] => [ax.A[0] + ax.t[0] * s - ax.t[1] * d, ax.A[1] + ax.t[1] * s + ax.t[0] * d];
const axisThrough = (P: [number, number], Q: [number, number]): Axis => {
  const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
  return { A: P, t: [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], L };
};

type Tri = { p: number[]; paint: number };
type XY = [number, number];
/** the nearest place on a polyline: its abscissa along it, its distance off it (its ends carried on) */
function nearOn(line: XY[], e: number, n: number): { s: number; d: number } {
  let acc = 0,
    best = { s: 0, d: Infinity };
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!,
      [bx, by] = line[i]!;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-9) continue;
    let t = ((e - ax) * (bx - ax) + (n - ay) * (by - ay)) / len;
    if (i > 1) t = Math.max(0, t);
    if (i < line.length - 1) t = Math.min(len, t);
    const d = Math.hypot(e - (ax + ((bx - ax) * t) / len), n - (ay + ((by - ay) * t) / len));
    if (d < best.d) best = { s: acc + t, d };
    acc += len;
  }
  return best;
}
const lineLength = (line: XY[]) => line.reduce((x, p, i) => (i ? x + Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0), 0);
/** a polyline simplified within `tol` [m] (Douglas–Peucker) */
function simplifyLine(line: XY[], tol: number): XY[] {
  if (line.length <= 2) return line;
  const [a, b] = [line[0]!, line[line.length - 1]!];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let worst = 0,
    at = -1;
  for (let i = 1; i < line.length - 1; i++) {
    const p = line[i]!;
    const d = Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / L;
    if (d > worst) {
      worst = d;
      at = i;
    }
  }
  if (worst <= tol) return [a, b];
  return [...simplifyLine(line.slice(0, at + 1), tol).slice(0, -1), ...simplifyLine(line.slice(at), tol)];
}
/** the survey's deck along an axis, every 6 m: its roadway's level — the most area of the up-facing faces within 0.1 m — and its
 *  extent across — the faces at that level; the bins with 40 m² of faces at their level (the abutments' small tops are not one) */
function deckBins(tris: Tri[], ax: Axis) {
  const bins = new Map<number, { z: number[]; a: number[]; d: number[]; tri: number[] }>();
  tris.forEach((tr, i) => {
    const { nz, area } = triNormal(tr.p);
    if (nz < 0.9) return;
    const ce = (tr.p[0]! + tr.p[3]! + tr.p[6]!) / 3,
      cn = (tr.p[1]! + tr.p[4]! + tr.p[7]!) / 3,
      cz = (tr.p[2]! + tr.p[5]! + tr.p[8]!) / 3;
    const b = Math.floor(sOf(ax, ce, cn) / 6);
    const e = bins.get(b) ?? { z: [], a: [], d: [], tri: [] };
    e.z.push(cz);
    e.a.push(area);
    e.d.push(dOf(ax, ce, cn));
    e.tri.push(i);
    bins.set(b, e);
  });
  const deck: { s: number; z: number; d0: number; d1: number; tris: number[] }[] = [];
  for (const [b, e] of [...bins].sort((x, y) => x[0] - y[0])) {
    const hist = new Map<number, number>();
    e.z.forEach((z, i) => hist.set(Math.round(z * 10), (hist.get(Math.round(z * 10)) ?? 0) + e.a[i]!));
    let best = 0,
      bestA = 0;
    for (const [k, a] of hist)
      if (a > bestA) {
        bestA = a;
        best = k;
      }
    const level = best / 10;
    const on = e.z.map((z, i) => (Math.abs(z - level) < 0.3 ? i : -1)).filter((i) => i >= 0);
    const area = on.reduce((x, i) => x + e.a[i]!, 0);
    if (area < 40) continue;
    const ds = on.map((i) => e.d[i]!);
    deck.push({ s: (b + 0.5) * 6, z: level, d0: Math.min(...ds), d1: Math.max(...ds), tris: on.map((i) => e.tri[i]!) });
  }
  return deck;
}

/** a triangle clipped below a height that varies over the map (zMax(e, n)): 0, 1 or 2 triangles */
function clipBelow(p: number[], zMax: (e: number, n: number) => number): number[][] {
  const v = [0, 1, 2].map((k) => [p[k * 3]!, p[k * 3 + 1]!, p[k * 3 + 2]!] as [number, number, number]);
  const f = v.map((q) => q[2] - zMax(q[0], q[1]));
  if (f.every((x) => x <= 0)) return [p];
  if (f.every((x) => x > 0)) return [];
  const poly: [number, number, number][] = [];
  for (let i = 0; i < 3; i++) {
    const a = v[i]!,
      b = v[(i + 1) % 3]!,
      fa = f[i]!,
      fb = f[(i + 1) % 3]!;
    if (fa <= 0) poly.push(a);
    if (fa <= 0 !== fb <= 0) {
      const t = fa / (fa - fb);
      poly.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  const out: number[][] = [];
  for (let k = 1; k + 1 < poly.length; k++) out.push([...poly[0]!, ...poly[k]!, ...poly[k + 1]!]);
  return out;
}

/** a generated catalogue entry (bridge-survey-lux.ts) */
interface Surveyed {
  id: string;
  name: string;
  kind: Kind;
  ends: [{ lat: number; lon: number }, { lat: number; lon: number }];
  /** its axis's inner points (a curved deck's centre line) */
  towers: { lat: number; lon: number }[];
  deck: boolean;
  deckWidth: number;
  deckEnds: [number, number];
  deckCrest: number;
  deckProfile: [number, number][];
  reachM: number;
  clips: boolean;
  source: string;
}

const meshes: NotableMesh[] = [];
const generated: Surveyed[] = [];
let totalIn = 0,
  totalOut = 0;
for (const spec of [...CATALOGUE, ...AUTO]) {
  const nb = spec.kind === "catalogue" ? NOTABLE_BRIDGES.find((b) => b.id === spec.id) : undefined;
  if (spec.kind === "catalogue" && !nb) throw new Error(`${spec.id}: not in the catalogue`);
  const txt = await $`unzip -p ${ZIP} citygml/${spec.file}`.text();
  const g = parseGml(txt);
  // (each colour's faces and area — autoPaint's fine parts)
  const stat = new Map<number, { n: number; area: number }>();
  for (const s of g.surfaces) {
    const ci = g.colours.findIndex((c) => c.targets.has(s.id));
    const e = stat.get(ci) ?? { n: 0, area: 0 };
    for (let i = 0; i < s.tris.length; i += 9) {
      e.n++;
      e.area += triNormal(s.tris.slice(i, i + 9)).area;
    }
    stat.set(ci, e);
  }
  const paintOf = (id: string) => {
    const ci = g.colours.findIndex((x) => x.targets.has(id));
    const c = g.colours[ci];
    if (!spec.paints) return autoPaint(c?.rgb, stat.get(ci)?.n ?? 0, stat.get(ci)?.area ?? 0);
    if (!c) return spec.paints[0]!.paint;
    const hit = spec.paints.find((p) => p.rgb.every((x, i) => Math.abs(x - c.rgb[i]!) < 0.01));
    if (!hit) throw new Error(`${spec.id}: colour ${c.rgb.map((x) => x.toFixed(3))} not mapped to a paint`);
    return hit.paint;
  };
  // (LUREF → WGS84 → the flat map about the model's centre; heights over the sea kept)
  let cE = 0,
    cN = 0,
    cn = 0;
  for (const s of g.surfaces)
    for (let i = 0; i < s.tris.length; i += 3) {
      cE += s.tris[i]!;
      cN += s.tris[i + 1]!;
      cn++;
    }
  const [lat0, lon0] = lurefToWgs84(cE / cn, cN / cn);
  const [kLat, kLon] = metresPerDegree(lat0);
  const memo = new Map<string, [number, number]>();
  const toLocal = (E: number, N: number): [number, number] => {
    const key = `${E.toFixed(4)},${N.toFixed(4)}`;
    let r = memo.get(key);
    if (!r) {
      const [la, lo] = lurefToWgs84(E, N);
      r = [(lo - lon0) * kLon, (la - lat0) * kLat];
      memo.set(key, r);
    }
    return r;
  };
  const geoOf = (q: [number, number]) => ({ lat: +(lat0 + q[1] / kLat).toFixed(7), lon: +(lon0 + q[0] / kLon).toFixed(7) });
  // (every triangle: its three points on the map, its paint)
  let tris: Tri[] = [];
  let zLo = Infinity,
    zHi = -Infinity;
  for (const s of g.surfaces) {
    const paint = paintOf(s.id);
    for (let i = 0; i < s.tris.length; i += 9) {
      const p: number[] = [];
      for (let k = 0; k < 3; k++) {
        const [e, n] = toLocal(s.tris[i + k * 3]!, s.tris[i + k * 3 + 1]!);
        const z = s.tris[i + k * 3 + 2]!;
        p.push(e, n, z);
        zLo = Math.min(zLo, z);
        zHi = Math.max(zHi, z);
      }
      tris.push({ p, paint });
    }
  }
  totalIn += tris.length;
  // (the axis: the catalogue's; else the survey's own — the principal direction of its up-facing faces by area (all its faces
  // when they are too few), from its lowest to its highest point along it)
  let ax: Axis;
  if (nb) {
    ax = axisThrough(
      [(nb.ends[0].lon - lon0) * kLon, (nb.ends[0].lat - lat0) * kLat],
      [(nb.ends[1].lon - lon0) * kLon, (nb.ends[1].lat - lat0) * kLat],
    );
  } else {
    const up = tris.filter((tr) => triNormal(tr.p).nz > 0.9);
    const upArea = up.reduce((x, tr) => x + triNormal(tr.p).area, 0);
    const use = upArea >= 20 ? up : tris;
    let w = 0,
      mx = 0,
      my = 0;
    for (const tr of use) {
      const a = triNormal(tr.p).area + 1e-6;
      w += a;
      mx += (a * (tr.p[0]! + tr.p[3]! + tr.p[6]!)) / 3;
      my += (a * (tr.p[1]! + tr.p[4]! + tr.p[7]!)) / 3;
    }
    mx /= w;
    my /= w;
    let cxx = 0,
      cyy = 0,
      cxy = 0;
    for (const tr of use) {
      const a = triNormal(tr.p).area + 1e-6;
      const x = (tr.p[0]! + tr.p[3]! + tr.p[6]!) / 3 - mx,
        y = (tr.p[1]! + tr.p[4]! + tr.p[7]!) / 3 - my;
      cxx += a * x * x;
      cyy += a * y * y;
      cxy += a * x * y;
    }
    const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
    const t: [number, number] = [Math.cos(ang), Math.sin(ang)];
    let s0 = Infinity,
      s1 = -Infinity;
    for (const tr of tris)
      for (let k = 0; k < 9; k += 3) {
        const s = (tr.p[k]! - mx) * t[0] + (tr.p[k + 1]! - my) * t[1];
        s0 = Math.min(s0, s);
        s1 = Math.max(s1, s);
      }
    ax = axisThrough([mx + t[0] * s0, my + t[1] * s0], [mx + t[0] * s1, my + t[1] * s1]);
  }
  const deck = deckBins(tris, ax);
  // (an uncatalogued road bridge: a drivable deck when its roadway is found — 5 m wide at least over a third of its length, its
  // centre line running on without a jump of more than 3 m a bin (a ramp beside it, two decks) —; its axis that centre line, a
  // polyline simplified within 0.5 m from its first deck bin to its last, 3 m past each: a curved viaduct follows its curve)
  let drivable = spec.kind === "catalogue";
  let line: XY[] = [ax.A, at(ax, ax.L, 0)];
  if (spec.kind === "road") {
    const wide = deck.filter((x) => x.d1 - x.d0 >= 5);
    if (wide.length >= 2 && wide.length * 6 >= 0.35 * ax.L) {
      const cs = wide.map((x, i) => ({
        s: x.s,
        d: median(wide.slice(Math.max(0, i - 1), i + 2).map((y) => (y.d0 + y.d1) / 2)),
      }));
      const jumpy = cs.some((c, i) => i > 0 && Math.abs(c.d - cs[i - 1]!.d) > 3 * Math.max(1, (c.s - cs[i - 1]!.s) / 6));
      if (!jumpy) {
        line = simplifyLine(
          [at(ax, cs[0]!.s - 3, cs[0]!.d), ...cs.map((c) => at(ax, c.s, c.d)), at(ax, cs[cs.length - 1]!.s + 3, cs[cs.length - 1]!.d)],
          0.5,
        );
        drivable = true;
      }
    }
  }
  const lineL = lineLength(line);
  const inSpan = nb ? deck.filter((x) => x.s > 0 && x.s < ax.L) : deck.filter((x) => x.d1 - x.d0 >= (drivable ? 5 : 0));
  const width = median(inSpan.map((x) => x.d1 - x.d0));
  console.log(
    `${spec.id} (${spec.kind}${drivable ? ", deck" : ""}): ${tris.length} triangles in, ${ax.L.toFixed(0)} m; survey deck over ${inSpan.length} × 6 m: centre ${median(inSpan.map((x) => (x.d0 + x.d1) / 2)).toFixed(2)} m off its axis, width ${width.toFixed(1)} m${nb ? ` (catalogue ${nb.deckWidth})` : ""}; levels ${inSpan.map((x) => `${x.s.toFixed(0)}:${x.z.toFixed(1)}`).join(" ")}`,
  );
  // (the roadway cut out where a drivable deck is drawn over it — the catalogue's asking so, or a straight road bridge's)
  const cut = new Set<number>();
  if ((nb && spec.cutRoad) || (!nb && drivable)) for (const x of deck) for (const i of x.tris) cut.add(i);
  tris = tris.filter((_, i) => !cut.has(i));
  // (LU-V V6: the faces off the deck's edges kept under the railing — the roadway's level interpolated along the axis)
  if (spec.screens && deck.length) {
    const sc = spec.screens;
    const level = (s: number) => {
      if (s <= deck[0]!.s) return deck[0]!.z;
      for (let i = 1; i < deck.length; i++)
        if (s <= deck[i]!.s) return deck[i - 1]!.z + ((deck[i]!.z - deck[i - 1]!.z) * (s - deck[i - 1]!.s)) / (deck[i]!.s - deck[i - 1]!.s);
      return deck[deck.length - 1]!.z;
    };
    const kept: Tri[] = [];
    let clipped = 0;
    for (const tr of tris) {
      const ce = (tr.p[0]! + tr.p[3]! + tr.p[6]!) / 3,
        cn = (tr.p[1]! + tr.p[4]! + tr.p[7]!) / 3;
      if (Math.abs(dOf(ax, ce, cn)) <= sc.fromD) {
        kept.push(tr);
        continue;
      }
      const parts = clipBelow(tr.p, (e, n) => level(sOf(ax, e, n)) + sc.above);
      if (parts.length !== 1 || parts[0] !== tr.p) clipped++;
      for (const p of parts) kept.push({ p, paint: tr.paint });
    }
    tris = kept;
    console.log(`  screens: ${clipped} faces cut at ${sc.above} m over the roadway beyond ${sc.fromD} m off the axis`);
  }
  // (the drivable deck's level for the contact boxes under it: its lowest less 0.6 m — conservative)
  const deckHalf = drivable ? (nb ? nb.deckWidth : Math.max(4, Math.round(width * 2) / 2)) / 2 : 0;
  const deckCap = nb
    ? Math.min(...(nb.deckProfile?.map((p) => p[1]) ?? [...nb.deckEnds.filter(Number.isFinite), nb.deckCrest])) - 0.6
    : Math.min(...deck.map((x) => x.z)) - 0.6;
  // (welded and simplified, paint by paint)
  const byPaint = new Map<number, number[]>();
  for (const tr of tris) {
    const a = byPaint.get(tr.paint) ?? [];
    a.push(...tr.p);
    byPaint.set(tr.paint, a);
  }
  const simplified: { paint: number; pos: Float32Array; idx: Uint32Array }[] = [];
  for (const [paint, flat] of byPaint) {
    const key = new Map<string, number>();
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < flat.length; i += 3) {
      const k = `${Math.round(flat[i]! * 1000)},${Math.round(flat[i + 1]! * 1000)},${Math.round(flat[i + 2]! * 1000)}`;
      let v = key.get(k);
      if (v === undefined) {
        v = pos.length / 3;
        key.set(k, v);
        pos.push(flat[i]!, flat[i + 1]!, flat[i + 2]!);
      }
      idx.push(v);
    }
    // (a triangle welded to a point or a line dropped)
    const clean: number[] = [];
    for (let i = 0; i < idx.length; i += 3)
      if (idx[i] !== idx[i + 1] && idx[i + 1] !== idx[i + 2] && idx[i] !== idx[i + 2]) clean.push(idx[i]!, idx[i + 1]!, idx[i + 2]!);
    if (!clean.length) continue;
    const P = new Float32Array(pos);
    const [s] = MeshoptSimplifier.simplify(new Uint32Array(clean), P, 3, 0, SIMPLIFY_M, ["ErrorAbsolute"]);
    simplified.push({ paint, pos: P, idx: s });
  }
  // (the contact grid: each cell's lowest and highest surface point, the faces sampled every 0.5 m)
  const cells = new Map<string, { lo: number; hi: number }>();
  const cellKey = (e: number, n: number) => `${Math.floor(sOf(ax, e, n) / CELL_S)},${Math.floor(dOf(ax, e, n) / CELL_D)}`;
  const mark = (e: number, n: number, z: number) => {
    const k = cellKey(e, n);
    const c = cells.get(k);
    if (c) {
      c.lo = Math.min(c.lo, z);
      c.hi = Math.max(c.hi, z);
    } else cells.set(k, { lo: z, hi: z });
  };
  for (const m of simplified)
    for (let i = 0; i < m.idx.length; i += 3) {
      const a = m.idx[i]! * 3,
        b = m.idx[i + 1]! * 3,
        c = m.idx[i + 2]! * 3;
      const P = m.pos;
      // (sampled from its longest edge PQ towards its opposite corner R: n steps along PQ, k across — its height over PQ —, each
      // within 0.5 m: as many samples as its area asks, a long sliver no more than its length)
      const v3 = (o: number): [number, number, number] => [P[o]!, P[o + 1]!, P[o + 2]!];
      const corners = [v3(a), v3(b), v3(c)];
      const len = (x: number[], y: number[]) => Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!);
      let li = 0;
      for (let k = 1; k < 3; k++) if (len(corners[k]!, corners[(k + 1) % 3]!) > len(corners[li]!, corners[(li + 1) % 3]!)) li = k;
      const Pp = corners[li]!,
        Qp = corners[(li + 1) % 3]!,
        Rp = corners[(li + 2) % 3]!;
      const base = len(Pp, Qp);
      const e1 = [Qp[0] - Pp[0], Qp[1] - Pp[1], Qp[2] - Pp[2]],
        e2 = [Rp[0] - Pp[0], Rp[1] - Pp[1], Rp[2] - Pp[2]];
      const cross = Math.hypot(e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!);
      const n = Math.max(1, Math.ceil(base / 0.5)),
        k = Math.max(1, Math.ceil(cross / Math.max(base, 1e-6) / 0.5));
      for (let j = 0; j <= k; j++) {
        const y = j / k;
        const nj = Math.max(1, Math.ceil(n * (1 - y)));
        for (let i = 0; i <= nj; i++) {
          const x = (i / nj) * (1 - y);
          mark(Pp[0] + e1[0]! * x + e2[0]! * y, Pp[1] + e1[1]! * x + e2[1]! * y, Pp[2] + e1[2]! * x + e2[2]! * y);
        }
      }
      mark((P[a]! + P[b]! + P[c]!) / 3, (P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3, (P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3);
    }
  // (under a drivable deck the boxes end under it: the walker and the cars stand on the deck)
  if (drivable)
    for (const [k, c] of cells) {
      const [si, di] = k.split(",").map(Number) as [number, number];
      const s0 = si * CELL_S,
        d0 = di * CELL_D;
      // (the catalogue's: its rectangle on its straight axis; the survey's: within half its width of its centre line — the cell's
      // nearest corner)
      const underDeck = nb
        ? s0 + CELL_S > 0 && s0 < ax.L && d0 + CELL_D > -deckHalf && d0 < deckHalf
        : [
            [s0, d0],
            [s0 + CELL_S, d0],
            [s0, d0 + CELL_D],
            [s0 + CELL_S, d0 + CELL_D],
          ].some(([s, d]) => {
            const [e, n] = at(ax, s!, d!);
            const o = nearOn(line, e, n);
            return o.s > 0 && o.s < lineL && o.d < deckHalf;
          });
      if (underDeck) {
        c.hi = Math.min(c.hi, deckCap);
        if (c.hi - c.lo < 0.3) c.lo = c.hi - 0.3;
      }
    }
  // (runs along the axis of like cells — their lowest and highest within 1.5 m —, 24 m at most)
  const rows = new Map<number, { si: number; lo: number; hi: number }[]>();
  for (const [k, c] of cells) {
    const [si, di] = k.split(",").map(Number) as [number, number];
    const r = rows.get(di) ?? [];
    r.push({ si, lo: c.lo, hi: c.hi });
    rows.set(di, r);
  }
  const runs: { di: number; s0: number; s1: number; lo: number; hi: number }[] = [];
  const runOf = new Map<string, number>();
  for (const [di, r] of rows) {
    r.sort((x, y) => x.si - y.si);
    let cur: (typeof runs)[number] | null = null;
    for (const c of r) {
      if (cur && c.si === cur.s1 && c.si - cur.s0 < 24 / CELL_S && Math.abs(c.lo - cur.lo) < 1.5 && Math.abs(c.hi - cur.hi) < 1.5) {
        cur.s1 = c.si + 1;
        cur.lo = Math.min(cur.lo, c.lo);
        cur.hi = Math.max(cur.hi, c.hi);
      } else {
        cur = { di, s0: c.si, s1: c.si + 1, lo: c.lo, hi: c.hi };
        runs.push(cur);
      }
      runOf.set(`${c.si},${di}`, runs.length - 1);
    }
  }
  // (every triangle to the run of its centroid; a run left without triangles merged into its row's neighbour — no box drawn bare)
  const members = runs.map(() => new Map<number, number[]>());
  for (const m of simplified)
    for (let i = 0; i < m.idx.length; i += 3) {
      const a = m.idx[i]! * 3,
        b = m.idx[i + 1]! * 3,
        c = m.idx[i + 2]! * 3;
      const e = (m.pos[a]! + m.pos[b]! + m.pos[c]!) / 3,
        n = (m.pos[a + 1]! + m.pos[b + 1]! + m.pos[c + 1]!) / 3;
      const r = runOf.get(cellKey(e, n));
      if (r === undefined) throw new Error(`${spec.id}: a triangle's centroid outside the contact grid`);
      const list = members[r]!.get(m.paint) ?? [];
      list.push(a / 3, b / 3, c / 3);
      members[r]!.set(m.paint, list);
    }
  const posOf = new Map(simplified.map((m) => [m.paint, m.pos]));
  for (let r = 0; r < runs.length; r++) {
    if (members[r]!.size) continue;
    const me = runs[r]!;
    const host = runs.findIndex((o, j) => j !== r && members[j]!.size > 0 && o.di === me.di && (o.s1 === me.s0 || o.s0 === me.s1));
    if (host < 0) continue; // (an orphan cell: no box — its triangles' neighbours hold it)
    const h = runs[host]!;
    h.s0 = Math.min(h.s0, me.s0);
    h.s1 = Math.max(h.s1, me.s1);
    h.lo = Math.min(h.lo, me.lo);
    h.hi = Math.max(h.hi, me.hi);
  }
  const pieces: NotableMeshPiece[] = [];
  let outTris = 0;
  runs.forEach((run, r) => {
    for (const [paint, idx] of members[r]!) {
      const P = posOf.get(paint)!;
      const remap = new Map<number, number>();
      const positions: number[] = [];
      const triangles = new Uint32Array(idx.length);
      idx.forEach((v, i) => {
        let w = remap.get(v);
        if (w === undefined) {
          w = positions.length / 3;
          remap.set(v, w);
          positions.push(P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!);
        }
        triangles[i] = w;
      });
      // (the run's box: its rectangle on the map — s0…s1 along, its row across)
      const sA = run.s0 * CELL_S,
        sB = run.s1 * CELL_S,
        dA = run.di * CELL_D,
        dB = dA + CELL_D;
      pieces.push({
        paint,
        ring: [at(ax, sA, dA), at(ax, sB, dA), at(ax, sB, dB), at(ax, sA, dB)],
        bottom: run.lo,
        top: run.hi,
        positions: new Float32Array(positions),
        triangles,
      });
      outTris += idx.length / 3;
    }
  });
  totalOut += outTris;
  console.log(
    `  → ${outTris} triangles (${((100 * outTris) / Math.max(1, tris.length)).toFixed(1)} % of those kept), ${pieces.length} pieces; ${cut.size} roadway faces cut`,
  );
  meshes.push({ id: spec.id, lat: lat0, lon: lon0, pieces });
  if (!nb) {
    // (its reach: about eight times its size — its length, or three times its height —, 1.5 to 15 km)
    const size = Math.max(ax.L, 3 * (zHi - zLo));
    // (its roadway's heights along its axis — the bins' centres placed on the centre line —, one every 12 m)
    const along = inSpan
      .map((x) => {
        const [e, n] = at(ax, x.s, (x.d0 + x.d1) / 2);
        return { s: drivable ? nearOn(line, e, n).s : x.s, z: x.z };
      })
      .sort((p, q) => p.s - q.s);
    const profile: [number, number][] = [];
    for (const x of along) if (!profile.length || x.s - profile[profile.length - 1]![0] >= 12) profile.push([+x.s.toFixed(1), x.z]);
    const last = along[along.length - 1];
    if (last && profile[profile.length - 1]![0] !== +last.s.toFixed(1)) profile.push([+last.s.toFixed(1), last.z]);
    generated.push({
      id: spec.id,
      name: spec.name,
      kind: spec.kind,
      ends: [geoOf(line[0]!), geoOf(line[line.length - 1]!)],
      towers: line.slice(1, -1).map(geoOf),
      deck: drivable,
      deckWidth: drivable ? deckHalf * 2 : Number.isFinite(width) ? Math.max(1.5, Math.round(width * 2) / 2) : 4,
      deckEnds: profile.length ? [profile[0]![1], profile[profile.length - 1]![1]] : [zHi, zHi],
      deckCrest: profile.length ? Math.max(...profile.map((p) => p[1])) : zHi,
      deckProfile: profile,
      reachM: Math.min(15_000, Math.max(1500, Math.round((8 * size) / 100) * 100)),
      // (a dam's crest no data deck's double; a road bridge without a deck found keeps the data's deck — its road drivable)
      clips: spec.kind !== "dam" && !(spec.kind === "road" && !drivable),
      source: `ACT LOD3 bridges 2019 (CityGML, CC0): ${spec.file}, ${spec.kind}${drivable ? `, its straight roadway ${(deckHalf * 2).toFixed(1)} m wide the drivable deck` : ", drawn whole"} (scripts/build-lux-bridges.ts)`,
    });
  }
}

const bytes = writeNotableMeshes(meshes);
const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
mkdirSync(OUT_DIR, { recursive: true });
for (const f of readdirSync(OUT_DIR)) if (/^lux-bridges-.*\.bin$/.test(f)) rmSync(`${OUT_DIR}/${f}`);
const name = `lux-bridges-${hash}.bin`;
await Bun.write(`${OUT_DIR}/${name}`, bytes);
await Bun.write(
  URL_MODULE,
  `// (written by scripts/build-lux-bridges.ts — do not edit) The famous bridges' surveyed meshes (notable-mesh.ts, KNM1): the URL the page\n// hands the scenery worker (its build writes one file: it cannot carry an asset of its own).\nimport url from "../../${OUT_DIR}/${name}" with { type: "file" };\n\nexport default url;\n`,
);
const entry = (s: Surveyed) => `  {
    id: ${JSON.stringify(s.id)},
    name: ${JSON.stringify(s.name)},
    family: "viaduct",
    ends: ${JSON.stringify(s.ends)},
    towers: ${JSON.stringify(s.towers)},
    deckEnds: ${JSON.stringify(s.deckEnds)},
    deckCrest: ${s.deckCrest},
    deckProfile: ${JSON.stringify(s.deckProfile)},
    deckWidth: ${s.deckWidth},
    girderDepth: 1.5,
    truss: false,
    towerTop: 0,
    towerShape: "pier",
    legFoot: [1, 1],
    legTop: [1, 1],
    legOffset: 0,
    towerPaint: BridgePaint.Concrete,
    cablePaint: BridgePaint.Concrete,
    girderPaint: BridgePaint.Concrete,
    sources: [${JSON.stringify(s.source)}],
    surveyedOnly: true,${s.deck ? "" : "\n    deck: false,"}${s.clips ? "" : "\n    clips: false,"}
    reachM: ${s.reachM},
    clipSideM: 4,
  },`;
await Bun.write(
  SURVEY_MODULE,
  `// (written by scripts/build-lux-bridges.ts — do not edit) PLAN-LUXEMBOURG-AAA LU-V V2: the ACT's surveyed structures beside the
// catalogue (bridge-catalogue.ts) — each drawn from its LOD3 mesh (notable-mesh.ts) alone; a straight road bridge with its drivable deck
// (its axis, width and profile from the survey), the others whole (deck: false). Their figures are the survey's, read by the script.
import { BridgePaint, type NotableBridge } from "./bridge-notable";

export const LUX_SURVEYED: NotableBridge[] = [
${generated.map(entry).join("\n")}
];

/** the bridges drawn from the surveyed meshes — the catalogue's and these */
export const SURVEYED_IDS: ReadonlySet<string> = new Set([${[...CATALOGUE.map((c) => c.id), ...generated.map((s) => s.id)].map((s) => JSON.stringify(s)).join(", ")}]);
`,
);
await $`bunx biome format --write ${SURVEY_MODULE}`.quiet();
console.log(
  `${totalIn} → ${totalOut} triangles; ${meshes.length} structures (${generated.filter((s) => s.deck).length} with a generated deck, ${generated.filter((s) => !s.deck).length} whole); ${OUT_DIR}/${name} (${(bytes.length / 1e6).toFixed(2)} MB), ${URL_MODULE}, ${SURVEY_MODULE}`,
);
