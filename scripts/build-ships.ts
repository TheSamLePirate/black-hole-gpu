// The real traffic's ships (docs/PLAN-AVIATION-AAA.md, T3), in the craft's mesh format for ship.ts ("TRFC", as the
// airliners' — scripts/build-airliners.ts): in the ship's frame (x its left, y up — 0 its waterline —, z its bow,
// centred on its length), to a reference size each (the AIS's length and beam scale it):
//   - the container ship supplied (scripts/build-ships.py's GLB): its hull (material 44), its bridge (45), its
//     containers (46) on their colour maps (the traffic's texture array, layers 2–4); 300 m;
//   - the tanker: the same hull and bridge without the containers;
//   - the ferry, the trawler, the sailing boat: drawn here — a hull of sections (its bottom antifouling under the
//     waterline, its topsides painted), decks, superstructures with their windows, a funnel, masts, sails (the
//     painted materials 47–53, ship.wgsl).
//   bun scripts/build-ships.ts <the GLB> <the unzipped model's dir>
import { Builder, empty, M, write } from "./lib/hull-builder";

const glb = process.argv[2] ?? "/tmp/models/ship/ship.glb";
const dir = process.argv[3] ?? "/tmp/models/ship";
const out = "assets/traffic";
await Bun.$`mkdir -p ${out}`;

// ---- the container ship and the tanker: the GLB's meshes (glTF: x its length, y up, z across), their node
// offsets; its bow the end narrower at its waterline; 2.5 units its
// waterline (the black topsides' foot on its hull's map); to 300 m
{
  const buf = await Bun.file(glb).arrayBuffer();
  const dv = new DataView(buf);
  const jl = dv.getUint32(12, true);
  const J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
  const binAt = 20 + jl + 8;
  const read = (ai: number) => {
    const A = J.accessors[ai];
    const V = J.bufferViews[A.bufferView];
    const c = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[A.type as "SCALAR"]!;
    const off = binAt + (V.byteOffset ?? 0) + (A.byteOffset ?? 0);
    const Arr = A.componentType === 5126 ? Float32Array : A.componentType === 5125 ? Uint32Array : Uint16Array;
    return { a: new Arr(buf.slice(off, off + A.count * c * Arr.BYTES_PER_ELEMENT)), n: A.count as number };
  };
  type Prim = { P: number[]; N: number[]; T: number[]; I: number[]; mat: string };
  const prims: Prim[] = [];
  for (const node of J.nodes) {
    if (node.mesh === undefined) continue;
    const t = node.translation ?? [0, 0, 0];
    for (const p of J.meshes[node.mesh].primitives) {
      const P = read(p.attributes.POSITION),
        N = read(p.attributes.NORMAL),
        T = read(p.attributes.TEXCOORD_0),
        I = read(p.indices);
      prims.push({
        P: [...P.a].map((x, i) => x + t[i % 3]),
        N: [...N.a],
        T: [...T.a],
        I: [...I.a],
        mat: J.materials[p.material].name as string,
      });
    }
  }
  let lo = Infinity,
    hi = -Infinity;
  for (const p of prims) for (let i = 0; i < p.P.length; i += 3) (lo = Math.min(lo, p.P[i]!)), (hi = Math.max(hi, p.P[i]!));
  const cx = (lo + hi) / 2;
  // (the bow: the end where its hull is the narrower at its waterline — the stern's is its transom's width)
  const beamAt = (end: number) => {
    let w = 0;
    for (const p of prims)
      if (p.mat === "Hull")
        for (let i = 0; i < p.P.length; i += 3)
          if (Math.abs(p.P[i + 1]! - 2.5) < 0.4 && Math.abs(p.P[i]! - end) < (hi - lo) * 0.06) w = Math.max(w, Math.abs(p.P[i + 2]!));
    return w;
  };
  const s = beamAt(hi) < beamAt(lo) ? 1 : -1;
  console.log(
    `container ship: ${(hi - lo).toFixed(2)} units long, its waterline's half-beam ${beamAt(lo).toFixed(2)} at −x, ${beamAt(hi).toFixed(2)} at +x — its bow at ${s > 0 ? "+x" : "−x"}`,
  );
  const k = 300 / (hi - lo);
  const WL = 2.5;
  const build = (withBoxes: boolean) => {
    const m = empty();
    for (const p of prims) {
      if (p.mat === "Containers" && !withBoxes) continue;
      const base = m.pos.length / 3;
      const mat = p.mat === "Hull" ? M.hull : p.mat === "Bridge" ? M.bridge : M.boxes;
      for (let i = 0; i < p.P.length / 3; i++) {
        m.pos.push(-s * p.P[3 * i + 2]! * k, (p.P[3 * i + 1]! - WL) * k, s * (p.P[3 * i]! - cx) * k);
        m.nrm.push(-s * p.N[3 * i + 2]!, p.N[3 * i + 1]!, s * p.N[3 * i]!);
        m.uv.push(p.T[2 * i]!, p.T[2 * i + 1]!);
        m.part.push(mat);
      }
      for (const i of p.I) m.idx.push(i + base);
    }
    return m;
  };
  await write("cargo", build(true));
  await write("tanker", build(false));
  for (const [src, name] of [
    ["Hull_Base_color_sRGB.png", "cargo-hull"],
    ["Bridge_Base_color_sRGB.png", "cargo-bridge"],
    ["Containers_Base_color_sRGB.png", "cargo-boxes"],
  ])
    await Bun.$`sips -s format jpeg -s formatOptions 85 -Z 2048 ${`${dir}/textures/${src}`} --out ${`${out}/${name}.jpg`}`.quiet();
}
// ---- the drawn ships

// the ferry: 150 m, 26 m beam, its deck 9 m over its 6 m draught; four decks of cabins and their windows, its
// bridge forward, its funnel aft
{
  const b = new Builder();
  const L = 150,
    B = 26;
  b.hull(L, B, -6, 9, M.white, 1.5);
  for (let d = 0; d < 4; d++) {
    const y0 = 9 + d * 3,
      z0 = -L / 2 + 22 + d * 3,
      z1 = L / 2 - 38 - d * 4,
      w = B / 2 - 0.8 - d * 0.4;
    b.box(-w, w, y0, y0 + 3, z0, z1, M.white);
    b.windows(-w, w, y0 + 1.1, y0 + 2.2, z0 + 2, z1 - 1);
  }
  // its bridge: forward, the full beam, glazed
  b.box(-B / 2 + 0.5, B / 2 - 0.5, 21, 24, L / 2 - 58, L / 2 - 50, M.white);
  b.windows(-B / 2 + 0.5, B / 2 - 0.5, 22, 23.4, L / 2 - 58, L / 2 - 50);
  // its funnels, twin, aft
  for (const x of [-4.5, 4.5]) {
    b.box(x - 1.8, x + 1.8, 21, 29, -L / 2 + 30, -L / 2 + 38, M.white, M.navy, 0.3);
    b.box(x - 1.6, x + 1.6, 26.5, 29.2, -L / 2 + 30.2, -L / 2 + 37.8, M.navy);
  }
  // a blue band along its hull
  b.box(-B / 2 - 0.08, B / 2 + 0.08, 3.2, 4.4, -L / 2 + 6, L / 2 - 22, M.navy);
  // its mast
  b.box(-0.3, 0.3, 24, 32, L / 2 - 55, L / 2 - 54.4, M.metal);
  await write("ferry", b.m);
}

// the trawler: 28 m, 8 m beam; its wheelhouse forward, its gantry aft, a mast
{
  const b = new Builder();
  const L = 28,
    B = 8;
  b.hull(L, B, -3, 2.6, M.navy, 0.8);
  b.box(-2.8, 2.8, 2.6, 5.4, 2, 8, M.white);
  b.windows(-2.8, 2.8, 4.2, 5.1, 2.3, 7.8);
  b.box(-2.4, 2.4, 5.4, 7.4, 3, 7, M.white);
  b.windows(-2.4, 2.4, 6.2, 7.1, 3.2, 6.8);
  // the gantry: two legs and a beam over its stern
  for (const x of [-3.4, 3.2]) b.box(x, x + 0.25, 2.6, 8, -L / 2 + 1.2, -L / 2 + 1.5, M.accent);
  b.box(-3.4, 3.45, 7.75, 8, -L / 2 + 1.2, -L / 2 + 1.5, M.accent);
  // its mast and a boom
  b.box(-0.15, 0.15, 7.4, 13, 5, 5.3, M.metal);
  b.box(-0.1, 0.1, 6, 6.2, -6, 5, M.metal);
  await write("trawler", b.m);
}

// the frigate (a carrier's escort): 135 m, 17 m beam, its deck 7 m over its 5 m draught, haze grey; its gun
// forward, its bridge and mast, its funnel, its hangar and helicopter deck aft
{
  const b = new Builder();
  const L = 135,
    B = 17;
  b.hull(L, B, -5, 7, M.grey, 1.2);
  // its superstructure: bridge forward of amidships, then the funnel, the hangar
  b.box(-6.5, 6.5, 7, 12, 8, 34, M.grey, M.grey, 0.4);
  b.box(-5.5, 5.5, 12, 15.5, 22, 32, M.grey, M.grey, 0.3);
  b.windows(-5.5, 5.5, 13.6, 14.8, 30, 32.05);
  b.box(-6, 6, 7, 13, -26, 8, M.grey, M.grey, 0.3);
  b.box(-2.5, 2.5, 13, 20, -6, 2, M.grey, M.navy, 0.5);
  // its mast, its radar
  b.box(-0.5, 0.5, 15.5, 32, 25, 26, M.metal);
  b.box(-2.5, 2.5, 25, 26, 24.5, 26.5, M.metal);
  // its gun forward
  b.box(-1.8, 1.8, 7, 9.2, 40, 44, M.grey, M.grey, 0.4);
  b.box(-0.18, 0.18, 8, 8.4, 44, 51, M.metal);
  // its helicopter deck aft: a dark square, a white circle's ring of boxes
  b.box(-7.5, 7.5, 7, 7.15, -60, -28, M.deck);
  await write("frigate", b.m);
}

// the sailing boat: 12 m, 3.8 m beam; its fin keel, its mast 16 m, its mainsail and its jib (both faces)
{
  const b = new Builder();
  const L = 12,
    B = 3.8;
  b.hull(L, B, -0.6, 1.1, M.white, 0.25);
  // its keel and rudder
  b.box(-0.12, 0.12, -2.1, -0.5, -0.5, 0.9, M.navy);
  b.box(-0.08, 0.08, -1.4, -0.3, -L / 2 + 0.6, -L / 2 + 1.1, M.navy);
  // its coachroof
  b.box(-1.1, 1.1, 1.1, 1.7, -1.2, 2.2, M.white);
  b.windows(-1.1, 1.1, 1.3, 1.55, -0.8, 1.8);
  // its mast and boom
  const mz = 1.6;
  b.box(-0.08, 0.08, 1.1, 17, mz - 0.08, mz + 0.08, M.metal);
  b.box(-0.06, 0.06, 2.1, 2.25, -L / 2 + 1.4, mz, M.metal);
  // the sails, a hair to each side of the mast's plane
  const sail = (pts: number[][]) => {
    b.tri(pts[0]!, pts[1]!, pts[2]!, M.sail);
    b.tri(pts[0]!, pts[2]!, pts[1]!, M.sail);
  };
  sail([
    [0.02, 2.3, mz - 0.1],
    [0.02, 16.6, mz - 0.1],
    [0.02, 2.3, -L / 2 + 1.5],
  ]);
  sail([
    [-0.02, 1.4, mz + 0.3],
    [-0.02, 14.5, mz + 0.15],
    [-0.02, 1.4, L / 2 - 0.4],
  ]);
  await write("sailboat", b.m);
}
