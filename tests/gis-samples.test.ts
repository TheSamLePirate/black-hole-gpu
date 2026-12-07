// The GIS viewer's examples (scripts/build-gis-samples.ts, assets/gis-samples/): each read by the game's own readers — the KMZ
// unpacked, its KML's Model, its GLB —, and set where its source says: the Eiffel Tower on the BD TOPO's footprint of its base
// (its four tips at N, E, S, W 86 m from the centre — tile 15/16592/11272), 303.6 m high, its foot at its Location.
import { expect, test } from "bun:test";
import { animFromProps } from "../src/gis/anim-play";
import { type GisChannel, sampleChannel } from "../src/gis/animation";
import { readGltf } from "../src/gis/gltf";
import { parseKml } from "../src/gis/kml";
import { type GisMesh, posePoint } from "../src/gis/mesh";
import { closedTriangles } from "../src/gis/model-mesh";
import { GisModels } from "../src/gis/models3d";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { unzip } from "../src/gis/zip";
import { maskedAt, masksOf } from "../src/system/building-masks";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

const KMZ = new URL("../assets/gis-samples/tour-eiffel.kmz", import.meta.url).pathname;

test("shipped examples appear once without moving the view, and hiding and removing survive reload", async () => {
  const store = memoryStore();
  const first = new GisService(store);
  const tower = { id: "tour-eiffel", file: "tour-eiffel.kml", body: "earth" } as const;
  const cranes = { id: "osm-tower-cranes", file: "osm-tower-cranes.kml", body: "earth" } as const;
  let reads = 0;
  const read = async () => {
    reads++;
    return new TextEncoder().encode("<kml><Placemark><Point><coordinates>2,48</coordinates></Point></Placemark></kml>").buffer;
  };
  first.setBody("moon");
  const [towerId, same, craneId] = await Promise.all([
    first.addExample(tower, read, true),
    first.addExample(tower, read),
    first.addExample(cranes, read, true),
  ]);
  expect(same).toBe(towerId);
  expect(reads).toBe(2);
  expect(first.body).toBe("moon");
  const towerLayer = first.sources.get(towerId!)!.layers[0]!;
  expect(first.shown(towerLayer, "earth")).toBe(true);
  first.setVisible(towerLayer, false);
  expect(first.remove(craneId!)).toBe(true);
  await first.flush();

  const second = new GisService(store);
  const restore = second.load();
  expect(await second.addExample(tower, read, true)).toBeNull();
  expect(await second.addExample(cranes, read, true)).toBeNull();
  await restore;
  expect(second.shown(towerLayer)).toBe(false);
  expect(second.sources.has(craneId!)).toBe(false);
  expect(reads).toBe(2);
  expect(await second.addExample(cranes, read)).toBe(craneId);
  expect(reads).toBe(3);
});

test("the OSM crane example covers its worldwide snapshot, assigns evidenced variants and keeps hoists attached", async () => {
  type Point = { lon: number; lat: number };
  type Entry = { id: number } & ((Point & { type: "node" }) | { type: "way" | "relation"; center: Point });
  const { elements }: { elements: Entry[] } = await Bun.file(
    new URL("../assets/gis-samples/osm-tower-cranes.json", import.meta.url),
  ).json();
  const file = Bun.file(new URL("../assets/gis-samples/osm-tower-cranes.kmz", import.meta.url));
  const entries = await unzip(new Uint8Array(await file.arrayBuffer()));
  const meshes = new Map<string, GisMesh>();
  for (const [path, bytes] of entries) if (path.endsWith(".glb")) meshes.set(path, await readGltf(bytes));
  const read = parseKml(new TextDecoder().decode(entries.get("doc.kml")!), "osm");
  const corrected = new Map([
    ["relation/7279150", { lon: -4.2845663, lat: 55.8582995, heading: 201 }],
    ["way/949893537", { lon: -122.63021, lat: 47.5580808, heading: 0 }],
  ]);
  expect(read.features).toHaveLength(elements.length);
  expect(new Set(read.features.map((f) => f.srcId)).size).toBe(elements.length);
  expect(new Set(read.features.map((f) => f.model?.href))).toEqual(new Set(meshes.keys()));
  for (const [i, f] of read.features.entries()) {
    const e = elements[i]!;
    const adjusted = corrected.get(`${e.type}/${e.id}`);
    const place = adjusted ?? (e.type === "node" ? e : e.center);
    expect(f.geom).toEqual({ type: "Point", c: [place.lon, place.lat, 0] });
    expect(f.props.osm_url).toBe(`https://www.openstreetmap.org/${e.type}/${e.id}`);
    expect(f.props.man_made).toBe("crane");
    expect(f.props["crane:type"]).toBe("tower_crane");
    expect(f.props.building_mask).toBe(e.id === 7279150 ? "foot" : "off");
    expect(f.model?.pose.heading).toBe(adjusted?.heading ?? 0);
    expect(f.alt).toBe("clampToGround");
    const shape = meshes.get(f.model!.href)!;
    const scale = f.model!.pose.scale;
    expect(scale[0]).toBe(scale[1]);
    expect(shape.max[2] * scale[2]).toBeCloseTo(Number(f.props.model_height_m));
    expect(-shape.min[0] * scale[0]).toBeCloseTo(Number(f.props.model_reach_m));
  }
  const feature = (id: string) => read.features.find((f) => f.srcId === `osm-${id}`)!;
  const hirtshals = feature("node-4762276268");
  const model = meshes.get(hirtshals.model!.href)!;
  expect(model.notes).toEqual([]);
  expect(hirtshals.description).toContain("© OpenStreetMap contributors");
  expect(hirtshals.props.model_height_source).toBe("OSM height");
  expect(hirtshals.props.model_reach_source).toBe("OSM crane:maxradius");
  expect(hirtshals.props.model_height_m).toBe("41");
  expect(hirtshals.props.model_reach_m).toBe("60");
  expect(model.anim?.clips[0]?.duration).toBe(48);
  expect(animFromProps(hirtshals.props, model.anim!.clips)).toEqual({ clip: 0, trigger: "near", near: 450 });
  const missing = feature("node-11257429632");
  expect(missing.props.height).toBe("bilinmiyor");
  expect(missing.props.model_height_source).toBe("Estimated (default)");
  expect(missing.props.model_height_m).toBe("37");
  expect(missing.props.model_reach_m).toBe("32");
  for (const [id, file] of [
    ["node-13030658465", "modern-red-white"],
    ["node-13812254065", "modern-grey"],
    ["node-4762276268", "modern-yellow"],
    ["node-4382291322", "modern-yellow"], // manufacturer alone does not identify a model
    ["node-4382291323", "vintage-yellow"],
    ["way-398462223", "rail-yellow"],
    ["node-12862557788", "hensen-yellow"],
    ["way-1018515500", "wolff-red"],
    ["way-949893537", "bremerton-green"],
    ["relation-7279150", "finnieston-brown"],
  ])
    expect(feature(id!).model?.href).toBe(`models/${file}.glb`);
  expect(feature("way-949893537").props).toMatchObject({ height: "38.1", model_height_m: "76.2", model_height_source: "NAVSEA (250 ft)" });
  expect(feature("relation-7279150").props).toMatchObject({ model_height_m: "53", model_reach_m: "46", animation: "none" });
  expect(feature("node-12862557788").props).toMatchObject({ model_reach_m: "37.5", "crane:mobile": "rail" });
  expect(feature("way-1018515500").props.model_reach_source).toBe("Estimated (illustrative configuration)");

  for (const mesh of meshes.values()) {
    expect(mesh.notes).toEqual([]);
    expect(mesh.nrm.every(Number.isFinite)).toBe(true);
    expect(mesh.idx.length / 3).toBeLessThan(15_000);
    expect(mesh.min[2]).toBeCloseTo(0);
    const anim = mesh.anim!;
    const clip = anim.clips[0]!;
    const scale = clip.channels.find((c) => c.path === 2)!;
    const block = clip.channels.find((c) => c.path === 0 && (anim.nodes[c.node]?.t[1] ?? 0) < 0)!;
    const cableTop = anim.nodes[scale.node]!.t[1]!;
    const gap = (channel: GisChannel, t: number) => cableTop - sampleChannel(scale, t)[1]! - sampleChannel(channel, t)[1]!;
    for (let t = 0; t <= clip.duration; t += 0.5) expect(Math.abs(gap(block, t))).toBeLessThan(1e-5);
    const disconnected = { ...block, values: block.values.map((v, i) => (i % 3 === 1 ? v - 1 : v)) };
    expect(gap(disconnected, 24)).toBeCloseTo(1);
    for (const c of clip.channels) expect(sampleChannel(c, 0)).toEqual(sampleChannel(c, clip.duration));
  }
  // The cantilever's lattice trestle is much wider than the modern fixed mast and has a long machinery-side counter-jib.
  const heritage = meshes.get("models/finnieston-brown.glb")!;
  expect(heritage.max[1]).toBeGreaterThan(model.max[1] * 2.5);
  expect(heritage.max[0] / -heritage.min[0]).toBeGreaterThan(model.max[0] / -model.min[0] + 0.2);
});

test("the Finnieston replacement masks its foot, and preserves buildings below its overhanging jib", async () => {
  const file = Bun.file(new URL("../assets/gis-samples/osm-tower-cranes.kmz", import.meta.url));
  const g = new GisService(memoryStore(), {
    why: () => null,
    goto: () => null,
    view: () => ({ fovV: 60, aspect: 16 / 9 }),
    ground: () => 0,
  });
  await g.addFile("osm-tower-cranes.kmz", new Uint8Array(await file.arrayBuffer()));
  const crane = g.search("https://www.openstreetmap.org/relation/7279150")[0]!;
  if (crane.geom?.type !== "Point") throw new Error("Missing crane anchor");
  const [lon, lat] = crane.geom.c;
  const made = new Set<string>();
  const models = new GisModels(
    g,
    { hasDynamic: (key) => made.has(key), setDynamicMesh: (key) => void made.add(key) },
    { ground: () => 0, geoid: () => 0 },
  );
  const D = Math.PI / 180;
  const p0 = geodeticToCart(WGS84_A, WGS84_F, lat! * D, lon! * D, 20);
  const view = { p0, toCam: (v: typeof p0) => v };
  models.instances(view, { max: 1 });
  for (let k = 0; k < 40 && !made.size; k++) await Bun.sleep(5);
  expect(models.instances(view, { max: 1 })).toHaveLength(1);
  const masks = masksOf(models.masks);
  expect(masks).toHaveLength(1);
  expect(maskedAt(lat!, lon!, masks)).toBe(true);
  // 25 m along the documented 111° bearing, beneath the jib but away from the crane's feet.
  const jibLat = lat! + (25 * Math.cos(111 * D)) / 111_319;
  const jibLon = lon! + (25 * Math.sin(111 * D)) / (111_319 * Math.cos(lat! * D));
  expect(maskedAt(jibLat, jibLon, masks)).toBe(false);
  delete crane.props.building_mask;
  models.instances(view, { max: 1 });
  expect(maskedAt(jibLat, jibLon, masksOf(models.masks))).toBe(true);
});

test("the Eiffel Tower example: its KML places its model at the tower, on the ground", async () => {
  const files = await unzip(new Uint8Array(await Bun.file(KMZ).arrayBuffer()));
  expect([...files.keys()].sort()).toEqual(["doc.kml", "tour-eiffel.glb"]);
  const read = parseKml(new TextDecoder().decode(files.get("doc.kml")!), "s");
  const f = read.features.find((x) => x.model)!;
  expect(f.name).toBe("Tour Eiffel");
  expect(f.alt).toBe("clampToGround");
  expect(f.description).toContain("CC-BY-4.0");
  expect(f.geom?.type).toBe("Point");
  const [lon, lat] = f.geom!.type === "Point" ? f.geom!.c : [0, 0];
  expect(Math.abs(lat! - 48.858256) * 111_132).toBeLessThan(1);
  expect(Math.abs(lon! - 2.2945) * 73_250).toBeLessThan(1);
  expect(f.model!.pose.heading).toBeCloseTo(43.9, 5);
});

test("the Eiffel Tower example: its base on the BD TOPO's footprint, its height, its pieces mostly closed", async () => {
  const files = await unzip(new Uint8Array(await Bun.file(KMZ).arrayBuffer()));
  const read = parseKml(new TextDecoder().decode(files.get("doc.kml")!), "s");
  const pose = read.features.find((x) => x.model)!.model!.pose;
  const m = await readGltf(files.get("tour-eiffel.glb")!);
  expect(m.notes).toEqual([]);
  // (posed: east, north, up [m] about its Location)
  let top = -Infinity,
    low = Infinity;
  const far = { n: [0, -Infinity], e: [-Infinity, 0], s: [0, Infinity], w: [Infinity, 0] } as Record<string, number[]>;
  for (let i = 0; i < m.pos.length; i += 3) {
    const [e, n, u] = posePoint([m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!], pose);
    top = Math.max(top, u);
    low = Math.min(low, u);
    if (u > 3) continue;
    // (the base's tips: the farthest along each cardinal direction)
    if (n > far.n![1]!) far.n = [e, n];
    if (e > far.e![0]!) far.e = [e, n];
    if (n < far.s![1]!) far.s = [e, n];
    if (e < far.w![0]!) far.w = [e, n];
  }
  expect(Math.abs(low)).toBeLessThan(0.01);
  expect(top).toBeGreaterThan(295);
  expect(top).toBeLessThan(305);
  // the BD TOPO's tips (BATIMENT0000000000162699), from the Location (0.45 m south of the point they were read about)
  const bd = { n: [-1.7, 86.35], e: [85.3, 1.45], s: [1.6, -85.85], w: [-85.2, -1.95] } as Record<string, number[]>;
  for (const k of ["n", "e", "s", "w"]) {
    const d = Math.hypot(far[k]![0]! - bd[k]![0]!, far[k]![1]! - bd[k]![1]!);
    // (the model's plinths against the survey's outline: within 1.5 m — measured 0.2…1.6 at scale 12.2, the scale then fitted;
    // the heading's sign turned, −43.9°, would put them 3.3 m out)
    expect(d).toBeLessThan(1.5);
  }
  // most of its two-sided lattice is closed pieces: drawn once (model-mesh.ts closedTriangles)
  let closed = 0,
    all = 0;
  for (const g of m.groups) {
    const c = closedTriangles(m.pos, m.idx, g.start, g.count);
    closed += c.reduce((s, v) => s + v, 0);
    all += c.length;
  }
  expect(closed / all).toBeGreaterThan(0.95);
});

test("closed pieces: a cube is closed, a sheet and a cube with a face missing are not, a corner touch does not join", () => {
  // a unit cube, outward (glTF's anticlockwise), 8 vertices
  const P = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
  const faces = [
    [0, 3, 2, 0, 2, 1], // z = 0 (down)
    [4, 5, 6, 4, 6, 7], // z = 1 (up)
    [0, 1, 5, 0, 5, 4], // y = 0
    [2, 3, 7, 2, 7, 6], // y = 1
    [1, 2, 6, 1, 6, 5], // x = 1
    [3, 0, 4, 3, 4, 7], // x = 0
  ];
  const cube = new Uint32Array(faces.flat());
  expect([...closedTriangles(new Float32Array(P), cube, 0, cube.length)]).toEqual(new Array(12).fill(1));
  // one face missing: 4 of its 30 edge-sides free (> 5 %) — open
  const five = new Uint32Array(faces.slice(1).flat());
  expect([...closedTriangles(new Float32Array(P), five, 0, five.length)]).toEqual(new Array(10).fill(0));
  // a sheet
  const sheet = new Uint32Array([0, 1, 2, 0, 2, 3]);
  expect([...closedTriangles(new Float32Array(P), sheet, 0, 6)]).toEqual([0, 0]);
  // a closed cube and a sheet touching it at one corner (the same position, its own vertex): the cube stays closed
  const P2 = [...P, 1, 1, 1, 2, 1, 1, 2, 2, 1];
  const both = new Uint32Array([...faces.flat(), 8, 9, 10]);
  const c = closedTriangles(new Float32Array(P2), both, 0, both.length);
  expect([...c.subarray(0, 12)]).toEqual(new Array(12).fill(1));
  expect(c[12]).toBe(0);
  // a face turned inside out (wound the same way as its neighbour across an edge): open
  const turned = new Uint32Array([...faces.slice(1).flat(), 0, 2, 3, 0, 1, 2]);
  expect([...closedTriangles(new Float32Array(P), turned, 0, turned.length)].every((v) => v === 0)).toBe(true);
});
