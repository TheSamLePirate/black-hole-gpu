// The GIS viewer's examples (scripts/build-gis-samples.ts, assets/gis-samples/): each read by the game's own readers — the KMZ
// unpacked, its KML's Model, its GLB —, and set where its source says: the Eiffel Tower on the BD TOPO's footprint of its base
// (its four tips at N, E, S, W 86 m from the centre — tile 15/16592/11272), 303.6 m high, its foot at its Location.
import { expect, test } from "bun:test";
import { readGltf } from "../src/gis/gltf";
import { parseKml } from "../src/gis/kml";
import { posePoint } from "../src/gis/mesh";
import { closedTriangles } from "../src/gis/model-mesh";
import { unzip } from "../src/gis/zip";

const KMZ = new URL("../assets/gis-samples/tour-eiffel.kmz", import.meta.url).pathname;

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
