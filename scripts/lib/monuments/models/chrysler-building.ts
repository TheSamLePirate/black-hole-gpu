// The Chrysler Building (New York, 1930): 318.9 m to its spire (CTBUH), 77 floors; a base on its lot (~62 × 59 m), setbacks to a
// square shaft, the eagle gargoyles at the 61st floor, then the crown of seven terraced radiating arches in Nirosta stainless steel
// with triangular windows, and the needle (William Van Alen; NYC LPC).
import { type Mesh, type P2, rect } from "../mesh";
import { mat } from "../parts";
import { strips } from "../parts-modern";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "chrysler-building",
  name: "Chrysler Building",
  nameFr: "Chrysler Building",
  place: "New York City, United States",
  wikidata: "Q11274",
  osm: "way/42500770",
  at: { lat: 40.75162, lon: -73.97546 },
  // (its square footprint: the model's +y to 42nd Street, south-south-west)
  front: 209,
  fitZ: [0, 3],
  height: 318.9,
  sources:
    "CTBUH and NYC LPC: 318.9 m, 77 floors; lot ~200 × 195 ft; eagles at the 61st floor; crown of seven radiating arches with triangular windows; spire (the 'vertex') 56 m.",
  limits:
    "The base's light courts and the many small setbacks are merged into four tiers; the crown's arches and windows are simplified; the eagles are blocks.",
  build,
};

function build(M: Mesh): void {
  const brick = mat(M, "white", { name: "white-brick", rgb: [214, 212, 204], weather: 0.04 });
  const dark = mat(M, "glassDark");
  const steel = mat(M, "stainless");
  const grey = mat(M, "slate", { rgb: [110, 112, 118] });
  const tiers: [number, number, number][] = [
    [0, 62, 61],
    [62, 98, 46],
    [98, 128, 40],
    [128, 238, 31],
  ];
  for (const [z0, z1, w] of tiers) {
    M.prism(brick, rect(w, w * 0.96), z0, z1);
    strips(M, dark, rect(w, w * 0.96), z0 + 3, z1 - 1.5, 3.1, 1.1, 0.1);
    // dark brick bands at each setback's top
    M.prism(grey, rect(w + 0.3, w * 0.96 + 0.3), z1 - 1.5, z1);
  }
  // the 61st floor's eagles: two at each corner
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      M.beam(steel, [sx * 15.5, sy * 14, 238], [sx * 19.5, sy * 14, 238.6], 1.6, 1.4);
      M.beam(steel, [sx * 14, sy * 15.5, 238], [sx * 14, sy * 19.5, 238.6], 1.6, 1.4);
    }
  // the crown: seven tiers of arches, each face an arched slab with its triangular windows
  let z = 238;
  for (let k = 0; k < 7; k++) {
    const s = 29 - k * 3.4;
    const h = 7.2;
    const r = s / 2;
    M.prism(steel, rect(s, s), z, z + h);
    const arch: P2[] = [[-r, 0]];
    for (let i = 0; i <= 12; i++) {
      const a = (Math.PI * i) / 12;
      arch.push([-r * Math.cos(a), h + r * 0.9 * Math.sin(a)]);
    }
    arch.push([r, 0]);
    for (let f = 0; f < 4; f++) {
      const a = (f * Math.PI) / 2;
      const c = Math.cos(a),
        si = Math.sin(a);
      // the face's frame: u along the face, the arch in the vertical plane at the face's distance
      const o: [number, number, number] = [c * (r + 0.01) * 0 + -si * 0 + c * r, si * r, z];
      M.slab(steel, arch, [], [o[0] - c * 0.7, o[1] - si * 0.7, o[2]], [-si, c, 0], [0, 0, 1], 0.7);
      // triangular windows radiating under the arch
      for (let w = 0; w < 5; w++) {
        const a0 = (Math.PI * (w + 0.5)) / 5;
        const R0 = r * 0.35,
          R1 = r * 0.78;
        const tri: P2[] = [
          [-R0 * Math.cos(a0), h + R0 * 0.9 * Math.sin(a0) - 1],
          [-R1 * Math.cos(a0 - 0.13), h + R1 * 0.9 * Math.sin(a0 - 0.13) - 1],
          [-R1 * Math.cos(a0 + 0.13), h + R1 * 0.9 * Math.sin(a0 + 0.13) - 1],
        ];
        M.slab(dark, tri, [], [o[0] + c * 0.02, o[1] + si * 0.02, o[2]], [-si, c, 0], [0, 0, 1], 0.12);
      }
    }
    z += h;
  }
  // the needle
  M.taper(steel, rect(1, 1), [
    [z, 6],
    [z + 8, 3.6],
    [318.9, 0.05],
  ]);
}
