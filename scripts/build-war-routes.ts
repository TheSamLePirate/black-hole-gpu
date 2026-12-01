// The war's convoys' roads (docs/PLAN-GUERRE-AAA.md, W7 — « chars et convois mobiles sur routes »): each road taken from
// OpenStreetMap as OpenFreeMap's vector tiles give it (OpenMapTiles' `transportation_name` layer: its lines carry their `ref`),
// between two places — the tiles over them fetched once, the road's lines with that ref joined where their ends meet, the
// shortest way along them from the point nearest the start to the one nearest the end —, thinned (Douglas–Peucker, 2 m) and
// written as geodetic points (WGS84 latitude, longitude [°]; heights not kept — the ground's under each, at run time) in
// src/game/war-routes.json. Built ahead, not at run time: the convoys must not wait on a tile, nor drive off a road that loaded late.
//   bun scripts/build-war-routes.ts
// © OpenStreetMap contributors (ODbL), through OpenMapTiles / OpenFreeMap — credited with the scenery's (ui/title/credits.ts).

import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

interface RouteSpec {
  id: string;
  name: string;
  /** the road's OpenStreetMap ref (« D 4085 ») */
  ref: string;
  from: [number, number];
  to: [number, number];
}

const ROUTES: RouteSpec[] = [
  // (the Route Napoléon out of Castellane, north-west over the Col des Lèques to Senez: the Alps' convoy)
  { id: "napoleon", name: "Route Napoléon (D 4085), Castellane → Senez", ref: "D 4085", from: [43.8475, 6.5135], to: [43.9165, 6.3985] },
  // (the D 14 by the Cuers-Pierrefeu naval air base, from Cuers to Pierrefeu-du-Var: the coast's convoy)
  { id: "cuers", name: "D 14, Cuers → Pierrefeu-du-Var", ref: "D 14", from: [43.2385, 6.0805], to: [43.2195, 6.1435] },
];

const Z = 14;
const D = Math.PI / 180;
const tileOf = (lat: number, lon: number) => {
  const n = 2 ** Z;
  return {
    x: Math.floor(((lon + 180) / 360) * n),
    y: Math.floor(((1 - Math.log(Math.tan(lat * D) + 1 / Math.cos(lat * D)) / Math.PI) / 2) * n),
  };
};
/** metres between two points (flat, a few km: fine for picking and thinning) */
const dist = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 111_195, (a[1] - b[1]) * 111_195 * Math.cos(a[0] * D));

async function lines(R: RouteSpec): Promise<[number, number][][]> {
  const s = Math.min(R.from[0], R.to[0]) - 0.02,
    n = Math.max(R.from[0], R.to[0]) + 0.02,
    w = Math.min(R.from[1], R.to[1]) - 0.02,
    e = Math.max(R.from[1], R.to[1]) + 0.02;
  const a = tileOf(n, w),
    b = tileOf(s, e);
  const out: [number, number][][] = [];
  for (let x = a.x; x <= b.x; x++)
    for (let y = a.y; y <= b.y; y++) {
      const r = await fetch(`https://tiles.openfreemap.org/planet/latest/${Z}/${x}/${y}.pbf`);
      if (!r.ok) throw new Error(`tile ${Z}/${x}/${y}: ${r.status}`);
      const L = new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer()))).layers.transportation_name;
      for (let i = 0; i < (L?.length ?? 0); i++) {
        const f = L!.feature(i);
        if (f.properties.ref !== R.ref) continue;
        const g = f.toGeoJSON(x, y, Z).geometry;
        const parts = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
        for (const p of parts) out.push((p as number[][]).map(([lo, la]) => [la!, lo!] as [number, number]));
      }
    }
  return out;
}

/** the shortest way along the lines from the vertex nearest `from` to the one nearest `to` (ends within 3 m joined) */
function path(L: [number, number][][], from: [number, number], to: [number, number]): [number, number][] {
  const pts: [number, number][] = [];
  const key = new Map<string, number>();
  const node = (p: [number, number]) => {
    const k = `${Math.round(p[0] * 4e4)},${Math.round(p[1] * 4e4)}`;
    let i = key.get(k);
    if (i === undefined) {
      i = pts.length;
      pts.push(p);
      key.set(k, i);
    }
    return i;
  };
  const adj: Map<number, number>[] = [];
  // (each line densified to a point every 8 m or less: where two tiles' pieces overlap, their points then lie within a few metres)
  L = L.map((l) =>
    l.flatMap((p, k) => {
      if (k === 0) return [p];
      const q = l[k - 1]!;
      const m = Math.max(1, Math.ceil(dist(p, q) / 8));
      return Array.from({ length: m }, (_, i) => {
        const f = (i + 1) / m;
        return [q[0] + (p[0] - q[0]) * f, q[1] + (p[1] - q[1]) * f] as [number, number];
      });
    }),
  );
  for (const l of L)
    for (let k = 1; k < l.length; k++) {
      const i = node(l[k - 1]!),
        j = node(l[k]!);
      if (i === j) continue;
      const d = dist(pts[i]!, pts[j]!);
      (adj[i] ??= new Map()).set(j, d);
      (adj[j] ??= new Map()).set(i, d);
    }
  // (the tiles cut the road at their edges, a little past them — the pieces overlap, their cut ends not on one another's vertices: any
  // two points within 40 m joined, the way bridging those cuts — and a roundabout or a junction where the ref is not carried)
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const d = dist(pts[i]!, pts[j]!);
      if (d < 40 && !adj[i]?.has(j)) {
        (adj[i] ??= new Map()).set(j, d);
        (adj[j] ??= new Map()).set(i, d);
      }
    }
  const near = (p: [number, number]) => pts.reduce((b, q, i) => (dist(q, p) < dist(pts[b]!, p) ? i : b), 0);
  const s = near(from),
    t = near(to);
  const best = new Map<number, number>([[s, 0]]);
  const prev = new Map<number, number>();
  const open = new Set([s]);
  while (open.size) {
    let u = -1;
    for (const i of open) if (u < 0 || best.get(i)! < best.get(u)!) u = i;
    open.delete(u);
    if (u === t) break;
    for (const [v, d] of adj[u] ?? []) {
      const c = best.get(u)! + d;
      if (c < (best.get(v) ?? Infinity)) {
        best.set(v, c);
        prev.set(v, u);
        open.add(v);
      }
    }
  }
  if (!best.has(t)) {
    // (say where the way stops: the farthest point reached towards the end, and the nearest point not reached)
    const got = [...best.keys()];
    const last = got.reduce((b, i) => (dist(pts[i]!, to) < dist(pts[b]!, to) ? i : b), s);
    let gap = Infinity;
    for (let i = 0; i < pts.length; i++) if (!best.has(i)) gap = Math.min(gap, dist(pts[i]!, pts[last]!));
    throw new Error(`no way along the road between its ends: stopped at ${pts[last]!.join(", ")}, the next piece ${gap.toFixed(0)} m off`);
  }
  const out: [number, number][] = [];
  for (let u: number | undefined = t; u !== undefined; u = prev.get(u)) out.unshift(pts[u]!);
  return out;
}

/** Douglas–Peucker to `tol` metres */
function thin(P: [number, number][], tol: number): [number, number][] {
  if (P.length < 3) return P;
  const a = P[0]!,
    b = P.at(-1)!;
  const cos = Math.cos(a[0] * D);
  const xy = (p: [number, number]) => [(p[1] - a[1]) * 111_195 * cos, (p[0] - a[0]) * 111_195] as const;
  const [bx, by] = xy(b);
  const L = Math.hypot(bx, by) || 1;
  let far = 0,
    at = 0;
  for (let k = 1; k < P.length - 1; k++) {
    const [px, py] = xy(P[k]!);
    const d = Math.abs(px * by - py * bx) / L;
    if (d > far) (far = d), (at = k);
  }
  if (far <= tol) return [a, b];
  return [...thin(P.slice(0, at + 1), tol).slice(0, -1), ...thin(P.slice(at), tol)];
}

const out: Record<string, { name: string; ref: string; len: number; pts: [number, number][] }> = {};
for (const R of ROUTES) {
  const P = thin(path(await lines(R), R.from, R.to), 2);
  let len = 0;
  for (let k = 1; k < P.length; k++) len += dist(P[k - 1]!, P[k]!);
  out[R.id] = {
    name: R.name,
    ref: R.ref,
    len: Math.round(len),
    pts: P.map(([la, lo]) => [Math.round(la * 1e6) / 1e6, Math.round(lo * 1e6) / 1e6]),
  };
  console.log(`${R.id}: ${P.length} points, ${(len / 1000).toFixed(1)} km`);
}
await Bun.write("src/game/war-routes.json", `${JSON.stringify(out)}\n`);
