// The Washington Monument (Washington, D.C.): a marble obelisk 169.05 m high (555 ft 5⅛ in, NPS), its shaft 16.80 m square at
// its foot (55 ft 1½ in) and 10.51 m (34 ft 5⅝ in) at 152.4 m (500 ft), its pyramidion 16.9 m (55 ft) to an aluminium tip; the
// marble's change of shade at 45 m (150 ft, the works stopped 1854–1879); two windows a face at the observation level (152 m −
// 10 m); the fifty flags in a ring around its foot on the mound (NPS).
import { type Mesh, rect } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "washington-monument",
  name: "Washington Monument",
  nameFr: "Washington Monument",
  place: "Washington, D.C., United States",
  wikidata: "Q178114",
  osm: "way/766761337",
  at: { lat: 38.88948, lon: -77.03528 },
  front: 0,
  fitZ: [45, 46],
  height: 169.05,
  sources:
    "NPS: 555 ft 5 1/8 in (169.05 m); shaft 55 ft 1 1/2 in square at its foot, 34 ft 5 5/8 in at 500 ft; pyramidion 55 ft; marble shade change at 150 ft; fifty flags around its foot.",
  limits: "The mound and its paths are the game's ground; the flags are still; the plaza step is 0.6 m.",
  build,
};

function build(M: Mesh): void {
  const lower = mat(M, "marble", { name: "marble-lower", rgb: [228, 222, 208], weather: 0.05 });
  const upper = mat(M, "marble", { name: "marble-upper", rgb: [236, 232, 222], weather: 0.04 });
  const tip = mat(M, "stainless", { name: "aluminium" });
  const dark = mat(M, "glassDark");
  const pole = mat(M, "steel");
  const flag = mat(M, "white", { name: "flag", rgb: [190, 60, 60], twoSided: true });
  const ft = 0.3048;
  const side = (z: number) => 16.8 + ((10.51 - 16.8) * z) / (500 * ft);
  const sq = rect(1, 1);
  // its foot: the plaza's step, then the shaft in two shades
  M.prism(M.mat({ name: "granite-plaza", rgb: [170, 164, 152], weather: 0.05 }), rect(26, 26), -0.5, 0.6);
  M.taper(lower, sq, [
    [0.6, side(0.6)],
    [45.7, side(45.7)],
  ]);
  M.taper(upper, sq, [
    [45.7, side(45.7)],
    [152.4, side(152.4)],
  ]);
  M.taper(upper, sq, [
    [152.4, side(152.4)],
    [165.8, 3.1],
    [169.0, 0.3],
  ]);
  M.taper(tip, sq, [
    [169.0, 0.3],
    [169.05, 0.001],
  ]);
  // the observation windows: two a face, 152.4 − 9 m
  for (const [dx, dy, sx, sy] of [
    [0, -1, 1, 0],
    [0, 1, 1, 0],
    [-1, 0, 0, 1],
    [1, 0, 0, 1],
  ] as const) {
    const z = 143.5,
      s = side(z) / 2 + 0.03;
    for (const o of [-1.4, 1.4]) {
      const cx = dx * s + sx * o,
        cy = dy * s + sy * o;
      M.box(dark, [cx - (sx ? 0.45 : 0.06), cy - (sy ? 0.45 : 0.06), z], [cx + (sx ? 0.45 : 0.06), cy + (sy ? 0.45 : 0.06), z + 1.1]);
    }
  }
  // the fifty flags, a ring of 37 m around it
  for (let k = 0; k < 50; k++) {
    const a = (2 * Math.PI * k) / 50;
    const x = 37 * Math.cos(a),
      y = 37 * Math.sin(a);
    M.tube(pole, [x, y, 0], [x, y, 9.1], 0.06, 6);
    const t = [-Math.sin(a), Math.cos(a)];
    M.box(
      flag,
      [x + Math.min(0, t[0]! * 2.4) - 0.01, y + Math.min(0, t[1]! * 2.4) - 0.01, 7.5],
      [x + Math.max(0, t[0]! * 2.4) + 0.01, y + Math.max(0, t[1]! * 2.4) + 0.01, 9],
    );
  }
}
