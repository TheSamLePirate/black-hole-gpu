// The GIS viewer's glTF 2.0 reader (docs/PLAN-GIS-VIEWER-AAA.md G4-3D; Khronos glTF 2.0): a GLB (its JSON and binary chunks)
// or a .gltf (its buffers inline as data: URIs, or fetched by the caller), its default scene's nodes walked with their
// matrices (or translation, rotation, scale), each mesh's triangle primitives (strips and fans turned to triangles; points
// and lines noted) with their positions, normals and first texture coordinates — every component type, normalised or not
// (KHR_mesh_quantization) —, their materials (base colour factor and picture, KHR_materials_unlit, alpha mode, two-sided).
// Its axes: +Y up, +Z the asset's front, +X its left — turned to east, north, up with the front facing north. Compressed
// geometry (Draco, meshopt) is refused with its reason, never half-read. Pure.

import type { GisAnimation, GisChannel, GisClip } from "./animation";
import { det3, GIS_ANIM_GROUPS, IDENTITY, type GisMesh, MESH_LIMITS, MeshBuilder, MeshError, mul, normalMatrix, trs } from "./mesh";

const COMPONENTS: Record<number, { bytes: number; read: (d: DataView, o: number) => number; norm: number }> = {
  5120: { bytes: 1, read: (d, o) => d.getInt8(o), norm: 127 },
  5121: { bytes: 1, read: (d, o) => d.getUint8(o), norm: 255 },
  5122: { bytes: 2, read: (d, o) => d.getInt16(o, true), norm: 32767 },
  5123: { bytes: 2, read: (d, o) => d.getUint16(o, true), norm: 65535 },
  5125: { bytes: 4, read: (d, o) => d.getUint32(o, true), norm: 4294967295 },
  5126: { bytes: 4, read: (d, o) => d.getFloat32(o, true), norm: 1 },
};
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

type Json = Record<string, unknown>;
const arr = <T = Json>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
const obj = (x: unknown): Json => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : {});

/** Whether bytes are a GLB. */
export const isGlb = (b: Uint8Array) => b.length >= 12 && b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46;

/** A GLB's JSON and binary chunk. */
export function glbChunks(b: Uint8Array): { json: Json; bin: Uint8Array | null } {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (!isGlb(b)) throw new MeshError("not a GLB");
  if (d.getUint32(4, true) !== 2) throw new MeshError(`glTF version ${d.getUint32(4, true)} (2 is read)`);
  const total = Math.min(d.getUint32(8, true), b.length);
  let json: Json | null = null;
  let bin: Uint8Array | null = null;
  for (let o = 12; o + 8 <= total; ) {
    const len = d.getUint32(o, true),
      type = d.getUint32(o + 4, true);
    if (o + 8 + len > total) throw new MeshError("truncated GLB");
    const chunk = b.subarray(o + 8, o + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk)) as Json;
    else if (type === 0x004e4942 && !bin) bin = chunk;
    o += 8 + len + ((4 - (len % 4)) % 4);
  }
  if (!json) throw new MeshError("a GLB without its JSON");
  return { json, bin };
}

const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toBase64 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

/**
 * A .gltf's buffers held beside it (a relative or absolute URI: on its server, in its KMZ) put inside it as data URIs, so that
 * the file alone reads whole wherever it is read (a worker, offline from the kept bytes): `fetchBytes` a URI → its bytes, null
 * missing (left, noted by the reader). A GLB, or a .gltf without such buffers: as it is. The number of buffers fetched and missed.
 */
export async function inlineGltfBuffers(
  bytes: Uint8Array,
  fetchBytes: (uri: string) => Promise<Uint8Array | null>,
): Promise<{ bytes: Uint8Array; fetched: number; missing: number }> {
  const same = { bytes, fetched: 0, missing: 0 };
  let k = 0;
  while (k < bytes.length && bytes[k]! <= 0x20) k++;
  if (bytes[k] !== 0x7b) return same;
  let json: Json;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes)) as Json;
  } catch {
    return same;
  }
  const bufs = Array.isArray(json.buffers) ? (json.buffers as { uri?: unknown }[]) : [];
  let fetched = 0,
    missing = 0;
  for (const bf of bufs) {
    if (typeof bf.uri !== "string" || bf.uri.startsWith("data:")) continue;
    const b = await fetchBytes(bf.uri);
    if (!b) {
      missing++;
      continue;
    }
    bf.uri = `data:application/octet-stream;base64,${toBase64(b)}`;
    fetched++;
  }
  return fetched ? { bytes: new TextEncoder().encode(JSON.stringify(json)), fetched, missing } : { ...same, missing };
}

/**
 * A glTF read into a mesh (east, north, up [m]). `bytes`: a GLB, or a .gltf's text; `external`: a buffer or picture URI
 * relative to the file → its bytes (null: missing) for buffers; pictures by URI are left as references (`resolve`).
 */
export async function readGltf(
  bytes: Uint8Array | string,
  o: { external?: (uri: string) => Promise<Uint8Array | null>; resolve?: (uri: string) => string } = {},
): Promise<GisMesh> {
  let json: Json;
  let bin: Uint8Array | null = null;
  if (typeof bytes !== "string" && isGlb(bytes)) ({ json, bin } = glbChunks(bytes));
  else {
    try {
      json = JSON.parse(typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes)) as Json;
    } catch {
      throw new MeshError("not a glTF document");
    }
  }
  const asset = obj(json.asset);
  if (!String(asset.version ?? "").startsWith("2")) throw new MeshError(`glTF version ${String(asset.version ?? "?")} (2 is read)`);
  // (KHR_texture_basisu — PLAN-DRONE-AAA D4 —: its KTX2 pictures transcoded for the GPU, system/ktx2.ts; Draco and meshopt refused
  // with what to do — a drone scan decoded by the workshop, S6)
  for (const e of arr<string>(json.extensionsRequired))
    if (e !== "KHR_materials_unlit" && e !== "KHR_mesh_quantization" && e !== "KHR_texture_transform" && e !== "KHR_texture_basisu")
      throw new MeshError(
        `${e} not read (${/draco|meshopt/i.test(e) ? "compressed geometry: decode it first — glTF Transform, a drone scan through the workshop" : "a required extension"})`,
      );
  const B = new MeshBuilder();

  // the buffers
  const buffers: (Uint8Array | null)[] = [];
  for (const [i, bf] of arr(json.buffers).entries()) {
    const uri = typeof bf.uri === "string" ? bf.uri : null;
    if (!uri) buffers.push(i === 0 ? bin : null);
    else if (uri.startsWith("data:")) buffers.push(fromBase64(uri.slice(uri.indexOf(",") + 1)));
    else buffers.push(o.external ? await o.external(uri) : null);
  }
  const views = arr(json.bufferViews);
  const view = (i: number): { b: Uint8Array; stride: number } => {
    const v = obj(views[i]);
    const b = buffers[Number(v.buffer ?? -1)];
    if (!b) throw new MeshError("a buffer missing");
    const off = Number(v.byteOffset ?? 0),
      len = Number(v.byteLength ?? 0);
    if (off + len > b.length) throw new MeshError("a buffer view outside its buffer");
    return { b: b.subarray(off, off + len), stride: Number(v.byteStride ?? 0) };
  };
  const accessors = arr(json.accessors);
  /** An accessor's values, `n` a vertex (normalised integers to 0…1 / −1…1 when flagged). */
  const read = (i: number): { n: number; v: Float64Array } => {
    const a = obj(accessors[i]);
    const comp = COMPONENTS[Number(a.componentType)];
    const n = SIZE[String(a.type)];
    const count = Number(a.count ?? 0);
    if (!comp || !n) throw new MeshError("an accessor of unknown type");
    if (count > MESH_LIMITS.indices) throw new MeshError(`an accessor of ${count} values`);
    const out = new Float64Array(count * n);
    if (a.sparse) B.notes.add("sparse accessors (their base read)");
    if (a.bufferView === undefined) return { n, v: out };
    const { b, stride } = view(Number(a.bufferView));
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const step = stride || comp.bytes * n;
    const off = Number(a.byteOffset ?? 0);
    if (count && off + (count - 1) * step + comp.bytes * n > b.length) throw new MeshError("an accessor outside its view");
    const k = a.normalized ? comp.norm : 1;
    for (let q = 0; q < count; q++)
      for (let j = 0; j < n; j++) {
        const x = comp.read(d, off + q * step + j * comp.bytes);
        out[q * n + j] = k === 1 ? x : Math.max(x / k, -1);
      }
    return { n, v: out };
  };

  // the pictures and materials
  const images = arr(json.images);
  for (const im of images) {
    if (typeof im.uri === "string") {
      if (im.uri.startsWith("data:"))
        B.images.push({ bytes: fromBase64(im.uri.slice(im.uri.indexOf(",") + 1)), mime: im.uri.slice(5, im.uri.indexOf(";")) });
      else
        B.images.push({
          ref: o.resolve ? o.resolve(im.uri) : im.uri,
          ...(im.mimeType === "image/ktx2" || /\.ktx2$/i.test(im.uri) ? { mime: "image/ktx2" } : {}),
        });
    } else if (im.bufferView !== undefined)
      B.images.push({ bytes: view(Number(im.bufferView)).b.slice(), mime: String(im.mimeType ?? "image/png") });
    else B.images.push({});
  }
  const textures = arr(json.textures);
  const samplers = arr(json.samplers);
  // (glTF's wrap modes: 10497 REPEAT, 33071 CLAMP_TO_EDGE, 33648 MIRRORED_REPEAT)
  const wrapOf = (w: unknown) => (Number(w) === 33071 ? 1 : Number(w) === 33648 ? 2 : 0);
  for (const m of arr(json.materials)) {
    const pbr = obj(m.pbrMetallicRoughness);
    const f = arr<number>(pbr.baseColorFactor);
    const t = obj(pbr.baseColorTexture);
    const tex = t.index !== undefined ? obj(textures[Number(t.index)]) : {};
    // (a KTX2 picture: its source in KHR_texture_basisu — the plain source, when given too, a fallback for readers without it)
    const src = obj(obj(tex.extensions).KHR_texture_basisu).source ?? tex.source;
    const smp = tex.sampler !== undefined ? obj(samplers[Number(tex.sampler)]) : {};
    const wrap: [number, number] = [wrapOf(smp.wrapS ?? 10497), wrapOf(smp.wrapT ?? 10497)];
    if (t.texCoord) B.notes.add("pictures on a second texture coordinate set (the first used)");
    if (obj(t.extensions).KHR_texture_transform) B.notes.add("texture transforms (KHR_texture_transform) not applied");
    B.materials.push({
      colour: f.length === 4 ? [f[0]!, f[1]!, f[2]!, f[3]!] : [1, 1, 1, 1],
      image: src !== undefined ? Number(src) : undefined,
      wrap: wrap[0] || wrap[1] ? wrap : undefined,
      unlit: !!obj(m.extensions).KHR_materials_unlit,
      twoSided: !!m.doubleSided,
      blend: m.alphaMode === "BLEND",
      cutoff: m.alphaMode === "MASK" ? Number(m.alphaCutoff ?? 0.5) : undefined,
    });
  }
  // (a primitive without a material: glTF's default one, white — its vertex colours shown as they are, glTF 2.0 §3.9.6)
  const fallback = B.materials.length;
  B.materials.push({ colour: [1, 1, 1, 1] });

  // the scene's nodes
  const nodes = arr(json.nodes);
  const meshes = arr(json.meshes);
  const scenes = arr(json.scenes);
  const scene = obj(scenes[Number(json.scene ?? 0)]);
  let roots = arr<number>(scene.nodes);
  if (!scenes.length) {
    const children = new Set(nodes.flatMap((n) => arr<number>(n.children)));
    roots = nodes.map((_, i) => i).filter((i) => !children.has(i));
  }
  // (the animations — G4-3D, animations: animation.ts —: the nodes a channel moves; each such node a pose group of its own, the meshes
  // under it in it unless a deeper moved node takes them; the nodes walked kept, parents first, with their rest transforms)
  const moving = new Set<number>();
  for (const a of arr(json.animations))
    for (const ch of arr(a.channels)) {
      const tg = obj(ch.target);
      if (tg.node !== undefined && tg.path !== "weights") moving.add(Number(tg.node));
      if (tg.path === "weights") B.notes.add("morph target animations (weights) not played");
    }
  if (arr(json.skins).length) B.notes.add("skins (skeletal animation) not played: drawn at rest");
  const animNodes: GisAnimation["nodes"] = [];
  const animGroups: number[] = [];
  const mine = new Map<number, number>();
  // glTF (x left, y up, z front) → east, north, up with the front to the north: east = −x, north = z, up = y (a rotation:
  // the triangles' winding kept)
  const seen = new Set<number>();
  const walk = (i: number, parent: number[], depth: number, up: number, group: number) => {
    if (depth > MESH_LIMITS.depth || seen.has(i)) {
      B.notes.add("a node tree too deep or looping (cut)");
      return;
    }
    seen.add(i);
    const n = obj(nodes[i]);
    const tt = arr<number>(n.translation).length ? arr<number>(n.translation) : [0, 0, 0];
    const rr = arr<number>(n.rotation).length ? arr<number>(n.rotation) : [0, 0, 0, 1];
    const ss = arr<number>(n.scale).length ? arr<number>(n.scale) : [1, 1, 1];
    const local = arr<number>(n.matrix).length === 16 ? arr<number>(n.matrix) : trs(tt, rr, ss);
    const M = mul(parent, local);
    const me = animNodes.length;
    mine.set(i, me);
    animNodes.push({ parent: up, t: tt, r: rr, s: ss, m: arr<number>(n.matrix).length === 16 ? local : undefined });
    let g = group;
    if (moving.has(i)) {
      if (animGroups.length < GIS_ANIM_GROUPS) {
        animGroups.push(me);
        g = animGroups.length;
      } else B.notes.add(`over ${GIS_ANIM_GROUPS} moving nodes: the others moved with their parents`);
    }
    B.node = g;
    if (n.mesh !== undefined) primitives(obj(meshes[Number(n.mesh)]), M);
    for (const c of arr<number>(n.children)) walk(c, M, depth + 1, me, g);
    seen.delete(i);
  };
  const primitives = (mesh: Json, M: number[]) => {
    const N = normalMatrix(M);
    if (!N) return;
    // (a node mirrored — a negative scale —: its triangles' winding turned, glTF 2.0 §3.7.4)
    B.mirrored = det3(M) < 0;
    for (const p of arr(mesh.primitives)) {
      const mode = Number(p.mode ?? 4);
      if (mode < 4) {
        B.notes.add("points and lines of meshes (not drawn)");
        continue;
      }
      const at = obj(p.attributes);
      if (at.POSITION === undefined) continue;
      const P = read(Number(at.POSITION));
      const Nn = at.NORMAL !== undefined ? read(Number(at.NORMAL)) : null;
      const T = at.TEXCOORD_0 !== undefined ? read(Number(at.TEXCOORD_0)) : null;
      // (each vertex's colour: linear RGB or RGBA, floats or normalised integers)
      const Cc = at.COLOR_0 !== undefined ? read(Number(at.COLOR_0)) : null;
      const count = P.v.length / P.n;
      const base = B.vertices;
      for (let q = 0; q < count; q++) {
        const x = P.v[q * 3]!,
          y = P.v[q * 3 + 1]!,
          z = P.v[q * 3 + 2]!;
        const w = [
          M[0]! * x + M[4]! * y + M[8]! * z + M[12]!,
          M[1]! * x + M[5]! * y + M[9]! * z + M[13]!,
          M[2]! * x + M[6]! * y + M[10]! * z + M[14]!,
        ];
        let nn: number[] | null = null;
        if (Nn) {
          const a = Nn.v[q * 3]!,
            b = Nn.v[q * 3 + 1]!,
            c = Nn.v[q * 3 + 2]!;
          nn = [N[0]! * a + N[1]! * b + N[2]! * c, N[3]! * a + N[4]! * b + N[5]! * c, N[6]! * a + N[7]! * b + N[8]! * c];
          nn = [-nn[0]!, nn[2]!, nn[1]!];
        }
        B.vertex(
          [-w[0]!, w[2]!, w[1]!],
          nn,
          T ? [T.v[q * 2]!, T.v[q * 2 + 1]!] : null,
          Cc ? [Cc.v[q * Cc.n]!, Cc.v[q * Cc.n + 1]!, Cc.v[q * Cc.n + 2]!] : null,
        );
      }
      const ix = p.indices !== undefined ? read(Number(p.indices)).v : Float64Array.from({ length: count }, (_, k) => k);
      const mat = p.material !== undefined && Number(p.material) < fallback ? Number(p.material) : fallback;
      const tri = (a: number, b: number, c: number) => {
        if (a >= count || b >= count || c >= count) throw new MeshError("an index past its vertices");
        B.triangle(mat, base + a, base + b, base + c);
      };
      if (mode === 4) for (let k = 0; k + 2 < ix.length; k += 3) tri(ix[k]!, ix[k + 1]!, ix[k + 2]!);
      else if (mode === 5)
        for (let k = 0; k + 2 < ix.length; k++) k % 2 ? tri(ix[k + 1]!, ix[k]!, ix[k + 2]!) : tri(ix[k]!, ix[k + 1]!, ix[k + 2]!);
      else for (let k = 1; k + 1 < ix.length; k++) tri(ix[0]!, ix[k]!, ix[k + 1]!);
    }
  };
  for (const r of roots) walk(r, IDENTITY, 0, -1, 0);
  const mesh = B.finish();
  // the clips: their channels on the nodes walked, their samplers read (times ascending, values by path)
  if (animGroups.length) {
    const clips: GisClip[] = [];
    for (const [ai, a] of arr(json.animations).entries()) {
      const samplers = arr(a.samplers);
      const channels: GisChannel[] = [];
      let duration = 0;
      for (const ch of arr(a.channels)) {
        const tg = obj(ch.target);
        const path = tg.path === "translation" ? 0 : tg.path === "rotation" ? 1 : tg.path === "scale" ? 2 : -1;
        const node = mine.get(Number(tg.node));
        const sp = obj(samplers[Number(ch.sampler)]);
        if (path < 0 || node === undefined || sp.input === undefined || sp.output === undefined) continue;
        const interp = sp.interpolation === "STEP" ? 0 : sp.interpolation === "CUBICSPLINE" ? 2 : 1;
        const times = Float32Array.from(read(Number(sp.input)).v);
        const values = Float32Array.from(read(Number(sp.output)).v);
        const w = path === 1 ? 4 : 3;
        if (values.length < times.length * w * (interp === 2 ? 3 : 1)) {
          B.notes.add("an animation's channel with too few values (left out)");
          continue;
        }
        for (let k = 1; k < times.length; k++) if (times[k]! < times[k - 1]!) times[k] = times[k - 1]!;
        if (times.length) duration = Math.max(duration, times[times.length - 1]!);
        channels.push({ node, path: path as 0 | 1 | 2, interp: interp as 0 | 1 | 2, times, values });
      }
      if (channels.length) clips.push({ name: typeof a.name === "string" && a.name ? a.name : `#${ai}`, duration, channels });
    }
    if (clips.length) mesh.anim = { nodes: animNodes, groups: animGroups, clips };
    else mesh.nodeOf = undefined;
  }
  return mesh;
}
