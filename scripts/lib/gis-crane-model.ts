// Lattice crane GLB writer and the calibrated crane used by the animation pixel witnesses.
const D = Math.PI / 180;

// ------------------------------------------------------------------------------------------------ the crane (glTF: y up, metres)
// (a tower crane drawn as one: a lattice mast on its concrete foot; on its slewing unit a tower top, a lattice jib of three chords
// and its counter-jib with the winch and the ballast, their pendants; the cab; under the jib the trolley, its two falls of cable,
// the hook block with its steel hook and a load cell — each beam an oriented box, each node's boxes of one material one primitive)
export type V3 = number[];
/** an axis box, or a beam from a to b of square section w */
export type Box = { lo: V3; hi: V3; m: number; bevel?: number } | { a: V3; b: V3; w: number; m: number; sides?: number };
export interface NodeSpec {
  name: string;
  t?: number[];
  r?: number[];
  s?: number[];
  boxes?: Box[];
  children?: number[];
}
export interface Channel {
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
export function craneGlb(): Uint8Array {
  return writeCraneGlb(NODES, COLOURS_RGBA, CHANNELS);
}

export function writeCraneGlb(spec: NodeSpec[], colours: number[][], channels: Channel[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const views: { byteOffset: number; byteLength: number }[] = [];
  const accessors: Record<string, unknown>[] = [];
  let len = 0;
  const pad = (n: number) => (n + 3) & ~3;
  const add = (a: Float32Array | Uint32Array, acc: Record<string, unknown>) => {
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
  /** Closed, convex prisms: bevel corners on castings, or a round profile on a pin, cable or drum. */
  function solid(b: Box): { corners: V3[]; faces: number[][] } {
    let corners: V3[];
    let sides: number;
    if ("lo" in b && b.bevel !== undefined) {
      const [x0, , z0] = b.lo as [number, number, number];
      const [x1, , z1] = b.hi as [number, number, number];
      const e = Math.min(b.bevel, (x1 - x0) * 0.45, (z1 - z0) * 0.45);
      const ring: [number, number][] = [
        [x0 + e, z0],
        [x1 - e, z0],
        [x1, z0 + e],
        [x1, z1 - e],
        [x1 - e, z1],
        [x0 + e, z1],
        [x0, z1 - e],
        [x0, z0 + e],
      ];
      corners = [b.lo[1]!, b.hi[1]!].flatMap((y) => ring.map(([x, z]) => [x, y, z]));
      sides = ring.length;
    } else if ("a" in b && b.sides !== undefined) {
      const d = unit(sub(b.b, b.a));
      const u = unit(cross(d, Math.abs(d[1]!) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const v = cross(d, u);
      sides = b.sides;
      corners = [b.a, b.b].flatMap((p) =>
        Array.from({ length: sides }, (_, i) => {
          const a = i * ((2 * Math.PI) / sides);
          return p.map((c, k) => c + b.w * 0.5 * (u[k]! * Math.cos(a) + v[k]! * Math.sin(a)));
        }),
      );
    } else {
      return { corners: cornersOf(b), faces: FACES };
    }
    const ring = Array.from({ length: sides }, (_, i) => i);
    const flanks = ring.map((i) => {
      const j = (i + 1) % sides;
      return [i, j, j + sides, i + sides];
    });
    return { corners, faces: [ring, ring.map((i) => i + sides), ...flanks] };
  }
  const meshes: Record<string, unknown>[] = [];
  const nodes = spec.map((n) => {
    const o: Record<string, unknown> = { name: n.name };
    if (n.t) o.translation = n.t;
    if (n.r) o.rotation = n.r;
    if (n.s) o.scale = n.s;
    if (n.children) o.children = n.children;
    if (n.boxes) {
      const byMat = new Map<number, Box[]>();
      for (const b of n.boxes) {
        let group = byMat.get(b.m);
        if (!group) byMat.set(b.m, (group = []));
        group.push(b);
      }
      const prims = [...byMat].map(([m, boxes]) => {
        const P: number[] = [],
          N: number[] = [],
          I: number[] = [];
        for (const b of boxes) {
          const { corners: C, faces } = solid(b);
          const mid = [0, 1, 2].map((i) => C.reduce((s, p) => s + p[i]!, 0) / C.length);
          for (const f of faces) {
            let q = f.map((k) => C[k]!);
            let nrm = unit(cross(sub(q[1]!, q[0]!), sub(q[q.length - 1]!, q[0]!)));
            const fc = [0, 1, 2].map((i) => q.reduce((s, p) => s + p[i]!, 0) / q.length);
            if (nrm[0]! * (fc[0]! - mid[0]!) + nrm[1]! * (fc[1]! - mid[1]!) + nrm[2]! * (fc[2]! - mid[2]!) < 0) {
              q = [q[0]!, ...q.slice(1).reverse()];
              nrm = nrm.map((v) => -v);
            }
            const base = P.length / 3;
            for (const p of q) P.push(...p), N.push(...nrm);
            for (let k = 1; k < q.length - 1; k++) I.push(base, base + k, base + k + 1);
          }
        }
        const lo = [Infinity, Infinity, Infinity];
        const hi = [-Infinity, -Infinity, -Infinity];
        for (let k = 0; k < P.length; k++) {
          const axis = k % 3;
          lo[axis] = Math.min(lo[axis]!, P[k]!);
          hi[axis] = Math.max(hi[axis]!, P[k]!);
        }
        const pos = add(new Float32Array(P), { componentType: 5126, count: P.length / 3, type: "VEC3", min: lo, max: hi });
        const nrm = add(new Float32Array(N), { componentType: 5126, count: N.length / 3, type: "VEC3" });
        const idx = add(new Uint32Array(I), { componentType: 5125, count: I.length, type: "SCALAR" });
        return { attributes: { POSITION: pos, NORMAL: nrm }, indices: idx, material: m };
      });
      meshes.push({ primitives: prims });
      o.mesh = meshes.length - 1;
    }
    return o;
  });
  const samplers = channels.map((c) => ({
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
    materials: colours.map((c) => ({ pbrMetallicRoughness: { baseColorFactor: c, metallicFactor: 0, roughnessFactor: 0.8 } })),
    animations: [{ name: "lift", samplers, channels: channels.map((c, i) => ({ sampler: i, target: { node: c.node, path: c.path } })) }],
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
