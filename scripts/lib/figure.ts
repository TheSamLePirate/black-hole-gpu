// The procedural meshes' people and lines (scripts/build-eject.ts, scripts/build-heli-gear.ts): a figure standing in its suit, its vest and its
// helmet, a limb, a body part turned about the vertical, a line seen from anywhere — in material 92 (ship.wgsl: a flat paint, trfc.flat).

import { box, flat, lathe, mark, type Mesh, quad, transform, type V3 } from "./trfc";

export const PAINT = 92;
export const VISOR = flat(28, 30, 34);
export const BLACK = flat(30, 30, 32);
/** what one wears: the F-35's pilot; the Shuttle's crew — the orange pressure suit, its white helmet, its dark harness */
export type Look = { suit: [number, number]; vest: [number, number]; helmet: [number, number] };
export const F35: Look = { suit: flat(104, 112, 86), vest: flat(70, 74, 60), helmet: flat(86, 90, 96) };
export const CREW: Look = { suit: flat(232, 92, 24), vest: flat(48, 54, 48), helmet: flat(232, 232, 228) };

/** a lathe about the vertical (built along z, turned so z is up) — a body part */
export function upright(m: Mesh, y0: number, y1: number, prof: [number, number][], seg: number, uv: [number, number], at: V3 = [0, 0, 0]) {
  const from = mark(m);
  lathe(m, y0, y1, prof, seg, PAINT, uv);
  // (z → y, y → −z, then placed)
  transform(
    m,
    from,
    (p) => [p[0] + at[0], p[2] + at[1], -p[1] + at[2]],
    (n) => [n[0], n[2], -n[1]],
  );
}

/** a cylinder from a to b, radius r */
export function limb(m: Mesh, a: V3, b: V3, r: number, uv: [number, number], seg = 8) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...d);
  const z: V3 = [d[0] / L, d[1] / L, d[2] / L];
  const t: V3 = Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x0: V3 = [t[1] * z[2] - t[2] * z[1], t[2] * z[0] - t[0] * z[2], t[0] * z[1] - t[1] * z[0]];
  const xl = Math.hypot(...x0);
  const x: V3 = [x0[0] / xl, x0[1] / xl, x0[2] / xl];
  const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const from = mark(m);
  lathe(
    m,
    0,
    L,
    [
      [0, r],
      [1, r * 0.9],
    ],
    seg,
    PAINT,
    uv,
  );
  transform(
    m,
    from,
    (p) => [
      a[0] + x[0] * p[0] + y[0] * p[1] + z[0] * p[2],
      a[1] + x[1] * p[0] + y[1] * p[1] + z[1] * p[2],
      a[2] + x[2] * p[0] + y[2] * p[1] + z[2] * p[2],
    ],
    (n) => [x[0] * n[0] + y[0] * n[1] + z[0] * n[2], x[1] * n[0] + y[1] * n[1] + z[1] * n[2], x[2] * n[0] + y[2] * n[1] + z[2] * n[2]],
  );
}

/** a line (a suspension line, a riser): two thin crossed ribbons — seen from anywhere */
export function line(m: Mesh, a: V3, b: V3, w: number, uv: [number, number]) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...d) || 1;
  const u: V3 = [d[0] / L, d[1] / L, d[2] / L];
  for (const s of [[1, 0, 0] as V3, [0, 0, 1] as V3]) {
    const c0: V3 = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]];
    const cl = Math.hypot(...c0) || 1;
    const c: V3 = [(c0[0] / cl) * w, (c0[1] / cl) * w, (c0[2] / cl) * w];
    quad(
      m,
      [
        [a[0] - c[0], a[1] - c[1], a[2] - c[2]],
        [b[0] - c[0], b[1] - c[1], b[2] - c[2]],
        [b[0] + c[0], b[1] + c[1], b[2] + c[2]],
        [a[0] + c[0], a[1] + c[1], a[2] + c[2]],
      ],
      c0,
      PAINT,
      uv,
    );
  }
}

/** a pilot standing (his boots at `at`, facing z); `arms`: his hands raised to the risers (under a canopy) or down */
export function pilot(m: Mesh, at: V3, arms: "up" | "down", { suit: SUIT, vest: VEST, helmet: HELMET }: Look = F35) {
  const [x, y, z] = at;
  for (const s of [1, -1]) limb(m, [x + 0.11 * s, y + 0.02, z], [x + 0.12 * s, y + 0.86, z], 0.085, SUIT);
  // (boots)
  for (const s of [1, -1])
    box(m, [x + 0.05 * s - 0.06, y, z - 0.06], [x + 0.05 * s + 0.06 + 0.06 * s * 0, y + 0.12, z + 0.16], PAINT, BLACK);
  upright(
    m,
    0.84,
    1.5,
    [
      [0, 0.17],
      [0.4, 0.2],
      [0.85, 0.22],
      [1, 0.12],
    ],
    12,
    SUIT,
    [x, y, z],
  );
  // (the vest, the harness)
  upright(
    m,
    1.05,
    1.42,
    [
      [0, 0.215],
      [1, 0.228],
    ],
    12,
    VEST,
    [x, y, z],
  );
  // (the helmet, its visor)
  upright(
    m,
    1.5,
    1.82,
    [
      [0, 0.1],
      [0.3, 0.145],
      [0.75, 0.13],
      [1, 0.02],
    ],
    12,
    HELMET,
    [x, y, z],
  );
  box(m, [x - 0.1, y + 1.6, z + 0.1], [x + 0.1, y + 1.7, z + 0.14], PAINT, VISOR);
  for (const s of [1, -1]) {
    const sh: V3 = [x + 0.24 * s, y + 1.42, z];
    if (arms === "up") limb(m, sh, [x + 0.3 * s, y + 2.05, z + 0.04], 0.055, SUIT);
    else limb(m, sh, [x + 0.28 * s, y + 0.82, z + 0.04], 0.055, SUIT);
  }
}
