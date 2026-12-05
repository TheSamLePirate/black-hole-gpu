import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { zipWrite } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// The GIS objects' glTF animations (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, animations): a lattice tower crane made here — its mast
// still; its slewing jib turned LINEAR 0 → 120° → 0 over 8 s, a cab under it moving with it (a still node under a moved one); its
// trolley run along the jib CUBICSPLINE 6 → 20 → 6 m (eased: zero tangents); its two falls of cable scaled 4 → 20 → 4 m; its hook
// block lowered 4 → 20 → 4 m and turned evenly a whole turn (LINEAR 90° keys, slerped), a magenta load cell on it; the jib's tip
// lamp blinking by STEP (scale 1 / 0.02 each half second) — stood on the Plan de l'Aiguille's ground under a KML heading of 210°.
// At set times the hook block's, the load cell's and the trolley's places are computed here by a plain evaluation (closed forms,
// not the game's sampler), their boxes' silhouettes projected on the screen and compared with the red, magenta and cyan pixels'
// centres (a part hidden behind another said so); the lamp's amber pixels lit and out by its keys. Witnesses (rule 3): the same time shot twice (A/A,
// the centres still) and the crane drawn at rest (ship debugSkip "gis-anim": the centres far from the computed places). Then the
// clip played (the moving parts' motion against the witness without it — "gis-anim-motion" —, observed), the triggers (near, once:
// out and back), the card's controls by a real click, the settings kept across a reload; Khronos's BoxAnimated and InterpolationTest
// (tests/fixtures/gltf-khronos) beside for the eye.
// Steps: 1 boot · 2 the KMZ and the view · 3 poses at set times · 4 witnesses · 5 playing · 6 triggers · 7 the card · 8 kept ·
// 9 Khronos · 10 notes.
// Shots in remote-results/gis-anim/. Each failed check is collected (the test goes on) and said at the end.
// Duration: about 3 min.
// Done when: the pixels' centres within a few pixels of the computed places at every time, the witnesses telling them apart.
afterAll(stopServer);

const OUT = "remote-results/gis-anim";
const HASH = "scene=game:artemis";
const FIX = `${import.meta.dir}/../fixtures/gltf-khronos`;
const AT = { lat: 45.905, lon: 6.89 };
const HEADING = 210;
const KM = 1 / 111_320;
const lonOf = (east: number, lat = AT.lat) => AT.lon + (east * KM) / Math.cos((lat * Math.PI) / 180);
const D = Math.PI / 180;

// ------------------------------------------------------------------------------------------------ the crane (glTF: y up, metres)
// (a tower crane drawn as one: a lattice mast on its concrete foot; on its slewing unit a tower top, a lattice jib of three chords
// and its counter-jib with the winch and the ballast, their pendants; the cab; under the jib the trolley, its two falls of cable,
// the hook block with its steel hook and a load cell — each beam an oriented box, each node's boxes of one material one primitive)
type V3 = number[];
/** an axis box, or a beam from a to b of square section w */
type Box = { lo: V3; hi: V3; m: number } | { a: V3; b: V3; w: number; m: number };
interface NodeSpec {
  name: string;
  t?: number[];
  r?: number[];
  s?: number[];
  boxes?: Box[];
  children?: number[];
}
interface Channel {
  node: number;
  path: "translation" | "rotation" | "scale";
  interp: "LINEAR" | "STEP" | "CUBICSPLINE";
  times: number[];
  values: number[];
}
const qy = (deg: number) => [0, Math.sin((deg * D) / 2), 0, Math.cos((deg * D) / 2)];
const HOOK = { lo: [-1, -1.8, -0.6], hi: [1, 0, 0.6] };
const POINTER = { lo: [1, -1.5, -0.4], hi: [2.4, -0.3, 0.4] };
const TROLLEY = { lo: [-1.2, -0.9, -1], hi: [1.2, 0, 1] };
const LAMP = { lo: [-0.5, 0, -0.5], hi: [0.5, 1, 0.5] };
const LAMP_AT = [31.5, 1.9, 0];
const COLOURS_RGBA = [
  [0.9, 0.75, 0.05, 1], // 0 mast, jib: crane yellow
  [0.86, 0.86, 0.83, 1], // 1 cab: white
  [0.05, 0.75, 0.85, 1], // 2 trolley: cyan
  [0.08, 0.08, 0.08, 1], // 3 cable: black
  [0.85, 0.04, 0.03, 1], // 4 hook block: red
  [0.85, 0.05, 0.75, 1], // 5 load cell: magenta
  [0.3, 0.3, 0.32, 1], // 6 steel: slewing unit, winch, pendants, hook
  [0.58, 0.57, 0.54, 1], // 7 concrete: foot, ballast
  [1, 0.55, 0.04, 1], // 8 the jib's tip lamp: amber
  [0.12, 0.16, 0.22, 1], // 9 the cab's glass
];
const beam = (a: V3, b: V3, w: number, m = 0): Box => ({ a, b, w, m });
/** a lattice's panels between two chords' points: one brace each panel, their direction alternating */
const zigzag = (p: (k: number) => V3, q: (k: number) => V3, n: number, w: number, m = 0): Box[] =>
  Array.from({ length: n }, (_, k) => (k % 2 ? beam(p(k), q(k + 1), w, m) : beam(q(k), p(k + 1), w, m)));
function mastBoxes(): Box[] {
  const out: Box[] = [
    { lo: [-4, 0, -4], hi: [4, 1, 4], m: 7 },
    { lo: [-1.4, 1, -1.4], hi: [1.4, 1.6, 1.4], m: 6 },
  ];
  const H0 = 1.6,
    H1 = 30,
    c = 0.9,
    N = 12,
    dh = (H1 - H0) / N;
  const corners: [number, number][] = [
    [-c, -c],
    [c, -c],
    [c, c],
    [-c, c],
  ];
  for (const [x, z] of corners) out.push(beam([x, H0, z], [x, H1, z], 0.24));
  for (let s = 0; s < 4; s++) {
    const [x0, z0] = corners[s]!,
      [x1, z1] = corners[(s + 1) % 4]!;
    for (let k = 0; k <= N; k++) out.push(beam([x0, H0 + k * dh, z0], [x1, H0 + k * dh, z1], 0.12));
    out.push(
      ...zigzag(
        (k) => [x0, H0 + k * dh, z0],
        (k) => [x1, H0 + k * dh, z1],
        N,
        0.1,
      ),
    );
  }
  return out;
}
function slewBoxes(): Box[] {
  const out: Box[] = [{ lo: [-1.3, 0, -1.3], hi: [1.3, 0.6, 1.3], m: 6 }];
  // the tower top: four legs to its apex, a ring halfway
  const apex = [0, 7, 0];
  for (const [x, z] of [
    [-0.9, -0.9],
    [0.9, -0.9],
    [0.9, 0.9],
    [-0.9, 0.9],
  ] as const)
    out.push(beam([x, 0.6, z], apex, 0.2));
  // the jib: two bottom chords, one top chord, panels of 2 m
  const X0 = 1.3,
    X1 = 32,
    N = 15,
    dx = (X1 - X0) / N,
    Y0 = 0.15,
    Y1 = 1.8,
    Z = 0.8;
  for (const z of [-Z, Z]) {
    out.push(beam([X0, Y0, z], [X1, Y0, z], 0.24));
    out.push(
      ...zigzag(
        (k) => [X0 + k * dx, Y0, z],
        (k) => [X0 + k * dx, Y1, 0],
        N,
        0.1,
      ),
    );
  }
  out.push(beam([X0, Y1, 0], [X1, Y1, 0], 0.22));
  for (let k = 0; k <= N; k++) out.push(beam([X0 + k * dx, Y0, -Z], [X0 + k * dx, Y0, Z], 0.1));
  out.push(beam([X1, Y0, -Z], [X1, Y1, 0], 0.14), beam([X1, Y0, Z], [X1, Y1, 0], 0.14));
  // the counter-jib: two chords, its walkway, the winch, four ballast slabs
  const C0 = -1.3,
    C1 = -12,
    M = 5,
    dc = (C1 - C0) / M;
  for (const z of [-0.9, 0.9]) {
    out.push(beam([C0, Y0, z], [C1, Y0, z], 0.26));
    out.push(beam([C0, 1.2, z], [C1 + 2, 1.2, z], 0.06, 6));
  }
  for (let k = 0; k <= M; k++) out.push(beam([C0 + k * dc, Y0, -0.9], [C0 + k * dc, Y0, 0.9], 0.12));
  out.push(
    ...zigzag(
      (k) => [C0 + k * dc, Y0, -0.9],
      (k) => [C0 + k * dc, Y0, 0.9],
      M,
      0.08,
    ),
  );
  out.push({ lo: [C1, 0.3, -1], hi: [C0, 0.38, 1], m: 6 });
  out.push({ lo: [-8.4, 0.38, -0.7], hi: [-6.2, 1.6, 0.7], m: 6 });
  for (let k = 0; k < 4; k++) out.push({ lo: [C1 + k * 0.62, -2.6, -1.1], hi: [C1 + k * 0.62 + 0.56, 0.3, 1.1], m: 7 });
  // the pendants: from the apex to the jib's top chord and to the counter-jib's end
  out.push(beam(apex, [15, Y1, 0], 0.08, 6), beam(apex, [27, Y1, 0], 0.08, 6));
  out.push(beam(apex, [C1 + 0.4, Y0, -0.9], 0.08, 6), beam(apex, [C1 + 0.4, Y0, 0.9], 0.08, 6));
  return out;
}
const NODES: NodeSpec[] = [
  { name: "Mast", boxes: mastBoxes(), children: [1] },
  { name: "Slew", t: [0, 30, 0], boxes: slewBoxes(), children: [2, 5, 6] },
  {
    name: "Trolley",
    t: [6, 0, 0],
    boxes: [
      { ...TROLLEY, m: 2 },
      { lo: [-0.6, -1.05, -0.3], hi: [0.6, -0.9, 0.3], m: 6 },
    ],
    children: [3, 4],
  },
  // (two falls of cable, each 1 m long at rest, scaled to the hook's drop)
  {
    name: "Cable",
    s: [1, 4, 1],
    boxes: [
      { lo: [-0.5, -1, -0.06], hi: [-0.38, 0, 0.06], m: 3 },
      { lo: [0.38, -1, -0.06], hi: [0.5, 0, 0.06], m: 3 },
    ],
  },
  {
    name: "Hook",
    t: [0, -4, 0],
    boxes: [
      { ...HOOK, m: 4 },
      { ...POINTER, m: 5 },
      // (its steel hook: a shank, then a J — its mouth to +x)
      beam([0, -1.8, 0], [0, -2.5, 0], 0.3, 6),
      beam([0, -2.5, 0], [-0.15, -3.1, 0], 0.26, 6),
      beam([-0.15, -3.1, 0], [0.25, -3.55, 0], 0.26, 6),
      beam([0.25, -3.55, 0], [0.7, -3.3, 0], 0.24, 6),
      beam([0.7, -3.3, 0], [0.75, -2.9, 0], 0.2, 6),
    ],
  },
  // (a still node under the slewing one, its mesh moving with it: the cab, its glass to the jib)
  {
    name: "Cab",
    t: [1.5, -2.5, 1.0],
    boxes: [
      { lo: [0, 0, 0], hi: [2.4, 2.4, 2], m: 1 },
      { lo: [2.4, 0.9, 0.15], hi: [2.46, 2.2, 1.85], m: 9 },
      { lo: [0.3, 0.9, 1.98], hi: [2.2, 2.1, 2.04], m: 9 },
    ],
  },
  // (the jib's tip lamp: blinking, STEP — on half a second, off half a second)
  { name: "Lamp", t: LAMP_AT, boxes: [{ ...LAMP, m: 8 }] },
];
const lampOn = (t: number) => Math.floor(t / 0.5 + 1e-9) % 2 === 0;
const CHANNELS: Channel[] = [
  { node: 1, path: "rotation", interp: "LINEAR", times: [0, 4, 8], values: [...qy(0), ...qy(120), ...qy(0)] },
  // (CUBICSPLINE: in-tangent, value, out-tangent a keyframe — zero tangents: eased)
  {
    node: 2,
    path: "translation",
    interp: "CUBICSPLINE",
    times: [0, 4, 8],
    values: [0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 6, 0, 0, 0, 0, 0],
  },
  { node: 3, path: "scale", interp: "LINEAR", times: [0, 4, 8], values: [1, 4, 1, 1, 20, 1, 1, 4, 1] },
  { node: 4, path: "translation", interp: "LINEAR", times: [0, 4, 8], values: [0, -4, 0, 0, -20, 0, 0, -4, 0] },
  // (the hook turning evenly, a whole turn over the clip: 90° keys slerped — the clip looped without a jump)
  { node: 4, path: "rotation", interp: "LINEAR", times: [0, 2, 4, 6, 8], values: [0, 1, 2, 3, 4].flatMap((k) => qy(90 * k)) },
  {
    node: 6,
    path: "scale",
    interp: "STEP",
    times: Array.from({ length: 17 }, (_, k) => k / 2),
    values: Array.from({ length: 17 }, (_, k) => (k % 2 ? [0.02, 0.02, 0.02] : [1, 1, 1])).flat(),
  },
];

/** A GLB of these nodes (each node's boxes of one material one primitive), materials and one clip. */
function craneGlb(): Uint8Array {
  const chunks: Uint8Array[] = [];
  const views: { byteOffset: number; byteLength: number }[] = [];
  const accessors: Record<string, unknown>[] = [];
  let len = 0;
  const pad = (n: number) => (n + 3) & ~3;
  const add = (a: Float32Array | Uint16Array, acc: Record<string, unknown>) => {
    const b = new Uint8Array(a.buffer.slice(0));
    views.push({ byteOffset: len, byteLength: b.length });
    chunks.push(b);
    len += pad(b.length);
    accessors.push({ bufferView: views.length - 1, ...acc });
    return accessors.length - 1;
  };
  const sub = (a: V3, b: V3) => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
  const cross = (a: V3, b: V3) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const unit = (a: V3) => {
    const l = Math.hypot(a[0]!, a[1]!, a[2]!);
    return a.map((v) => v / l);
  };
  /** a box's eight corners, corner (i, j, k) at index i + 2j + 4k */
  const cornersOf = (b: Box): V3[] => {
    if ("lo" in b)
      return Array.from({ length: 8 }, (_, c) => [c & 1 ? b.hi[0]! : b.lo[0]!, c & 2 ? b.hi[1]! : b.lo[1]!, c & 4 ? b.hi[2]! : b.lo[2]!]);
    const d = unit(sub(b.b, b.a));
    const u = unit(cross(d, Math.abs(d[1]!) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const v = cross(d, u);
    const h = b.w / 2;
    return Array.from({ length: 8 }, (_, c) => {
      const p = c & 1 ? b.b : b.a,
        su = c & 2 ? h : -h,
        sv = c & 4 ? h : -h;
      return [0, 1, 2].map((i) => p[i]! + u[i]! * su + v[i]! * sv);
    });
  };
  const FACES = [
    [0, 2, 6, 4],
    [1, 3, 7, 5],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 1, 3, 2],
    [4, 5, 7, 6],
  ];
  const meshes: Record<string, unknown>[] = [];
  const nodes = NODES.map((n) => {
    const o: Record<string, unknown> = { name: n.name };
    if (n.t) o.translation = n.t;
    if (n.r) o.rotation = n.r;
    if (n.s) o.scale = n.s;
    if (n.children) o.children = n.children;
    if (n.boxes) {
      const byMat = new Map<number, Box[]>();
      for (const b of n.boxes) byMat.set(b.m, [...(byMat.get(b.m) ?? []), b]);
      const prims = [...byMat].map(([m, boxes]) => {
        const P: number[] = [],
          N: number[] = [],
          I: number[] = [];
        for (const b of boxes) {
          const C = cornersOf(b);
          const mid = [0, 1, 2].map((i) => C.reduce((s, p) => s + p[i]!, 0) / 8);
          // (four corners a face, its normal outward, counter-clockwise seen from outside)
          for (const f of FACES) {
            let q = f.map((k) => C[k]!);
            let nrm = unit(cross(sub(q[1]!, q[0]!), sub(q[3]!, q[0]!)));
            const fc = [0, 1, 2].map((i) => q.reduce((s, p) => s + p[i]!, 0) / 4);
            if (nrm[0]! * (fc[0]! - mid[0]!) + nrm[1]! * (fc[1]! - mid[1]!) + nrm[2]! * (fc[2]! - mid[2]!) < 0) {
              q = [q[0]!, q[3]!, q[2]!, q[1]!];
              nrm = nrm.map((v) => -v);
            }
            const base = P.length / 3;
            for (const p of q) P.push(...p), N.push(...nrm);
            I.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
        const lo = [0, 1, 2].map((i) => Math.min(...P.filter((_, k) => k % 3 === i)));
        const hi = [0, 1, 2].map((i) => Math.max(...P.filter((_, k) => k % 3 === i)));
        const pos = add(new Float32Array(P), { componentType: 5126, count: P.length / 3, type: "VEC3", min: lo, max: hi });
        const nrm = add(new Float32Array(N), { componentType: 5126, count: N.length / 3, type: "VEC3" });
        const idx = add(new Uint16Array(I), { componentType: 5123, count: I.length, type: "SCALAR" });
        return { attributes: { POSITION: pos, NORMAL: nrm }, indices: idx, material: m };
      });
      meshes.push({ primitives: prims });
      o.mesh = meshes.length - 1;
    }
    return o;
  });
  const samplers = CHANNELS.map((c) => ({
    input: add(new Float32Array(c.times), {
      componentType: 5126,
      count: c.times.length,
      type: "SCALAR",
      min: [c.times[0]],
      max: [c.times[c.times.length - 1]],
    }),
    output: add(new Float32Array(c.values), {
      componentType: 5126,
      count: c.values.length / (c.path === "rotation" ? 4 : 3),
      type: c.path === "rotation" ? "VEC4" : "VEC3",
    }),
    interpolation: c.interp,
  }));
  const bin = new Uint8Array(len);
  let o = 0;
  for (const c of chunks) {
    bin.set(c, o);
    o += pad(c.length);
  }
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    meshes,
    accessors,
    bufferViews: views.map((v) => ({ buffer: 0, ...v })),
    buffers: [{ byteLength: len }],
    materials: COLOURS_RGBA.map((c) => ({ pbrMetallicRoughness: { baseColorFactor: c, metallicFactor: 0, roughnessFactor: 0.8 } })),
    animations: [{ name: "lift", samplers, channels: CHANNELS.map((c, i) => ({ sampler: i, target: { node: c.node, path: c.path } })) }],
  };
  const j = new TextEncoder().encode(JSON.stringify(json));
  const jl = pad(j.length);
  const out = new Uint8Array(12 + 8 + jl + 8 + len);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, jl, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jl);
  out.set(j, 20);
  dv.setUint32(20 + jl, len, true);
  dv.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out;
}

// ------------------------------------------------------------------- the plain evaluation (closed forms, glTF's axes)
type M4 = number[];
const mul4 = (a: M4, b: M4): M4 => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
};
const T = (x: number, y: number, z: number): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const Ry = (deg: number): M4 => {
  const c = Math.cos(deg * D),
    s = Math.sin(deg * D);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
};
const apply = (m: M4, p: number[]) => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
/** the clip's values at t: the slew's angle (linear: one axis, under 180°), the trolley's run (Hermite, zero tangents), the hook's
 *  drop (linear), its even turn (90° keys slerped about one axis: the angle linear); each part's centre and its box's eight corners */
function crane(t: number) {
  const k = t < 4 ? 0 : 1,
    u = (t - 4 * k) / 4;
  const lin = (a: number, b: number) => (k ? b + (a - b) * u : a + (b - a) * u);
  const slew = lin(0, 120);
  const s = 3 * u * u - 2 * u * u * u;
  const run = k ? 20 + (6 - 20) * s : 6 + (20 - 6) * s;
  const drop = lin(-4, -20);
  const turn = 45 * t;
  const G_trolley = mul4(mul4(T(0, 30, 0), Ry(slew)), T(run, 0, 0));
  const G_hook = mul4(mul4(G_trolley, T(0, drop, 0)), Ry(turn));
  const G_slew = mul4(T(0, 30, 0), Ry(slew));
  const centre = (b: { lo: number[]; hi: number[] }) => b.lo.map((v, i) => (v + b.hi[i]!) / 2);
  const corners = (G: M4, b: { lo: number[]; hi: number[] }) =>
    Array.from({ length: 8 }, (_, c) => apply(G, [c & 1 ? b.hi[0]! : b.lo[0]!, c & 2 ? b.hi[1]! : b.lo[1]!, c & 4 ? b.hi[2]! : b.lo[2]!]));
  return {
    hook: apply(G_hook, centre(HOOK)),
    pointer: apply(G_hook, centre(POINTER)),
    trolley: apply(G_trolley, centre(TROLLEY)),
    lamp: apply(mul4(G_slew, T(LAMP_AT[0]!, LAMP_AT[1]!, LAMP_AT[2]!)), centre(LAMP)),
    box: { hook: corners(G_hook, HOOK), pointer: corners(G_hook, POINTER), trolley: corners(G_trolley, TROLLEY) },
  };
}
/** a convex polygon's hull (Andrew's monotone chain), area and area centroid — a box's silhouette on the screen */
function hullOf(pts: { x: number; y: number }[]) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cr = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: typeof p = [],
    hi: typeof p = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop();
    lo.push(q);
  }
  for (const q of [...p].reverse()) {
    while (hi.length >= 2 && cr(hi[hi.length - 2]!, hi[hi.length - 1]!, q) <= 0) hi.pop();
    hi.push(q);
  }
  const h = [...lo.slice(0, -1), ...hi.slice(0, -1)];
  let A = 0,
    cx = 0,
    cy = 0;
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!,
      b = h[(i + 1) % h.length]!,
      w = a.x * b.y - b.x * a.y;
    A += w;
    cx += (a.x + b.x) * w;
    cy += (a.y + b.y) * w;
  }
  return A ? { x: cx / (3 * A), y: cy / (3 * A), area: Math.abs(A) / 2 } : null;
}
/** a glTF point → east, north, up about the anchor under the KML heading (gltf.ts's axes: east −x, north z, up y; heading clockwise) */
function enu(g: number[]): number[] {
  const e = -g[0]!,
    n = g[2]!,
    h = HEADING * D;
  return [e * Math.cos(h) + n * Math.sin(h), -e * Math.sin(h) + n * Math.cos(h), g[1]!];
}

// ------------------------------------------------------------------------------------------------ the KMZ
const placemark = (
  name: string,
  east: number,
  north: number,
  heading: number,
  scale: number,
  file: string,
) => `<Placemark><name>${name}</name>
<Model><altitudeMode>relativeToGround</altitudeMode><Location><longitude>${lonOf(east)}</longitude><latitude>${AT.lat + north / 111_132}</latitude><altitude>0</altitude></Location>
<Orientation><heading>${heading}</heading><tilt>0</tilt><roll>0</roll></Orientation><Scale><x>${scale}</x><y>${scale}</y><z>${scale}</z></Scale>
<Link><href>models/${file}.glb</href></Link></Model></Placemark>`;
const DOC_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Anim</name>
${placemark("Crane", 0, 0, HEADING, 1, "Crane")}
${placemark("BoxAnimated", 140, 0, 180, 6, "BoxAnimated")}
${placemark("InterpolationTest", 175, 0, 180, 3, "InterpolationTest")}
</Document></kml>`;

const hsv = (r: number, g: number, b: number) => {
  const M = Math.max(r, g, b),
    m = Math.min(r, g, b),
    d = M - m;
  let h = 0;
  if (d > 0) h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: M ? d / M : 0, v: M / 255 };
};
type Is = (r: number, g: number, b: number) => boolean;
const hue =
  (lo: number, hi: number, sMin = 0.5): Is =>
  (r, g, b) => {
    const c = hsv(r, g, b);
    if (c.s < sMin || c.v < 0.12) return false;
    return lo <= hi ? c.h >= lo && c.h <= hi : c.h >= lo || c.h <= hi;
  };
const RED = hue(350, 14);
const CYAN = hue(176, 200);
const MAGENTA = hue(290, 330);
const AMBER = hue(18, 40, 0.6);

test.skipIf(!E2E)(
  "the GIS objects' glTF animations (G4-3D): a crane's parts at set times where a plain evaluation puts them, its witnesses, playing, triggers, the card, kept",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const enc = new TextEncoder();
    const kmzFull = await zipWrite([
      { name: "doc.kml", data: enc.encode(DOC_KML), deflate: true },
      { name: "models/Crane.glb", data: craneGlb(), deflate: true },
      ...(await Promise.all(
        ["BoxAnimated", "InterpolationTest"].map(async (n) => ({
          name: `models/${n}.glb`,
          data: new Uint8Array(await Bun.file(`${FIX}/${n}.glb`).arrayBuffer()),
          deflate: true,
        })),
      )),
    ]);
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · le KMZ et la vue",
      "3 · poses à des instants donnés",
      "4 · témoins",
      "5 · lecture",
      "6 · déclencheurs",
      "7 · la carte",
      "8 · conservé",
      "9 · Khronos",
      "10 · notes",
    ]);
    const SETUP = `(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`;
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending
        && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    const relief = (lat: number, lon: number) => app.js<number>(`__bh.relief("earth", ${lat}, ${lon})`);
    /** the camera `back` m south-south-west of a point east of the crane, its eye `agl` over the ground there, aimed `aim` m up */
    // (run 20261206-000535: from 95 m south, 24 m up, the hook lowered behind the brow the crane stands on — not seen at t 4 s —; now
    // from the south-south-east — the jib's sweep, bearings 120° → 0°, across the view —, 40 m up, looking down on it)
    const lookAt = async (east: number, dist: number, agl: number, aim: number, bearing = 150) => {
      const at = { lat: AT.lat, lon: lonOf(east) };
      const b = bearing * D;
      const from = { lat: AT.lat + (dist * Math.cos(b)) / 111_132, lon: lonOf(east + dist * Math.sin(b)) };
      const g0 = await relief(at.lat, at.lon),
        gf = await relief(from.lat, from.lon);
      return app.js<string | null>(
        `__bh.gis.look(${JSON.stringify({ ...from, agl: Math.max(5, g0 + agl - gf) })}, ${JSON.stringify({ ...at, agl: aim })})`,
      );
    };
    const PROJ = `window.__gisToScreen = (lat, lon, h) => {
        const F = __bh.gis.camera();
        if (!F) return null;
        const A = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), D = Math.PI / 180;
        const cart = (la, lo, hh) => { const s = Math.sin(la), c = Math.cos(la), N = A / Math.sqrt(1 - e2 * s * s);
          return [(N + hh) * c * Math.cos(lo), (N + hh) * c * Math.sin(lo), (N * (1 - e2) + hh) * s]; };
        const P = cart(lat * D, lon * D, h);
        const d = [P[0] - F.p0[0], P[1] - F.p0[1], P[2] - F.p0[2]];
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const x = dot(d, F.right), y = dot(d, F.up), z = dot(d, F.fwd);
        if (z <= 0) return null;
        const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        const r = c.getBoundingClientRect(), tan = Math.tan((__bh.settings.fov * D) / 2), aspect = c.width / c.height;
        return { x: r.left + (0.5 + x / z / (tan * aspect) / 2) * r.width, y: r.top + (0.5 - y / z / tan / 2) * r.height };
      }`;
    let kzId = "";
    let crane0 = "";
    let anchor: { lat: number; lon: number; h: number } | null = null;
    /** a glTF point of the crane on the screen [CSS px] */
    const screenOf = async (g: number[]) => {
      if (!anchor) return null;
      const [e, n, u] = enu(g);
      return app.js<{ x: number; y: number } | null>(
        `window.__gisToScreen(${anchor.lat + n! / 111_132}, ${anchor.lon + (e! * KM) / Math.cos(anchor.lat * D)}, ${anchor.h + u!})`,
      );
    };
    /** the centre [CSS px] and count of a colour's pixels within `r` px of a point */
    const blob = async (file: string, is: Is, at: { x: number; y: number }, r = 90) => {
      const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      const s = p.width / (await app.js<number>("innerWidth"));
      let n = 0,
        sx = 0,
        sy = 0;
      for (let y = Math.max(0, Math.floor((at.y - r) * s)); y < Math.min(p.height, Math.ceil((at.y + r) * s)); y++)
        for (let x = Math.max(0, Math.floor((at.x - r) * s)); x < Math.min(p.width, Math.ceil((at.x + r) * s)); x++) {
          const i = (y * p.width + x) * p.channels;
          if (!is(p.data[i]!, p.data[i + 1]!, p.data[i + 2]!)) continue;
          n++;
          sx += x;
          sy += y;
        }
      return n ? { x: sx / n / s, y: sy / n / s, n: n / (s * s) } : null;
    };
    const setTime = (t: number) => app.js(`__bh.gis.animate(${JSON.stringify(crane0)}, { playing: false, t: ${t} })`);
    const still = async (file: string) => {
      await app.js("(__bh.freeze(true), __bh.touch(), true)");
      await Bun.sleep(1400);
      await app.shot(file);
    };
    type Part = { err: number; n: number; area: number; seen: number };
    /**
     * The hook block's, the load cell's and the trolley's computed places against their pixels' centres at t: each error [px] — the
     * computed place the centre of its box's silhouette (the hull of its eight projected corners), not of the box (run
     * 20261206-000931: 5 px apart seen from above); `seen` its pixels over its silhouette's area (under ½: hidden behind another part);
     * and the jib's tip lamp's pixels.
     */
    const poseAt = async (t: number, tag: string, as = t) => {
      await setTime(t);
      const file = `${OUT}/${tag}.png`;
      await still(file);
      // (`as`: the time whose computed places the pixels are compared with — a witness drawn at rest against t 0's)
      const c = crane(as);
      const out: Record<string, Part | null> = {};
      for (const [k, is] of [
        ["hook", RED],
        ["pointer", MAGENTA],
        ["trolley", CYAN],
      ] as const) {
        const pts = await Promise.all(c.box[k].map((g) => screenOf(g)));
        const want = pts.every(Boolean) ? hullOf(pts as { x: number; y: number }[]) : null;
        const got = want ? await blob(file, is, want, 40 + Math.sqrt(want.area)) : null;
        out[k] =
          want && got ? { err: Math.hypot(got.x - want.x, got.y - want.y), n: got.n, area: want.area, seen: got.n / want.area } : null;
      }
      const lp = await screenOf(c.lamp);
      const W = await app.js<{ w: number; h: number }>("({ w: innerWidth, h: innerHeight })");
      const lampIn = !!lp && lp.x > 20 && lp.y > 20 && lp.x < W.w - 20 && lp.y < W.h - 20;
      const lamp = { on: lampOn(t), in: lampIn, n: lampIn && lp ? ((await blob(file, AMBER, lp, 18))?.n ?? 0) : 0 };
      return { file, out, lamp };
    };
    /** a part measured (most of its silhouette seen), hidden (under half seen) */
    const hidden = (v: Part) => v.seen < 0.5;
    const tolOf = (v: Part) => Math.max(3, 0.12 * Math.sqrt(v.area)) * (v.seen < 0.85 ? 2 : 1);
    const fmt = (o: Record<string, Part | null>) =>
      Object.entries(o)
        .map(
          ([k, v]) =>
            `${k} ${v ? (hidden(v) ? `masqué (${(100 * v.seen).toFixed(0)} % vu)` : `${v.err.toFixed(1)} px (${v.n.toFixed(0)} px², ${(100 * v.seen).toFixed(0)} % vu)`) : "none"}`,
        )
        .join(", ");
    const errs: { t: number; hook: number; pointer: number; trolley: number }[] = [];
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(SETUP);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      await app.stepDone("prêt", true);

      // ---------------------------------------------------------------- 2
      await app.step("2 · le KMZ et la vue");
      const kz = await app.js<{ id: string; state: string; error: string | null }>(
        `__bh.gis.addFile("anim.kmz", new Uint8Array(${JSON.stringify([...kmzFull])}))`,
      );
      kzId = kz.id;
      check(kz.state === "ready", `the KMZ ready (${kz.state}${kz.error ? `: ${kz.error}` : ""})`);
      check((await lookAt(0, 80, 40, 14)) === null, "look() at the crane from the south-south-east");
      const groundOk = await app.waitProgress(ready, "the Plan de l'Aiguille's ground", { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      check(groundOk, "the ground in within 60 s");
      await app.settled(60_000);
      check((await lookAt(0, 80, 40, 14)) === null, "look() again on the ground loaded");
      crane0 = (await app.js<{ id: string }[]>(`__bh.gis.find("Crane")`))[0]?.id ?? "";
      check(!!crane0, "the crane's feature found");
      type Row = {
        id: string;
        clips: { name: string; duration: number }[];
        groups: number;
        settings: { t: number; playing: boolean; mode: string; trigger: string; near: number; speed: number; clip: number | null };
        from: string;
        running: boolean;
        drawn: boolean;
        posed: number;
      };
      let row: Row | null = null;
      for (let k = 0; k < 40 && !row?.drawn; k++) {
        row = (await app.js<Row[]>(`(__bh.touch(), __bh.gis.animations(${JSON.stringify(crane0)}))`))[0] ?? null;
        if (!row?.drawn) {
          if (k % 4 === 3) console.log(`  … the crane ${row ? "made, not drawn yet" : "not made yet"} (${(k + 1) / 2} s)`);
          await Bun.sleep(500);
        }
      }
      console.log(`  the crane: ${JSON.stringify(row)}`);
      check(!!row?.drawn, "the crane made and drawn, animated");
      check(
        row?.clips.length === 1 && row.clips[0]!.name === "lift" && Math.abs(row.clips[0]!.duration - 8) < 1e-3,
        "its clip « lift », 8 s",
      );
      check(row?.groups === 5, `five moving groups — slew, trolley, cable, hook, lamp; the cab with the slew (${row?.groups})`);
      check(row?.from === "default" && row.settings.playing && row.settings.trigger === "always", "by default playing, always");
      const placed = await app.js<{ lat: number; lon: number; h: number }[]>("(__bh.touch(), __bh.gis.state().models?.placed ?? [])");
      anchor = placed.find((p) => Math.abs(p.lon - lonOf(0)) < 1e-6) ?? null;
      check(!!anchor, `the crane's anchor (${JSON.stringify(anchor)})`);
      await app.js(`(() => { ${PROJ}; return 1; })()`);
      await app.js("(__bh.gis.open(false), true)");
      await app.stepDone(`grue ${row?.groups ?? 0} groupes, ${row?.clips.length ?? 0} clip`, !!row?.drawn);

      // ---------------------------------------------------------------- 3
      await app.step("3 · poses à des instants donnés");
      // (0: at rest; 0.5, 2.5: between the hook's 90° keys — slerped, its turn even; 1.5 and 6: mid-ease; 4: the far end; 7.3: on the
      // way back. The lamp: on at 0, 4, 6, 7.3 — STEP, a key each half second —, off at 0.5, 1.5, 2.5)
      const lamps: { t: number; on: boolean; in: boolean; n: number }[] = [];
      let measured = 0,
        asked = 0;
      for (const t of [0, 0.5, 1.5, 2.5, 4, 6, 7.3]) {
        const r = await poseAt(t, `03-t${t.toFixed(1)}`);
        console.log(
          `  t ${t} s: ${fmt(r.out)}; lamp ${r.lamp.on ? "on" : "off"} ${r.lamp.in ? `${r.lamp.n.toFixed(0)} px²` : "out of the view"}`,
        );
        lamps.push({ t, ...r.lamp });
        for (const k of ["hook", "pointer", "trolley"]) {
          const v = r.out[k];
          asked++;
          // (a part turned behind another — the load cell and the hook block in front of each other in turn, run
          // 20261206-001730 t 6 s: the block 39 % seen — said hidden, not measured; most measured, below)
          if (v && hidden(v)) continue;
          measured++;
          check(
            !!v && !hidden(v) && v.err <= tolOf(v),
            `t ${t} s: the ${k} where the plain evaluation puts it (${v ? `${v.err.toFixed(1)} px, within ${tolOf(v).toFixed(1)}, ${(100 * v.seen).toFixed(0)} % seen` : "not seen"})`,
          );
        }
        const e = (k: string) => {
          const v = r.out[k];
          return v && !hidden(v) ? v.err : Number.NaN;
        };
        errs.push({ t, hook: e("hook"), pointer: e("pointer"), trolley: e("trolley") });
        await app.progress(`t ${t} s`, fmt(r.out));
      }
      check(measured >= 0.85 * asked, `the parts measured at most times (${measured}/${asked}; the rest hidden)`);
      // (STEP: the lamp lit at its on times, out at its off ones — in the view)
      const seenL = lamps.filter((l) => l.in);
      const onMin = Math.min(...seenL.filter((l) => l.on).map((l) => l.n)),
        offMax = Math.max(...seenL.filter((l) => !l.on).map((l) => l.n));
      console.log(`  lamp: ${JSON.stringify(lamps)}`);
      check(
        seenL.some((l) => l.on) && seenL.some((l) => !l.on) && onMin > 3 * offMax + 4,
        `the tip lamp blinking by STEP: on ≥ ${onMin.toFixed(0)} px², off ≤ ${offMax.toFixed(0)} px²`,
      );
      const worst = Math.max(...errs.flatMap((e) => [e.hook, e.pointer, e.trolley]).filter(Number.isFinite));
      await app.stepDone(
        `écart max ${worst.toFixed(1)} px sur ${errs.length} instants`,
        errs.every((e) => e.hook <= 12),
      );

      // ---------------------------------------------------------------- 4
      await app.step("4 · témoins");
      // A/A: the same time twice — the centres still
      const a1 = await poseAt(4, "04-aa-1"),
        a2 = await poseAt(4, "04-aa-2");
      const hookA = await screenOf(crane(4).hook);
      const b1 = hookA ? await blob(a1.file, RED, hookA) : null,
        b2 = hookA ? await blob(a2.file, RED, hookA) : null;
      const aa = b1 && b2 ? Math.hypot(b1.x - b2.x, b1.y - b2.y) : Number.NaN;
      check(aa < 1, `A/A: the hook's centre twice at t 4 s within 1 px (${aa.toFixed(2)} px)`);
      // drawn at rest (debugSkip "gis-anim"): the hook at its rest place, far from where t 4 s puts it
      await app.js(`(__bh.renderer.ship.debugSkip.add("gis-anim"), true)`);
      const w = await poseAt(4, "04-temoin-au-repos");
      await app.js(`(__bh.renderer.ship.debugSkip.delete("gis-anim"), true)`);
      check((w.out.hook?.err ?? 999) > 40, `witness at rest: the hook far from its place at t 4 s (${fmt(w.out)})`);
      // (and where the rest pose puts it: t 0's hook — the trolley at 6 m, the hook 4 m down, no turn)
      await app.js(`(__bh.renderer.ship.debugSkip.add("gis-anim"), true)`);
      const wr = (await poseAt(4, "04-temoin-au-repos-b", 0)).out.hook;
      await app.js(`(__bh.renderer.ship.debugSkip.delete("gis-anim"), true)`);
      const restErr = wr ? wr.err : Number.NaN;
      check(!!wr && restErr <= tolOf(wr), `witness at rest: the hook at its rest place (${restErr.toFixed(1)} px)`);
      await app.stepDone(`A/A ${aa.toFixed(2)} px, au repos ${w.out.hook?.err.toFixed(0) ?? "?"} px de t 4 s`, aa < 1);

      // ---------------------------------------------------------------- 5
      await app.step("5 · lecture");
      // the clip played: its clock runs (the maps made again each frame), then a shot while moving, with and without the parts' motion
      await app.js(`__bh.gis.animate(${JSON.stringify(crane0)}, { playing: true, speed: 1, t: 1 })`);
      await app.js("(__bh.freeze(false), true)");
      await Bun.sleep(1500);
      const r1 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      await Bun.sleep(1000);
      const r2 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      console.log(
        `  playing: t ${r1.settings.t.toFixed(2)} → ${r2.settings.t.toFixed(2)}, posed ${r1.posed} → ${r2.posed}, running ${r2.running}`,
      );
      check(
        r2.settings.t > r1.settings.t + 0.6 && r2.running,
        `its clock runs (${r1.settings.t.toFixed(2)} → ${r2.settings.t.toFixed(2)} s in 1 s)`,
      );
      check(r2.posed - r1.posed > 20, `its maps made again each frame (${r2.posed - r1.posed} in 1 s)`);
      // (moving: its red pixels against its still ones — a ghost behind the hook without its own motion; observed, not a threshold)
      const redCount = async (file: string) => {
        const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
        let n = 0;
        for (let i = 0; i < p.data.length; i += p.channels) if (RED(p.data[i]!, p.data[i + 1]!, p.data[i + 2]!)) n++;
        return n;
      };
      // (slowly from its start: the hook moving within the frame, not lowered out of it)
      await app.js(`__bh.gis.animate(${JSON.stringify(crane0)}, { playing: true, speed: 0.4, t: 0 })`);
      await Bun.sleep(1200);
      await app.shot(`${OUT}/05-en-mouvement.png`);
      await app.js(`(__bh.renderer.ship.debugSkip.add("gis-anim-motion"), true)`);
      await Bun.sleep(800);
      await app.shot(`${OUT}/05-en-mouvement-sans-son-mouvement.png`);
      await app.js(`(__bh.renderer.ship.debugSkip.delete("gis-anim-motion"), true)`);
      const nMove = await redCount(`${OUT}/05-en-mouvement.png`),
        nNoMot = await redCount(`${OUT}/05-en-mouvement-sans-son-mouvement.png`);
      const nStill = await redCount(`${OUT}/03-t0.5.png`);
      console.log(`  red pixels: still ${nStill}, moving ${nMove}, moving without its motion ${nNoMot}`);
      check(
        nMove > 0.5 * nStill && nMove < 1.6 * nStill,
        `moving, the hook neither lost nor smeared (${nMove} red px against ${nStill} still)`,
      );
      // the game's time stopped (Space): nothing moves
      const paused = (await app.js<string>("__bh.game.pause(true)")) === "Paused";
      if (paused) {
        const p1 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.t;
        await Bun.sleep(800);
        const p2 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.t;
        check(p1 === p2, `the game paused: its clock stopped (${p1.toFixed(3)} → ${p2.toFixed(3)})`);
        await app.js("__bh.game.pause(false)");
      } else console.log("  (the game's time not stopped: not checked)");
      await app.stepDone(
        `t ${r1.settings.t.toFixed(1)} → ${r2.settings.t.toFixed(1)} s, rouge ${nMove} / ${nStill}`,
        r2.settings.t > r1.settings.t,
      );

      // ---------------------------------------------------------------- 6
      await app.step("6 · déclencheurs");
      // once, near 60 m: from 95 m nothing; from 35 m it runs to its end; back out it returns to its start
      const setT = await app.js<Row | string>(
        `__bh.gis.animate(${JSON.stringify(crane0)}, { clip: 0, mode: "once", trigger: "near", near: 60, speed: 1, playing: true, t: 0 })`,
      );
      check(typeof setT !== "string", `once, near 60 m set (${typeof setT === "string" ? setT : "ok"})`);
      await Bun.sleep(1200);
      const far = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      check(far.settings.t === 0, `from 80 m: not started (t ${far.settings.t})`);
      await lookAt(0, 30, 22, 14);
      let near = far;
      for (let k = 0; k < 24 && near.settings.t < 8; k++) {
        await Bun.sleep(500);
        near = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      }
      check(near.settings.t === 8, `within 60 m: played to its end and held (t ${near.settings.t.toFixed(2)})`);
      await app.shot(`${OUT}/06-proche-fin.png`);
      await lookAt(0, 80, 40, 14);
      let back = near;
      for (let k = 0; k < 24 && back.settings.t > 0; k++) {
        await Bun.sleep(500);
        back = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      }
      check(back.settings.t === 0, `back out of 60 m: played back to its start (t ${back.settings.t.toFixed(2)})`);
      // select: runs while the crane is selected
      await app.js(`__bh.gis.animate(${JSON.stringify(crane0)}, { mode: "loop", trigger: "select", t: 0 })`);
      await Bun.sleep(700);
      const unsel = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.t;
      await app.js(`(__bh.gis.select(${JSON.stringify(crane0)}), true)`);
      await Bun.sleep(1000);
      const sel = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.t;
      check(unsel === 0 && sel > 0.5, `select: still while not selected (${unsel}), running once selected (${sel.toFixed(2)})`);
      await app.stepDone(
        `proche → ${near.settings.t.toFixed(1)} s, loin → ${back.settings.t.toFixed(1)} s, sélection ${sel.toFixed(1)} s`,
        back.settings.t === 0,
      );

      // ---------------------------------------------------------------- 7
      await app.step("7 · la carte");
      await app.js("__bh.gis.open()");
      await app.js(`(__bh.gis.select(${JSON.stringify(crane0)}), true)`);
      const card = await app.waitOptional(`!!document.querySelector("[data-testid=gis-card-anim]")`, 5000);
      check(!!card, "the card's animation controls shown");
      await app.shot(`${OUT}/07-carte.png`);
      const before = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.playing;
      await app.click("[data-testid=gis-anim-play]");
      await Bun.sleep(300);
      const after = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      check(after.settings.playing === !before, `⏯ by a real click: playing ${before} → ${after.settings.playing}`);
      check(after.from === "player", `the player's settings now (${after.from})`);
      await app.stepDone(`lecture ${before} → ${after.settings.playing}`, after.settings.playing === !before);

      // ---------------------------------------------------------------- 8
      await app.step("8 · conservé");
      await app.js(
        `__bh.gis.animate(${JSON.stringify(crane0)}, { mode: "pingpong", speed: 0.5, trigger: "always", playing: false, t: 3 })`,
      );
      await app.js("__bh.gis.flush()");
      await app.load(HASH);
      await app.js(SETUP);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "after the reload: open()");
      check((await lookAt(0, 80, 40, 14)) === null, "after the reload: look() at the crane");
      // (the camera put again once the ground is in and the compiles done: before it, the relief's heights coarse — runs
      // 20261206-000535 and -000931 looked at the valley, the ground's rays still compiling)
      const groundAgain = await app.waitProgress(ready, "the ground after the reload", { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      check(groundAgain, "after the reload: the ground in within 60 s");
      await app.settled(60_000);
      check((await lookAt(0, 80, 40, 14)) === null, "after the reload: look() again on the ground loaded");
      await app.js("(__bh.gis.open(false), true)");
      console.log(`  the camera: ${JSON.stringify(await app.js("__bh.gis.camera()?.p0 ?? null"))}`);
      const kept = (await app.waitOptional(
        `(() => { __bh.touch(); const r = __bh.gis.animations(${JSON.stringify(crane0)})[0]; return r && r.drawn ? r : null; })()`,
        30_000,
      )) as Row | null;
      console.log(`  after the reload: ${JSON.stringify(kept?.settings)} (${kept?.from})`);
      check(
        !!kept &&
          kept.from === "player" &&
          kept.settings.mode === "pingpong" &&
          kept.settings.speed === 0.5 &&
          !kept.settings.playing &&
          kept.settings.t === 3,
        "after a reload: the settings and the time put back",
      );
      await app.js(`(() => { ${PROJ}; return 1; })()`);
      const rk = await poseAt(3, "08-apres-rechargement");
      const rh = rk.out.hook;
      check(!!rh && !hidden(rh) && rh.err <= tolOf(rh), `after a reload: the hook at t 3 s where it should be (${fmt(rk.out)})`);
      await app.stepDone(kept ? `${kept.settings.mode} ${kept.settings.speed}× t ${kept.settings.t}` : "non remis", !!kept);

      // ---------------------------------------------------------------- 9
      await app.step("9 · Khronos");
      await app.js("(__bh.freeze(false), true)");
      check((await lookAt(158, 75, 14, 8)) === null, "look() at BoxAnimated and InterpolationTest");
      await Bun.sleep(1500);
      const all = await app.js<Row[]>("(__bh.touch(), __bh.gis.animations())");
      console.log(`  animated: ${JSON.stringify(all.map((r) => ({ id: r.id, clips: r.clips.length, groups: r.groups, drawn: r.drawn })))}`);
      check(all.length >= 3, `three animated objects (${all.length})`);
      for (const k of [0, 1, 2]) {
        await app.shot(`${OUT}/09-khronos-${k}.png`);
        await Bun.sleep(700);
      }
      await app.stepDone(`${all.length} objets animés`, all.length >= 3);

      // ---------------------------------------------------------------- 10
      await app.step("10 · notes");
      const notes = await app.js<string[]>(`__bh.gis.state().sources.find((s) => s.id === ${JSON.stringify(kz.id)})?.notes ?? []`);
      console.log(`  the source's notes: ${JSON.stringify(notes)}`);
      check(!notes.some((n) => /not played|not drawn|moved with their parents/i.test(n)), "nothing noted as not played or not drawn");
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
      await app.stepDone(`${problems.length} problème(s)`, !problems.length);
    } finally {
      await Bun.write(`${OUT}/errs.json`, JSON.stringify(errs, null, 1));
      if (kzId) await app.js(`(__bh.gis.remove(${JSON.stringify(kzId)}), true)`).catch(() => {});
      await app.js("(__bh.freeze(false), true)").catch(() => {});
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      app.close();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
