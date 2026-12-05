// The GIS viewer's examples (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, fourth lot): 3D objects set at their real place, packed as KMZ
// (a KML with its Model, the model beside it) in assets/gis-samples/ — the panel's « Examples » adds them as a file would be (kept
// in the project, offline). Their sources are not in the repository (their size): fetched by hand into assets/<folder>/ from the
// page named below, then this script. Each sample's place and pose are measured, and said where they come from.
//
//   bun scripts/build-gis-samples.ts
//
// Tour Eiffel — « Eiffel Tower model 3D with best quality » by shatlykxfree, CC BY 4.0
// (https://sketchfab.com/3d-models/eiffel-tower-model-3d-with-best-quality-c3391c293e70471e9a112f7855adcf2f), glTF 2.0:
//  - a speck 4 cm wide 12 units from the tower (node « archexteriors06_03_34_21 », its meshes 29 and 30) left out;
//  - the texture coordinates left out (no picture);
//  - its metal's colour the real tower's, approached — the « brun Tour Eiffel » painted since 1968 (bronze brown, three shades
//    lighter to the top: one here), sRGB (107, 90, 72) — in place of the model's gold (sRGB 180, 165, 118: seen golden in the game,
//    e2e gis-eiffel of 5 Dec 2026); its two black materials kept;
//  - the tower's foot centred on the origin, its lowest point at 0 (its box without the speck: 9.98 × 10.10 × 24.52 units);
//  - its place and pose from the BD TOPO (tile 15/16592/11272, 16 Nov 2026 — the tower is four « Tour, donjon » buildings stacked,
//    BATIMENT0000000000162699 its base): the base's four tips at N (−1.7, 85.9), E (85.3, 1.0), S (1.6, −86.3), W (−85.2, −2.4) m
//    from 48.85826° N 2.2945° E — the centre 0.45 m south of that point, the diagonals at −1.1° and 88.9° from north (the
//    model's at ±45°: heading 43.9°); the scale fitted on the four tips (their mean distance 85.7 m, the model's plinths' 84.4 m
//    at 12.2: 12.38 — its tip at 303.6 m; the real tower 300 m to its top terrace's roof, 330 m with its antennas).

import { crc32 } from "node:zlib";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = `${ROOT}assets/gis-samples/`;

interface Gltf {
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: { name?: string; children?: number[]; mesh?: number; matrix?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }[] }[];
  accessors: {
    bufferView?: number;
    byteOffset?: number;
    count: number;
    componentType: number;
    type: string;
    min?: number[];
    max?: number[];
  }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number }[];
  buffers: { uri?: string; byteLength: number }[];
  [k: string]: unknown;
}

const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

/** A glTF with its buffer → a GLB: the nodes in `drop` left out (from their parents), the attributes in `strip` too, the accessors
 *  still used packed into one buffer, a root node above the scene's moving it by `shift` (glTF's frame, y up). */
function toGlb(j: Gltf, bin: Uint8Array, o: { drop: string[]; strip: string[]; shift: [number, number, number] }): Uint8Array {
  const dropped = new Set(j.nodes.flatMap((n, i) => (o.drop.includes(n.name ?? "") ? [i] : [])));
  for (const n of j.nodes) if (n.children) n.children = n.children.filter((c) => !dropped.has(c));
  for (const m of j.meshes) for (const p of m.primitives) for (const a of o.strip) delete p.attributes[a];
  // the accessors still reached (from the nodes kept)
  const meshes = new Set<number>();
  const walk = (i: number) => {
    const n = j.nodes[i]!;
    if (n.mesh !== undefined) meshes.add(n.mesh);
    for (const c of n.children ?? []) walk(c);
  };
  for (const r of j.scenes[j.scene ?? 0]!.nodes) walk(r);
  const used = new Set<number>();
  for (const mi of meshes)
    for (const p of j.meshes[mi]!.primitives) {
      for (const a of Object.values(p.attributes)) used.add(a);
      if (p.indices !== undefined) used.add(p.indices);
    }
  // each accessor used into its own view, tightly packed, 4-byte aligned
  const parts: Uint8Array[] = [];
  const views: Gltf["bufferViews"] = [];
  let at = 0;
  const remap = new Map<number, number>();
  const accessors: Gltf["accessors"] = [];
  for (const ai of [...used].sort((a, b) => a - b)) {
    const a = j.accessors[ai]!;
    const v = j.bufferViews[a.bufferView!]!;
    const el = SIZE[a.type]! * BYTES[a.componentType]!;
    const stride = v.byteStride ?? el;
    const out = new Uint8Array(a.count * el);
    const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    for (let i = 0; i < a.count; i++) out.set(bin.subarray(base + i * stride, base + i * stride + el), i * el);
    const pad = (4 - (at % 4)) % 4;
    if (pad) parts.push(new Uint8Array(pad)), (at += pad);
    views.push({ buffer: 0, byteOffset: at, byteLength: out.length, ...(v.target ? { target: v.target } : {}) });
    parts.push(out);
    at += out.length;
    remap.set(ai, accessors.length);
    accessors.push({ ...a, bufferView: views.length - 1, byteOffset: 0 });
  }
  for (const m of j.meshes)
    for (const p of m.primitives) {
      for (const k of Object.keys(p.attributes)) p.attributes[k] = remap.get(p.attributes[k]!) ?? -1;
      if (p.indices !== undefined) p.indices = remap.get(p.indices);
    }
  // the meshes no node reaches: emptied (their accessors gone)
  j.meshes = j.meshes.map((m, i) => (meshes.has(i) ? m : { ...m, primitives: [] }));
  const scene = j.scenes[j.scene ?? 0]!;
  j.nodes.push({ name: "foot", children: scene.nodes, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...o.shift, 1] });
  scene.nodes = [j.nodes.length - 1];
  j.accessors = accessors;
  j.bufferViews = views;
  const body = new Uint8Array(at + ((4 - (at % 4)) % 4));
  let p = 0;
  for (const x of parts) body.set(x, p), (p += x.length);
  j.buffers = [{ byteLength: body.length }];
  let json = new TextEncoder().encode(JSON.stringify(j));
  const jpad = (4 - (json.length % 4)) % 4;
  json = new Uint8Array([...json, ...new Array(jpad).fill(0x20)]);
  const glb = new Uint8Array(12 + 8 + json.length + 8 + body.length);
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, glb.length, true);
  dv.setUint32(12, json.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.set(json, 20);
  dv.setUint32(20 + json.length, body.length, true);
  dv.setUint32(24 + json.length, 0x004e4942, true);
  glb.set(body, 28 + json.length);
  return glb;
}

/** The box of the positions the scene reaches (glTF's frame), the nodes in `drop` left out. */
function sceneBox(j: Gltf, bin: Uint8Array, drop: string[]): { min: number[]; max: number[] } {
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const mul = (a: number[], b: number[]) => {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r]! * b[c * 4 + k]!;
    return o;
  };
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  const walk = (i: number, P: number[]) => {
    const n = j.nodes[i]!;
    if (drop.includes(n.name ?? "")) return;
    const W = mul(P, n.matrix ?? I);
    if (n.mesh !== undefined)
      for (const p of j.meshes[n.mesh]!.primitives) {
        const a = j.accessors[p.attributes.POSITION!]!;
        const v = j.bufferViews[a.bufferView!]!;
        const stride = v.byteStride ?? 12;
        const dv = new DataView(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0));
        for (let k = 0; k < a.count; k++) {
          const x = dv.getFloat32(k * stride, true),
            y = dv.getFloat32(k * stride + 4, true),
            z = dv.getFloat32(k * stride + 8, true);
          for (let r = 0; r < 3; r++) {
            const q = W[r]! * x + W[4 + r]! * y + W[8 + r]! * z + W[12 + r]!;
            min[r] = Math.min(min[r]!, q);
            max[r] = Math.max(max[r]!, q);
          }
        }
      }
    for (const c of n.children ?? []) walk(c, W);
  };
  for (const r of j.scenes[j.scene ?? 0]!.nodes) walk(r, I);
  return { min, max };
}

/** A zip (deflated entries; the KMZ's). */
function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let at = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name);
    const packed = Bun.deflateSync(f.data, { level: 9 });
    const crc = crc32(f.data) >>> 0;
    const h = new Uint8Array(30 + name.length);
    const dv = new DataView(h.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(8, 8, true);
    dv.setUint16(12, 0x5021, true); // (a fixed date: 1 Jan 2020 — the same bytes from the same sources)
    dv.setUint32(14, crc, true);
    dv.setUint32(18, packed.length, true);
    dv.setUint32(22, f.data.length, true);
    dv.setUint16(26, name.length, true);
    h.set(name, 30);
    const c = new Uint8Array(46 + name.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true);
    cv.setUint16(14, 0x5021, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, packed.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, at, true);
    c.set(name, 46);
    local.push(h, packed);
    central.push(c);
    at += h.length + packed.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, at, true);
  const out = new Uint8Array(at + cdSize + 22);
  let p = 0;
  for (const x of [...local, ...central, end]) out.set(x, p), (p += x.length);
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** A KML placing one model (on the ground, its foot at its Location). */
function kml(o: { name: string; credit: string; lat: number; lon: number; heading: number; scale: number; href: string }): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>${esc(o.name)}</name>
  <Placemark>
    <name>${esc(o.name)}</name>
    <description>${esc(o.credit)}</description>
    <Model>
      <altitudeMode>clampToGround</altitudeMode>
      <Location><longitude>${o.lon}</longitude><latitude>${o.lat}</latitude><altitude>0</altitude></Location>
      <Orientation><heading>${o.heading}</heading><tilt>0</tilt><roll>0</roll></Orientation>
      <Scale><x>${o.scale}</x><y>${o.scale}</y><z>${o.scale}</z></Scale>
      <Link><href>${esc(o.href)}</href></Link>
    </Model>
  </Placemark>
</Document>
</kml>
`;
}

// ---------------------------------------------------------------- the Eiffel Tower
{
  const dir = `${ROOT}assets/eiffel_tower_model_3d_with_best_quality/`;
  const j = (await Bun.file(`${dir}scene.gltf`).json()) as Gltf;
  const bin = new Uint8Array(await Bun.file(`${dir}scene.bin`).arrayBuffer());
  const drop = ["archexteriors06_03_34_21"];
  const box = sceneBox(j, bin, drop);
  const size = box.max.map((v, i) => v - box.min[i]!);
  // (glTF's frame: y up — the foot's centre on x and z, its lowest point at 0)
  const shift: [number, number, number] = [-(box.min[0]! + box.max[0]!) / 2, -box.min[1]!, -(box.min[2]! + box.max[2]!) / 2];
  const lin = (c: number) => (c / 255) ** 2.2;
  const metal = (j.materials as { name?: string; pbrMetallicRoughness?: { baseColorFactor?: number[] } }[])[0]!;
  metal.pbrMetallicRoughness = { ...metal.pbrMetallicRoughness, baseColorFactor: [lin(107), lin(90), lin(72), 1] };
  const glb = toGlb(j, bin, { drop, strip: ["TEXCOORD_0"], shift });
  const credit =
    'This work is based on "Eiffel Tower model 3D with best quality" (https://sketchfab.com/3d-models/eiffel-tower-model-3d-with-best-quality-c3391c293e70471e9a112f7855adcf2f) by shatlykxfree (https://sketchfab.com/shatlykxfree) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). Placed from the BD TOPO (IGN, Licence Ouverte 2.0).';
  const doc = kml({ name: "Tour Eiffel", credit, lat: 48.858256, lon: 2.2945, heading: 43.9, scale: 12.38, href: "tour-eiffel.glb" });
  const kmz = zip([
    { name: "doc.kml", data: new TextEncoder().encode(doc) },
    { name: "tour-eiffel.glb", data: glb },
  ]);
  await Bun.write(`${OUT}tour-eiffel.kmz`, kmz);
  console.log(
    `tour-eiffel.kmz: ${(kmz.length / 1e6).toFixed(1)} MB (GLB ${(glb.length / 1e6).toFixed(1)} MB) — box ${size.map((v) => v.toFixed(2)).join(" × ")} units, ×12.38: ${(size[1]! * 12.38).toFixed(1)} m high`,
  );
}
