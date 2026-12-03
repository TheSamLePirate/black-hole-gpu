// (3 Dec 2026 — Sam: « enrichis les modèles des ponts importants de Luxembourg ») The Luxembourg City viaducts' surveyed meshes for the
// game (src/system/notable-mesh.ts, KNM1): the ACT's LOD3 bridges (Administration du cadastre et de la topographie, « Modèles 3D des
// ponts », 2019, CityGML in LUREF / EPSG:2169, heights NG-L ≈ the mean sea level; CC0 — data.public.lu) for the catalogue's three
// (bridge-catalogue.ts): the Pont Adolphe, the Passerelle (avenue de la Gare), the Pont Grande-Duchesse Charlotte (Pont Rouge).
//
// For each: its polygons (fanned into triangles) and their materials' colours → the paints (BridgePaint); each vertex LUREF → WGS84
// (cog.ts lurefToWgs84) → east/north [m] about the model's centre on the flat map notable-mesh.ts reads back (metresPerDegree), its
// height kept over the sea; the survey's roadway (its up-facing faces at the deck's level, where the catalogue's drivable deck is drawn)
// cut out; welded and simplified within 3 cm (meshoptimizer); cut into contact pieces — a plan grid along the bridge's axis (3 m × 2 m),
// each cell's lowest and highest surface point (the faces sampled every 0.5 m: an arch's opening stays open), runs of like cells
// merged along the axis, every triangle given to the run of its centroid; the cells under the catalogue's deck topped 0.6 m under it.
// It prints, per bridge, the survey's deck — its centre line off the catalogue's axis, its width, its heights — for the catalogue.
//
//   bun scripts/build-lux-bridges.ts       (downloads the ACT's zip once into ~/Documents/DEV/earth-data/, writes
//                                            assets/lux/bridges/lux-bridges-<hash>.bin and src/system/notable-mesh-url.ts)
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
/** the simplifier's error [m] */
const SIMPLIFY_M = 0.03;
/** the contact grid's cell along and across the axis [m] */
const CELL_S = 3,
  CELL_D = 2;

/** the bridges: their catalogue id, their file in the zip, whether the survey draws a roadway (cut out: the catalogue's deck is drawn
 *  there), their materials' colours → paints (sRGB as the file gives them) */
const BRIDGES: { id: string; file: string; cutRoad: boolean; paints: { rgb: [number, number, number]; paint: BridgePaint }[] }[] = [
  {
    id: "pont-adolphe",
    file: "ACT_luxembourg_ville_pont_adolphe.gml",
    cutRoad: false,
    paints: [
      { rgb: [0.91, 0.87, 0.7], paint: BridgePaint.Granite }, // the masonry, its balustrades
      { rgb: [0.94, 0.89, 0.85], paint: BridgePaint.Granite }, // lighter stone (copings)
      { rgb: [0.63, 0.53, 0.38], paint: BridgePaint.DarkSteel }, // the two candelabras at mid-span
      { rgb: [0.36, 0.52, 0.49], paint: BridgePaint.GreyGreen }, // the suspended cycle footbridge (2018)
    ],
  },
  {
    id: "viaduc-petrusse-passerelle",
    file: "ACT_luxembourg_ville_pont_avenue_de_la_gare_mesh.gml",
    cutRoad: true,
    paints: [{ rgb: [0.84, 0.78, 0.67], paint: BridgePaint.Granite }],
  },
  {
    id: "pont-grande-duchesse-charlotte",
    file: "ACT_luxembourg_pont_rouge_high_detail.gml",
    cutRoad: true,
    paints: [
      { rgb: [0.76, 0.1, 0.09], paint: BridgePaint.InternationalOrange }, // its red steel
      { rgb: [0.67, 0.67, 0.67], paint: BridgePaint.Concrete },
    ],
  },
];

if (!existsSync(ZIP)) {
  mkdirSync(ZIP.slice(0, ZIP.lastIndexOf("/")), { recursive: true });
  console.log(`downloading ${ZIP_URL}`);
  const r = await fetch(ZIP_URL, { headers: { "User-Agent": "kerr-build/1.0" } });
  if (!r.ok) throw new Error(`${ZIP_URL}: ${r.status}`);
  await Bun.write(ZIP, await r.arrayBuffer());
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

const meshes: NotableMesh[] = [];
let totalIn = 0,
  totalOut = 0;
for (const spec of BRIDGES) {
  const nb = NOTABLE_BRIDGES.find((b) => b.id === spec.id);
  if (!nb) throw new Error(`${spec.id}: not in the catalogue`);
  const txt = await $`unzip -p ${ZIP} citygml/${spec.file}`.text();
  const g = parseGml(txt);
  // (the paint of each surface: its material's colour matched to the table — a colour not in it fails the build)
  const paintOf = (id: string) => {
    const c = g.colours.find((x) => x.targets.has(id));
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
  // (the catalogue's axis on the same map: s along it from its first end, d across it, + left)
  const A = [(nb.ends[0].lon - lon0) * kLon, (nb.ends[0].lat - lat0) * kLat],
    B = [(nb.ends[1].lon - lon0) * kLon, (nb.ends[1].lat - lat0) * kLat];
  const L = Math.hypot(B[0]! - A[0]!, B[1]! - A[1]!);
  const t = [(B[0]! - A[0]!) / L, (B[1]! - A[1]!) / L];
  const sOf = (e: number, n: number) => (e - A[0]!) * t[0]! + (n - A[1]!) * t[1]!;
  const dOf = (e: number, n: number) => -(e - A[0]!) * t[1]! + (n - A[1]!) * t[0]!;
  // (every triangle: its three points on the map, its paint)
  const tris: { p: number[]; paint: number }[] = [];
  for (const s of g.surfaces) {
    const paint = paintOf(s.id);
    for (let i = 0; i < s.tris.length; i += 9) {
      const p: number[] = [];
      for (let k = 0; k < 3; k++) {
        const [e, n] = toLocal(s.tris[i + k * 3]!, s.tris[i + k * 3 + 1]!);
        p.push(e, n, s.tris[i + k * 3 + 2]!);
      }
      tris.push({ p, paint });
    }
  }
  totalIn += tris.length;
  const normalZ = (p: number[]) => {
    const e1 = [p[3]! - p[0]!, p[4]! - p[1]!, p[5]! - p[2]!],
      e2 = [p[6]! - p[0]!, p[7]! - p[1]!, p[8]! - p[2]!];
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const l = Math.hypot(n[0]!, n[1]!, n[2]!);
    return { nz: l > 0 ? n[2]! / l : 0, area: l / 2 };
  };
  // (the survey's deck along the axis, every 6 m: its roadway's level — the most area of the up-facing faces within 0.1 m — and its
  // extent across — the faces at that level —)
  const bins = new Map<number, { z: number[]; a: number[]; d: number[]; tri: number[] }>();
  tris.forEach((tr, i) => {
    const { nz, area } = normalZ(tr.p);
    if (nz < 0.9) return;
    const ce = (tr.p[0]! + tr.p[3]! + tr.p[6]!) / 3,
      cnn = (tr.p[1]! + tr.p[4]! + tr.p[7]!) / 3,
      cz = (tr.p[2]! + tr.p[5]! + tr.p[8]!) / 3;
    const b = Math.floor(sOf(ce, cnn) / 6);
    const e = bins.get(b) ?? { z: [], a: [], d: [], tri: [] };
    e.z.push(cz);
    e.a.push(area);
    e.d.push(dOf(ce, cnn));
    e.tri.push(i);
    bins.set(b, e);
  });
  const deck: { s: number; z: number; d0: number; d1: number }[] = [];
  const cut = new Set<number>();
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
    const at = e.z.map((z, i) => (Math.abs(z - level) < 0.3 ? i : -1)).filter((i) => i >= 0);
    // (a deck: 40 m² of faces at its level in the 6 m — the abutments' small tops are not one)
    const area = at.reduce((x, i) => x + e.a[i]!, 0);
    if (area < 40) continue;
    const ds = at.map((i) => e.d[i]!);
    deck.push({ s: (b + 0.5) * 6, z: level, d0: Math.min(...ds), d1: Math.max(...ds) });
    if (spec.cutRoad) for (const i of at) cut.add(e.tri[i]!);
  }
  const inSpan = deck.filter((x) => x.s > 0 && x.s < L);
  console.log(
    `${spec.id}: ${tris.length} triangles in; survey deck over ${inSpan.length} × 6 m of the catalogue's ${L.toFixed(0)} m: centre ${median(inSpan.map((x) => (x.d0 + x.d1) / 2)).toFixed(2)} m off its axis, width ${median(inSpan.map((x) => x.d1 - x.d0)).toFixed(1)} m (catalogue ${nb.deckWidth}); levels ${inSpan.map((x) => `${x.s.toFixed(0)}:${x.z.toFixed(1)}`).join(" ")} (catalogue ${nb.deckEnds[0]} / ${nb.deckCrest} / ${nb.deckEnds[1]})`,
  );
  // (the drivable deck's level for the contact boxes under it: the catalogue's lowest end or crest less 0.6 m — conservative)
  const deckHalf = nb.deckWidth / 2;
  const deckCap = Math.min(...(nb.deckProfile?.map((p) => p[1]) ?? [...nb.deckEnds.filter(Number.isFinite), nb.deckCrest])) - 0.6;
  // (welded and simplified, paint by paint)
  const byPaint = new Map<number, number[]>();
  tris.forEach((tr, i) => {
    if (cut.has(i)) return;
    const a = byPaint.get(tr.paint) ?? [];
    a.push(...tr.p);
    byPaint.set(tr.paint, a);
  });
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
    const P = new Float32Array(pos);
    const [s] = MeshoptSimplifier.simplify(new Uint32Array(clean), P, 3, 0, SIMPLIFY_M, ["ErrorAbsolute"]);
    simplified.push({ paint, pos: P, idx: s });
  }
  // (the contact grid: each cell's lowest and highest surface point, the faces sampled every 0.5 m)
  const cells = new Map<string, { lo: number; hi: number }>();
  const cellKey = (e: number, n: number) => `${Math.floor(sOf(e, n) / CELL_S)},${Math.floor(dOf(e, n) / CELL_D)}`;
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
      const edge = Math.max(
        Math.hypot(P[a]! - P[b]!, P[a + 1]! - P[b + 1]!, P[a + 2]! - P[b + 2]!),
        Math.hypot(P[b]! - P[c]!, P[b + 1]! - P[c + 1]!, P[b + 2]! - P[c + 2]!),
        Math.hypot(P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!),
      );
      const n = Math.max(1, Math.ceil(edge / 0.5));
      for (let u = 0; u <= n; u++)
        for (let v = 0; u + v <= n; v++) {
          const wa = 1 - (u + v) / n,
            wb = u / n,
            wc = v / n;
          mark(
            P[a]! * wa + P[b]! * wb + P[c]! * wc,
            P[a + 1]! * wa + P[b + 1]! * wb + P[c + 1]! * wc,
            P[a + 2]! * wa + P[b + 2]! * wb + P[c + 2]! * wc,
          );
        }
      mark((P[a]! + P[b]! + P[c]!) / 3, (P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3, (P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3);
    }
  // (under the catalogue's deck the boxes end under it: the walker and the cars stand on the drivable deck)
  for (const [k, c] of cells) {
    const [si, di] = k.split(",").map(Number) as [number, number];
    const s0 = si * CELL_S,
      d0 = di * CELL_D;
    const underDeck = s0 + CELL_S > 0 && s0 < L && d0 + CELL_D > -deckHalf && d0 < deckHalf;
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
      const corner = (s: number, d: number): [number, number] => [A[0]! + t[0]! * s - t[1]! * d, A[1]! + t[1]! * s + t[0]! * d];
      const sA = run.s0 * CELL_S,
        sB = run.s1 * CELL_S,
        dA = run.di * CELL_D,
        dB = dA + CELL_D;
      pieces.push({
        paint,
        ring: [corner(sA, dA), corner(sB, dA), corner(sB, dB), corner(sA, dB)],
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
    `  → ${outTris} triangles (${((100 * outTris) / tris.length).toFixed(1)} %), ${pieces.length} pieces; ${cut.size} roadway faces cut`,
  );
  meshes.push({ id: spec.id, lat: lat0, lon: lon0, pieces });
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
console.log(`${totalIn} → ${totalOut} triangles; ${OUT_DIR}/${name} (${(bytes.length / 1e6).toFixed(2)} MB), ${URL_MODULE}`);
