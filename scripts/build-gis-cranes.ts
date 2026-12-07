// Build the offline GIS example. To refresh the data, pass --refresh (one worldwide Overpass query).
import { readGltf } from "../src/gis/gltf";
import { zipWrite } from "../src/gis/zip";
import { craneProfile } from "./lib/gis-crane-profiles";
import { defaultCranePaint, showcaseCraneGlb, type CranePaint, type CraneShape } from "./lib/gis-crane-showcase";

const SNAPSHOT = new URL("../assets/gis-samples/osm-tower-cranes.json", import.meta.url);
const OUTPUT = new URL("../assets/gis-samples/osm-tower-cranes.kmz", import.meta.url);
const ENDPOINT = "https://maps.vk.com/osm/tools/overpass/api/interpreter";
const QUERY = '[out:json][timeout:30];nwr["man_made"="crane"]["crane:type"="tower_crane"];out center;';
const CREDIT = "© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright";
const LICENSE = "https://opendatacommons.org/licenses/odbl/1-0/";
const TAGS = [
  "man_made",
  "crane:type",
  "name",
  "official_name",
  "operator",
  "manufacturer",
  "brand",
  "model",
  "height",
  "crane:height",
  "est_height",
  "crane:maxradius",
  "crane:maxload",
  "crane:mobile",
  "historic",
  "wikidata",
  "colour",
  "start_date",
  "material",
  "wikimedia_commons",
  "building",
] as const;

interface Point {
  lat: number;
  lon: number;
}
interface OsmElement extends Partial<Point> {
  type: "node" | "way" | "relation";
  id: number;
  center?: Point;
  tags: Record<string, string>;
}
interface Snapshot {
  at: string;
  elements: OsmElement[];
}
interface Overpass {
  osm3s: { timestamp_osm_base: string };
  elements: OsmElement[];
  remark?: string;
}

const osmKey = ({ type, id }: OsmElement) => `${type}/${id}`;
const xml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function metres(raw: string | undefined): number | undefined {
  const match = raw?.trim().match(/^(\d+(?:\.\d+)?)\s*(m|ft)?$/);
  if (!match) return undefined;
  const value = Number(match[1]) * (match[2] === "ft" ? 0.3048 : 1);
  return value > 0 && Number.isFinite(value) ? value : undefined;
}

const input = Bun.argv[2];
const refreshing = input === "--refresh";
let snapshot: Snapshot;
if (input) {
  const response = refreshing
    ? await fetch(`${ENDPOINT}?${new URLSearchParams({ data: QUERY })}`, { signal: AbortSignal.timeout(45_000) })
    : null;
  if (response && !response.ok) throw new Error(`Overpass returned HTTP ${response.status}`);
  const raw: Overpass = await (response ? response.json() : Bun.file(input).json());
  if (raw.remark) throw new Error(`Incomplete Overpass response: ${raw.remark}`);
  snapshot = {
    at: raw.osm3s.timestamp_osm_base,
    elements: raw.elements.map(({ id, type, lat, lon, center, tags }) => ({
      type,
      id,
      lat,
      lon,
      center,
      tags: Object.fromEntries(TAGS.flatMap((key) => (tags[key] === undefined ? [] : [[key, tags[key]]]))),
    })),
  };
} else {
  snapshot = await Bun.file(SNAPSHOT).json();
}

if (!Number.isFinite(Date.parse(snapshot.at)) || !snapshot.elements.length) throw new Error("Missing snapshot timestamp or cranes");
const seen = new Set<string>();
const models = new Map<string, { bytes: Uint8Array; height: number; reach: number; triangles: number }>();
async function meshFor(shape: CraneShape, paint: CranePaint) {
  const file = `models/${shape}-${paint}.glb`;
  let model = models.get(file);
  if (!model) {
    const bytes = showcaseCraneGlb(shape, paint);
    const mesh = await readGltf(bytes);
    if (!mesh.pos.every(Number.isFinite) || !mesh.nrm.every(Number.isFinite)) throw new Error(`${file}: invalid mesh positions or normals`);
    // ENU after readGltf. Isotropic scale on east/north keeps the working radius as the jib slews.
    model = { bytes, height: mesh.max[2]!, reach: -mesh.min[0]!, triangles: mesh.idx.length / 3 };
    if (model.triangles > 15_000 || mesh.notes.length) throw new Error(`${file}: ${model.triangles} triangles; ${mesh.notes.join(", ")}`);
    models.set(file, model);
  }
  return { file, model };
}
const placemarks: string[] = [];
for (const element of snapshot.elements) {
  const { tags, type } = element;
  const key = osmKey(element);
  const { lat, lon } = type === "node" ? element : (element.center ?? {});
  if (
    !["node", "way", "relation"].includes(type) ||
    !Number.isSafeInteger(element.id) ||
    element.id < 1 ||
    seen.has(key) ||
    tags.man_made !== "crane" ||
    tags["crane:type"] !== "tower_crane" ||
    lat === undefined ||
    lon === undefined ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  ) {
    throw new Error(`Invalid or duplicated OSM tower crane: ${key}`);
  }
  seen.add(key);
  const profile = craneProfile(key, tags);
  const paint = profile.paint ?? defaultCranePaint(profile.shape);
  const { file, model } = await meshFor(profile.shape, paint);
  const heightTag = (["height", "crane:height", "est_height"] as const).find((tag) => metres(tags[tag]) !== undefined);
  const osmHeight = heightTag ? { metres: metres(tags[heightTag])!, source: `OSM ${heightTag}` } : undefined;
  const height = profile.height?.overridesOsm
    ? profile.height
    : (osmHeight ?? profile.height ?? { metres: 37, source: "Estimated (default)" });
  const taggedReach = metres(tags["crane:maxradius"]);
  const radiusEstimate = Math.round(Math.max(3, Math.min(65, (height.metres * 32) / 37)) * 10) / 10;
  const reach =
    taggedReach !== undefined
      ? { metres: taggedReach, source: "OSM crane:maxradius" }
      : (profile.reach ?? { metres: radiusEstimate, source: osmHeight ? "Estimated from height" : "Estimated (default)" });
  const title = tags.name || tags.official_name || `Tower crane · ${key}`;
  const source = `https://www.openstreetmap.org/${key}`;
  const place = profile.placement ?? { lat, lon, heading: 0 };
  const props = {
    ...tags,
    osm_url: source,
    osm_position: type === "node" ? "OSM node" : "Approximate centre of OSM bounding box",
    osm_snapshot_utc: snapshot.at,
    ...(profile.placement ? { model_position_source: profile.placement.source } : {}),
    model_shape: profile.shape,
    model_form: profile.form,
    model_form_source: profile.source,
    ...(profile.reference ? { model_reference: profile.reference } : {}),
    model_paint: paint,
    model_paint_source: profile.paint ? "OSM colour" : "Illustrative palette",
    model_height_m: String(height.metres),
    model_height_source: height.source,
    model_reach_m: String(reach.metres),
    model_reach_source: reach.source,
    building_mask: profile.replacesBuilding ? "foot" : "off",
    animation: profile.startsPaused ? "none" : "lift",
    animation_trigger: "near:450",
  };
  const description = `${CREDIT}\n${source}\n${profile.form}. ${profile.source}. ${profile.placement?.source ?? "Illustrative rest heading"}. Animation is illustrative.`;
  placemarks.push(`<Placemark id="osm-${key.replace("/", "-")}"><name>${xml(title)}</name><description>${xml(description)}</description>
    <ExtendedData>${Object.entries(props)
      .map(([k, v]) => `<Data name="${xml(k)}"><value>${xml(v)}</value></Data>`)
      .join("")}</ExtendedData>
    <Model><altitudeMode>clampToGround</altitudeMode>
      <Location><longitude>${place.lon}</longitude><latitude>${place.lat}</latitude><altitude>0</altitude></Location>
      <Orientation><heading>${place.heading}</heading></Orientation>
      <Scale><x>${reach.metres / model.reach}</x><y>${reach.metres / model.reach}</y><z>${height.metres / model.height}</z></Scale>
      <Link><href>${file}</href></Link>
    </Model>
  </Placemark>`);
}

const doc = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Cranes of the World · OpenStreetMap</name>
<description>${CREDIT}\nWorldwide snapshot: ${snapshot.at}. ${placemarks.length} tower cranes. Shape, dimensions and paint use documented attributes and site references where available. Positions of ways and relations use their bounding-box centres.</description>
${placemarks.join("\n")}
</Document></kml>
`;
const kmz = await zipWrite([
  { name: "doc.kml", data: new TextEncoder().encode(doc), deflate: true },
  ...Array.from(models, ([name, model]) => ({ name, data: model.bytes, deflate: true })),
]);
if (input)
  await Bun.write(
    SNAPSHOT,
    `{\n  "at": ${JSON.stringify(snapshot.at)},\n  "attribution": ${JSON.stringify(CREDIT)},\n  "license": ${JSON.stringify(LICENSE)},\n  "elements": [\n${snapshot.elements.map((e) => `    ${JSON.stringify(e)}`).join(",\n")}\n  ]\n}\n`,
  );
await Bun.write(OUTPUT, kmz);
console.log(`${placemarks.length} OSM tower cranes at ${snapshot.at}, ${models.size} animated GLBs, KMZ ${kmz.length} bytes`);
for (const [file, model] of models) console.log(`  ${file}: ${model.triangles} triangles`);
