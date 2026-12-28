// Build only. Orthographic depth maps of porous foliage from equal solid angles above the crown.
// A card is approximated by a small opaque disc (gaps between the leaves). No sun direction baked in.
import type { CrownLeaf } from "../src/vegetation/tree-model";

export function skyVisibility(leaves: readonly CrownLeaf[]): Float64Array {
  const size = 256,
    samples = 96;
  const depth = new Float64Array(size * size);
  const seen = new Float64Array(leaves.length);
  const pixels = new Int32Array(leaves.length);
  const z = new Float64Array(leaves.length);
  let extent = 0;
  for (const { p, s } of leaves) extent = Math.max(extent, Math.hypot(...p) + s);
  const scale = (size / 2 - 1) / Math.max(extent, 1e-6);
  for (let k = 0; k < samples; k++) {
    const up = (k + 0.5) / samples,
      side = Math.sqrt(1 - up * up);
    const az = k * Math.PI * (3 - Math.sqrt(5)),
      c = Math.cos(az),
      s = Math.sin(az);
    depth.fill(-Infinity);
    for (let i = 0; i < leaves.length; i++) {
      const leaf = leaves[i]!,
        [x, y, h] = leaf.p;
      const along = c * x + s * y;
      const u = size / 2 + scale * (c * y - s * x),
        v = size / 2 + scale * (side * h - up * along);
      const d = side * along + up * h;
      z[i] = d;
      pixels[i] = Math.round(v) * size + Math.round(u);
      const radius = leaf.s * scale * 0.32;
      for (let row = Math.ceil(v - radius); row <= v + radius; row++) {
        const half = Math.sqrt(Math.max(0, radius * radius - (row - v) ** 2));
        for (let col = Math.ceil(u - half); col <= u + half; col++) {
          const j = row * size + col;
          if (depth[j]! < d) depth[j] = d;
        }
      }
    }
    for (let i = 0; i < leaves.length; i++) if (depth[pixels[i]!]! <= z[i]!) seen[i] = seen[i]! + 1 / samples;
  }
  return seen;
}

// Retain each model's average leaf shade, including after clipping and quantisation.
// A..P are 16 steps of 8/255. The near mesh and the runtime impostor use the very same byte.
export function bakeSky(leaves: readonly CrownLeaf[]): string {
  const sky = skyVisibility(leaves);
  const mean = leaves.reduce((sum, l) => sum + l.shade, 0) / leaves.length;
  const values = leaves.map((l, i) => 0.3 * (l.shade - mean) + 0.48 * sky[i]!);
  // LOD 1 preferentially keeps exposed branch tips. Centre both subsets on the full crown
  // so dropping cards cannot introduce a systematic brightness step (notably palms).
  const code = new Array<string>(leaves.length);
  for (const kept of [true, false]) {
    const indices = leaves.flatMap((l, i) => ((l.keep1 ?? 0) > 0 === kept ? [i] : []));
    if (!indices.length) continue;
    const level = (i: number, bias: number) => Math.max(0, Math.min(15, ((values[i]! + bias) * 255 - 135) / 8));
    let lo = -1,
      hi = 2;
    const target = (mean * 255 - 135) / 8;
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2;
      if (indices.reduce((sum, i) => sum + level(i, mid), 0) < target * indices.length) lo = mid;
      else hi = mid;
    }
    // Carry the quantisation residual in growth order (at most half a step over a subset).
    let residual = 0;
    for (const i of indices) {
      const value = level(i, lo) + residual;
      const q = Math.round(value);
      code[i] = String.fromCharCode(65 + q);
      residual = value - q;
    }
  }
  return code.join("");
}
