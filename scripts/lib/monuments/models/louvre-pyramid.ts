// The Louvre Pyramid (Paris, I. M. Pei, 1989): a glass pyramid 21.64 m high on a square base 35.42 m a side, its faces at about
// 51° (Khufu's slope), 603 rhombus and 70 triangular panes held by a steel lattice; around it the three small pyramids (north-north-east,
// east-south-east and south-south-west), its entrance on the west-north-west side, on the Louvre’s axis (Établissement public du
// musée du Louvre; Pei Cobb Freed). Its front (+y) is its entrance's side.
import type { Mesh, V3 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

const BASE = 35.42;
const H = 21.64;
const N = 18;

export const spec: MonumentSpec = {
  id: "louvre-pyramid",
  name: "Louvre Pyramid",
  nameFr: "Pyramide du Louvre",
  place: "Paris, France",
  wikidata: "Q13397",
  osm: "way/375076234",
  at: { lat: 48.861013, lon: 2.335854 },
  front: 291,
  // (the main pyramid alone: the small ones are their own OSM ways)
  fitZ: [5, 21],
  height: H,
  mask: "off",
  sources:
    "21.64 m high on a 35.42 m square, 603 rhombus and 70 triangular panes on a steel lattice; the three small pyramids 45.6 m from its centre at 21°, 111° and 201° (their OSM outlines); its entrance on the west-north-west, on the Louvre’s axis (291°) (Musée du Louvre; Pei Cobb Freed).",
  limits:
    "The lattice's cables and nodes are drawn as its main bars; the small pyramids' size is approached; the basins and fountains around are the game's ground.",
  build,
};

function build(M: Mesh): void {
  const glass = mat(M, "glassBlue", { name: "pyramid-glass", rgb: [118, 140, 152], rough: 0.05 });
  const steel = mat(M, "steelDark", { name: "pyramid-lattice", rgb: [96, 100, 106] });
  const stone = mat(M, "limestone", { name: "cour-napoleon-stone", rgb: [214, 206, 190], weather: 0.04 });
  const pyr = (cx: number, cy: number, b: number, h: number, bars: number) => {
    const c: V3[] = [
      [cx - b / 2, cy - b / 2, 0],
      [cx + b / 2, cy - b / 2, 0],
      [cx + b / 2, cy + b / 2, 0],
      [cx - b / 2, cy + b / 2, 0],
    ];
    const apex: V3 = [cx, cy, h];
    M.pyramid(
      glass,
      c.map((p) => [p[0], p[1]] as [number, number]),
      0,
      h,
      [cx, cy],
    );
    // its edges and its rhombus lattice, a little proud of the glass
    for (let f = 0; f < 4; f++) {
      const a = c[f]!,
        b2 = c[(f + 1) % 4]!;
      const out = outward(a, b2, apex, 0.06);
      M.beam(steel, add(a, out), add(apex, out), 0.22);
      M.beam(steel, add(a, out), add(b2, out), 0.3);
      for (let i = 1; i < bars; i++) {
        const s = i / bars;
        const q = lerp(a, b2, s);
        M.beam(steel, add(q, out), add(lerp(b2, apex, 1 - s), out), 0.08);
        M.beam(steel, add(q, out), add(lerp(a, apex, s), out), 0.08);
      }
    }
  };
  pyr(0, 0, BASE, H, N);
  // the three small pyramids (NNE, SSW, ESE: +x, −x, −y of the entrance side +y)
  for (const [x, y] of [
    [45.6, 0],
    [-45.6, 0],
    [0, -45.6],
  ] as [number, number][])
    pyr(x, y, 7.6, 4.6, 5);
  // the entrance's low glass canopy and its stone threshold
  M.box(stone, [-4.2, BASE / 2 - 0.2, 0], [4.2, BASE / 2 + 3.4, 0.15]);
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** a face's outward normal × d */
function outward(a: V3, b: V3, p: V3, d: number): V3 {
  const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    v: V3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return [(n[0] / l) * d, (n[1] / l) * d, (n[2] / l) * d];
}
