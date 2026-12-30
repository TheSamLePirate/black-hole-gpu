// The boats that lie at anchor (docs/PLAN-CE-QUI-FLOTTE.md F4), drawn as the other ships are (scripts/lib/hull-builder.ts):
//   - « yacht », the 12 m sailing boat with her sails stowed: the mainsail in its cover on the boom, the jib rolled on its stay, a bimini;
//   - « motorboat », an 8 m day boat: her windscreen, her console and seats, her sun awning, her outboard.
// Each with her line going down from the bow. In the ship's frame: x its left, y up (0 its waterline), z its bow.
//   bun scripts/build-boats.ts
import { Builder, M, write } from "./lib/hull-builder";

/** a straight bar from p to q, `w` across: two crossed ribbons, seen from every side */
function bar(b: Builder, p: number[], q: number[], w: number, mat: number) {
  const d = [0, 1, 2].map((i) => q[i]! - p[i]!);
  const l = Math.hypot(...d);
  const side = Math.abs(d[0]!) > 0.9 * l ? [0, 0, 1] : [1, 0, 0];
  const cross = (a: number[], c: number[]) => [a[1]! * c[2]! - a[2]! * c[1]!, a[2]! * c[0]! - a[0]! * c[2]!, a[0]! * c[1]! - a[1]! * c[0]!];
  const n = cross(d, side).map((x) => x / l);
  for (const u of [side, n]) {
    const at = (r: number[], k: number) => r.map((x, i) => x + (k * w * u[i]!) / 2);
    b.quad(at(p, -1), at(p, 1), at(q, 1), at(q, -1), mat);
    b.quad(at(q, -1), at(q, 1), at(p, 1), at(p, -1), mat);
  }
}

{
  const b = new Builder();
  const L = 12,
    B = 3.9;
  b.hull(L, B, -0.6, 1.1, M.white, 0.25);
  // (a blue line under her rail)
  b.box(-0.12, 0.12, -2.1, -0.5, -0.5, 0.9, M.navy);
  b.box(-0.08, 0.08, -1.4, -0.3, -L / 2 + 0.6, -L / 2 + 1.1, M.navy);
  // her coachroof, her cockpit's coamings, her hatches
  b.box(-1.15, 1.15, 1.1, 1.72, -1.2, 2.6, M.white, M.white, 0.18);
  b.windows(-1.08, 1.08, 1.3, 1.52, -0.8, 1.9);
  b.box(-1.45, -1.15, 1.1, 1.5, -5, -1.2, M.white);
  b.box(1.15, 1.45, 1.1, 1.5, -5, -1.2, M.white);
  b.box(-0.3, 0.3, 1.72, 1.78, 1.4, 2, M.glass);
  // the wheel's pedestal
  b.box(-0.12, 0.12, 1.1, 2, -4, -3.8, M.metal);
  b.box(-0.45, 0.45, 1.6, 2.3, -3.8, -3.76, M.metal);
  // her mast, two pairs of spreaders, her boom with the mainsail stowed on it in a blue cover
  const mz = 1.6;
  b.box(-0.09, 0.09, 1.1, 17, mz - 0.1, mz + 0.1, M.metal);
  for (const y of [6.6, 11.6]) b.box(-0.95, 0.95, y, y + 0.05, mz - 0.05, mz + 0.05, M.metal);
  b.box(-0.07, 0.07, 2.15, 2.32, -3.2, mz, M.metal);
  b.box(-0.17, 0.17, 2.32, 2.78, -3.1, mz - 0.12, M.navy, M.navy, 0.1);
  // her stays: the jib rolled on the fore one, the backstay, the shrouds
  bar(b, [0, 1.5, L / 2 - 0.35], [0, 16.3, mz + 0.12], 0.17, M.sail);
  bar(b, [0, 1.3, -L / 2 + 0.15], [0, 16.9, mz - 0.1], 0.03, M.metal);
  for (const x of [-1, 1]) {
    bar(b, [x * 1.75, 1.2, mz - 0.2], [x * 0.95, 11.6, mz], 0.03, M.metal);
    bar(b, [x * 0.95, 11.6, mz], [0, 16.6, mz], 0.03, M.metal);
    // her lifelines, their stanchions
    for (let z = -5.4; z < 5; z += 2) b.box(x * 1.62 - 0.02, x * 1.62 + 0.02, 1.1, 1.75, z, z + 0.04, M.metal);
    bar(b, [x * 1.62, 1.74, -5.4], [x * 1.62, 1.74, 2.6], 0.025, M.metal);
    bar(b, [x * 1.62, 1.74, 2.6], [x * 0.25, 1.95, 5.6], 0.025, M.metal);
  }
  // a bimini over her cockpit
  b.box(-1.35, 1.35, 3, 3.08, -4.9, -2.7, M.navy, M.navy, 0.05);
  for (const x of [-1.3, 1.3]) for (const z of [-4.8, -2.8]) b.box(x - 0.02, x + 0.02, 1.5, 3, z, z + 0.04, M.metal);
  // her line, down from the bow
  bar(b, [0, 1.25, L / 2 - 0.05], [0, -4, L / 2 + 5.5], 0.035, M.metal);
  await write("yacht", b.m);
}

{
  const b = new Builder();
  const L = 8,
    B = 2.7;
  b.hull(L, B, -0.38, 0.85, M.white, 0.22);
  // her foredeck and its cushion, her console, her windscreen raked back
  b.box(-0.95, 0.95, 0.85, 1.12, 0.9, 3, M.white, M.white, 0.12);
  b.box(-0.75, 0.75, 1.12, 1.2, 1.1, 2.7, M.accent, M.accent, 0.05);
  b.box(-0.62, 0.62, 0.85, 1.55, -0.1, 0.9, M.white, M.white, 0.08);
  b.box(-0.6, 0.6, 1.55, 2.0, 0.35, 0.62, M.glass, M.glass, 0.1);
  // the helm's seat, the stern's bench
  b.box(-0.55, 0.55, 0.85, 1.4, -1.15, -0.75, M.white);
  b.box(-0.55, 0.55, 1.4, 1.75, -1.2, -1.08, M.accent);
  b.box(-1.05, 1.05, 0.85, 1.25, -3.2, -2.6, M.white, M.accent, 0.03);
  // her awning on four posts
  b.box(-0.95, 0.95, 2.5, 2.57, -1.9, 0.7, M.white, M.white, 0.04);
  for (const x of [-0.85, 0.85]) for (const z of [-1.75, 0.5]) b.box(x - 0.025, x + 0.025, 0.85, 2.5, z, z + 0.05, M.metal);
  // her outboard: its cowl, its leg in the water
  b.box(-0.24, 0.24, 0.85, 1.5, -L / 2 - 0.6, -L / 2 - 0.05, M.navy, M.navy, 0.06);
  b.box(-0.09, 0.09, -0.6, 0.85, -L / 2 - 0.42, -L / 2 - 0.2, M.navy);
  // her bow rail, her line
  for (const x of [-1, 1]) bar(b, [x * 1.05, 1.35, 1.8], [x * 0.12, 1.55, 3.8], 0.03, M.metal);
  bar(b, [0, 1.05, L / 2 - 0.05], [0, -4, L / 2 + 5], 0.03, M.metal);
  await write("motorboat", b.m);
}
