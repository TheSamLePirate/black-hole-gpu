// A monument from a textured open-licence model (docs/MONUMENTS.md): its GLB (fetched by hand into assets/monument-sources/tex/,
// not in the repository) cut to the monument, simplified and its pictures baked into one square picture by Blender (bake.py,
// headless; the result kept in assets/monument-sources/baked/ under a key of its inputs), read back by the game's reader, turned,
// scaled to its documented height, stood on z = 0 and written as a GLB of its own: positions, normals, texture coordinates and
// that picture as KTX2 (KHR_texture_basisu, basisu's UASTC with its mips — the game's compressed array, 1024 px a layer).

import { createHash } from "node:crypto";
import { readGltf } from "../../../src/gis/gltf";

/** the open models fetched by hand (not in the repository; their credits beside them) */
export const SOURCES = new URL("../../../assets/monument-sources/", import.meta.url).pathname;

const BLENDER = process.env.BLENDER ?? "/Applications/Blender.app/Contents/MacOS/Blender";
const BASISU = process.env.BASISU ?? "basisu";
/** the Earth packs' encoding (scripts/build-earth-surface.ts), mips included */
const BASISU_FLAGS = ["-uastc", "-uastc_level", "1", "-uastc_rdo_l", "1.0", "-ktx2", "-ktx2_zstandard_level", "18", "-mipmap"];
const BAKE = new URL("./bake.py", import.meta.url).pathname;
const BAKED = `${SOURCES}baked/`;

export interface TexturedOptions {
  /** the source in assets/monument-sources/ (its .glb and .json), e.g. "tex/arc-0" */
  file: string;
  /** the triangles kept at most */
  triangles: number;
  /** the picture's side [px] (a power of two; the game draws 1024 at most) */
  px?: number;
  /** the source cut to the monument: faces whose centre is within these shares of its box [x0, x1, y0, y1, z0, z1] (east,
   * north, up, as read) — a capture's surroundings, a display base */
  crop?: [number, number, number, number, number, number];
  /** faces larger than this share of the source's box diagonal squared left out (a display plane, a backdrop) */
  maxFace?: number;
  /** the crease angle the normals are smoothed below [deg] */
  smooth?: number;
  /** its height once scaled [m] (its box's) */
  height: number;
  /** a turn about up after reading [deg, anticlockwise seen from above] — its front to +y */
  turn?: number;
  /** the model's up was another axis: a turn about east first [deg] */
  tiltX?: number;
  /** its footprint once turned [m east, m north]: the plan scaled to it, apart from the height */
  size?: [number, number];
}

/** Blender's bake of a source, kept under a key of its inputs (the source's bytes' size and time, the options, bake.py) */
async function baked(o: TexturedOptions): Promise<{ glb: Uint8Array; png: string }> {
  const src = `${SOURCES}${o.file}.glb`;
  const f = Bun.file(src);
  if (!(await f.exists())) throw new Error(`${o.file}: no source (assets/monument-sources/${o.file}.glb, fetched by hand)`);
  const opt = { triangles: o.triangles, px: o.px ?? 1024, crop: o.crop ?? null, maxFace: o.maxFace ?? null, smooth: o.smooth ?? 40 };
  const key = createHash("sha256")
    .update(`${f.size}:${f.lastModified}:${JSON.stringify(opt)}:`)
    .update(await Bun.file(BAKE).text())
    .digest("hex")
    .slice(0, 12);
  const out = `${BAKED}${o.file.replaceAll("/", "_")}-${key}.glb`;
  if (!(await Bun.file(out).exists())) {
    await Bun.$`mkdir -p ${BAKED}`;
    const p = Bun.spawnSync([BLENDER, "-b", "--factory-startup", "-P", BAKE, "--", src, out, JSON.stringify(opt)]);
    const log = new TextDecoder().decode(p.stdout);
    if (p.exitCode !== 0 || !(await Bun.file(out).exists()))
      throw new Error(`${o.file}: Blender's bake failed\n${log.slice(-2000)}${new TextDecoder().decode(p.stderr).slice(-1000)}`);
  }
  return { glb: new Uint8Array(await Bun.file(out).arrayBuffer()), png: out.replace(/\.glb$/, ".png") };
}

/** a PNG encoded to KTX2 (UASTC, mips), kept beside it */
async function ktx2(png: string): Promise<Uint8Array> {
  const out = png.replace(/\.png$/, ".ktx2");
  if (!(await Bun.file(out).exists())) await Bun.$`${BASISU} ${BASISU_FLAGS} -file ${png} -output_file ${out}`.quiet();
  return new Uint8Array(await Bun.file(out).arrayBuffer());
}

/** The monument's GLB (east, north, up [m] once read; its foot on z = 0) and what its source had. */
export async function texturedGlb(o: TexturedOptions, name: string): Promise<{ glb: Uint8Array; picture: number }> {
  const b = await baked(o);
  const g = await readGltf(b.glb);
  if (g.notes.length) throw new Error(`${o.file}: the baked model read with notes: ${[...g.notes].join("; ")}`);
  const pos = Float32Array.from(g.pos);
  const nrm = Float32Array.from(g.nrm);
  // turned (tilt about east, then about up)
  const tx = ((o.tiltX ?? 0) * Math.PI) / 180,
    tz = ((o.turn ?? 0) * Math.PI) / 180;
  const rot = (a: Float32Array, i: number) => {
    let x = a[i]!,
      y = a[i + 1]!,
      z = a[i + 2]!;
    [y, z] = [y * Math.cos(tx) - z * Math.sin(tx), y * Math.sin(tx) + z * Math.cos(tx)];
    [x, y] = [x * Math.cos(tz) - y * Math.sin(tz), x * Math.sin(tz) + y * Math.cos(tz)];
    a[i] = x;
    a[i + 1] = y;
    a[i + 2] = z;
  };
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    rot(pos, i);
    rot(nrm, i);
    for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k]!, pos[i + k]!)), (hi[k] = Math.max(hi[k]!, pos[i + k]!));
  }
  // scaled to its height (its plan to `size` when given), centred, stood on 0
  const s = o.height / (hi[2]! - lo[2]!);
  const sx = o.size ? o.size[0] / (hi[0]! - lo[0]!) : s,
    sy = o.size ? o.size[1] / (hi[1]! - lo[1]!) : s;
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (pos[i]! - (lo[0]! + hi[0]!) / 2) * sx;
    pos[i + 1] = (pos[i + 1]! - (lo[1]! + hi[1]!) / 2) * sy;
    pos[i + 2] = (pos[i + 2]! - lo[2]!) * s;
    // (the normals by the inverse scale: a plan stretched leans its walls' normals the other way)
    const nx = nrm[i]! / sx,
      ny = nrm[i + 1]! / sy,
      nz = nrm[i + 2]! / s;
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm[i] = nx / l;
    nrm[i + 1] = ny / l;
    nrm[i + 2] = nz / l;
  }
  const picture = await ktx2(b.png);
  return { glb: writeGlb(name, pos, nrm, g.uv, g.idx, picture), picture: picture.length };
}

/** The baked model drawn by Blender from four sides and above (look.py), one PNG a view: `${prefix}-0.png`… */
export async function lookAt(o: TexturedOptions, prefix: string, px = 360): Promise<string[]> {
  const b = await baked(o);
  const glb = b.png.replace(/\.png$/, ".glb");
  const p = Bun.spawnSync([
    BLENDER,
    "-b",
    "--factory-startup",
    "-P",
    new URL("./look.py", import.meta.url).pathname,
    "--",
    glb,
    prefix,
    String(px),
  ]);
  if (p.exitCode !== 0) throw new Error(`look.py failed for ${o.file}`);
  return [0, 1, 2, 3, 4].map((k) => `${prefix}-${k}.png`);
}

/** east, north, up → glTF (x east, y up, z south): one primitive, one material and its KTX2 picture; the normals and texture
 * coordinates quantized (KHR_mesh_quantization: bytes and shorts, normalised), the indices shorts when they fit */
function writeGlb(name: string, pos: Float32Array, nrm: Float32Array, uv: Float32Array, idx: Uint32Array, ktx: Uint8Array) {
  const n = pos.length / 3;
  const P = new Float32Array(n * 3),
    N = new Int8Array(n * 4),
    T = new Uint16Array(n * 2);
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const p = [pos[3 * i]!, pos[3 * i + 2]!, -pos[3 * i + 1]!];
    const q = [nrm[3 * i]!, nrm[3 * i + 2]!, -nrm[3 * i + 1]!];
    for (let k = 0; k < 3; k++) {
      P[3 * i + k] = p[k]!;
      N[4 * i + k] = Math.round(Math.max(-1, Math.min(1, q[k]!)) * 127);
      min[k] = Math.min(min[k]!, p[k]!);
      max[k] = Math.max(max[k]!, p[k]!);
    }
    for (let k = 0; k < 2; k++) T[2 * i + k] = Math.round(Math.max(0, Math.min(1, uv[2 * i + k]!)) * 65535);
  }
  const parts: Uint8Array[] = [];
  const views: object[] = [];
  let at = 0;
  const push = (b: Uint8Array, target?: number, byteStride?: number) => {
    const pad = (4 - (at % 4)) % 4;
    if (pad) parts.push(new Uint8Array(pad)), (at += pad);
    views.push({ buffer: 0, byteOffset: at, byteLength: b.length, ...(target ? { target } : {}), ...(byteStride ? { byteStride } : {}) });
    parts.push(b);
    at += b.length;
    return views.length - 1;
  };
  const I = n <= 65535 ? Uint16Array.from(idx) : Uint32Array.from(idx);
  const vP = push(new Uint8Array(P.buffer), 34962),
    vN = push(new Uint8Array(N.buffer), 34962, 4),
    vT = push(new Uint8Array(T.buffer), 34962),
    vI = push(new Uint8Array(I.buffer), 34963),
    vK = push(ktx);
  const body = new Uint8Array(at + ((4 - (at % 4)) % 4));
  let o = 0;
  for (const p of parts) body.set(p, o), (o += p.length);
  const json = {
    asset: { version: "2.0", generator: "black-hole-gpu scripts/build-gis-monuments.ts (Blender bake, basisu)" },
    extensionsUsed: ["KHR_texture_basisu", "KHR_mesh_quantization"],
    extensionsRequired: ["KHR_texture_basisu", "KHR_mesh_quantization"],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    materials: [
      {
        name: `${name}-baked`,
        pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.85 },
      },
    ],
    // (clamped at its edges: an atlas, its islands never repeated)
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    textures: [{ sampler: 0, extensions: { KHR_texture_basisu: { source: 0 } } }],
    images: [{ bufferView: vK, mimeType: "image/ktx2" }],
    accessors: [
      { bufferView: vP, componentType: 5126, count: n, type: "VEC3", min, max },
      { bufferView: vN, componentType: 5120, normalized: true, count: n, type: "VEC3" },
      { bufferView: vT, componentType: 5123, normalized: true, count: n, type: "VEC2" },
      { bufferView: vI, componentType: I instanceof Uint16Array ? 5123 : 5125, count: I.length, type: "SCALAR" },
    ],
    bufferViews: views,
    buffers: [{ byteLength: body.length }],
  };
  let js = new TextEncoder().encode(JSON.stringify(json));
  const jpad = (4 - (js.length % 4)) % 4;
  if (jpad) js = new Uint8Array([...js, ...new Array(jpad).fill(0x20)]);
  const glb = new Uint8Array(28 + js.length + body.length);
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, glb.length, true);
  dv.setUint32(12, js.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.set(js, 20);
  dv.setUint32(20 + js.length, body.length, true);
  dv.setUint32(24 + js.length, 0x004e4942, true);
  glb.set(body, 28 + js.length);
  return glb;
}
