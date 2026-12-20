// The monuments' look at the build (docs/MONUMENTS.md): a GLB read by the game's reader, drawn by a small software rasteriser
// (z-buffer, the vertices' normals and colours, a sun and a sky) from four sides and above, into a PNG sheet — to judge a
// model's shape and proportions without the game. Not the game's light: its own materials and shadows are the pass's.
//
//   bun scripts/lib/monuments/preview.ts <model.glb> <out.png> [size]

import { crc32, deflateSync } from "node:zlib";
import { readGltf } from "../../../src/gis/gltf";
import type { GisMesh } from "../../../src/gis/mesh";

type V3 = [number, number, number];

function png(w: number, h: number, rgb: Uint8Array): Uint8Array {
  const raw = new Uint8Array((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)) >>> 0);
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array()),
  ];
  const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) all.set(p, o), (o += p.length);
  return all;
}

/** one view: the camera at `az` degrees (from north, clockwise) and `el` degrees up, looking at the model's box's middle */
function view(m: GisMesh, size: number, az: number, el: number, rgb: Uint8Array, ox: number, oy: number, W: number): void {
  const c: V3 = [(m.min[0] + m.max[0]) / 2, (m.min[1] + m.max[1]) / 2, (m.min[2] + m.max[2]) / 2];
  const ext = Math.hypot(m.max[0] - m.min[0], m.max[1] - m.min[1], m.max[2] - m.min[2]) / 2;
  const a = (az * Math.PI) / 180,
    e = (el * Math.PI) / 180;
  // (the camera's axes: f from the camera to the model)
  const f: V3 = [-Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), -Math.sin(e)];
  const r: V3 = [Math.cos(a), -Math.sin(a), 0];
  const u: V3 = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
  const dist = ext * 3.2;
  const eye: V3 = [c[0] - f[0] * dist, c[1] - f[1] * dist, c[2] - f[2] * dist];
  const fov = 1 / Math.tan((20 * Math.PI) / 180);
  const n = m.pos.length / 3;
  const sx = new Float32Array(n),
    sy = new Float32Array(n),
    sz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d: V3 = [m.pos[3 * i]! - eye[0], m.pos[3 * i + 1]! - eye[1], m.pos[3 * i + 2]! - eye[2]];
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    const x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2];
    const y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
    sx[i] = size / 2 + ((x / z) * fov * size) / 2;
    sy[i] = size / 2 - ((y / z) * fov * size) / 2;
    sz[i] = z;
  }
  const zb = new Float32Array(size * size).fill(Infinity);
  // the sky behind
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = 3 * ((oy + y) * W + ox + x);
      const t = y / size;
      rgb[k] = 150 + 60 * t;
      rgb[k + 1] = 180 + 45 * t;
      rgb[k + 2] = 215 + 25 * t;
    }
  const sun: V3 = (() => {
    const s: V3 = [0.45, -0.55, 0.7];
    const l = Math.hypot(...s);
    return [s[0] / l, s[1] / l, s[2] / l];
  })();
  const matOf = new Int32Array(m.idx.length / 3);
  for (const g of m.groups) for (let k = g.start / 3; k < (g.start + g.count) / 3; k++) matOf[k] = g.material;
  const toS = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2));
  for (let t = 0; t < m.idx.length / 3; t++) {
    const ia = m.idx[3 * t]!,
      ib = m.idx[3 * t + 1]!,
      ic = m.idx[3 * t + 2]!;
    if (sz[ia]! < 0.1 || sz[ib]! < 0.1 || sz[ic]! < 0.1) continue;
    const ax = sx[ia]!,
      ay = sy[ia]!,
      bx = sx[ib]!,
      by = sy[ib]!,
      cx = sx[ic]!,
      cy = sy[ic]!;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const mt = m.materials[matOf[t]!];
    // (back faces culled for single-sided materials: a front face's area positive here)
    if (area <= 0 && !mt?.twoSided) continue;
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
      y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
    const base = mt?.colour ?? [0.8, 0.8, 0.8, 1];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5,
          py = y + 0.5;
        const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = 1 / (w0 / sz[ia]! + w1 / sz[ib]! + w2 / sz[ic]!);
        const zi = y * size + x;
        if (z >= zb[zi]!) continue;
        zb[zi] = z;
        let N: V3 = [0, 0, 0];
        for (let k = 0; k < 3; k++) N[k] = w0 * m.nrm[3 * ia + k]! + w1 * m.nrm[3 * ib + k]! + w2 * m.nrm[3 * ic + k]!;
        const l = Math.hypot(...N) || 1;
        N = [N[0] / l, N[1] / l, N[2] / l];
        if (area < 0) N = [-N[0], -N[1], -N[2]];
        const ndl = Math.max(0, N[0] * sun[0] + N[1] * sun[1] + N[2] * sun[2]);
        const sky = 0.35 + 0.25 * N[2];
        const light = 1.05 * ndl + sky * 0.55;
        const k = 3 * ((oy + y) * W + ox + x);
        for (let ch = 0; ch < 3; ch++) {
          const vc = m.col ? w0 * m.col[3 * ia + ch]! + w1 * m.col[3 * ib + ch]! + w2 * m.col[3 * ic + ch]! : 1;
          rgb[k + ch] = toS(base[ch]! * vc * light);
        }
      }
  }
}

/** a sheet of five views (south-west, south-east, north-east, north-west, above) of a GLB */
export async function previewGlb(bytes: Uint8Array, size = 420): Promise<Uint8Array> {
  const m = await readGltf(bytes);
  const views: [number, number][] = [
    [200, 12],
    [135, 25],
    [20, 8],
    [300, 30],
    [180, 80],
  ];
  const W = size * views.length,
    H = size;
  const rgb = new Uint8Array(W * H * 3);
  views.forEach(([az, el], k) => view(m, size, az, el, rgb, k * size, 0, W));
  return png(W, H, rgb);
}

if (import.meta.main) {
  const [inp, out, sz] = Bun.argv.slice(2);
  if (!inp || !out) throw new Error("usage: preview.ts <model.glb> <out.png> [size]");
  const bytes = new Uint8Array(await Bun.file(inp).arrayBuffer());
  await Bun.write(out, await previewGlb(bytes, Number(sz ?? 420)));
}
