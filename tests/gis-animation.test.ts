// (G4-3D, animations — docs/PLAN-GIS-VIEWER-AAA.md) A GIS object's glTF animations: the channels sampled as glTF 2.0 says (STEP,
// LINEAR with rotations by the shortest arc, CUBICSPLINE's Hermite), the reader's pose groups (each vertex in the nearest moved node's
// at or above its mesh's, in its AO float's eighths for the craft's pass), each group's map turned to the instance's frame — a
// vertex carried by it lands where a plain glTF evaluation puts it, under any KML pose —, the parts' reach, the player (modes,
// triggers, attributes). Real files: Khronos's InterpolationTest and BoxAnimated. What the pass draws: tests/e2e/gis-anim.e2e.test.ts.

import { describe, expect, test } from "bun:test";
import { AnimPlayer, animFromProps, animPatch } from "../src/gis/anim-play";
import { animReach, clipTime, type GisChannel, groupMaps, instanceMaps, poseAxes, restInverses, sampleChannel } from "../src/gis/animation";
import { readGltf } from "../src/gis/gltf";
import { type ModelPose, mul, posePoint, trs } from "../src/gis/mesh";
import { SHIP_FLOATS, shipVertsCore } from "../src/gis/model-mesh";

const ch = (o: Partial<Omit<GisChannel, "times" | "values">> & { times: number[]; values: number[] }): GisChannel => ({
  node: 0,
  path: 0,
  interp: 1,
  ...o,
  times: Float32Array.from(o.times),
  values: Float32Array.from(o.values),
});

describe("a channel sampled", () => {
  test("STEP holds the keyframe; LINEAR between; clamped before the first and after the last", () => {
    const s = ch({ interp: 0, times: [0, 1, 2], values: [0, 0, 0, 1, 2, 3, 5, 5, 5] });
    expect(sampleChannel(s, 0.99)).toEqual([0, 0, 0]);
    expect(sampleChannel(s, 1.5)).toEqual([1, 2, 3]);
    const l = ch({ times: [1, 3], values: [0, 0, 0, 4, 2, -2] });
    expect(sampleChannel(l, 2)).toEqual([2, 1, -1]);
    expect(sampleChannel(l, -5)).toEqual([0, 0, 0]);
    expect(sampleChannel(l, 9)).toEqual([4, 2, -2]);
  });

  test("a rotation by the shortest arc: q and −q the same turn, the half-way a unit quaternion", () => {
    const s = Math.SQRT1_2;
    // (0° then 90° about y written as its negative: the shortest way is 45°, not 225°)
    const r = ch({ path: 1, times: [0, 1], values: [0, 0, 0, 1, 0, -s, 0, -s] });
    const q = sampleChannel(r, 0.5);
    expect(Math.hypot(...q)).toBeCloseTo(1, 6);
    const half = Math.sin(Math.PI / 8);
    expect(Math.abs(q[1]!)).toBeCloseTo(half, 5);
    expect(Math.abs(q[3]!)).toBeCloseTo(Math.cos(Math.PI / 8), 5);
  });

  test("CUBICSPLINE: the keyframes' values met; between, glTF's Hermite with tangents scaled by the spacing", () => {
    // (one number: in, value, out per keyframe; values 0 then 1 over 2 s, out-tangent 1 at the first, in-tangent 0 at the second)
    const c = ch({ interp: 2, times: [0, 2], values: [9, 0, 0, 9, 0, 0, 0, 1, 0, 9, 0, 0, 0, 1, 0, 0, 0, 1, 9, 0, 0] });
    // (only x checked: a three-number value, y z constant)
    const c1 = ch({ interp: 2, times: [0, 2], values: [0, 0, 0, 0, 0, 0, 1, 0, 0, /* k1 */ 0, 0, 0, 1, 0, 0, 0, 0, 0] });
    expect(sampleChannel(c1, 0)[0]).toBe(0);
    expect(sampleChannel(c1, 2)[0]).toBe(1);
    const u = 0.5,
      dt = 2;
    const want = (-2 * u ** 3 + 3 * u ** 2) * 1 + (u ** 3 - 2 * u ** 2 + u) * dt * 1;
    expect(sampleChannel(c1, 1)[0]).toBeCloseTo(want, 6);
    expect(c.values.length).toBe(21);
  });

  test("a clip's time looped, once (held), back and forth", () => {
    expect(clipTime(2, 5, "loop")).toBeCloseTo(1, 9);
    expect(clipTime(2, -0.5, "loop")).toBeCloseTo(1.5, 9);
    expect(clipTime(2, 5, "once")).toBe(2);
    expect(clipTime(2, 3, "pingpong")).toBeCloseTo(1, 9);
    expect(clipTime(2, 4.5, "pingpong")).toBeCloseTo(0.5, 9);
  });
});

// a small glTF: root R (moved: translated, turned about y LINEAR 0 → 90° over 2 s) with a triangle; its child C (still, 2 m along z)
// whose child D (moved: STEP translation) has a triangle; a still node S beside with a triangle
function testGltf(): string {
  const tri = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  const nrm = [0, 0, 1, 0, 0, 1, 0, 0, 1];
  const s = Math.SQRT1_2;
  const floats = [
    ...tri, // 0: positions (36 B)
    ...nrm, // 36: normals
    0,
    2, // 72: times R
    0,
    0,
    0,
    1,
    0,
    s,
    0,
    s, // 80: rotations R
    0,
    1, // 112: times D
    0,
    0,
    0,
    0,
    3,
    0, // 120: translations D
  ];
  const idx = [0, 1, 2, 0]; // (padded)
  const buf = Buffer.concat([Buffer.from(new Float32Array(floats).buffer), Buffer.from(new Uint16Array(idx).buffer)]);
  const acc = (view: number, count: number, type: string, ct = 5126, extra: Record<string, unknown> = {}) => ({
    bufferView: view,
    count,
    type,
    componentType: ct,
    ...extra,
  });
  return JSON.stringify({
    asset: { version: "2.0" },
    buffers: [{ byteLength: buf.length, uri: `data:application/octet-stream;base64,${buf.toString("base64")}` }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 36 },
      { buffer: 0, byteOffset: 72, byteLength: 8 },
      { buffer: 0, byteOffset: 80, byteLength: 32 },
      { buffer: 0, byteOffset: 112, byteLength: 8 },
      { buffer: 0, byteOffset: 120, byteLength: 24 },
      { buffer: 0, byteOffset: 144, byteLength: 6 },
    ],
    accessors: [
      acc(0, 3, "VEC3", 5126, { min: [0, 0, 0], max: [1, 1, 0] }),
      acc(1, 3, "VEC3"),
      acc(2, 2, "SCALAR", 5126, { min: [0], max: [2] }),
      acc(3, 2, "VEC4"),
      acc(4, 2, "SCALAR", 5126, { min: [0], max: [1] }),
      acc(5, 2, "VEC3"),
      acc(6, 3, "SCALAR", 5123),
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 6 }] }],
    nodes: [
      { name: "R", translation: [1, 0, 0], mesh: 0, children: [1] },
      { name: "C", translation: [0, 0, 2], children: [2] },
      { name: "D", mesh: 0 },
      { name: "S", translation: [-4, 0, 0], mesh: 0 },
    ],
    scenes: [{ nodes: [0, 3] }],
    animations: [
      {
        name: "spin",
        samplers: [
          { input: 2, output: 3, interpolation: "LINEAR" },
          { input: 4, output: 5, interpolation: "STEP" },
        ],
        channels: [
          { sampler: 0, target: { node: 0, path: "rotation" } },
          { sampler: 1, target: { node: 2, path: "translation" } },
        ],
      },
    ],
  });
}

/** the plain evaluation: R(t) · C · D(t) · p, glTF axes */
function truth(t: number, p: number[], node: "R" | "D" | "S"): number[] {
  const a = (Math.PI / 2) * Math.min(Math.max(t / 2, 0), 1);
  const R = trs([1, 0, 0], [0, Math.sin(a / 2), 0, Math.cos(a / 2)]);
  const M = node === "S" ? trs([-4, 0, 0]) : node === "R" ? R : mul(mul(R, trs([0, 0, 2])), trs(t >= 1 ? [0, 3, 0] : [0, 0, 0]));
  return [0, 1, 2].map((r) => M[r]! * p[0]! + M[4 + r]! * p[1]! + M[8 + r]! * p[2]! + M[12 + r]!);
}
/** a glTF point to the craft's layout under a pose (gltf.ts's axes, posePoint, the layout's x west, y up, z north) */
function layout(g: number[], pose: ModelPose): number[] {
  const p = posePoint([-g[0]!, g[2]!, g[1]!], pose);
  return [-p[0], p[2], p[1]];
}
/** a layout point carried by a group's map (row-major 3 × 4) */
function carry(maps: Float32Array, k: number, q: number[]): number[] {
  return [0, 1, 2].map((r) => {
    const o = 12 * k + 4 * r;
    return maps[o]! * q[0]! + maps[o + 1]! * q[1]! + maps[o + 2]! * q[2]! + maps[o + 3]!;
  });
}

describe("the reader's pose groups", () => {
  test("each moved node a group; a mesh under a still node in its nearest moved ancestor's; a still branch 0", async () => {
    const m = await readGltf(testGltf());
    expect(m.anim).toBeDefined();
    const A = m.anim!;
    expect(A.clips.map((c) => [c.name, c.duration])).toEqual([["spin", 2]]);
    expect(A.groups.length).toBe(2);
    // (vertices in walk order: R's triangle, D's, then S's)
    expect([...m.nodeOf!]).toEqual([1, 1, 1, 2, 2, 2, 0, 0, 0]);
    // (D's group's node: under C under R — parents first)
    const dn = A.groups[1]!;
    expect(A.nodes[A.nodes[dn]!.parent]!.parent).toBe(A.groups[0]!);
  });

  test("the AO float: the group in its eighths over the word; a moving part never in the foot", async () => {
    const m = await readGltf(testGltf());
    const core = shipVertsCore(m, { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] });
    const ao = [...Array(9).keys()].map((v) => core.verts[v * SHIP_FLOATS + 7]!);
    expect(ao).toEqual([9, 9, 9, 17, 17, 17, 1, 1, 1]);
    // (the lowest vertices — y 0 at the origin — of R's and D's triangles left out; S's kept)
    for (const f of core.foot) expect(ao[f]).toBe(1);
  });

  for (const pose of [
    { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] },
    { heading: 37, tilt: 12, roll: -20, scale: [2, 0.5, 1.5] },
  ] as ModelPose[])
    test(`a vertex carried by its group's map lands where glTF puts it (pose ${JSON.stringify(pose)})`, async () => {
      const m = await readGltf(testGltf());
      const A = m.anim!;
      const core = shipVertsCore(m, pose);
      const inv = restInverses(A);
      const axes = poseAxes(pose);
      const local = [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
      ];
      for (const t of [0, 0.5, 1.2, 2, 3]) {
        const maps = instanceMaps(groupMaps(A, [{ clip: 0, t }], inv), axes);
        for (let v = 0; v < 9; v++) {
          const q = [0, 1, 2].map((c) => core.verts[v * SHIP_FLOATS + c]!);
          const g = Math.floor(core.verts[v * SHIP_FLOATS + 7]! / 8);
          const got = g ? carry(maps, g - 1, q) : q;
          const want = layout(truth(t, local[v % 3]!, v < 3 ? "R" : v < 6 ? "D" : "S"), pose);
          for (let c = 0; c < 3; c++) expect(got[c]!).toBeCloseTo(want[c]!, 4);
        }
      }
    });

  test("nothing played: every map the identity", async () => {
    const m = await readGltf(testGltf());
    const maps = instanceMaps(groupMaps(m.anim!, [], restInverses(m.anim!)), poseAxes({ heading: 50, tilt: 0, roll: 0, scale: [1, 1, 1] }));
    for (let k = 0; k < 2; k++)
      expect([...maps.subarray(12 * k, 12 * k + 12)].map((x) => Math.round(x * 1e6) / 1e6 + 0)).toEqual([
        1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0,
      ]);
  });

  test("the parts' reach holds them wherever the clip plays", async () => {
    const m = await readGltf(testGltf());
    const A = m.anim!;
    const pose: ModelPose = { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] };
    const core = shipVertsCore(m, pose);
    const boxes = A.groups.map((_, k) => {
      const lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity];
      for (let v = 0; v < 9; v++)
        if (Math.floor(core.verts[v * SHIP_FLOATS + 7]! / 8) === k + 1)
          for (let c = 0; c < 3; c++)
            (lo[c] = Math.min(lo[c]!, core.verts[v * SHIP_FLOATS + c]!)), (hi[c] = Math.max(hi[c]!, core.verts[v * SHIP_FLOATS + c]!));
      return { lo, hi };
    });
    const R = animReach(A, restInverses(A), poseAxes(pose), boxes)!;
    // (D's triangle turned with R by 90° and lifted 3 m: its top near y 4)
    expect(R.hi[1]).toBeGreaterThanOrEqual(4 - 1e-4);
    for (const t of [0, 0.7, 1.4, 2])
      for (const p of [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
      ])
        for (const n of ["R", "D"] as const) {
          const q = layout(truth(t, p, n), pose);
          for (let c = 0; c < 3; c++) {
            expect(q[c]!).toBeGreaterThanOrEqual(R.lo[c]! - 0.05);
            expect(q[c]!).toBeLessThanOrEqual(R.hi[c]! + 0.05);
          }
        }
  });
});

describe("Khronos's samples", () => {
  const file = async (n: string) =>
    readGltf(new Uint8Array(await Bun.file(`${import.meta.dir}/fixtures/gltf-khronos/${n}.glb`).arrayBuffer()));

  test("InterpolationTest: STEP, LINEAR and CUBICSPLINE channels read, each cube its own group, its values met at its keyframes", async () => {
    const m = await file("InterpolationTest");
    const A = m.anim!;
    expect(A).toBeDefined();
    const interps = new Set(A.clips.flatMap((c) => c.channels.map((k) => k.interp)));
    expect([...interps].sort()).toEqual([0, 1, 2]);
    expect(A.groups.length).toBeGreaterThanOrEqual(9);
    expect(new Set(m.nodeOf).size).toBeGreaterThan(9);
    // (at each keyframe the sampled value is the keyframe's: STEP, LINEAR and CUBICSPLINE alike)
    for (const c of A.clips)
      for (const k of c.channels) {
        const w = k.path === 1 ? 4 : 3;
        for (let i = 0; i < k.times.length; i++) {
          const o = (k.interp === 2 ? 3 * i + 1 : i) * w;
          const v = sampleChannel(k, k.times[i]!);
          const want = [...k.values.subarray(o, o + w)];
          const n = k.path === 1 ? Math.hypot(...want) : 1;
          for (let j = 0; j < w; j++) expect(Math.abs(v[j]! - want[j]! / n)).toBeLessThan(1e-4);
        }
      }
  });

  test("BoxAnimated: its clip, two moving parts, maps finite all along", async () => {
    const m = await file("BoxAnimated");
    const A = m.anim!;
    expect(A.clips.length).toBe(1);
    expect(A.clips[0]!.duration).toBeGreaterThan(1);
    expect(A.groups.length).toBe(2);
    const inv = restInverses(A);
    for (let t = 0; t <= A.clips[0]!.duration; t += 0.37) {
      const maps = instanceMaps(groupMaps(A, [{ clip: 0, t }], inv), poseAxes({ heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] }));
      expect([...maps].every(Number.isFinite)).toBe(true);
    }
  });
});

describe("the player", () => {
  const clips = [
    { name: "open", duration: 2, channels: [] },
    { name: "wave", duration: 1, channels: [] },
  ];
  test("defaults: all clips looping, always; each clip on its own period", () => {
    const P = new AnimPlayer(clips);
    P.step(0.2, { near: false, selected: false });
    P.step(0.2, { near: false, selected: false });
    P.step(0.2, { near: false, selected: false });
    P.step(0.2, { near: false, selected: false });
    P.step(0.2, { near: false, selected: false });
    P.step(0.2, { near: false, selected: false });
    const t = P.times();
    expect(t[0]!.t).toBeCloseTo(1.2, 6);
    expect(t[1]!.t).toBeCloseTo(0.2, 6);
  });
  test("a long frame steps a quarter second at most; paused (dt 0) nothing moves", () => {
    const P = new AnimPlayer(clips);
    P.step(5, { near: false, selected: false });
    expect(P.set.t).toBeCloseTo(0.25, 9);
    expect(P.step(0, { near: false, selected: false })).toBe(false);
  });
  test("once with « near »: forward while near, held at its end, back to its start once one leaves", () => {
    const P = new AnimPlayer(clips, { clip: 0, mode: "once", trigger: "near" });
    for (let i = 0; i < 12; i++) P.step(0.25, { near: true, selected: false });
    expect(P.set.t).toBe(2);
    expect(P.running).toBe(false);
    P.step(0.25, { near: false, selected: false });
    expect(P.set.t).toBeCloseTo(1.75, 9);
    for (let i = 0; i < 12; i++) P.step(0.25, { near: false, selected: false });
    expect(P.set.t).toBe(0);
  });
  test("a looped clip on « select » holds while not selected; manual runs only while playing", () => {
    const P = new AnimPlayer(clips, { clip: 1, trigger: "select" });
    P.step(0.1, { near: true, selected: false });
    expect(P.set.t).toBe(0);
    P.step(0.1, { near: false, selected: true });
    expect(P.set.t).toBeCloseTo(0.1, 9);
    const M = new AnimPlayer(clips, { trigger: "manual", playing: false });
    M.step(0.1, { near: true, selected: true });
    expect(M.set.t).toBe(0);
  });
  test("settings checked; the feature's attributes read, a wrong one left out alone", () => {
    expect(animPatch({ clip: "wave" }, clips)).toEqual({ clip: 1 });
    expect(animPatch({ clip: 5 }, clips)).toBeTypeOf("string");
    expect(animPatch({ mode: "sideways" }, clips)).toBeTypeOf("string");
    expect(animPatch({ speed: 20 }, clips)).toBeTypeOf("string");
    expect(
      animFromProps({ animation: "open", animation_mode: "once", animation_trigger: "near:80", animation_speed: "fast" }, clips),
    ).toEqual({ clip: 0, mode: "once", trigger: "near", near: 80 });
    expect(animFromProps({ Animation: "none" }, clips)).toEqual({ playing: false });
  });
});
