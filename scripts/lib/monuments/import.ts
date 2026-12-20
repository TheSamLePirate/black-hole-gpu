// A monument from an open-licence model (docs/MONUMENTS.md): its GLB (fetched by hand into assets/monument-sources/, not in the
// repository — the Eiffel Tower's way) read by the game's reader, its pictures baked into its vertices' colours (the game draws a
// GIS model's pictures at 512 px from 64 layers in all: colours keep the look without spending them), welded, simplified by
// meshoptimizer to a budget, its normals split at creases, turned, scaled to its documented height and stood on z = 0.

import { MeshoptSimplifier } from "meshoptimizer";
import { readGltf } from "../../../src/gis/gltf";
import type { Mesh } from "./mesh";

export const SOURCES = new URL("../../../assets/monument-sources/", import.meta.url).pathname;

export interface ImportOptions {
  /** the source's file in assets/monument-sources/ */
  file: string;
  /** the triangles kept at most */
  triangles: number;
  /** its height once scaled [m] (its box's) */
  height: number;
  /** a turn about up after reading [deg, anticlockwise seen from above] — its front to +y */
  turn?: number;
  /** parts left out: their points below this share of the height (a display base), or materials by name */
  dropBelow?: number;
  dropMaterials?: RegExp;
  /** a triangle kept or not: its centre in the source's box as shares [0…1] (ENU, before tilt and turn), its colour (linear) */
  keep?: (x: number, y: number, z: number, rgb: number[]) => boolean;
  /** each vertex's colour changed (linear in, linear out) */
  recolour?: (rgb: number[]) => number[];
  /** its footprint once turned [m east, m north]: the plan scaled to it, apart from the height */
  size?: [number, number];
  /** its foot raised to this height [m] (a statue on a modelled pedestal) */
  lift?: number;
  /** the model's up was another axis: a turn about east first [deg] */
  tiltX?: number;
  /** a colour tint over all (linear) */
  tint?: [number, number, number];
}

const lin = (c: number) => (c / 255) ** 2.2;

async function decode(bytes: Uint8Array): Promise<{ w: number; h: number; px: Uint8Array } | null> {
  const dir = `${SOURCES}.tmp/`;
  const inp = `${dir}in-${Math.random().toString(36).slice(2)}`;
  await Bun.write(inp, bytes);
  const out = `${inp}.rgba`;
  const p = Bun.spawnSync(["magick", inp, "-resize", "1024x1024>", "-depth", "8", "-print", "%w %h", `rgba:${out}`]);
  if (p.exitCode !== 0) return null;
  const [w, h] = new TextDecoder().decode(p.stdout).trim().split(" ").map(Number);
  const px = new Uint8Array(await Bun.file(out).arrayBuffer());
  Bun.spawnSync(["rm", "-f", inp, out]);
  return { w: w!, h: h!, px };
}

/** Read, bake, weld, simplify and place an imported model into M (material `m`). Its statistics. */
export async function importModel(M: Mesh, m: number, o: ImportOptions): Promise<{ source: number; kept: number }> {
  await MeshoptSimplifier.ready;
  const bytes = new Uint8Array(await Bun.file(SOURCES + o.file).arrayBuffer());
  const g = await readGltf(bytes);
  const nv = g.pos.length / 3;
  // each vertex's material (from the runs of the indices)
  const matOf = new Int32Array(nv).fill(-1);
  const keepTri: boolean[] = [];
  for (const run of g.groups) for (let k = run.start; k < run.start + run.count; k++) matOf[g.idx[k]!] = run.material;
  // the pictures
  const pics = await Promise.all(g.images.map((im) => (im.bytes ? decode(im.bytes) : Promise.resolve(null))));
  const col = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const mt = g.materials[matOf[i]!];
    let c = mt ? [mt.colour[0], mt.colour[1], mt.colour[2]] : [0.8, 0.8, 0.8];
    const pic = mt?.image !== undefined ? pics[mt.image] : null;
    if (pic) {
      let u = g.uv[2 * i]!,
        v = g.uv[2 * i + 1]!;
      u -= Math.floor(u);
      v -= Math.floor(v);
      const x = Math.min(pic.w - 1, Math.floor(u * pic.w)),
        y = Math.min(pic.h - 1, Math.floor(v * pic.h));
      const k = 4 * (y * pic.w + x);
      c = c.map((cc, j) => cc * lin(pic.px[k + j]!));
    }
    if (g.col) c = c.map((cc, j) => cc * g.col![3 * i + j]!);
    if (o.tint) c = c.map((cc, j) => cc * o.tint![j]!);
    if (o.recolour) c = o.recolour(c);
    col.set(c, 3 * i);
  }
  // the box, the parts dropped
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv; i++)
    for (let j = 0; j < 3; j++) (lo[j] = Math.min(lo[j]!, g.pos[3 * i + j]!)), (hi[j] = Math.max(hi[j]!, g.pos[3 * i + j]!));
  const z0 = lo[2]!,
    z1 = hi[2]!;
  const idx0: number[] = [];
  // the materials' names (the reader keeps glTF's order, its default one last)
  const names: string[] = [];
  {
    const dv = new DataView(bytes.buffer, bytes.byteOffset);
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + dv.getUint32(12, true))));
    for (const mt of json.materials ?? []) names.push(String(mt.name ?? ""));
  }
  const dropMat = g.materials.map((_, k) => !!o.dropMaterials && o.dropMaterials.test(names[k] ?? ""));
  const triMat = new Int32Array(g.idx.length / 3).fill(-1);
  for (const run of g.groups) for (let k = run.start; k < run.start + run.count; k += 3) triMat[k / 3] = run.material;
  for (let t = 0; t < g.idx.length; t += 3) {
    const a = g.idx[t]!,
      b = g.idx[t + 1]!,
      c = g.idx[t + 2]!;
    if (dropMat[triMat[t / 3]!]) continue;
    const ctr = [0, 1, 2].map((j) => (g.pos[3 * a + j]! + g.pos[3 * b + j]! + g.pos[3 * c + j]!) / 3);
    if (o.dropBelow !== undefined && ctr[2]! < z0 + o.dropBelow * (z1 - z0)) continue;
    if (o.keep) {
      const s = ctr.map((v, j) => (v - lo[j]!) / (hi[j]! - lo[j]! || 1));
      const rgb = [0, 1, 2].map((j) => (col[3 * a + j]! + col[3 * b + j]! + col[3 * c + j]!) / 3);
      if (!o.keep(s[0]!, s[1]!, s[2]!, rgb)) continue;
    }
    idx0.push(a, b, c);
    keepTri.push(true);
  }
  // welded by position and colour (quantised)
  const key = new Map<string, number>();
  const remap = new Int32Array(nv);
  const P: number[] = [],
    C: number[] = [];
  const q = (z1 - z0) / 4e4;
  for (let i = 0; i < nv; i++) {
    const k = `${Math.round(g.pos[3 * i]! / q)},${Math.round(g.pos[3 * i + 1]! / q)},${Math.round(g.pos[3 * i + 2]! / q)},${Math.round(col[3 * i]! * 64)},${Math.round(col[3 * i + 1]! * 64)},${Math.round(col[3 * i + 2]! * 64)}`;
    let j = key.get(k);
    if (j === undefined) {
      j = P.length / 3;
      key.set(k, j);
      P.push(g.pos[3 * i]!, g.pos[3 * i + 1]!, g.pos[3 * i + 2]!);
      C.push(col[3 * i]!, col[3 * i + 1]!, col[3 * i + 2]!);
    }
    remap[i] = j;
  }
  let idx: Uint32Array<ArrayBufferLike> = Uint32Array.from(idx0.map((i) => remap[i]!));
  {
    const kept: number[] = [];
    for (let t = 0; t < idx.length; t += 3)
      if (idx[t] !== idx[t + 1] && idx[t + 1] !== idx[t + 2] && idx[t] !== idx[t + 2]) kept.push(idx[t]!, idx[t + 1]!, idx[t + 2]!);
    idx = Uint32Array.from(kept);
  }
  const source = idx.length / 3;
  let pos = Float32Array.from(P);
  let colW = Float32Array.from(C);
  if (source > o.triangles) {
    const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, colW, 3, [0.6, 0.6, 0.6], null, o.triangles * 3, 0.05, ["Prune"]);
    idx = out;
    if (idx.length / 3 > o.triangles * 1.05) {
      const [sl] = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, o.triangles * 3, 0.2);
      idx = sl;
    }
  }
  // the vertices used, compacted
  {
    const used = new Int32Array(pos.length / 3).fill(-1);
    const P2: number[] = [],
      C2: number[] = [];
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k]!;
      if (used[i]! < 0) {
        used[i] = P2.length / 3;
        P2.push(pos[3 * i]!, pos[3 * i + 1]!, pos[3 * i + 2]!);
        C2.push(colW[3 * i]!, colW[3 * i + 1]!, colW[3 * i + 2]!);
      }
      idx[k] = used[i]!;
    }
    pos = Float32Array.from(P2);
    colW = Float32Array.from(C2);
  }
  // turned (tilt about east, then about up), scaled to its height, stood on 0
  const tx = ((o.tiltX ?? 0) * Math.PI) / 180,
    tz = ((o.turn ?? 0) * Math.PI) / 180;
  let mz0 = Infinity,
    mz1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i]!,
      y = pos[i + 1]!,
      z = pos[i + 2]!;
    [y, z] = [y * Math.cos(tx) - z * Math.sin(tx), y * Math.sin(tx) + z * Math.cos(tx)];
    [x, y] = [x * Math.cos(tz) - y * Math.sin(tz), x * Math.sin(tz) + y * Math.cos(tz)];
    pos[i] = x;
    pos[i + 1] = y;
    pos[i + 2] = z;
    mz0 = Math.min(mz0, z);
    mz1 = Math.max(mz1, z);
  }
  const s = o.height / (mz1 - mz0);
  let cx0 = Infinity,
    cx1 = -Infinity,
    cy0 = Infinity,
    cy1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    cx0 = Math.min(cx0, pos[i]!);
    cx1 = Math.max(cx1, pos[i]!);
    cy0 = Math.min(cy0, pos[i + 1]!);
    cy1 = Math.max(cy1, pos[i + 1]!);
  }
  const sx = o.size ? o.size[0] / (cx1 - cx0) : s,
    sy = o.size ? o.size[1] / (cy1 - cy0) : s;
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (pos[i]! - (cx0 + cx1) / 2) * sx;
    pos[i + 1] = (pos[i + 1]! - (cy0 + cy1) / 2) * sy;
    pos[i + 2] = (pos[i + 2]! - mz0) * s + (o.lift ?? 0);
  }
  // the normals split at creases (faces within 40° share a vertex)
  const nt = idx.length / 3;
  const fn = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = idx[3 * t]!,
      b = idx[3 * t + 1]!,
      c = idx[3 * t + 2]!;
    const ux = pos[3 * b]! - pos[3 * a]!,
      uy = pos[3 * b + 1]! - pos[3 * a + 1]!,
      uz = pos[3 * b + 2]! - pos[3 * a + 2]!;
    const vx = pos[3 * c]! - pos[3 * a]!,
      vy = pos[3 * c + 1]! - pos[3 * a + 1]!,
      vz = pos[3 * c + 2]! - pos[3 * a + 2]!;
    // (area-weighted: the cross product unnormalised)
    fn[3 * t] = uy * vz - uz * vy;
    fn[3 * t + 1] = uz * vx - ux * vz;
    fn[3 * t + 2] = ux * vy - uy * vx;
  }
  const faces: number[][] = Array.from({ length: pos.length / 3 }, () => []);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) faces[idx[3 * t + k]!]!.push(t);
  const unit = (t: number) => {
    const l = Math.hypot(fn[3 * t]!, fn[3 * t + 1]!, fn[3 * t + 2]!) || 1;
    return [fn[3 * t]! / l, fn[3 * t + 1]! / l, fn[3 * t + 2]! / l];
  };
  const OP: number[] = [],
    ON: number[] = [],
    OC: number[] = [];
  const outIdx = new Uint32Array(idx.length);
  const cosMax = Math.cos((40 * Math.PI) / 180);
  for (let v = 0; v < faces.length; v++) {
    const clusters: { n: number[]; sum: number[]; ts: number[] }[] = [];
    for (const t of faces[v]!) {
      const u = unit(t);
      let cl = clusters.find((c) => c.n[0]! * u[0]! + c.n[1]! * u[1]! + c.n[2]! * u[2]! > cosMax);
      if (!cl) clusters.push((cl = { n: u, sum: [0, 0, 0], ts: [] }));
      for (let j = 0; j < 3; j++) cl.sum[j]! += fn[3 * t + j]!;
      cl.ts.push(t);
    }
    for (const cl of clusters) {
      const l = Math.hypot(...cl.sum) || 1;
      const id = OP.length / 3;
      OP.push(pos[3 * v]!, pos[3 * v + 1]!, pos[3 * v + 2]!);
      ON.push(cl.sum[0]! / l, cl.sum[1]! / l, cl.sum[2]! / l);
      OC.push(colW[3 * v]!, colW[3 * v + 1]!, colW[3 * v + 2]!);
      for (const t of cl.ts) for (let k = 0; k < 3; k++) if (idx[3 * t + k] === v) outIdx[3 * t + k] = id;
    }
  }
  M.raw(m, Float32Array.from(OP), Float32Array.from(ON), Float32Array.from(OC), outIdx);
  return { source, kept: nt };
}
