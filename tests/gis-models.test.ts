// The GIS viewer's 3D objects (docs/PLAN-GIS-VIEWER-AAA.md G4-3D): glTF/GLB and COLLADA read into one mesh in east, north,
// up metres — each format's axes and units (a witness box of known, unequal sides: a swapped axis or a lost unit shows), node
// transforms, materials and pictures, compressed geometry refused —, and a KML Model's pose (heading clockwise from north).

import { describe, expect, test } from "bun:test";
import { readCollada } from "../src/gis/collada";
import { isGlb, readGltf } from "../src/gis/gltf";
import { MeshError, posePoint } from "../src/gis/mesh";
import {
  extrudedVerts,
  FLAT_MATERIAL,
  FOOT_SKIRT_M,
  flatUv,
  PICTURE_MATERIAL,
  SHIP_FLOATS,
  shipVerts,
  VERTEX_COLOUR_MATERIAL,
} from "../src/gis/model-mesh";

/** A GLB of a box: `sx` × `sy` × `sz` in glTF's axes (x left, y up, z front), its node moved by `t`; two materials. */
function glbBox(sx: number, sy: number, sz: number, t: number[], extra: Record<string, unknown> = {}): Uint8Array {
  const P: number[] = [];
  for (const x of [0, sx]) for (const y of [0, sy]) for (const z of [0, sz]) P.push(x, y, z);
  // two triangles (the bottom, material 0) and two (the top, material 1)
  const idx = [0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6];
  const pos = new Float32Array(P);
  const ix = new Uint16Array(idx);
  const png = Uint8Array.from(
    atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
    (c) => c.charCodeAt(0),
  );
  const pad = (n: number) => (n + 3) & ~3;
  const binLen = pad(pos.byteLength) + pad(ix.byteLength) + pad(png.length);
  const bin = new Uint8Array(binLen);
  bin.set(new Uint8Array(pos.buffer), 0);
  bin.set(new Uint8Array(ix.buffer), pad(pos.byteLength));
  bin.set(png, pad(pos.byteLength) + pad(ix.byteLength));
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, translation: t }],
    meshes: [
      {
        primitives: [
          { attributes: { POSITION: 0 }, indices: 1, material: 0 },
          { attributes: { POSITION: 0 }, indices: 2, material: 1 },
        ],
      },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3" },
      { bufferView: 1, componentType: 5123, count: 6, type: "SCALAR" },
      { bufferView: 1, byteOffset: 12, componentType: 5123, count: 6, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength },
      { buffer: 0, byteOffset: pad(pos.byteLength), byteLength: ix.byteLength },
      { buffer: 0, byteOffset: pad(pos.byteLength) + pad(ix.byteLength), byteLength: png.length },
    ],
    buffers: [{ byteLength: binLen }],
    images: [{ bufferView: 2, mimeType: "image/png" }],
    textures: [{ source: 0 }],
    materials: [
      { pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } },
      { pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, doubleSided: true, extensions: { KHR_materials_unlit: {} } },
    ],
    ...extra,
  };
  const j = new TextEncoder().encode(JSON.stringify(json));
  const jl = pad(j.length);
  const out = new Uint8Array(12 + 8 + jl + 8 + binLen);
  const d = new DataView(out.buffer);
  d.setUint32(0, 0x46546c67, true);
  d.setUint32(4, 2, true);
  d.setUint32(8, out.length, true);
  d.setUint32(12, jl, true);
  d.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jl);
  out.set(j, 20);
  d.setUint32(20 + jl, binLen, true);
  d.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out;
}

describe("glTF / GLB", () => {
  test("a box of unequal sides: glTF's axes turned to east, north, up; its node moved; its materials and picture", async () => {
    const b = glbBox(4, 10, 2, [1, 0, 3]);
    expect(isGlb(b)).toBe(true);
    const m = await readGltf(b);
    // x (left) → −east: 4 m wide, moved 1 m to the west; z (front) → north: 2 m, moved 3 m north; y → up: 10 m
    expect(m.min.map((v) => Math.round(v * 1000) / 1000)).toEqual([-5, 3, 0]);
    expect(m.max.map((v) => Math.round(v * 1000) / 1000)).toEqual([-1, 5, 10]);
    expect(m.idx.length).toBe(12);
    expect(m.groups.map((g) => g.material)).toEqual([0, 1]);
    expect(m.materials[0]!.colour).toEqual([1, 0, 0, 1]);
    expect(m.materials[1]!.image).toBe(0);
    expect(m.materials[1]!.unlit).toBe(true);
    expect(m.materials[1]!.twoSided).toBe(true);
    expect(m.images[0]!.mime).toBe("image/png");
    expect(m.images[0]!.bytes!.length).toBeGreaterThan(60);
    // (normals made from the faces: unit length, the top's pointing up)
    const top = m.idx[m.groups[1]!.start]!;
    expect(m.nrm[top * 3 + 2]!).toBeGreaterThan(0.5);
  });
  test("compressed geometry refused with its reason; another version refused", async () => {
    await expect(readGltf(glbBox(1, 1, 1, [0, 0, 0], { extensionsRequired: ["KHR_draco_mesh_compression"] }))).rejects.toThrow(
      /compressed geometry/,
    );
    await expect(readGltf(JSON.stringify({ asset: { version: "1.0" } }))).rejects.toThrow(MeshError);
  });
  test("a .gltf with its buffer inline (data: URI), a rotated node (a quarter turn about up)", async () => {
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 2]);
    const b64 = btoa(String.fromCharCode(...new Uint8Array(pos.buffer)));
    const g = {
      asset: { version: "2.0" },
      nodes: [{ mesh: 0, rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${b64}` }],
    };
    const m = await readGltf(JSON.stringify(g));
    // (+90° about y takes x to −z: the 1 m point goes 1 m south; z's 2 m to x: 2 m to the west)
    expect(m.max[1]!).toBeCloseTo(0, 6);
    expect(m.min[1]!).toBeCloseTo(-1, 6);
    expect(m.min[0]!).toBeCloseTo(-2, 6);
    expect(m.materials.length).toBe(1);
  });
});

const dae = (up: string, unit: number, pts: string) => `<?xml version="1.0"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
<asset><unit meter="${unit}" name="u"/><up_axis>${up}</up_axis></asset>
<library_images><image id="img"><init_from>tex/wall.jpg</init_from></image></library_images>
<library_effects><effect id="fx"><profile_COMMON>
 <newparam sid="surf"><surface type="2D"><init_from>img</init_from></surface></newparam>
 <newparam sid="samp"><sampler2D><source>surf</source></sampler2D></newparam>
 <technique sid="c"><lambert><diffuse><texture texture="samp" texcoord="UV"/></diffuse></lambert></technique>
</profile_COMMON></effect>
<effect id="fx2"><profile_COMMON><technique sid="c"><phong><diffuse><color>0 0 1 1</color></diffuse><transparency><float>0.5</float></transparency></phong></technique></profile_COMMON></effect></library_effects>
<library_materials><material id="wall"><instance_effect url="#fx"/></material><material id="glass"><instance_effect url="#fx2"/></material></library_materials>
<library_geometries><geometry id="g"><mesh>
 <source id="p"><float_array id="pa" count="12">${pts}</float_array><technique_common><accessor source="#pa" count="4" stride="3"/></technique_common></source>
 <source id="t"><float_array id="ta" count="8">0 0 1 0 1 1 0 1</float_array><technique_common><accessor source="#ta" count="4" stride="2"/></technique_common></source>
 <vertices id="v"><input semantic="POSITION" source="#p"/></vertices>
 <polylist material="m1" count="1"><input semantic="VERTEX" source="#v" offset="0"/><input semantic="TEXCOORD" source="#t" offset="1" set="0"/>
  <vcount>4</vcount><p>0 0 1 1 2 2 3 3</p></polylist>
 <triangles material="m2" count="1"><input semantic="VERTEX" source="#v" offset="0"/><p>0 1 2</p></triangles>
 <lines count="1"><input semantic="VERTEX" source="#v" offset="0"/><p>0 1</p></lines>
</mesh></geometry></library_geometries>
<library_visual_scenes><visual_scene id="s"><node id="n"><translate>0 0 0</translate>
 <instance_geometry url="#g"><bind_material><technique_common>
  <instance_material symbol="m1" target="#wall"/><instance_material symbol="m2" target="#glass"/>
 </technique_common></bind_material></instance_geometry></node></visual_scene></library_visual_scenes>
<scene><instance_visual_scene url="#s"/></scene></COLLADA>`;

describe("COLLADA", () => {
  test("Z_UP in inches (SketchUp): metres east, north, up; its picture through sampler and surface; a polylist's quad as two triangles", () => {
    // a wall 100 in east, 200 in up
    const m = readCollada(dae("Z_UP", 0.0254, "0 0 0 100 0 0 100 0 200 0 0 200"), { resolve: (p) => `kmz:x:${p}` });
    expect(m.max[0]!).toBeCloseTo(2.54, 5);
    expect(m.max[2]!).toBeCloseTo(5.08, 5);
    expect(m.max[1]!).toBeCloseTo(0, 6);
    expect(m.images[0]!.ref).toBe("kmz:x:tex/wall.jpg");
    const wall = m.materials.findIndex((q) => q.image === 0);
    expect(m.groups.find((g) => g.material === wall)!.count).toBe(6);
    const glass = m.materials.find((q) => q.blend)!;
    expect(glass.colour).toEqual([0, 0, 1, 0.5]);
    expect(m.notes.some((n) => /lines/.test(n))).toBe(true);
    // (COLLADA's v up turned to the pictures' rows down)
    expect(m.uv[1]).toBe(1);
  });
  test("Y_UP: −z is north", () => {
    const m = readCollada(dae("Y_UP", 1, "0 0 0 3 0 0 3 7 0 0 0 -5"));
    expect(m.max[1]!).toBeCloseTo(5, 6);
    expect(m.max[2]!).toBeCloseTo(7, 6);
    expect(m.max[0]!).toBeCloseTo(3, 6);
  });
  test("not COLLADA refused", () => {
    expect(() => readCollada("<kml/>")).toThrow(/not a COLLADA/);
  });
});

describe("a KML Model's pose", () => {
  test("heading clockwise from north; scale per axis", () => {
    const p = posePoint([0, 10, 0], { heading: 90, tilt: 0, roll: 0, scale: [1, 1, 1] });
    expect(p[0]).toBeCloseTo(10, 9);
    expect(p[1]).toBeCloseTo(0, 9);
    const q = posePoint([1, 1, 1], { heading: 0, tilt: 0, roll: 0, scale: [2, 3, 4] });
    expect(q).toEqual([2, 3, 4]);
  });
});

describe("in the craft's layout", () => {
  test("a colour packed as material 90 reads it (sRGB bytes in the UV)", () => {
    const [u, v] = flatUv([1, 0.2140411, 0]);
    expect(u).toBe(255 + 256 * 127);
    expect(v).toBe(0);
  });
  test("east, north, up → left, up, forward; the heading applied; a vertex shared by two materials copied", async () => {
    const m = await readGltf(glbBox(4, 10, 2, [0, 0, 0]));
    const { verts, idx } = shipVerts(m, { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] });
    const n = verts.length / SHIP_FLOATS;
    let maxUp = 0,
      minLeft = Infinity;
    for (let i = 0; i < n; i++) {
      maxUp = Math.max(maxUp, verts[i * SHIP_FLOATS + 1]!);
      minLeft = Math.min(minLeft, verts[i * SHIP_FLOATS]!);
      expect(verts[i * SHIP_FLOATS + 6]).toBe(FLAT_MATERIAL);
    }
    expect(maxUp).toBeCloseTo(10, 5);
    // (the box lies west of its origin: east −4…0 → left 0…4)
    expect(minLeft).toBeCloseTo(0, 5);
    // 4 triangles, the two-sided material's 2 drawn again back to back
    expect(idx.length).toBe(12 + 6);
    expect(n).toBeGreaterThanOrEqual(8);
    // the red material's UV: red
    const red = idx[0]!;
    expect(verts[red * SHIP_FLOATS + 8]).toBe(255);
  });
  test("a material with a picture in the pass's array: material 200 + its layer, the mesh's own UVs; the others flat", async () => {
    const m = await readGltf(glbBox(4, 10, 2, [0, 0, 0]));
    // (material 1 carries the picture 0: its layer 5)
    const { verts, idx } = shipVerts(m, { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] }, undefined, (image) => (image === 0 ? 5 : null));
    const mats = new Set<number>();
    for (let k = 0; k < idx.length; k++) mats.add(verts[idx[k]! * SHIP_FLOATS + 6]!);
    expect([...mats].sort((a, b) => a - b)).toEqual([FLAT_MATERIAL, PICTURE_MATERIAL + 5]);
    const g = m.groups.find((q) => m.materials[q.material]!.image === 0)!;
    const v = idx[g.start]!;
    const src = m.idx[g.start]!;
    expect(verts[v * SHIP_FLOATS + 8]).toBe(m.uv[src * 2]!);
    expect(verts[v * SHIP_FLOATS + 9]).toBe(m.uv[src * 2 + 1]!);
  });
  test("an extruded polygon: its walls both ways, its roof up at its height, its hole kept", () => {
    const sq: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];
    const hole: [number, number][] = [
      [4, 4],
      [6, 4],
      [6, 6],
      [4, 6],
    ];
    const { verts, idx } = extrudedVerts(
      [sq, hole],
      [
        [20, 20, 20, 20, 20],
        [20, 20, 20, 20],
      ],
      () => 5,
      [0.5, 0.5, 0.5],
    );
    // 8 walls × 2 sides × 2 triangles + the roof's 8 triangles
    expect(idx.length / 3).toBe(32 + 8);
    const roof = idx[idx.length - 1]!;
    expect(verts[roof * SHIP_FLOATS + 1]).toBe(20);
    expect(verts[roof * SHIP_FLOATS + 4]).toBe(1);
    // with a skirt: the walls' feet under the ground by it, the roof where it was
    const sk = extrudedVerts([sq], [[20, 20, 20, 20, 20]], () => 5, [0.5, 0.5, 0.5], FOOT_SKIRT_M);
    let low = Infinity;
    for (let v = 0; v < sk.verts.length / SHIP_FLOATS; v++) low = Math.min(low, sk.verts[v * SHIP_FLOATS + 1]!);
    expect(low).toBe(5 - FOOT_SKIRT_M);
  });
  test("two-sided: the triangles again reversed, on copies whose normals are turned; one-sided alone", async () => {
    const m = await readGltf(glbBox(4, 10, 2, [0, 0, 0]));
    const pose = { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] as [number, number, number] };
    const { verts, idx } = shipVerts(m, pose);
    const g = m.groups.find((q) => m.materials[q.material]!.twoSided)!;
    expect(g).toBeDefined();
    // the last 6 indices: the two-sided group's two triangles reversed
    const front = Array.from(idx.subarray(0, 12)).slice(g.start, g.start + g.count);
    const back = Array.from(idx.subarray(12));
    for (let t = 0; t < 2; t++) {
      const [a, b, c] = front.slice(t * 3, t * 3 + 3) as [number, number, number];
      const [a2, b2, c2] = back.slice(t * 3, t * 3 + 3) as [number, number, number];
      // the same corners, a then c then b
      for (const [x, y] of [
        [a, a2],
        [c, b2],
        [b, c2],
      ] as const)
        for (const j of [0, 1, 2]) {
          expect(verts[y * SHIP_FLOATS + j]).toBe(verts[x * SHIP_FLOATS + j]!);
          expect(verts[y * SHIP_FLOATS + 3 + j]).toBeCloseTo(-verts[x * SHIP_FLOATS + 3 + j]!, 6);
        }
    }
  });
  test("a mirrored node (glTF, negative scale) and a mirroring KML Scale: the winding turned, the faces still outward", async () => {
    // a single triangle facing up (+y in glTF) under a node scaled −1 in x: mirrored, its corners' order must turn so that
    // its geometric normal (counter-clockwise front) stays up
    const P = new Float32Array([0, 0, 0, 0, 0, 1, 1, 0, 0]);
    const I = new Uint16Array([0, 1, 2, 0]);
    const bin = new Uint8Array(36 + 8);
    bin.set(new Uint8Array(P.buffer), 0);
    bin.set(new Uint8Array(I.buffer), 36);
    const doc = (scale: number[]) =>
      JSON.stringify({
        asset: { version: "2.0" },
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0, scale }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
          { bufferView: 1, componentType: 5123, count: 3, type: "SCALAR" },
        ],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: 36 },
          { buffer: 0, byteOffset: 36, byteLength: 6 },
        ],
        buffers: [{ byteLength: 44, uri: `data:application/octet-stream;base64,${Buffer.from(bin).toString("base64")}` }],
      });
    /** the triangle's geometric normal's up component in the craft's layout (y up; its winding as the pass culls) */
    const upOf = (verts: Float32Array, idx: Uint32Array) => {
      const p = (i: number) => [0, 1, 2].map((j) => verts[idx[i]! * SHIP_FLOATS + j]!);
      const [a, b, c] = [p(0), p(1), p(2)] as [number[], number[], number[]];
      const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!],
        v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
      return u[2]! * v[0]! - u[0]! * v[2]!;
    };
    const pose = { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] as [number, number, number] };
    const plain = shipVerts(await readGltf(doc([1, 1, 1])), pose);
    const mirrored = shipVerts(await readGltf(doc([-1, 1, 1])), pose);
    const up = upOf(plain.verts, plain.idx);
    expect(Math.abs(up)).toBeGreaterThan(0);
    // mirrored by its node: the same side faces the same way
    expect(Math.sign(upOf(mirrored.verts, mirrored.idx))).toBe(Math.sign(up));
    // mirrored by the KML Scale (east −1): the same
    const byScale = shipVerts(await readGltf(doc([1, 1, 1])), { ...pose, scale: [-1, 1, 1] });
    expect(Math.sign(upOf(byScale.verts, byScale.idx))).toBe(Math.sign(up));
    // and its normal (worked out from the faces) up as well — y in the layout
    expect(Math.sign(byScale.verts[4]!)).toBe(Math.sign(plain.verts[4]!));
  });
  test("vertex colours (COLOR_0) times the material's colour: material 199, linear RGB in the UV and the AO's float", async () => {
    const m = await readGltf(glbBox(4, 10, 2, [0, 0, 0]));
    m.col = new Float32Array((m.pos.length / 3) * 3).fill(1);
    m.col.set([0.5, 1, 0.25], 0);
    const { verts, idx } = shipVerts(m, { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] });
    // the red material's vertex 0 (red × its colour): (0.5, 0, 0); the picture's material keeps its picture
    const g = m.groups.find((q) => q.material === 0)!;
    const v = idx[g.start]!;
    const src = m.idx[g.start]!;
    expect(verts[v * SHIP_FLOATS + 6]).toBe(VERTEX_COLOUR_MATERIAL);
    const c = [verts[v * SHIP_FLOATS + 8]!, verts[v * SHIP_FLOATS + 9]!, verts[v * SHIP_FLOATS + 7]!];
    expect(c).toEqual([m.col[src * 3]!, 0, 0]);
  });
  test("a model on the ground: its foot lowered to the skirt under the ground at its own place (a slope), the rest kept", async () => {
    const m = await readGltf(glbBox(4, 10, 2, [0, 0, 0]));
    const pose = { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] as [number, number, number] };
    // the ground falls 0.5 m a metre westward (the box lies west of its origin)
    const slope = (east: number) => 0.5 * east;
    const { verts } = shipVerts(m, pose, undefined, undefined, (e) => slope(e));
    const n = verts.length / SHIP_FLOATS;
    let feet = 0;
    for (let v = 0; v < n; v++) {
      const up = verts[v * SHIP_FLOATS + 1]!,
        east = -verts[v * SHIP_FLOATS]!;
      if (up > 9.99) continue;
      feet++;
      expect(up).toBeCloseTo(slope(east) - FOOT_SKIRT_M, 5);
    }
    expect(feet).toBeGreaterThan(0);
    // its roof kept
    expect(Math.max(...Array.from({ length: n }, (_, v) => verts[v * SHIP_FLOATS + 1]!))).toBeCloseTo(10, 5);
    // a model standing 5 m over its origin (a sign on a pole's top, a balloon…): its foot not touched
    const up5 = await readGltf(glbBox(4, 10, 2, [0, 5, 0]));
    const high = shipVerts(up5, pose, undefined, undefined, (e) => slope(e));
    let lowest = Infinity;
    for (let v = 0; v < high.verts.length / SHIP_FLOATS; v++) lowest = Math.min(lowest, high.verts[v * SHIP_FLOATS + 1]!);
    expect(lowest).toBeCloseTo(5, 5);
  });
});

describe("a model file added alone (the service, then the craft's pass)", () => {
  test("put where the view looks, kept offline, read and instanced at its place on the ground", async () => {
    const { GisService } = await import("../src/gis/service");
    const { memoryStore } = await import("../src/gis/store");
    const { GisModels } = await import("../src/gis/models3d");
    const { geodeticToCart, WGS84_A, WGS84_F } = await import("../src/system/ellipsoid");
    const at = { lat: 45.9, lon: 6.87 };
    const g = new GisService(memoryStore(), {
      why: () => null,
      goto: () => null,
      view: () => ({ fovV: 60, aspect: 16 / 9 }),
      ground: () => 1040,
      aim: async () => at,
    });
    const id = await g.addFile("box.glb", glbBox(4, 3, 2, [0, 0, 0]));
    const s = g.sources.get(id)!;
    expect(s.kind).toBe("model");
    expect(s.state).toBe("ready");
    const f = [...g.shownFeatures()][0]!;
    expect(GisModels.is(f)).toBe(true);
    const made = new Map<string, Float32Array>();
    const models = new GisModels(
      g,
      { hasDynamic: (k) => made.has(k), setDynamicMesh: (k, v) => void made.set(k, v) },
      { ground: () => 1040, geoid: () => 50 },
    );
    // the camera 100 m above the ground there, its axes the Earth's
    const p0 = geodeticToCart(WGS84_A, WGS84_F, (at.lat * Math.PI) / 180, (at.lon * Math.PI) / 180, 1140) as [number, number, number];
    const V = { p0, toCam: (v: [number, number, number]) => v };
    expect(models.instances(V)).toEqual([]);
    for (let k = 0; k < 50 && !made.size; k++) await new Promise((r) => setTimeout(r, 10));
    expect(models.stats.made).toBe(1);
    const [i] = models.instances(V);
    expect(i).toBeDefined();
    // 100 m below the camera, along the ellipsoid's normal there
    expect(Math.hypot(...i!.rel)).toBeCloseTo(100, 1);
    // A replacement model still masks buildings; a crane must leave the buildings below its jib visible.
    expect(models.masks).toHaveLength(1);
    f.props.building_mask = "off";
    expect(models.instances(V)).toHaveLength(1);
    expect(models.masks).toEqual([]);
    // « GIS data » off in flight: none() forgets the last frame's draw (stats, placements, masks); instances() brings it back
    f.props.building_mask = "on";
    expect(models.instances(V)).toHaveLength(1);
    expect(models.stats.drawn).toBe(1);
    expect(models.masks).toHaveLength(1);
    models.none();
    expect(models.stats.drawn).toBe(0);
    expect(models.placed).toEqual([]);
    expect(models.masks).toEqual([]);
    expect(models.instances(V)).toHaveLength(1);
    expect(models.stats.drawn).toBe(1);
    delete f.props.building_mask;
    // a device recreated (its meshes gone): forgotten at the next frame, asked again at the one after
    made.clear();
    expect(models.instances(V)).toEqual([]);
    expect(models.instances(V)).toEqual([]);
    for (let k = 0; k < 50 && !made.size; k++) await new Promise((r) => setTimeout(r, 10));
    expect(models.stats.made).toBe(2);
  });
  test("finer ground arrived: the model made again on it 2 s on (not read again), its anchor and foot with it", async () => {
    const { GisService } = await import("../src/gis/service");
    const { memoryStore } = await import("../src/gis/store");
    const { GisModels } = await import("../src/gis/models3d");
    const { geodeticToCart, WGS84_A, WGS84_F } = await import("../src/system/ellipsoid");
    const at = { lat: 45.9, lon: 6.87 };
    let groundH = 1040;
    const g = new GisService(memoryStore(), {
      why: () => null,
      goto: () => null,
      view: () => ({ fovV: 60, aspect: 16 / 9 }),
      ground: () => groundH,
      aim: async () => at,
    });
    await g.addFile("box.glb", glbBox(4, 3, 2, [0, 0, 0]));
    const made = new Map<string, Float32Array>();
    const models = new GisModels(
      g,
      { hasDynamic: (k) => made.has(k), setDynamicMesh: (k, v) => void made.set(k, v) },
      { ground: () => groundH, geoid: () => 50 },
    );
    let reads = 0;
    const m = models as unknown as { readSource: (...a: unknown[]) => Promise<unknown> };
    const read = m.readSource.bind(models);
    m.readSource = (...a) => (reads++, read(...a));
    const p0 = geodeticToCart(WGS84_A, WGS84_F, (at.lat * Math.PI) / 180, (at.lon * Math.PI) / 180, 1140) as [number, number, number];
    const V = (ground: number, now: number) => ({ p0, toCam: (v: [number, number, number]) => v, ground, now });
    models.instances(V(1, 0));
    for (let k = 0; k < 50 && !made.size; k++) await new Promise((r) => setTimeout(r, 10));
    expect(Math.hypot(...models.instances(V(1, 100))[0]!.rel)).toBeCloseTo(100, 1);
    // its foot at the skirt under the ground
    const key = [...made.keys()][0]!;
    const low = (k: string) =>
      Math.min(...Array.from({ length: made.get(k)!.length / SHIP_FLOATS }, (_, v) => made.get(k)![v * SHIP_FLOATS + 1]!));
    expect(low(key)).toBeCloseTo(-FOOT_SKIRT_M, 5);
    // finer relief, 4 m higher: kept where it stood until 2 s on, then made again on it
    groundH = 1044;
    expect(Math.hypot(...models.instances(V(2, 1000))[0]!.rel)).toBeCloseTo(100, 1);
    expect(models.instances(V(2, 2500))).toHaveLength(1);
    for (let k = 0; k < 50 && models.stats.made < 2; k++) await new Promise((r) => setTimeout(r, 10));
    expect(models.stats.made).toBe(2);
    expect(Math.hypot(...models.instances(V(2, 2600))[0]!.rel)).toBeCloseTo(96, 1);
    expect(models.placed[0]!.h).toBe(1044);
    expect(reads).toBe(1);
  });
});

describe("a model's remote files kept with the project (G4-3D: offline after a restart)", () => {
  test("read from the server and kept; refused or offline, the kept bytes; dropped with their source", async () => {
    const { GisService } = await import("../src/gis/service");
    const { memoryStore } = await import("../src/gis/store");
    const store = memoryStore();
    const g = new GisService(store, {
      why: () => null,
      goto: () => null,
      view: () => ({ fovV: 60, aspect: 16 / 9 }),
      ground: () => 0,
      aim: async () => ({ lat: 45.9, lon: 6.87 }),
    });
    const id = await g.addFile("box.glb", glbBox(4, 3, 2, [0, 0, 0]));
    const url = "https://models.example.test/tour/box.glb";
    const body = glbBox(1, 2, 3, [0, 0, 0]);
    const real = globalThis.fetch;
    let online = true;
    let asked = 0;
    globalThis.fetch = (async (u: string | URL | Request) => {
      asked++;
      if (!online) throw new TypeError("Failed to fetch");
      expect(String(u)).toBe(url);
      return new Response(body.slice());
    }) as typeof fetch;
    try {
      const a = await g.resourceBytes(url, id);
      expect(a && Array.from(a)).toEqual(Array.from(body));
      expect(await store.loadDoc(`${id}#r:${url}`)).toBeInstanceOf(ArrayBuffer);
      // (offline: the network tried, the kept bytes)
      online = false;
      const b = await g.resourceBytes(url, id);
      expect(b && Array.from(b)).toEqual(Array.from(body));
      expect(g.resourcesKept).toBe(1);
      expect(asked).toBe(2);
      // (negative witness: a file never read is not made up offline)
      expect(await g.resourceBytes("https://models.example.test/other.glb", id)).toBeNull();
      // (the source removed: its kept files with it)
      g.remove(id);
      await new Promise((r) => setTimeout(r, 0));
      expect(await store.loadDoc(`${id}#r:${url}`)).toBeNull();
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe("a model file by its URL (a .gltf, its buffer beside it on its server)", () => {
  test("put where the view looks, its buffer fetched and put inside it, read; after a restart offline, the kept bytes", async () => {
    const { GisService, guessKind } = await import("../src/gis/service");
    const { memoryStore } = await import("../src/gis/store");
    const { GisModels } = await import("../src/gis/models3d");
    const { inlineGltfBuffers } = await import("../src/gis/gltf");
    // (the GLB split into a .gltf and its .bin)
    const glb = glbBox(4, 3, 2, [0, 0, 0]);
    const dv = new DataView(glb.buffer, glb.byteOffset);
    const jl = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl)));
    const bin = glb.slice(28 + jl);
    json.buffers = [{ byteLength: json.buffers[0].byteLength, uri: "parts/box%20data.bin" }];
    const gltf = new TextEncoder().encode(JSON.stringify(json));
    const url = "https://models.example.test/m/box.gltf";
    const binUrl = "https://models.example.test/m/parts/box%20data.bin";
    expect(guessKind(url)).toBe("model");
    expect(guessKind("https://a.test/x.glb?v=2")).toBe("model");
    // (inlined: the buffer as a data URI; a missing one counted, the file left)
    const none = await inlineGltfBuffers(gltf, async () => null);
    expect(none).toMatchObject({ fetched: 0, missing: 1 });
    expect(await inlineGltfBuffers(glb, async () => bin)).toMatchObject({ fetched: 0, missing: 0, bytes: glb });
    const real = globalThis.fetch;
    const G = globalThis as { location?: unknown };
    const realLocation = G.location;
    G.location = { protocol: "http:", hostname: "localhost", host: "localhost:3000" };
    let online = true;
    const asked: string[] = [];
    globalThis.fetch = (async (u: string | URL | Request) => {
      asked.push(String(u));
      if (!online) throw new TypeError("Failed to fetch");
      if (String(u) === url) return new Response(gltf.slice(), { headers: { "access-control-allow-origin": "*" } });
      if (String(u) === binUrl) return new Response(bin.slice());
      return new Response("", { status: 404 });
    }) as typeof fetch;
    const at = { lat: 45.9, lon: 6.87 };
    const host = {
      why: () => null,
      goto: () => null,
      view: () => ({ fovV: 60, aspect: 16 / 9 }),
      ground: () => 1040,
      aim: async () => at,
    };
    const store = memoryStore();
    const made = new Map<string, Float32Array>();
    const meshes = { hasDynamic: (k: string) => made.has(k), setDynamicMesh: (k: string, v: Float32Array) => void made.set(k, v) };
    const { geodeticToCart, WGS84_A, WGS84_F } = await import("../src/system/ellipsoid");
    const p0 = geodeticToCart(WGS84_A, WGS84_F, (at.lat * Math.PI) / 180, (at.lon * Math.PI) / 180, 1140) as [number, number, number];
    const V = { p0, toCam: (v: [number, number, number]) => v };
    try {
      const g = new GisService(store, host);
      const id = await g.addUrl(url);
      const s = g.sources.get(id)!;
      expect(s.kind).toBe("model");
      expect(s.error ?? null).toBeNull();
      expect(s.state).toBe("ready");
      expect(s.place).toEqual([at.lat, at.lon]);
      const models = new GisModels(g, meshes, { ground: () => 1040, geoid: () => 50 });
      models.instances(V);
      for (let k = 0; k < 100 && !made.size; k++) await new Promise((r) => setTimeout(r, 10));
      expect(models.stats).toMatchObject({ made: 1, failed: 0 });
      expect(asked).toContain(binUrl);
      expect(Math.hypot(...models.instances(V)[0]!.rel)).toBeCloseTo(100, 1);
      // (the vertices the GLB's: the same box)
      const fromGlb = [...made.values()][0]!.length;
      await g.flush();
      // a restart offline: the source read back, its model from the kept bytes (the .gltf and its .bin)
      online = false;
      const g2 = new GisService(store, host);
      await g2.load();
      expect(g2.sources.get(id)?.state).not.toBe("error");
      made.clear();
      const m2 = new GisModels(g2, meshes, { ground: () => 1040, geoid: () => 50 });
      m2.instances(V);
      for (let k = 0; k < 100 && !made.size; k++) await new Promise((r) => setTimeout(r, 10));
      expect(m2.stats).toMatchObject({ made: 1, failed: 0 });
      expect([...made.values()][0]!.length).toBe(fromGlb);
      expect(g2.resourcesKept).toBe(2);
    } finally {
      globalThis.fetch = real;
      G.location = realLocation;
    }
  });
});

describe("a model made off the page's thread (G4-3D, 8th lot: model-work.ts)", () => {
  test("its vertices made without the ground, then its foot put down: the same as made with it; put again on another ground", async () => {
    const { shipVertsCore, footOnGround } = await import("../src/gis/model-mesh");
    const m = await readGltf(glbBox(4, 3, 2, [0, 0, 0], { materials: [{ doubleSided: true }] }));
    const pose = { heading: 30, tilt: 0, roll: 0, scale: [1, 1, 1] as [number, number, number] };
    const slope = (e: number, n: number) => 0.3 * e - 0.1 * n;
    const whole = shipVerts(m, pose, undefined, undefined, slope);
    const core = shipVertsCore(m, pose);
    expect(core.foot.length).toBeGreaterThan(0);
    footOnGround(core, slope);
    expect(Array.from(core.verts)).toEqual(Array.from(whole.verts));
    expect(Array.from(core.idx)).toEqual(Array.from(whole.idx));
    // (another ground, then the first again: the foot from its heights as made — never lowered twice)
    footOnGround(core, () => -5);
    expect(Array.from(core.verts)).not.toEqual(Array.from(whole.verts));
    footOnGround(core, slope);
    expect(Array.from(core.verts)).toEqual(Array.from(whole.verts));
    // (negative witness: only the foot's band moves — a box's top stays where it was made)
    const top = Math.max(...Array.from({ length: core.verts.length / 10 }, (_, i) => core.verts[i * 10 + 1]!));
    expect(top).toBeCloseTo(3, 5);
  });

  test("the thread's work and the worker's message: the same mesh; arrays alone in their buffers to hand over", async () => {
    const { inlineWork, meshTransfer, vertsInline } = await import("../src/gis/model-work");
    const w = inlineWork();
    const bytes = glbBox(4, 3, 2, [0, 0, 0]);
    const a = await w.parse(bytes),
      b = await readGltf(bytes);
    expect(Array.from(a.pos)).toEqual(Array.from(b.pos));
    expect(w.stats.inline).toBe(1);
    // (a view into a bigger buffer — a GLB's — copied out, not the whole buffer carried)
    const big = new Float32Array(100);
    a.pos = big.subarray(10, 10 + a.pos.length);
    a.pos.set(b.pos);
    const bufs = meshTransfer(a);
    expect(a.pos.buffer).not.toBe(big.buffer);
    expect(a.pos.byteLength).toBe(a.pos.buffer.byteLength);
    expect(bufs).toContain(a.pos.buffer as ArrayBuffer);
    // (the outline: the box's four corners turned by its heading)
    const core = vertsInline(b, { pose: { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] }, means: [], layers: [] });
    expect(core.outline!.length).toBe(8);
    const es = Array.from(core.outline!).filter((_, i) => i % 2 === 0);
    expect(Math.max(...es) - Math.min(...es)).toBeCloseTo(4, 3);
  });
});
