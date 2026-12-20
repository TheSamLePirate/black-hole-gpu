// Ahu Tongariki (Rapa Nui): the island's largest ahu, its platform about 100 m long beside Hotu Iti bay, re-erected 1992–1996;
// fifteen moai of Rano Raraku tuff in a row on it, from about 5.6 m to 8.7 m high (the tallest some 86 t), one wearing its red
// scoria pukao; their backs to the sea, they look inland (Cristino & Vargas, the Tongariki restoration; Van Tilburg).
// Its front (+y) is the side the moai face, its platform along x.
import { chamfered, type Mesh, type V3 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

const PLAT_H = 1.6;
const HEIGHTS = [5.6, 6.3, 5.9, 7.1, 6.6, 7.7, 7.0, 8.7, 7.3, 6.7, 7.5, 6.1, 6.9, 6.0, 6.4];
const PUKAO = 12;

export const spec: MonumentSpec = {
  id: "ahu-tongariki",
  name: "Ahu Tongariki",
  nameFr: "Ahu Tongariki",
  place: "Rapa Nui (Easter Island), Chile",
  wikidata: "Q3448354",
  osm: "way/221696391",
  at: { lat: -27.12575, lon: -109.27685 },
  front: 300,
  fitZ: [0, PLAT_H],
  height: PLAT_H + Math.max(...HEIGHTS),
  sources:
    "Its platform about 100 m long; fifteen moai from about 5.6 m to 8.7 m, one with its pukao; re-erected 1992–1996, facing inland with their backs to the sea (Cristino & Vargas; Van Tilburg).",
  limits:
    "The moai are stylised (heads, brows, noses, ears and hands approached, each one's own features not modelled); the fallen moai and the paved plaza before the ahu are left out.",
  build,
};

function build(M: Mesh): void {
  const tuff = mat(M, "tuff", { name: "rano-raraku-tuff", rgb: [112, 98, 84], weather: 0.22 });
  const basalt = mat(M, "basalt", { name: "ahu-basalt", rgb: [84, 80, 76], weather: 0.18 });
  const scoria = mat(M, "redOchre", { name: "pukao-scoria", rgb: [150, 74, 54], weather: 0.14 });
  // the platform: its sea wall, its top, its wings sloping down at both ends, the ramp of rounded stones behind the statues' front
  M.box(basalt, [-44, -3.2, 0], [44, 2.6, PLAT_H]);
  for (const s of [-1, 1]) M.loft(basalt, [wing(s, 0), wing(s, PLAT_H)]);
  M.loft(basalt, [
    [
      [-44, 2.6, 0],
      [44, 2.6, 0],
      [44, 9, 0],
      [-44, 9, 0],
    ],
    [
      [-44, 2.6, PLAT_H * 0.7],
      [44, 2.6, PLAT_H * 0.7],
      [44, 9, 0.05],
      [-44, 9, 0.05],
    ],
  ]);
  // the fifteen moai in a row, about 5.4 m apart
  HEIGHTS.forEach((h, k) => {
    const x = -37.8 + k * 5.4;
    moai(M, tuff, x, -0.3, PLAT_H, h, (k * 37) % 7);
    if (k === PUKAO) {
      const r = 0.2 * h * 0.62;
      M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [x, -0.3 - 0.02 * h, PLAT_H + h] }, () =>
        M.lathe(
          scoria,
          [
            [0, 0],
            [r, 0],
            [r * 1.05, 0.55 * r],
            [r * 0.9, 1.0 * r],
            [0, 1.0 * r],
          ],
          14,
        ),
      );
    }
  });
}

/** a wing of the platform: its outline at height z (falling away at its end) */
function wing(s: number, z: number): V3[] {
  const x0 = s * 44,
    x1 = s * (z > 0 ? 44.1 : 52);
  const ring: V3[] = [
    [x0, -3.2, z],
    [x1, -3.2, z === 0 ? 0 : z * 0.02],
    [x1, 2.6, z === 0 ? 0 : z * 0.02],
    [x0, 2.6, z],
  ];
  return s > 0 ? ring : ring.slice().reverse();
}

/** a moai: its body a loft of rounded sections facing +y (its brow, nose and chin forward), its ears and hands, h high from z0 */
function moai(M: Mesh, m: number, x: number, y: number, z0: number, h: number, seed: number): void {
  // [height share, width, depth, forward shift] of the statue's height
  const sec: [number, number, number, number][] = [
    [0, 0.4, 0.27, 0],
    [0.3, 0.42, 0.28, 0.005],
    [0.45, 0.4, 0.27, 0.01],
    [0.5, 0.33, 0.24, 0.02],
    [0.56, 0.3, 0.27, 0.05],
    [0.6, 0.29, 0.24, 0.035],
    [0.78, 0.29, 0.25, 0.03],
    [0.82, 0.3, 0.3, 0.055],
    [0.86, 0.29, 0.25, 0.03],
    [0.97, 0.27, 0.22, 0.015],
    [1.0, 0.25, 0.2, 0.01],
  ];
  const lean = 0.004 * (seed - 3);
  const rings: V3[][] = sec.map(([t, w, d, f]) =>
    chamfered(w * h, d * h, 0.32 * Math.min(w, d) * h).map(([px, py]) => [x + px + lean * t * h, y + py + f * h, z0 + t * h] as V3),
  );
  M.loft(m, rings);
  // the nose: a wedge down the face
  const fy = y + (0.24 / 2 + 0.035) * h;
  M.loft(m, [
    [
      [x - 0.05 * h, fy - 0.02 * h, z0 + 0.62 * h],
      [x + 0.05 * h, fy - 0.02 * h, z0 + 0.62 * h],
      [x, fy + 0.07 * h, z0 + 0.62 * h],
    ],
    [
      [x - 0.025 * h, fy - 0.02 * h, z0 + 0.8 * h],
      [x + 0.025 * h, fy - 0.02 * h, z0 + 0.8 * h],
      [x, fy + 0.015 * h, z0 + 0.8 * h],
    ],
  ]);
  // the long ears and the hands along the belly
  for (const s of [-1, 1]) {
    M.box(m, [x + s * 0.145 * h - 0.02 * h, y - 0.03 * h, z0 + 0.6 * h], [x + s * 0.145 * h + 0.02 * h, y + 0.05 * h, z0 + 0.84 * h]);
    M.beam(m, [x + s * 0.2 * h, y + 0.05 * h, z0 + 0.42 * h], [x + s * 0.05 * h, y + 0.13 * h, z0 + 0.3 * h], 0.05 * h, 0.04 * h);
  }
}
