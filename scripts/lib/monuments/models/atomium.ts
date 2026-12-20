// The Atomium (Brussels, Expo 58): nine stainless-steel spheres 18 m across at the corners and the centre of a cube standing on
// one corner — an iron crystal's unit cell magnified 165 billion times (2.87 Å → 47.4 m a side) —, 102 m high, joined by tubes 3 m
// across along the cube's twelve edges and from its eight corners to its centre (atomium.be). Three bipods hold the three lower
// spheres; a short pylon carries the lowest.
import { type Mesh, type V3, add, cross, norm, scale, sub } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "atomium",
  name: "Atomium",
  nameFr: "Atomium",
  place: "Brussels, Belgium",
  wikidata: "Q180901",
  osm: "relation/19189218",
  at: { lat: 50.89496, lon: 4.34151 },
  // (its turn about the vertical is not read on its footprint: given)
  heading: 0,
  fitZ: [0, 102],
  height: 102,
  sources:
    "atomium.be and Wikipedia: 102 m high, nine spheres of 18 m, tubes of 3 m along the 12 edges and the 8 diagonals to the centre; cube side 2.87 Å × 1.65e11 ≈ 47.4 m.",
  limits:
    "The cube's turn about the vertical is approached; the spheres' triangular panels, windows and the pavilions at its foot are not drawn.",
  build,
};

function build(M: Mesh): void {
  const steel = mat(M, "stainless");
  const tubeM = mat(M, "steel");
  const glass = mat(M, "glassDark");
  const white = mat(M, "white");
  const e = 47.4,
    R = 9;
  const zTop = 102 - R;
  const diag = e * Math.sqrt(3);
  const zBot = zTop - diag;
  // the cube's frame: its body diagonal (1,1,1) up
  const w = norm([1, 1, 1]),
    u = norm([1, -1, 0]),
    v = cross(w, u);
  const P = (p: V3): V3 => [
    p[0] * u[0] + p[1] * u[1] + p[2] * u[2],
    p[0] * v[0] + p[1] * v[1] + p[2] * v[2],
    (zBot + zTop) / 2 + (p[0] * w[0] + p[1] * w[1] + p[2] * w[2]),
  ];
  const corners: V3[] = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) corners.push(P([(a * e) / 2, (b * e) / 2, (c * e) / 2]));
  const centre = P([0, 0, 0]);
  for (const c of [...corners, centre]) M.sphere(steel, c, R, 24, 14);
  // the top sphere's restaurant: a ring of windows
  const top = corners.reduce((a, b) => (b[2] > a[2] ? b : a));
  M.lathe(
    glass,
    [
      [R * 0.985, top[2] - 1.5],
      [R * 1.02, top[2] - 0.5],
      [R * 1.02, top[2] + 0.6],
      [R * 0.985, top[2] + 1.6],
    ],
    24,
    { smoothAlong: false },
  );
  const tube = (a: V3, b: V3) => {
    const d = norm(sub(b, a));
    M.tube(tubeM, add(a, scale(d, R * 0.8)), sub(b, scale(d, R * 0.8)), 1.5, 10);
  };
  for (let i = 0; i < 8; i++)
    for (let j = i + 1; j < 8; j++) {
      const dd = sub(corners[i]!, corners[j]!);
      if (Math.abs(Math.hypot(...dd) - e) < 0.1) tube(corners[i]!, corners[j]!);
    }
  for (const c of corners) tube(c, centre);
  // the lowest sphere's pylon, the three bipods under the three lower spheres
  const bottom = corners.reduce((a, b) => (b[2] < a[2] ? b : a));
  M.tube(white, [bottom[0], bottom[1], 0], [bottom[0], bottom[1], bottom[2] - R * 0.7], 2.2, 12);
  const low = corners.filter((c) => c !== bottom && c[2] < zBot + diag / 2 - 1);
  for (const c of low) {
    const out = norm([c[0] - bottom[0], c[1] - bottom[1], 0]);
    const side: V3 = [-out[1], out[0], 0];
    const top3 = sub(c, [0, 0, R * 0.8]);
    for (const s of [-1, 1]) {
      const foot = add(add([c[0], c[1], 0], scale(out, 6)), scale(side, s * 9));
      M.tube(white, foot, top3, 1.1, 8, 0.8);
    }
  }
}
