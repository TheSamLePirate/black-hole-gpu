// A photo against the view under it (PLAN-DRONE-AAA D3's alignment tool, D4's scan): how far apart they are on the screen.
// Each image sampled on a grid over the photo's box (luminance, its gradient's magnitude — light and season differ between a
// photo and the game's render, their edges less), then the normalised cross-correlation of the two gradient fields over every
// shift within ±reach cells: the best shift is the misalignment, its peak how alike they are. Pure, so its witnesses run as unit
// tests (tests/photo-align.test.ts): an image against itself (A/A) 0, against itself shifted, that shift found.
import type { Pixels } from "./png";

export interface Grid {
  w: number;
  h: number;
  /** the gradient's magnitude per cell */
  v: Float32Array;
  /** 1 where the cell is read (not under the panel, a bar…) */
  ok: Uint8Array;
}

/**
 * A screenshot's grid over a box [CSS px]: a cell every `step` CSS px, its luminance read at the image's scale `s` (image px per
 * CSS px); cells for which `skip(x, y)` is true (CSS px) left out. Its gradient by central differences.
 */
export function gridOf(
  img: Pixels,
  box: { x: number; y: number; w: number; h: number },
  s: number,
  step: number,
  skip?: (x: number, y: number) => boolean,
): Grid {
  const w = Math.floor(box.w / step),
    h = Math.floor(box.h / step);
  const L = new Float32Array(w * h),
    ok0 = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = box.x + (i + 0.5) * step,
        y = box.y + (j + 0.5) * step;
      if (skip?.(x, y)) continue;
      const X = Math.min(img.width - 1, Math.max(0, Math.round(x * s))),
        Y = Math.min(img.height - 1, Math.max(0, Math.round(y * s)));
      const k = (Y * img.width + X) * img.channels;
      L[j * w + i] = 0.2126 * img.data[k]! + 0.7152 * img.data[k + 1]! + 0.0722 * img.data[k + 2]!;
      ok0[j * w + i] = 1;
    }
  return gradOf({ w, h, v: L, ok: ok0 });
}

/** A luminance grid's gradient magnitude (a cell read where it and its four neighbours are) */
export function gradOf(g: Grid): Grid {
  const { w, h, v: L, ok: ok0 } = g;
  const v = new Float32Array(w * h),
    ok = new Uint8Array(w * h);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      if (!ok0[k] || !ok0[k - 1] || !ok0[k + 1] || !ok0[k - w] || !ok0[k + w]) continue;
      v[k] = Math.hypot(L[k + 1]! - L[k - 1]!, L[k + w]! - L[k - w]!);
      ok[k] = 1;
    }
  return { w, h, v, ok };
}

/** The normalised cross-correlation of a and b with b moved by (dx, dy) cells: a(x, y) against b(x + dx, y + dy). */
export function nccAt(a: Grid, b: Grid, dx: number, dy: number): { r: number; n: number } {
  let n = 0,
    sa = 0,
    sb = 0,
    saa = 0,
    sbb = 0,
    sab = 0;
  for (let j = 0; j < a.h; j++) {
    const jb = j + dy;
    if (jb < 0 || jb >= b.h) continue;
    for (let i = 0; i < a.w; i++) {
      const ib = i + dx;
      if (ib < 0 || ib >= b.w) continue;
      const ka = j * a.w + i,
        kb = jb * b.w + ib;
      if (!a.ok[ka] || !b.ok[kb]) continue;
      const x = a.v[ka]!,
        y = b.v[kb]!;
      n++;
      sa += x;
      sb += y;
      saa += x * x;
      sbb += y * y;
      sab += x * y;
    }
  }
  if (n < 50) return { r: -1, n };
  const cov = sab - (sa * sb) / n,
    va = saa - (sa * sa) / n,
    vb = sbb - (sb * sb) / n;
  return { r: va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : -1, n };
}

/** The best shift of b against a within ±reach cells (the view under the photo: where the photo's content lies in it). */
export function alignGrids(a: Grid, b: Grid, reach: number): { dx: number; dy: number; r: number; r0: number } {
  let best = { dx: 0, dy: 0, r: -2 };
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++) {
      const { r } = nccAt(a, b, dx, dy);
      if (r > best.r) best = { dx, dy, r };
    }
  return { ...best, r0: nccAt(a, b, 0, 0).r };
}
