// The Space Shuttle's drag chute (docs/PLAN-NAVETTE-HELICOPTERES.md, N2), in the craft's mesh format for ship.ts ("TRFC", as the ejection's
// — scripts/build-eject.ts): procedural, from NASA's figures (Shuttle Crew Operations Manual, 2.14 — a 40 ft partially conical ribbon
// canopy, trailing 89.5 ft behind the orbiter), its ribbons blue, white and red.
//   bun scripts/build-shuttle-chute.ts      → assets/shuttle/chute.bin
// Metres, its origin where the riser leaves the tail's foot, streaming along −z: ship.ts scales x and y by how open it is.
// Material 92 (ship.wgsl: a flat paint, its sRGB colour in the UV — trfc.flat).

import { flat, mesh, type Mesh, quad, sub, cross, unit, mul, add, type V3, write } from "./lib/trfc";

const PAINT = 92;
const R = 6.1;
const SKIRT = -21.2;
const DEPTH = 6;
const JOIN = -9.5;
const GORES = 20;
const BLUE = flat(28, 52, 128),
  WHITE = flat(238, 236, 230),
  RED = flat(184, 32, 40),
  LINE = flat(214, 210, 198);

/** two crossed ribbons from a to b, w half wide: seen from anywhere */
function line(m: Mesh, a: V3, b: V3, w: number) {
  const u = unit(sub(b, a));
  for (const s of [
    [1, 0, 0],
    [0, 1, 0],
  ] as V3[]) {
    const c = mul(unit(cross(u, s)), w);
    quad(m, [sub(a, c), sub(b, c), add(b, c), add(a, c)], cross(u, c), PAINT, LINE);
  }
}

const m = mesh();
/** the canopy's surface: k around, t from the skirt (0) to its vent (1) — a dome flattened by its cone */
const P = (k: number, t: number): V3 => {
  const th = (2 * Math.PI * k) / GORES;
  // (each gore bulges a little between its seams)
  const r = R * Math.cos((t * Math.PI) / 2) ** 0.72 * (1 + 0.025 * Math.abs(Math.sin((GORES * th) / 2)));
  return [Math.cos(th) * r, Math.sin(th) * r, SKIRT - DEPTH * Math.sin((t * Math.PI) / 2)];
};
// (the ribbons: rings with the air's gaps between them; blue at the skirt, white, red about the vent)
const RINGS = 15;
for (let i = 0; i < RINGS; i++) {
  const t0 = (i / RINGS) * 0.94,
    t1 = t0 + (0.94 / RINGS) * 0.8;
  const paint = i < 5 ? BLUE : i < 10 ? WHITE : RED;
  for (let k = 0; k < GORES * 2; k++) {
    const q = [P(k / 2, t0), P((k + 1) / 2, t0), P((k + 1) / 2, t1), P(k / 2, t1)];
    const n = unit(cross(sub(q[1]!, q[0]!), sub(q[3]!, q[0]!)));
    quad(m, q, n, PAINT, paint); // (both its faces)
  }
}
// (the radial seams over the gaps, the suspension lines from the skirt, the riser)
for (let k = 0; k < GORES; k++) {
  for (let i = 0; i < 6; i++) line(m, P(k, (i / 6) * 0.94), P(k, ((i + 1) / 6) * 0.94), 0.03);
  line(m, [0, 0, JOIN], P(k, 0), 0.018);
}
line(m, [0, 0, 0], [0, 0, JOIN], 0.06);
await write("chute", m, "assets/shuttle", true);
