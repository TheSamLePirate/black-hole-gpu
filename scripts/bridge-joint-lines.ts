// PLAN-PONT-ROUTES-AAA (20 Dec 2026, Sam: « fais pareil pour les autres ponts célèbres » after the Golden Gate's joints; « fais le pont de
// Pomier et de St Jean de Valériscle parfait aussi »): the lines the e2e bridges-joints reads its profiles along — through each famous
// bridge's ends (bridge-catalogue.ts) and across the small bridges over the Auzonnet at Pomier and Saint-Jean-de-Valériscle —, chained
// from OpenMapTiles' transportation lines: the road that carries the deck, from 60 m inside the famous deck out 250 m along whatever
// continues it (a carriageway's next piece, across the tiles' buffers), its twin carriageway's too when it is one of two; a small bridge
// from 40 m before it to 40 m past it. Where the data stop, the line goes on straight (the ground past them).
// The tiles: the e2e's disk (~/Documents/DEV/earth-data, lib/earth-cache.ts), and those it lacks fetched from OpenFreeMap into a temporary
// folder. Writes tests/e2e/lib/bridge-joint-lines.json; the Golden Gate's two ends keep the lines written by hand in the e2e (19 Dec).
// Usage: bun scripts/bridge-joint-lines.ts [--check]   (--check: says whether the file is as the tiles give it)
//
// Map data © OpenStreetMap contributors (ODbL), via OpenMapTiles / OpenFreeMap.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { NOTABLE_BRIDGES } from "../src/system/bridge-catalogue";

const OUT = join(import.meta.dir, "../tests/e2e/lib/bridge-joint-lines.json");
const DISK = join(process.env.E2E_EARTH_DATA_DIR ?? `${process.env.HOME}/Documents/DEV/earth-data`, "tiles.openfreemap.org");
const SPARE = join(tmpdir(), "bridge-joint-omt");
const D = Math.PI / 180,
  Z = 14,
  N = 2 ** Z;

type P = [number, number];
interface Feature {
  tag: string;
  cls: string;
  bridge: boolean;
  oneway: boolean;
  ramp: boolean;
  g: P[];
}

/** the disk's tiles by z/x/y (their metas name their URLs) */
const onDisk = new Map<string, string>();
if (existsSync(DISK))
  for (const f of readdirSync(DISK)) {
    if (!f.endsWith(".json")) continue;
    try {
      const m = JSON.parse(readFileSync(join(DISK, f), "utf8"));
      const r = /\/(\d+)\/(\d+)\/(\d+)\.pbf/.exec(m.url);
      if (r && m.status === 200) onDisk.set(`${r[1]}/${r[2]}/${r[3]}`, join(DISK, `${f.slice(0, -5)}.bin`));
    } catch {}
  }

const tiles = new Map<string, Feature[]>();
async function tile(x: number, y: number): Promise<Feature[]> {
  const key = `${x}/${y}`;
  const kept = tiles.get(key);
  if (kept) return kept;
  let path = onDisk.get(`${Z}/${key}`);
  if (!path) {
    mkdirSync(SPARE, { recursive: true });
    path = join(SPARE, `${x}_${y}.pbf`);
    if (!existsSync(path)) {
      const r = await fetch(`https://tiles.openfreemap.org/planet/latest/${Z}/${x}/${y}.pbf`);
      if (!r.ok) throw new Error(`tile ${key}: HTTP ${r.status}`);
      writeFileSync(path, new Uint8Array(await r.arrayBuffer()));
    }
  }
  let buf = new Uint8Array(readFileSync(path));
  if (buf[0] === 0x1f) buf = Bun.gunzipSync(buf);
  const list: Feature[] = [];
  const layer = new VectorTile(new PbfReader(buf) as never).layers.transportation;
  for (let i = 0; layer && i < layer.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 2) continue;
    const pr = f.properties;
    for (const line of f.loadGeometry())
      list.push({
        tag: `${key}#${i}`,
        cls: String(pr.class) + (pr.subclass ? `/${pr.subclass}` : ""),
        bridge: pr.brunnel === "bridge",
        oneway: pr.oneway === 1,
        ramp: pr.ramp === 1,
        g: line.map(
          (v) => [Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + v.y / f.extent)) / N))) / D, ((x + v.x / f.extent) / N) * 360 - 180] as P,
        ),
      });
  }
  tiles.set(key, list);
  return list;
}
const tileOf = (lat: number, lon: number): P => [
  Math.floor(((lon + 180) / 360) * N),
  Math.floor(((1 - Math.log(Math.tan(lat * D) + 1 / Math.cos(lat * D)) / Math.PI) / 2) * N),
];
/** every line of the 3 × 3 tiles about a point (all read before the walks: they run synchronously) */
async function load(lat: number, lon: number, ring = 1) {
  const [tx, ty] = tileOf(lat, lon);
  for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) await tile(tx + dx, ty + dy);
}
function near(lat: number, lon: number): Feature[] {
  const [tx, ty] = tileOf(lat, lon),
    out: Feature[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push(...(tiles.get(`${tx + dx}/${ty + dy}`) ?? []));
  return out;
}

const kx = (lat: number) => 111320 * Math.cos(lat * D);
const xy = (p: P, o: P): P => [(p[1] - o[1]) * kx(o[0]), (p[0] - o[0]) * 111132];
const dist = (a: P, b: P) => Math.hypot(...xy(a, b));
const head = (a: P, b: P) => {
  const v = xy(b, a);
  return Math.atan2(v[1], v[0]);
};
const ang = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
const family = (c: string) => (/^path/.test(c) ? "path" : c.startsWith("transit") || c.startsWith("rail") ? "rail" : "road");
const idOf = (f: Feature) => f.tag + f.g[0]!.join();

/** a feature's nearest point to q: its segment's index (the segment from i − 1 to i), the point, its distance [m] */
function proj(f: Feature, q: P): { i: number; p: P; d: number } {
  let best = { i: 1, p: f.g[0]!, d: Number.POSITIVE_INFINITY };
  for (let i = 1; i < f.g.length; i++) {
    const a = xy(f.g[i - 1]!, q),
      b = xy(f.g[i]!, q),
      L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
    const t = Math.max(0, Math.min(1, -(a[0] * (b[0] - a[0]) + a[1] * (b[1] - a[1])) / L2));
    const px = a[0] + (b[0] - a[0]) * t,
      py = a[1] + (b[1] - a[1]) * t,
      d = Math.hypot(px, py);
    if (d < best.d) best = { i, p: [q[0] + py / 111132, q[1] + px / kx(q[0])], d };
  }
  return best;
}

/** from a point of feature f, along it (toward its end when `ahead`) for `len` m, on through what continues it: a line of the same
 *  family (road, path, rail) passing within 2.5 m of where it stops (its next piece, or the same one in the next tile's buffer), turning
 *  less than 46° — a ramp and a change between deck and road taken only when nothing straighter goes on */
function walk(f: Feature, from: { i: number; p: P }, ahead: boolean, len: number, used: Set<string>) {
  const pts: P[] = [from.p],
    tags = [f.tag + (f.bridge ? "(br)" : "")];
  let acc = 0,
    cur = f,
    i = from.i,
    fwd = ahead,
    h = fwd ? head(f.g[i - 1]!, f.g[i]!) : head(f.g[i]!, f.g[i - 1]!);
  const push = (v: P) => {
    const last = pts[pts.length - 1]!,
      s = dist(last, v);
    if (s < 0.3) return false;
    h = head(last, v);
    if (acc + s >= len) {
      const t = (len - acc) / s;
      pts.push([last[0] + (v[0] - last[0]) * t, last[1] + (v[1] - last[1]) * t]);
      acc = len;
      return true;
    }
    acc += s;
    pts.push(v);
    return false;
  };
  for (let guard = 0; guard < 40; guard++) {
    for (const v of fwd ? cur.g.slice(i) : cur.g.slice(0, i).reverse()) if (push(v)) return { pts, tags };
    const end = pts[pts.length - 1]!;
    let best: { f: Feature; fwd: boolean; a: number; i: number; p: P } | null = null;
    for (const c of near(end[0], end[1])) {
      if (used.has(idOf(c)) || family(c.cls) !== family(f.cls)) continue;
      const pc = proj(c, end);
      if (pc.d > 2.5) continue;
      const sh = head(c.g[pc.i - 1]!, c.g[pc.i]!);
      for (const w of [true, false]) {
        // (not a continuation where it stops itself, that way)
        if ((w && pc.i === c.g.length - 1 && dist(pc.p, c.g[pc.i]!) < 0.5) || (!w && pc.i === 1 && dist(pc.p, c.g[0]!) < 0.5)) continue;
        const a = ang(w ? sh : sh + Math.PI, h) + (c.ramp ? 0.3 : 0) + (c.bridge === f.bridge ? 0 : 0.05);
        if (a < 0.8 && (!best || a < best.a)) best = { f: c, fwd: w, a, i: pc.i, p: pc.p };
      }
    }
    if (!best) {
      // (the data stop: on straight for what is left — the ground past their last point)
      const last = pts[pts.length - 1]!,
        r = len - acc;
      if (r > 0.5) {
        pts.push([last[0] + (Math.sin(h) * r) / 111132, last[1] + (Math.cos(h) * r) / kx(last[0])]);
        tags.push("(straight)");
      }
      return { pts, tags };
    }
    cur = best.f;
    fwd = best.fwd;
    i = best.i;
    push(best.p);
    used.add(idOf(cur));
    tags.push(cur.tag + (cur.bridge ? "(br)" : ""));
  }
  return { pts, tags };
}

const r6 = (p: P): P => [+p[0].toFixed(6), +p[1].toFixed(6)];
/** the line through q on the nearest feature `pick` takes (within 25 m): `inside` m back from q, `past` m on toward `outward`; `sEnd` q's
 *  abscissa along it */
function lineThrough(q: P, outward: P, inside: number, past: number, pick: (f: Feature) => boolean) {
  const c = near(q[0], q[1])
    .filter(pick)
    .map((f) => ({ f, ...proj(f, q) }))
    .filter((c) => c.d < 25)
    .sort((a, b) => a.d - b.d)[0];
  if (!c) return null;
  const sv = xy(c.f.g[c.i]!, c.f.g[c.i - 1]!),
    ov = xy(outward, q),
    out = sv[0] * ov[0] + sv[1] * ov[1] > 0;
  const used = new Set([idOf(c.f)]);
  const back = walk(c.f, c, !out, inside, used),
    on = walk(c.f, c, out, past, used);
  let sEnd = 0;
  for (let j = 1; j < back.pts.length; j++) sEnd += dist(back.pts[j - 1]!, back.pts[j]!);
  return {
    pts: [...back.pts.reverse(), ...on.pts.slice(1)].map(r6),
    sEnd: Math.round(sEnd),
    tags: [...back.tags.reverse(), "|", ...on.tags.slice(1)],
    first: c.f,
  };
}

/** the walker's and the profile's offsets across the line [m]: within its carriageway or its path */
const offsetsOf = (cls: string) =>
  /^path/.test(cls) ? [-0.8, 0, 0.8] : /^(track|service)/.test(cls) ? [-1, 0, 1] : /^(minor|tertiary)/.test(cls) ? [-2, 0, 2] : [-3, 0, 3];

export interface JointLine {
  pts: P[];
  /** the joint's abscissa along the line [m]: the famous deck's end, a small bridge's first end */
  sEnd: number;
  cls: string;
  offsets: number[];
  /** the OpenMapTiles pieces it follows (tile#feature, (br) a bridge's; "|" the joint) */
  via: string;
}
export interface JointPlace {
  key: string;
  bridge: string;
  /** a famous bridge's end (its index in the catalogue's `ends`), or a small bridge's crossing */
  end: number | null;
  /** its length [m] (a small bridge's: its OpenMapTiles piece) */
  lengthM?: number;
  lines: JointLine[];
}

/** the small bridges over the Auzonnet (OpenMapTiles' brunnel=bridge pieces: their ends), found where its lines cross the river's */
const LOCAL: { key: string; bridge: string; a: P; b: P }[] = [
  {
    key: "pomier-chemin",
    bridge: "Pomier, the track's bridge over the Auzonnet past the passage",
    a: [44.235188, 4.134024],
    b: [44.235122, 4.134647],
  },
  {
    key: "pomier-desserte",
    bridge: "Pomier, the service road's bridge over the Auzonnet",
    a: [44.235318, 4.136331],
    b: [44.235533, 4.13653],
  },
  {
    key: "valeriscle-passerelle",
    bridge: "Saint-Jean-de-Valériscle, the footbridge in the village",
    a: [44.231813, 4.141341],
    b: [44.231724, 4.141036],
  },
  {
    key: "valeriscle-passerelle-nord",
    bridge: "Saint-Jean-de-Valériscle, the footbridge to the north-west",
    a: [44.233681, 4.139265],
    b: [44.2338, 4.139432],
  },
  {
    key: "valeriscle-route",
    bridge: "Saint-Jean-de-Valériscle, the road's bridge to the south-east",
    a: [44.227569, 4.151807],
    b: [44.227573, 4.152178],
  },
];

const places: JointPlace[] = [];
const line = (l: NonNullable<ReturnType<typeof lineThrough>>): JointLine => ({
  pts: l.pts,
  sEnd: l.sEnd,
  cls: l.first.cls,
  offsets: offsetsOf(l.first.cls),
  via: l.tags.join(" "),
});
for (const nb of NOTABLE_BRIDGES) {
  if (nb.id === "golden-gate") continue;
  for (const [ei, e] of nb.ends.entries()) {
    const o = nb.ends[1 - ei]!,
      E: P = [e.lat, e.lon],
      L = dist(E, [o.lat, o.lon]),
      u = xy(E, [o.lat, o.lon]);
    const outward: P = [e.lat + ((u[1] / L) * 300) / 111132, e.lon + ((u[0] / L) * 300) / kx(e.lat)];
    await load(e.lat, e.lon);
    await load(outward[0], outward[1]);
    const road = (f: Feature) => family(f.cls) === "road";
    // (the deck's road where OpenMapTiles has it as a bridge, else the road there — the Pont de Normandie's south end: its bridge stops short)
    const a = lineThrough(E, outward, 60, 250, (f) => road(f) && f.bridge) ?? lineThrough(E, outward, 60, 250, road);
    if (!a) throw new Error(`${nb.id} end ${ei}: no road within 25 m`);
    // (a carriageway's twin: another one-way road, not a ramp, parallel within 20°, more than 3 m from the first across the end — the
    // other side of the axis, or further on the same side)
    const pa = proj(a.first, E);
    const ha = head(a.first.g[pa.i - 1]!, a.first.g[pa.i]!);
    const b = a.first.oneway
      ? lineThrough(E, outward, 60, 250, (f) => {
          if (!road(f) || !f.oneway || f.ramp || f.tag === a.first.tag) return false;
          const pf = proj(f, E);
          if (dist(pf.p, pa.p) <= 3) return false;
          const x = ang(head(f.g[pf.i - 1]!, f.g[pf.i]!), ha);
          return x < 0.35 || x > Math.PI - 0.35;
        })
      : null;
    // (not a twin if it joins the first's pieces: the same road found again)
    const same = b?.tags.some((t) => t !== "|" && a.tags.includes(t));
    places.push({ key: `${nb.id}-${ei}`, bridge: nb.name, end: ei, lines: [line(a), ...(b && !same ? [line(b)] : [])] });
  }
}
for (const s of LOCAL) {
  const mid: P = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2],
    half = dist(s.a, s.b) / 2;
  await load(mid[0], mid[1]);
  const deck = near(mid[0], mid[1])
    .filter((f) => f.bridge)
    .map((f) => ({ f, ...proj(f, mid) }))
    .sort((a, b) => a.d - b.d)[0];
  if (!deck) throw new Error(`${s.key}: no bridge in the data`);
  const l = lineThrough(mid, s.b, half + 40, half + 40, (f) => f.bridge && family(f.cls) === family(deck.f.cls));
  if (!l) throw new Error(`${s.key}: no line`);
  places.push({
    key: s.key,
    bridge: s.bridge,
    end: null,
    lengthM: Math.round(half * 2),
    lines: [{ ...line(l), sEnd: Math.round(l.sEnd - half) }],
  });
}

const text = `${JSON.stringify(places, null, 1)}\n`;
if (process.argv.includes("--check")) {
  const now = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  console.log(
    now === text
      ? "bridge-joint-lines.json: as the tiles give it"
      : "bridge-joint-lines.json: differs from the tiles — rerun without --check",
  );
  process.exit(now === text ? 0 : 1);
}
writeFileSync(OUT, text);
for (const p of places) console.log(`${p.key}: ${p.lines.map((l) => `${l.cls} [${l.offsets.join(", ")}] ${l.via}`).join(" ‖ ")}`);
console.log(`wrote ${OUT} (${places.length} places)`);
