// (G4-3D, transparency — docs/PLAN-GIS-VIEWER-AAA.md) A GIS object's cut-out and faded materials: each material's alpha word, put in
// its vertices' ambient occlusion float for the craft's pass (ship.wgsl gisKeep: 1 opaque, 2 + c masked, 4 + a faded), read from a
// real file (Khronos's AlphaBlendModeTest: opaque, blend, three masks); vertex-coloured materials left opaque (their AO float holds
// their blue). What the pass draws of them: the e2e tests/e2e/gis-alpha.e2e.test.ts.

import { describe, expect, test } from "bun:test";
import { readGltf } from "../src/gis/gltf";
import type { GisMaterial } from "../src/gis/mesh";
import { alphaWord, SHIP_FLOATS, shipVerts } from "../src/gis/model-mesh";

const mat = (o: Partial<GisMaterial>): GisMaterial => ({ colour: [1, 1, 1, 1], ...o });

describe("a material's alpha word", () => {
  test("opaque 1; masked 2 + the cut-off over the base alpha; faded 4 + the base alpha; a flat blend wholly opaque: 1", () => {
    expect(alphaWord(mat({}), true)).toBe(1);
    expect(alphaWord(mat({ cutoff: 0.5 }), true)).toBeCloseTo(2.5, 6);
    // (glTF compares alpha × factor with the cut-off: the picture's alpha against cut-off / factor)
    expect(alphaWord(mat({ cutoff: 0.25, colour: [1, 1, 1, 0.5] }), true)).toBeCloseTo(2.5, 6);
    // (a cut-off at or over the factor: everything cut — the word stays under 3)
    expect(alphaWord(mat({ cutoff: 0.9, colour: [1, 1, 1, 0.3] }), true)).toBeCloseTo(2.999, 6);
    expect(alphaWord(mat({ blend: true }), true)).toBe(5);
    expect(alphaWord(mat({ blend: true, colour: [1, 0, 0, 0.4] }), false)).toBeCloseTo(4.4, 6);
    expect(alphaWord(mat({ blend: true }), false)).toBe(1);
  });
});

describe("in the craft's layout", () => {
  test("Khronos's AlphaBlendModeTest: each material's word in its vertices' AO float, pictures' and flat alike", async () => {
    const m = await readGltf(
      new Uint8Array(await Bun.file(`${import.meta.dir}/fixtures/gltf-khronos/AlphaBlendModeTest.glb`).arrayBuffer()),
    );
    expect(m.materials.some((x) => x.blend)).toBe(true);
    expect(m.materials.filter((x) => x.cutoff !== undefined).map((x) => x.cutoff)).toEqual([0.25, 0.75, 0.5]);
    const { verts, idx } = shipVerts(m, { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] }, undefined, (image) => image + 10);
    // (each group's vertices: its material's word)
    for (const g of m.groups) {
      const mt = m.materials[g.material]!;
      const want = alphaWord(mt, mt.image !== undefined);
      for (let k = g.start; k < g.start + g.count; k++) expect(verts[idx[k]! * SHIP_FLOATS + 7]).toBeCloseTo(want, 5);
    }
    const words = new Set<number>();
    for (let k = 0; k < idx.length; k++) words.add(Math.round(verts[idx[k]! * SHIP_FLOATS + 7]! * 100) / 100);
    expect([...words].sort()).toEqual([1, 2.25, 2.5, 2.75, 5]);
  });

  test("vertex colours: their blue in the AO float, a blended material's word not written over it", () => {
    const m = {
      pos: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]),
      nrm: new Float32Array([0, -1, 0, 0, -1, 0, 0, -1, 0]),
      uv: new Float32Array(6),
      col: new Float32Array([0.2, 0.3, 0.4, 0.2, 0.3, 0.4, 0.2, 0.3, 0.4]),
      idx: new Uint32Array([0, 1, 2]),
      groups: [{ start: 0, count: 3, material: 0 }],
      materials: [mat({ blend: true, colour: [1, 1, 1, 0.5] })],
      images: [],
      min: [0, 0, 0] as [number, number, number],
      max: [1, 0, 1] as [number, number, number],
      notes: [],
    };
    const { verts } = shipVerts(m, { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] });
    expect(verts[7]).toBeCloseTo(0.4, 6);
  });
});
