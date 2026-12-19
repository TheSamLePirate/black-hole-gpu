// The lighthouses of the world (docs/PLAN-PHARES-AAA.md PH0): OpenStreetMap's `man_made=lighthouse` (ODbL) fused with Wikidata's
// lighthouses (Q39715 and its subclasses, CC0) into 5° tiles (assets/lighthouses/v1/), as the runways'. Offline from the frozen
// sources (assets/lighthouses/sources/*.json.gz); `--refresh` fetches them again (Overpass by 30° bands — the world in one query
// times out —, one SPARQL query), `--osm <raw.json> --wd <raw.json>` takes raw answers.
//
// The fusion: an OSM lighthouse takes its Wikidata item by its `wikidata` tag, or by the item's own OSM id (P11693, P10689); an item
// left unmatched joins the nearest unmatched OSM lighthouse within MATCH_M; one left still alone is a lighthouse of its own
// (position from Wikidata), unless demolished (P576). Each field from OSM first (the sectors and the place are OSM's), Wikidata
// filling what is missing — and the light from Wikidata when OSM's notation is absent. Each field's source written (format.ts `s`).
// Nothing is invented: a lighthouse without a known light gets none (the fiche says « light unknown »).

import { characterFromFields, characterOf, type Character } from "../src/world/lighthouses/character";
import {
  LIGHTHOUSES_ATTRIBUTION,
  LIGHTHOUSES_LICENSE,
  type LightRec,
  type LighthouseIndex,
  type LighthouseRec,
  tileKey,
} from "../src/world/lighthouses/format";

const ROOT = new URL("../assets/lighthouses/", import.meta.url);
const SOURCES = new URL("sources/", ROOT);
const OUT = new URL("v1/", ROOT);
const OVERPASS = [
  "https://maps.vk.com/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const MATCH_M = 250;
/** the OSM tags kept in the frozen source */
const KEEP =
  /^(name|name:en|name:fr|wikidata|height|disused|building|historic|ruins|start_date|lighthouse:shape|tower:construction|material|colour|building:colour|seamark:(name|status|type|light:.*|landmark:.*|fog_signal:category))$/;

interface OsmEl {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
}
/** Wikidata, compact: [Q, lat, lon, en, fr, notations ("|"), focal m, range m, height m, osm node, osm way, demolished 0/1, year] */
type WdRow = [
  string,
  number,
  number,
  string,
  string,
  string,
  number | null,
  number | null,
  number | null,
  string,
  string,
  0 | 1,
  number | null,
];

const arg = (k: string) => {
  const i = Bun.argv.indexOf(k);
  return i > 0 ? Bun.argv[i + 1] : undefined;
};

async function fetchOsm(): Promise<{ at: string; elements: OsmEl[] }> {
  const out: OsmEl[] = [];
  let at = "";
  for (let w = -180; w < 180; w += 30) {
    const q = `[out:json][timeout:170];nwr["man_made"="lighthouse"](-90,${w},90,${w + 30});out tags center;`;
    let ok = false;
    for (let k = 0; k < 9 && !ok; k++) {
      const ep = OVERPASS[k % OVERPASS.length]!;
      try {
        const r = await fetch(ep, { method: "POST", body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(185_000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = (await r.json()) as { osm3s: { timestamp_osm_base: string }; elements: OsmEl[]; remark?: string };
        if (j.remark) throw new Error(j.remark);
        out.push(...j.elements);
        at = at > j.osm3s.timestamp_osm_base ? at : j.osm3s.timestamp_osm_base;
        ok = true;
        console.log(`  OSM ${w}…${w + 30}°: ${j.elements.length} (${new URL(ep).host})`);
      } catch (e) {
        console.log(`  OSM ${w}…${w + 30}°: ${new URL(ep).host} ${String(e).slice(0, 60)} — again`);
        await Bun.sleep(5000);
      }
    }
    if (!ok) throw new Error(`Overpass: the band ${w}° failed`);
  }
  return { at, elements: out };
}

async function fetchLights(): Promise<{ elements: OsmEl[] }> {
  const out: OsmEl[] = [];
  for (let w = -180; w < 180; w += 30) {
    const q = `[out:json][timeout:170];nwr["man_made"="lighthouse"](-90,${w},90,${w + 30})->.l;node(around.l:${80})["seamark:type"~"^light_(major|minor)$"]["man_made"!="lighthouse"];out;`;
    let ok = false;
    for (let k = 0; k < 9 && !ok; k++) {
      const ep = OVERPASS[k % OVERPASS.length]!;
      try {
        const r = await fetch(ep, { method: "POST", body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(185_000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = (await r.json()) as { elements: OsmEl[]; remark?: string };
        if (j.remark) throw new Error(j.remark);
        out.push(...j.elements);
        ok = true;
      } catch {
        await Bun.sleep(5000);
      }
    }
    if (!ok) throw new Error(`Overpass: the lights' band ${w}° failed`);
  }
  return { elements: out };
}

const SPARQL = `SELECT ?i (SAMPLE(?coord) AS ?c) (SAMPLE(?en) AS ?en) (SAMPLE(?fr) AS ?fr) (GROUP_CONCAT(DISTINCT ?char;separator="|") AS ?ch) (MAX(?focal) AS ?fh) (MAX(?rng) AS ?rg) (MAX(?height) AS ?h) (SAMPLE(?osmn) AS ?on) (SAMPLE(?osmw) AS ?ow) (SAMPLE(?end) AS ?end) (MIN(YEAR(?inc)) AS ?inc) WHERE { ?i wdt:P31/wdt:P279* wd:Q39715 . OPTIONAL{?i wdt:P625 ?coord} OPTIONAL{?i rdfs:label ?en FILTER(lang(?en)="en")} OPTIONAL{?i rdfs:label ?fr FILTER(lang(?fr)="fr")} OPTIONAL{?i wdt:P1030 ?char} OPTIONAL{?i p:P2923/psn:P2923/wikibase:quantityAmount ?focal} OPTIONAL{?i p:P2929/psn:P2929/wikibase:quantityAmount ?rng} OPTIONAL{?i p:P2048/psn:P2048/wikibase:quantityAmount ?height} OPTIONAL{?i wdt:P11693 ?osmn} OPTIONAL{?i wdt:P10689 ?osmw} OPTIONAL{?i wdt:P576 ?end} OPTIONAL{?i wdt:P571 ?inc} } GROUP BY ?i`;

interface Binding {
  [k: string]: { value: string } | undefined;
}
function wdRows(bindings: Binding[]): WdRow[] {
  const num = (b: Binding, k: string) => (b[k] ? Number(b[k]!.value) : null);
  const rows: WdRow[] = [];
  for (const b of bindings) {
    const c = b.c?.value.match(/^Point\(([-\d.eE]+) ([-\d.eE]+)\)$/);
    rows.push([
      b.i!.value.split("/").pop()!,
      c ? Number(c[2]) : NaN,
      c ? Number(c[1]) : NaN,
      b.en?.value ?? "",
      b.fr?.value ?? "",
      b.ch?.value ?? "",
      num(b, "fh"),
      num(b, "rg"),
      num(b, "h"),
      b.on?.value ?? "",
      b.ow?.value ?? "",
      b.end ? 1 : 0,
      num(b, "inc"),
    ]);
  }
  return rows;
}

async function fetchWd(): Promise<{ at: string; rows: WdRow[] }> {
  const r = await fetch(`https://query.wikidata.org/sparql?${new URLSearchParams({ query: SPARQL })}`, {
    headers: { Accept: "application/sparql-results+json", "User-Agent": "black-hole-gpu lighthouse build (scripts/build-lighthouses.ts)" },
    signal: AbortSignal.timeout(290_000),
  });
  if (!r.ok) throw new Error(`Wikidata HTTP ${r.status}`);
  const j = (await r.json()) as { results: { bindings: Binding[] } };
  return { at: new Date().toISOString().replace(/\.\d+Z$/, "Z"), rows: wdRows(j.results.bindings) };
}

// ——— the sources: refreshed, raw, or frozen ———
const gz = async (name: string) =>
  JSON.parse(new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await Bun.file(new URL(name, SOURCES)).arrayBuffer()))));
const writeGz = (name: string, data: unknown) =>
  Bun.write(new URL(name, SOURCES), Bun.gzipSync(new TextEncoder().encode(JSON.stringify(data)), { level: 9 }));
let osm: { at: string; elements: OsmEl[] };
let wd: { at: string; rows: WdRow[] };
const refresh = Bun.argv.includes("--refresh");
if (refresh || arg("--osm")) {
  const raw = refresh
    ? await fetchOsm()
    : await Bun.file(arg("--osm")!)
        .json()
        .then((j: { osm3s: { timestamp_osm_base: string }; elements: OsmEl[] }) => ({
          at: j.osm3s.timestamp_osm_base,
          elements: j.elements,
        }));
  osm = {
    at: raw.at,
    elements: raw.elements.map((e) => ({
      type: e.type,
      id: e.id,
      ...(e.type === "node" ? { lat: e.lat, lon: e.lon } : { center: e.center }),
      tags: Object.fromEntries(Object.entries(e.tags).filter(([k]) => KEEP.test(k))),
    })),
  };
  await writeGz("osm.json.gz", osm);
} else osm = await gz("osm.json.gz");
if (refresh || arg("--wd")) {
  wd = refresh
    ? await fetchWd()
    : {
        at: arg("--wd-at") ?? new Date((await Bun.file(arg("--wd")!).stat()).mtime).toISOString().replace(/\.\d+Z$/, "Z"),
        rows: wdRows((await Bun.file(arg("--wd")!).json()).results.bindings),
      };
  await writeGz("wikidata.json.gz", wd);
} else wd = await gz("wikidata.json.gz");
let lights: { elements: OsmEl[] };
if (refresh || arg("--lights")) {
  const raw: { elements: OsmEl[] } = refresh ? await fetchLights() : await Bun.file(arg("--lights")!).json();
  lights = {
    elements: raw.elements
      .filter((e) => e.type === "node" && Number.isFinite(e.lat))
      .map((e) => ({
        type: e.type,
        id: e.id,
        lat: e.lat,
        lon: e.lon,
        tags: Object.fromEntries(Object.entries(e.tags).filter(([k]) => KEEP.test(k))),
      })),
  };
  await writeGz("lights.json.gz", lights);
} else lights = await gz("lights.json.gz");

// ——— reading OSM ———
const metres = (raw: string | undefined): number | undefined => {
  const m = raw
    ?.trim()
    .replace(",", ".")
    .match(/^(\d+(?:\.\d+)?)\s*(m|ft|')?$/);
  if (!m) return undefined;
  const v = Number(m[1]) * (m[2] === "ft" || m[2] === "'" ? 0.3048 : 1);
  return v > 0 && v < 400 ? v : undefined;
};
const num = (raw: string | undefined) => {
  const v = Number(raw?.trim().replace(",", "."));
  return Number.isFinite(v) ? v : undefined;
};
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

const stats = { osmLights: 0, wdLights: 0, unreadOsm: 0, unreadWd: 0, unreadSamples: [] as string[], sectored: 0, assumedPeriod: 0 };

/** OSM's lights: the unnumbered one and the numbered sectors. */
function osmLights(t: Record<string, string>): LightRec[] {
  const out: LightRec[] = [];
  const read = (p: string) => {
    if (!t[`${p}:character`]) return;
    const c = characterFromFields({
      character: t[`${p}:character`],
      group: t[`${p}:group`],
      colour: t[`${p}:colour`],
      period: t[`${p}:period`],
      sequence: t[`${p}:sequence`],
    });
    if (!c) {
      stats.unreadOsm++;
      if (stats.unreadSamples.length < 30) stats.unreadSamples.push(`OSM ${t[`${p}:character`]}`);
      return;
    }
    const s0 = num(t[`${p}:sector_start`]),
      s1 = num(t[`${p}:sector_end`]);
    const rec: LightRec = { c: c.text };
    const q = exactSequence(c);
    if (q) rec.q = q;
    const r = num(t[`${p}:range`]);
    if (r !== undefined && r > 0 && r < 60) rec.r = r;
    const f = metres(t[`${p}:height`]);
    if (f !== undefined) rec.f = f;
    if (s0 !== undefined && s1 !== undefined) rec.a = [round(((s0 % 360) + 360) % 360, 2), round(((s1 % 360) + 360) % 360, 2)];
    if (t[`${p}:visibility`] === "obscured" || t[`${p}:colour`] === "obscured") rec.x = 1;
    if (c.assumed.includes("period")) stats.assumedPeriod++;
    out.push(rec);
  };
  read("seamark:light");
  for (let n = 1; n <= 40; n++) read(`seamark:light:${n}`);
  return out;
}

/** Wikidata's notations (`Fl(2) W 10s`, several when the item has several), its range [m → nmi] given to each. */
/** An exact timeline (not the IALA's assumed durations) as a sequence `0.4+(2.1)+0.4+(9.6)`: kept, so the stored notation reads back
 *  to the same light (the Spanish lists' sequences). */
function exactSequence(c: Character): string | undefined {
  if (c.assumed.includes("durations (IALA)") || c.timeline.length < 2 || c.timeline.some((x) => x.level > 0 && x.level < 1))
    return undefined;
  return c.timeline.map((x) => (x.level ? `${round(x.dur, 2)}` : `(${round(x.dur, 2)})`)).join("+");
}

function wdLights(row: WdRow): LightRec[] {
  const out: LightRec[] = [];
  for (const text of row[5].split("|").filter(Boolean)) {
    if (/^exting/i.test(text.trim())) continue;
    const c: Character | null = characterOf(text);
    if (!c) {
      stats.unreadWd++;
      if (stats.unreadSamples.length < 30) stats.unreadSamples.push(`WD ${row[0]} ${text}`);
      continue;
    }
    const rec: LightRec = { c: c.text };
    const q = exactSequence(c);
    if (q) rec.q = q;
    if (row[7] && row[7] > 0) rec.r = round(row[7] / 1852, 1);
    out.push(rec);
  }
  return out;
}

// ——— the fusion ———
const D = Math.PI / 180;
const dist = (a: { la: number; lo: number }, b: { la: number; lo: number }) => {
  const x = (b.lo - a.lo) * D * Math.cos(((a.la + b.la) / 2) * D),
    y = (b.la - a.la) * D;
  return Math.hypot(x, y) * 6_371_000;
};

const recs: LighthouseRec[] = [];
const byWd = new Map<string, LighthouseRec>();
const byOsm = new Map<string, LighthouseRec>();
const seen = new Set<string>();
for (const e of osm.elements) {
  const t = e.tags;
  const p = e.type === "node" ? { lat: e.lat, lon: e.lon } : e.center;
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
  const id = `${e.type[0]}${e.id}`;
  if (seen.has(id)) continue;
  seen.add(id);
  const L = osmLights(t);
  if (L.length) stats.osmLights++;
  if (L.some((l) => l.a)) stats.sectored++;
  const status = t["seamark:status"] ?? "";
  const disused =
    t.disused === "yes" || t.ruins === "yes" || t.building === "ruins" || /extinguished|not_in_use|abandoned|historic/.test(status);
  const rec: LighthouseRec = {
    i: id,
    la: round(p.lat!, 6),
    lo: round(p.lon!, 6),
    s: "o---",
  };
  const name = t.name ?? t["seamark:name"] ?? t["name:en"];
  if (name) rec.n = name;
  if (/^Q\d+$/.test(t.wikidata ?? "")) rec.w = t.wikidata;
  const h = metres(t.height) ?? metres(t["seamark:landmark:height"]);
  if (h !== undefined) rec.h = round(h, 1);
  const f = L.find((l) => l.f !== undefined)?.f;
  if (f !== undefined) rec.f = round(f, 1);
  if (L.length) rec.L = L.map(({ f: _f, ...l }) => l);
  if (disused) rec.d = 1;
  const sh = t["lighthouse:shape"] ?? t["seamark:landmark:category"] ?? t["tower:construction"];
  if (sh) rec.sh = sh;
  const co = t["seamark:landmark:colour"] ?? t["building:colour"] ?? t.colour;
  if (co) rec.co = co;
  if (t["seamark:landmark:colour_pattern"]) rec.pa = t["seamark:landmark:colour_pattern"];
  const y = Number(t.start_date?.match(/^\d{4}/)?.[0]);
  if (y > 0) rec.y = y;
  rec.s = `o${L.length ? "o" : "-"}${h !== undefined ? "o" : "-"}${f !== undefined ? "o" : "-"}`;
  recs.push(rec);
  byOsm.set(id, rec);
  if (rec.w) byWd.set(rec.w, rec);
}
// one lighthouse mapped twice in OSM — its tower's building (a way: its shape, colours, height) and its light's node (its notation)
// —: the two within DUP_M made one (the e2e phares-nuit, 19 Dec 2026: Le Créac'h as n13138447296 and w282723238, its halo drawn
// twice). The one with the light kept, the other's fields filling what it lacks, its id leading to it (a Wikidata item's OSM id).
// Two with lights of their own are one when they are the same Wikidata item or show the same character (the one with the more
// sectors kept); else left apart (a leading line's front and rear lights, two lights on one tower).
const DUP_M = 60;
let merged = 0;
{
  const fields = ["n", "w", "h", "f", "sh", "co", "pa", "y"] as const;
  const gone = new Set<LighthouseRec>();
  const g = new Map<string, LighthouseRec[]>();
  const k = (la: number, lo: number) => `${Math.floor(la / 0.01)}:${Math.floor(lo / 0.01)}`;
  for (const r of recs) g.set(k(r.la, r.lo), [...(g.get(k(r.la, r.lo)) ?? []), r]);
  for (const r of recs) {
    if (gone.has(r)) continue;
    const ci = Math.floor(r.la / 0.01),
      cj = Math.floor(r.lo / 0.01);
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++)
        for (const o of g.get(`${ci + di}:${cj + dj}`) ?? []) {
          if (o === r || gone.has(o) || gone.has(r) || dist(r, o) > DUP_M) continue;
          if (r.w && o.w && r.w !== o.w) continue;
          if (r.L && o.L && !(r.w && r.w === o.w) && r.L[0]!.c !== o.L[0]!.c) continue;
          const score = (x: LighthouseRec) => (x.L ? 100 + x.L.filter((l) => l.a).length * 10 + x.L.length : 0);
          const [keep, drop] = score(o) > score(r) ? [o, r] : [r, o];
          const st = [...keep.s],
            sd = [...drop.s];
          for (const f of fields)
            if (keep[f] === undefined && drop[f] !== undefined) (keep as unknown as Record<string, unknown>)[f] = drop[f];
          if (keep.h === drop.h && st[2] === "-") st[2] = sd[2]!;
          if (keep.f === drop.f && st[3] === "-") st[3] = sd[3]!;
          keep.s = st.join("");
          if (drop.d && !keep.L) keep.d = 1;
          gone.add(drop);
          byOsm.set(drop.i, keep);
          if (keep.w) byWd.set(keep.w, keep);
          merged++;
        }
  }
  for (let i = recs.length - 1; i >= 0; i--) if (gone.has(recs[i]!)) recs.splice(i, 1);
}
// the light mapped on its own node beside its tower (OSM: a `seamark:type=light_major` node in the lighthouse's building): its lights
// given to the unlit lighthouse within LIGHT_NODE_M (frozen in sources/lights.json.gz; `--lights <raw.json>` or `--refresh`)
const LIGHT_NODE_M = 80;
let nodeLights = 0;
{
  const nodes: OsmEl[] = lights.elements;
  for (const r of recs) {
    if (r.L || r.i[0] === "Q") continue;
    let best: OsmEl | undefined;
    let bd = LIGHT_NODE_M;
    for (const n of nodes) {
      if (n.lat === undefined || Math.abs(n.lat - r.la) > 0.002) continue;
      const d = dist(r, { la: n.lat, lo: n.lon! });
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    if (!best) continue;
    const L = osmLights(best.tags);
    if (!L.length) continue;
    const f = L.find((l) => l.f !== undefined)?.f;
    r.L = L.map(({ f: _f, ...l }) => l);
    if (r.f === undefined && f !== undefined) r.f = round(f, 1);
    const st = [...r.s];
    st[1] = "o";
    if (f !== undefined && st[3] === "-") st[3] = "o";
    r.s = st.join("");
    nodeLights++;
  }
}
// an OSM-indexed grid for the proximity match (0.05° cells)
const grid = new Map<string, LighthouseRec[]>();
const cell = (la: number, lo: number) => `${Math.floor(la / 0.05)}:${Math.floor(lo / 0.05)}`;
for (const r of recs) {
  const k = cell(r.la, r.lo);
  grid.set(k, [...(grid.get(k) ?? []), r]);
}
const match = { tag: 0, osmId: 0, near: 0, alone: 0, demolished: 0, noPlace: 0, duplicate: 0 };
const fill = (r: LighthouseRec, row: WdRow) => {
  const s = [...r.s];
  r.w ??= row[0];
  if (!r.n && (row[3] || row[4])) r.n = row[3] || row[4];
  if (r.h === undefined && row[8] && row[8] > 0 && row[8] < 400) {
    r.h = round(row[8], 1);
    s[2] = "w";
  }
  if (r.f === undefined && row[6] && row[6] > 0 && row[6] < 400) {
    r.f = round(row[6], 1);
    s[3] = "w";
  }
  if (!r.L) {
    const L = wdLights(row);
    if (L.length) {
      r.L = L;
      s[1] = "w";
      stats.wdLights++;
    }
  } else if (row[7] && row[7] > 0) {
    // (OSM's light without its range: Wikidata's given to the lights without one)
    for (const l of r.L) if (l.r === undefined && !l.x) l.r = round(row[7] / 1852, 1);
  }
  if ((row[11] || /(^|\|)exting/i.test(row[5])) && !r.d) r.d = 1;
  if (!r.y && row[12] && row[12] > 0) r.y = row[12];
  r.s = s.join("");
};
for (const row of wd.rows) {
  let r = byWd.get(row[0]);
  if (r) match.tag++;
  if (!r && row[9]) {
    r = byOsm.get(`n${row[9]}`);
    if (r && !r.w) match.osmId++;
    else r = undefined;
  }
  if (!r && row[10]) {
    r = byOsm.get(`w${row[10]}`);
    if (r && !r.w) match.osmId++;
    else r = undefined;
  }
  if (!r && Number.isFinite(row[1])) {
    let best: LighthouseRec | undefined;
    let bd = MATCH_M;
    const k0 = Math.floor(row[1] / 0.05),
      k1 = Math.floor(row[2] / 0.05);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const c of grid.get(`${k0 + a}:${k1 + b}`) ?? []) {
          if (c.w) continue;
          const d = dist(c, { la: row[1], lo: row[2] });
          if (d < bd) {
            bd = d;
            best = c;
          }
        }
    if (best) {
      r = best;
      match.near++;
    }
  }
  if (r) {
    fill(r, row);
    continue;
  }
  if (!Number.isFinite(row[1])) {
    match.noPlace++;
    continue;
  }
  if (row[11]) {
    match.demolished++;
    continue;
  }
  {
    // (within DUP_M of a lighthouse already there: the same one — a duplicate item —, not a second)
    const ci = Math.floor(row[1] / 0.05),
      cj = Math.floor(row[2] / 0.05);
    let dup = false;
    for (let di = -1; di <= 1 && !dup; di++)
      for (let dj = -1; dj <= 1 && !dup; dj++)
        for (const c of grid.get(`${ci + di}:${cj + dj}`) ?? [])
          if (dist(c, { la: row[1], lo: row[2] }) < DUP_M) {
            dup = true;
            break;
          }
    if (dup) {
      match.duplicate++;
      continue;
    }
  }
  const rec: LighthouseRec = { i: row[0], la: round(row[1], 6), lo: round(row[2], 6), s: "w---" };
  fill(rec, row);
  rec.w = row[0];
  recs.push(rec);
  // (in the grid: a second item of the same place — a tower rebuilt, its items one each — then a duplicate of it)
  {
    const k = cell(rec.la, rec.lo);
    grid.set(k, [...(grid.get(k) ?? []), rec]);
  }
  match.alone++;
}

// ——— the tiles ———
await Bun.$`rm -rf ${OUT.pathname} && mkdir -p ${OUT.pathname}`;
const tiles = new Map<string, LighthouseRec[]>();
for (const r of recs) {
  const k = tileKey(r.la, r.lo);
  tiles.set(k, [...(tiles.get(k) ?? []), r]);
}
let bytes = 0;
for (const [k, items] of tiles) {
  items.sort((a, b) => a.la - b.la || a.lo - b.lo);
  const text = JSON.stringify({ v: 1, items });
  bytes += text.length;
  await Bun.write(new URL(`${k}.json`, OUT), text);
}
const index: LighthouseIndex = {
  v: 1,
  osm: osm.at,
  wikidata: wd.at,
  attribution: LIGHTHOUSES_ATTRIBUTION,
  license: LIGHTHOUSES_LICENSE,
  count: recs.length,
  tiles: Object.fromEntries([...tiles].map(([k, v]) => [k, v.length]).sort()),
};
await Bun.write(new URL("index.json", OUT), JSON.stringify(index));
// the names' index for the search (`__bh.lighthouses.find`, TARS): [id, name, lat, lon] of the named ones
const named = recs.filter((r) => r.n).map((r) => [r.i, r.n, round(r.la, 4), round(r.lo, 4)]);
await Bun.write(new URL("names.json", OUT), JSON.stringify(named));
const lit = recs.filter((r) => r.L?.length && !r.d);
const report = {
  osm: {
    at: osm.at,
    lighthouses: osm.elements.length,
    withLight: stats.osmLights,
    sectored: stats.sectored,
    lightNodes: lights.elements.length,
    lightFromNode: nodeLights,
    duplicatesMerged: merged,
  },
  wikidata: { at: wd.at, items: wd.rows.length, match },
  fused: {
    lighthouses: recs.length,
    lit: lit.length,
    disused: recs.filter((r) => r.d).length,
    noLightKnown: recs.filter((r) => !r.L?.length && !r.d).length,
    lightFromWikidata: stats.wdLights,
    withFocal: recs.filter((r) => r.f !== undefined).length,
    withHeight: recs.filter((r) => r.h !== undefined).length,
    withRange: recs.filter((r) => r.L?.some((l) => l.r !== undefined)).length,
    withColours: recs.filter((r) => r.co).length,
    sectored: recs.filter((r) => r.L?.some((l) => l.a)).length,
  },
  unread: { osm: stats.unreadOsm, wikidata: stats.unreadWd, samples: stats.unreadSamples },
  assumedPeriod: stats.assumedPeriod,
  tiles: tiles.size,
  bytes,
};
await Bun.write(new URL("report.json", OUT), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
