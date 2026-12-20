// The world's monuments, a GIS example (scripts/build-gis-monuments.ts, docs/MONUMENTS.md): its KMZ read by the game's own
// readers — the KML's Models, their GLBs —, each monument at its documented height, on its frozen OSM footprint
// (assets/gis-samples/world-monuments.json), within its triangle budget, textured (one KTX2 picture), and each made from an open
// model credited.
import { expect, test } from "bun:test";
import { readGltf } from "../src/gis/gltf";
import { parseKml } from "../src/gis/kml";
import type { GisMesh } from "../src/gis/mesh";
import { GisModels } from "../src/gis/models3d";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { unzip } from "../src/gis/zip";
import { maskedAt, masksOf } from "../src/system/building-masks";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

const KMZ = new URL("../assets/gis-samples/world-monuments.kmz", import.meta.url);
const SNAPSHOT = new URL("../assets/gis-samples/world-monuments.json", import.meta.url);
const D = Math.PI / 180;

interface Footprint {
  key: string;
  rings: [number, number][][];
}

// (the KMZ read once for every test: ~35 MB of models and pictures)
let reading: ReturnType<typeof readOnce> | undefined;
const read = () => (reading ??= readOnce());

async function readOnce() {
  const entries = await unzip(new Uint8Array(await Bun.file(KMZ).arrayBuffer()));
  const meshes = new Map<string, GisMesh>();
  for (const [path, bytes] of entries) if (path.endsWith(".glb")) meshes.set(path, await readGltf(bytes));
  const doc = new TextDecoder().decode(entries.get("doc.kml")!);
  return { entries, meshes, doc, kml: parseKml(doc, "m") };
}

/** metres between two places (a local flat approximation: within a few km) */
function metres(a: [number, number], b: [number, number]): number {
  const lat = ((a[1] + b[1]) / 2) * D;
  return Math.hypot((a[0] - b[0]) * 111_320 * Math.cos(lat), (a[1] - b[1]) * 110_574);
}

test("every monument is a placemark whose textured model the game reads, at its documented height and within its budget", async () => {
  const { meshes, kml, entries } = await read();
  const features = kml.features.filter((f) => f.model);
  expect(features.length).toBeGreaterThanOrEqual(20);
  expect(new Set(features.map((f) => f.model!.href)).size).toBe(features.length);
  expect(new Set([...entries.keys()].filter((k) => k !== "doc.kml"))).toEqual(new Set(meshes.keys()));
  for (const f of features) {
    const mesh = meshes.get(f.model!.href)!;
    expect(mesh, f.name).toBeDefined();
    expect(mesh.notes, f.name).toEqual([]);
    expect(mesh.nrm.every(Number.isFinite), f.name).toBe(true);
    expect(mesh.idx.length / 3, f.name).toBeLessThanOrEqual(60_000);
    // (its picture: one KTX2 — the game's compressed array, one layer a monument —, every vertex addressing it)
    expect(
      mesh.images.map((i) => i.mime),
      f.name,
    ).toEqual(["image/ktx2"]);
    expect(
      mesh.materials.some((m) => m.image === 0),
      f.name,
    ).toBe(true);
    expect(mesh.uv.length, f.name).toBe((mesh.pos.length / 3) * 2);
    expect(
      mesh.uv.every((u) => u >= 0 && u <= 1),
      f.name,
    ).toBe(true);
    // its foot at its anchor: on the ground, or sunk a little (a plaza's foundation, for a sloping ground)
    expect(mesh.min[2], f.name).toBeLessThanOrEqual(0.001);
    expect(mesh.min[2], f.name).toBeGreaterThanOrEqual(-2);
    expect(f.alt).toBe("clampToGround");
    expect(f.model!.pose.scale).toEqual([1, 1, 1]);
    const documented = Number(f.props.height_m);
    expect(mesh.max[2], f.name).toBeCloseTo(Number(f.props.model_height_m), 0);
    expect(Math.abs(mesh.max[2] - documented), f.name).toBeLessThanOrEqual(Math.max(2, documented * 0.04));
    expect(f.props.wikidata, f.name).toMatch(/^Q\d+$/);
    expect(f.props.name_fr, f.name).toBeTruthy();
  }
});

test("each monument with a footprint stands on its frozen OSM outline", async () => {
  const { kml } = await read();
  const snapshot: { at: string; footprints: Footprint[] } = await Bun.file(SNAPSHOT).json();
  const byKey = new Map(snapshot.footprints.map((f) => [f.key, f]));
  let placed = 0;
  for (const f of kml.features.filter((x) => x.model)) {
    if (!f.props.osm_url) continue;
    const key = f.props.osm_url.replace("https://www.openstreetmap.org/", "");
    const fp = byKey.get(key);
    expect(fp, `${f.name}: ${key} in the snapshot`).toBeDefined();
    expect(f.props.osm_snapshot_utc).toBe(snapshot.at);
    if (f.geom?.type !== "Point") throw new Error(`${f.name} has no anchor`);
    const at: [number, number] = [f.geom.c[0]!, f.geom.c[1]!];
    // the outline's points' middle: the anchor is the footprint's centre less the model's own offset, a few tens of metres
    const ring = fp!.rings[0]!;
    const mid: [number, number] = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
    expect(metres(at, mid), f.name).toBeLessThan(80);
    placed++;
  }
  expect(placed).toBeGreaterThanOrEqual(15);
});

test("every model is made from an open model whose author and licence (CC BY 4.0) it credits", async () => {
  const { kml, doc } = await read();
  const credited = kml.features.filter((f) => f.props.model_url);
  expect(credited.length).toBe(kml.features.filter((f) => f.model).length);
  for (const f of credited) {
    expect(f.props.model_license, f.name).toBe("CC Attribution");
    expect(f.props.model_url, f.name).toMatch(/^https:\/\/sketchfab\.com\/3d-models\//);
    expect(f.props.model_source, f.name).toContain(f.props.model_author!);
    expect(f.props.model_source, f.name).toContain("modified");
    expect(f.description, f.name).toContain(f.props.model_author!);
    expect(doc).toContain(f.props.model_author!);
  }
});

test("a monument masks the buildings under it, Angkor Wat (its enclosure the game's ground) none", async () => {
  const g = new GisService(memoryStore(), {
    why: () => null,
    goto: () => null,
    view: () => ({ fovV: 60, aspect: 16 / 9 }),
    ground: () => 0,
  });
  await g.addFile("world-monuments.kmz", new Uint8Array(await Bun.file(KMZ).arrayBuffer()));
  for (const [query, mask] of [
    ["https://www.openstreetmap.org/way/226413508", undefined],
    ["Angkor Wat", "off"],
  ] as const) {
    const f = g.search(query)[0]!;
    expect(f.props.building_mask).toBe(mask);
    if (f.geom?.type !== "Point") throw new Error("no anchor");
    const [lon, lat] = f.geom.c;
    const made = new Set<string>();
    const models = new GisModels(
      g,
      { hasDynamic: (key) => made.has(key), setDynamicMesh: (key) => void made.add(key) },
      { ground: () => 0, geoid: () => 0 },
    );
    const p0 = geodeticToCart(WGS84_A, WGS84_F, lat! * D, lon! * D, 200);
    const view = { p0, toCam: (v: typeof p0) => v };
    models.instances(view, { max: 1 });
    for (let k = 0; k < 200 && !made.size; k++) await Bun.sleep(5);
    expect(models.instances(view, { max: 1 })).toHaveLength(1);
    const masks = masksOf(models.masks);
    expect(maskedAt(lat!, lon!, masks), query).toBe(mask !== "off");
  }
});
