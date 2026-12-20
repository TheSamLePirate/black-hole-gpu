// The world's monuments, a GIS example (docs/MONUMENTS.md): each made from a textured open-licence model (scripts/lib/monuments/
// catalogue.ts; Blender's bake and basisu's KTX2, textured.ts), written as a GLB the game's reader takes, set on its OpenStreetMap
// footprint (its centre, its long axis — the frozen snapshot assets/gis-samples/world-monuments.json) and packed with its KML into
// one KMZ — the Eiffel Tower's way (scripts/build-gis-samples.ts), the cranes' packing (build-gis-cranes.ts).
//
//   bun scripts/build-gis-monuments.ts                 the KMZ from the snapshot
//   bun scripts/build-gis-monuments.ts --refresh       the footprints fetched again (Overpass), then the KMZ
//   bun scripts/build-gis-monuments.ts --preview <dir> also a JPEG sheet a monument (Blender, look.py)
//   bun scripts/build-gis-monuments.ts --only a,b      only these (the KMZ not written)

import { zipWrite } from "../src/gis/zip";
import { checkGlb } from "./lib/monuments/check";
import { MONUMENTS } from "./lib/monuments/catalogue";
import { bearingGap, centroid, metresPerDegree, minRect, turn, type XY } from "./lib/monuments/place";
import { lookAt, SOURCES, texturedGlb } from "./lib/monuments/textured";

const SNAPSHOT = new URL("../assets/gis-samples/world-monuments.json", import.meta.url);
const OUTPUT = new URL("../assets/gis-samples/world-monuments.kmz", import.meta.url);
const OVERPASS = [
  "https://maps.vk.com/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const OSM_CREDIT = "© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright";
const TAGS = ["name", "name:en", "wikidata", "building", "height", "man_made", "historic"];

interface Footprint {
  key: string;
  tags: Record<string, string>;
  /** its outer rings [lon, lat] */
  rings: [number, number][][];
}
interface Snapshot {
  at: string;
  attribution: string;
  footprints: Footprint[];
}

const args = Bun.argv.slice(2);
const flag = (k: string) => args.includes(k);
const value = (k: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = value("--only")?.split(",");
const previewDir = value("--preview");

async function overpass(q: string): Promise<{ osm3s: { timestamp_osm_base: string }; elements: any[] }> {
  let last = "";
  for (const ep of OVERPASS)
    try {
      const r = await fetch(ep, { method: "POST", body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(120_000) });
      if (r.ok) return await r.json();
      last = `${ep}: HTTP ${r.status}`;
    } catch (e) {
      last = `${ep}: ${e}`;
    }
  throw new Error(`Overpass failed (${last})`);
}

/** a relation's outer rings: its outer ways chained end to end */
function outerRings(members: { role: string; geometry?: { lat: number; lon: number }[] }[]): [number, number][][] {
  const pieces = members
    .filter((m) => m.role === "outer" && m.geometry?.length)
    .map((m) => m.geometry!.map((p) => [p.lon, p.lat] as [number, number]));
  const rings: [number, number][][] = [];
  const same = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1];
  while (pieces.length) {
    let ring = pieces.shift()!;
    for (let guard = 0; !same(ring[0]!, ring.at(-1)!) && guard < 1000; guard++) {
      const i = pieces.findIndex((p) => same(p[0]!, ring.at(-1)!) || same(p.at(-1)!, ring.at(-1)!));
      if (i < 0) break;
      const p = pieces.splice(i, 1)[0]!;
      ring = ring.concat((same(p[0]!, ring.at(-1)!) ? p : p.slice().reverse()).slice(1));
    }
    rings.push(ring);
  }
  return rings;
}

let snapshot: Snapshot;
if (flag("--refresh")) {
  const keys = MONUMENTS.flatMap((m) => (m.osm ? [m.osm] : []));
  const ways = keys.filter((k) => k.startsWith("way/")).map((k) => k.slice(4));
  const rels = keys.filter((k) => k.startsWith("relation/")).map((k) => k.slice(9));
  const q = `[out:json][timeout:90];(${ways.length ? `way(id:${ways.join(",")});` : ""}${rels.length ? `relation(id:${rels.join(",")});` : ""});out geom;`;
  const raw = await overpass(q);
  const footprints: Footprint[] = raw.elements.map((e) => ({
    key: `${e.type}/${e.id}`,
    tags: Object.fromEntries(TAGS.flatMap((k) => (e.tags?.[k] === undefined ? [] : [[k, e.tags[k]]]))),
    rings: e.type === "way" ? [e.geometry.map((p: { lat: number; lon: number }) => [p.lon, p.lat])] : outerRings(e.members),
  }));
  for (const k of keys) if (!footprints.some((f) => f.key === k)) throw new Error(`footprint ${k} not in OSM`);
  footprints.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
  snapshot = { at: raw.osm3s.timestamp_osm_base, attribution: OSM_CREDIT, footprints };
  await Bun.write(
    SNAPSHOT,
    `{\n  "at": ${JSON.stringify(snapshot.at)},\n  "attribution": ${JSON.stringify(OSM_CREDIT)},\n  "license": "https://opendatacommons.org/licenses/odbl/1-0/",\n  "footprints": [\n${footprints
      .map(
        (f) =>
          `    ${JSON.stringify({ ...f, rings: f.rings.map((r) => r.map(([x, y]) => [Math.round(x * 1e7) / 1e7, Math.round(y * 1e7) / 1e7])) })}`,
      )
      .join(",\n")}\n  ]\n}\n`,
  );
} else if (await Bun.file(SNAPSHOT).exists()) snapshot = await Bun.file(SNAPSHOT).json();
else if (only) snapshot = { at: "", attribution: OSM_CREDIT, footprints: [] };
else throw new Error("no footprint snapshot: --refresh");

const xml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const r6 = (v: number) => Math.round(v * 1e7) / 1e7;

const files: { name: string; data: Uint8Array; deflate: boolean }[] = [];
const placemarks: string[] = [];
const report: string[] = [];
const credits: string[] = [];
let failed = 0;
interface Credit {
  name: string;
  author: string;
  authorUrl: string;
  url: string;
  license: string;
  licenseUrl: string;
}
for (const spec of MONUMENTS) {
  if (only && !only.includes(spec.id)) continue;
  const credit: Credit = await Bun.file(`${SOURCES}${spec.textured.file}.json`).json();
  if (!/^CC Attribution$/.test(credit.license)) throw new Error(`${spec.id}: ${credit.license} is not CC BY`);
  credits.push(`${spec.name}: "${credit.name}" by ${credit.author}, ${credit.license}`);
  const { glb, picture } = await texturedGlb(spec.textured, spec.id);
  const r = await checkGlb(glb);
  const budget = spec.budget ?? 60_000;
  const problems: string[] = [];
  if (r.notes.length) problems.push(`reader notes: ${r.notes.join("; ")}`);
  if (r.triangles > budget) problems.push(`${r.triangles} triangles > ${budget}`);
  // (a capture simplified keeps a few folds its smoothed normals disagree with)
  if (r.outward < 0.97) problems.push(`${((1 - r.outward) * 100).toFixed(2)} % of triangles against their normals`);
  if (picture > 2_000_000) problems.push(`its picture ${(picture / 1e6).toFixed(1)} MB`);
  if (Math.abs(r.top - spec.height) > Math.max(2, spec.height * 0.04))
    problems.push(`height ${r.top.toFixed(1)} m, documented ${spec.height} m`);
  if (r.size[2] - r.top > 2) problems.push(`its foot ${(r.size[2] - r.top).toFixed(1)} m under its anchor`);
  // the model's footprint: its points below fitZ, in its own frame (east, north)
  const pts: XY[] = [];
  {
    const { readGltf } = await import("../src/gis/gltf");
    const m = await readGltf(glb);
    const [z0, z1] = spec.fitZ ?? [-Infinity, Infinity];
    for (let i = 0; i < m.pos.length; i += 3) if (m.pos[i + 2]! >= z0 && m.pos[i + 2]! <= z1) pts.push([m.pos[i]!, m.pos[i + 1]!]);
  }
  const mr = minRect(pts);
  // its place and heading
  let lat = spec.at.lat,
    lon = spec.at.lon,
    heading = spec.heading ?? 0;
  let fit = "no footprint: its documented place";
  if (spec.osm) {
    const fp = snapshot.footprints.find((f) => f.key === spec.osm);
    if (!fp && !only) throw new Error(`${spec.id}: footprint ${spec.osm} not in the snapshot (--refresh)`);
    if (fp) {
      const ring = fp.rings.reduce((a, b) => (b.length > a.length ? b : a));
      const lat0 = ring[0]![1],
        lon0 = ring[0]![0];
      const k = metresPerDegree(lat0);
      const xy = ring.map(([x, y]) => [(x - lon0) * k.lon, (y - lat0) * k.lat] as XY);
      const or = minRect(xy);
      const c = centroid(xy.slice(0, -1).length >= 3 && xy[0]![0] === xy.at(-1)![0] ? xy.slice(0, -1) : xy);
      if (spec.heading === undefined) {
        const h0 = or.bearing - mr.bearing;
        const cands = [h0, h0 + 180, h0 + 90, h0 + 270].map((h) => ((h % 360) + 360) % 360);
        // (a long axis read: its two half-turns; a square footprint: the four quarter-turns)
        const square = or.long < or.short * 1.08 || mr.long < mr.short * 1.08;
        const pool = square ? cands : cands.slice(0, 2);
        heading = pool.reduce((a, b) => (bearingGap(b, spec.front ?? 0) < bearingGap(a, spec.front ?? 0) ? b : a));
      }
      // the model's rectangle's centre turned, put on the footprint's centroid
      const off = turn(mr.c, heading);
      const at: XY = [c[0] - off[0], c[1] - off[1]];
      lon = lon0 + at[0] / k.lon;
      lat = lat0 + at[1] / k.lat;
      const dx = (lon - spec.at.lon) * k.lon,
        dy = (lat - spec.at.lat) * k.lat;
      if (Math.hypot(dx, dy) > 150) problems.push(`set ${Math.hypot(dx, dy).toFixed(0)} m from its documented place`);
      fit = `footprint ${or.long.toFixed(1)} × ${or.short.toFixed(1)} m at ${or.bearing.toFixed(1)}°, model ${mr.long.toFixed(1)} × ${mr.short.toFixed(1)} m at ${mr.bearing.toFixed(1)}° → heading ${heading.toFixed(1)}°`;
    } else
      fit = `footprint ${spec.osm} not fetched yet; model ${mr.long.toFixed(1)} × ${mr.short.toFixed(1)} m at ${mr.bearing.toFixed(1)}°`;
  }
  heading = Math.round(heading * 10) / 10;
  const file = `models/${spec.id}.glb`;
  files.push({ name: file, data: glb, deflate: true });
  const props: Record<string, string> = {
    name_fr: spec.nameFr,
    place: spec.place,
    wikidata: spec.wikidata,
    wikidata_url: `https://www.wikidata.org/wiki/${spec.wikidata}`,
    ...(spec.osm ? { osm_url: `https://www.openstreetmap.org/${spec.osm}`, osm_snapshot_utc: snapshot.at } : {}),
    height_m: String(Math.round(spec.height * 100) / 100),
    model_height_m: r.top.toFixed(1),
    model_triangles: String(r.triangles),
    model_source: `"${credit.name}" by ${credit.author} (${credit.url}), ${credit.license} (${credit.licenseUrl}) — modified: cut to the monument, simplified, its pictures baked into one (KTX2), scaled and placed (scripts/build-gis-monuments.ts)`,
    model_author: credit.author,
    model_author_url: credit.authorUrl,
    model_url: credit.url,
    model_license: credit.license,
    model_dimensions: spec.sources,
    model_limits: spec.limits,
    model_placement: fit,
    ...(spec.mask ? { building_mask: spec.mask } : {}),
  };
  const made = `Made from "${credit.name}" by ${credit.author} (${credit.url}, ${credit.license}), modified for the game (cut to the monument, simplified, its pictures baked into one, scaled to its documented size and placed): ${spec.sources}`;
  const description = `${spec.name} — ${spec.place}. ${made} Limits: ${spec.limits}${spec.osm ? `\nSet on its OpenStreetMap footprint ${spec.osm} (${OSM_CREDIT}).` : ""}`;
  placemarks.push(`<Placemark id="monument-${spec.id}"><name>${xml(spec.name)}</name><description>${xml(description)}</description>
    <ExtendedData>${Object.entries(props)
      .map(([k, v]) => `<Data name="${xml(k)}"><value>${xml(v)}</value></Data>`)
      .join("")}</ExtendedData>
    <Model><altitudeMode>clampToGround</altitudeMode>
      <Location><longitude>${r6(lon)}</longitude><latitude>${r6(lat)}</latitude><altitude>0</altitude></Location>
      <Orientation><heading>${heading}</heading><tilt>0</tilt><roll>0</roll></Orientation>
      <Scale><x>1</x><y>1</y><z>1</z></Scale>
      <Link><href>${file}</href></Link>
    </Model>
  </Placemark>`);
  report.push(
    `${problems.length ? "✗" : "✓"} ${spec.id.padEnd(16)} ${String(r.triangles).padStart(6)} tri ${(glb.length / 1e3).toFixed(0).padStart(5)} kB${picture ? ` (picture ${(picture / 1e3).toFixed(0)} kB)` : ""}  h ${r.top.toFixed(1)} / ${Math.round(spec.height * 100) / 100} m  closed ${(r.closed * 100).toFixed(0)} %  ${fit}${problems.length ? `\n    ${problems.join("\n    ")}` : ""}`,
  );
  if (problems.length) failed++;
  if (previewDir) {
    const views = await lookAt(spec.textured, `${previewDir}/${spec.id}-v`);
    await Bun.$`magick montage ${views} -tile 5x -geometry 300x300+2+2 -title ${spec.id} ${previewDir}/${spec.id}.jpg`.quiet();
    await Bun.$`rm -f ${views}`;
  }
}
console.log(report.join("\n"));
if (failed) {
  console.error(`${failed} monument(s) failed their checks`);
  process.exit(1);
}
if (!only) {
  const doc = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Monuments of the World</name>
<description>${xml(`${placemarks.length} monuments of the world for the game, each set on its OpenStreetMap footprint (snapshot ${snapshot.at}): made from textured open-licence models (CC BY 4.0) credited in each one's description — ${credits.join("; ")}. ${OSM_CREDIT}`)}</description>
${placemarks.join("\n")}
</Document></kml>
`;
  const kmz = await zipWrite([{ name: "doc.kml", data: new TextEncoder().encode(doc), deflate: true }, ...files]);
  await Bun.write(OUTPUT, kmz);
  console.log(`world-monuments.kmz: ${placemarks.length} monuments, ${(kmz.length / 1e6).toFixed(2)} MB`);
}
