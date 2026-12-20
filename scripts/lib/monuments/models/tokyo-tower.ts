// Tokyo Tower (1958): a steel lattice 332.9 m high in international orange and white (aviation markings), four legs spread on
// a square ~80 m across, the Main Deck at 150 m (two storeys), the Top Deck at 249.6 m, the antenna mast above; the FootTown
// building under the legs (tokyotower.co.jp, Wikipedia).
import { type Mesh, type V3, lerp3 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "tokyo-tower",
  name: "Tokyo Tower",
  nameFr: "Tour de Tokyo",
  place: "Tokyo, Japan",
  wikidata: "Q183536",
  osm: "relation/4247312",
  at: { lat: 35.65858, lon: 139.74543 },
  front: 0,
  fitZ: [0, 22],
  height: 332.9,
  sources:
    "tokyotower.co.jp and Wikipedia: 332.9 m; Main Deck 150 m, Top Deck 249.6 m; legs on a square of about 80 m; orange and white bands; FootTown four storeys under the legs.",
  limits: "The lattice is a simplified set of chords and braces; the band heights, the decks' outlines and FootTown are approached.",
  budget: 80_000,
  build,
};

/** the tower's half-width at a height (a curve through the documented spreads) */
function half(z: number): number {
  const keys: [number, number][] = [
    [0, 40],
    [40, 30],
    [100, 18.5],
    [150, 13],
    [200, 9],
    [250, 5.5],
    [253, 3.2],
  ];
  for (let k = 0; k + 1 < keys.length; k++) {
    const [z0, h0] = keys[k]!,
      [z1, h1] = keys[k + 1]!;
    if (z <= z1) return h0 + ((h1 - h0) * (z - z0)) / (z1 - z0);
  }
  return 3.2;
}

function build(M: Mesh): void {
  const orange = mat(M, "intlOrange", { rgb: [226, 74, 30] });
  const white = mat(M, "white");
  const glass = mat(M, "glassDark");
  const deck = mat(M, "white", { name: "deck", rgb: [214, 212, 206] });
  const foot = mat(M, "concreteWarm");
  // the bands, from the foot: orange and white alternating (the upper ones narrower)
  const bands = [0, 18, 60, 95, 125, 150, 165, 188, 205, 222, 240, 253, 265, 278, 290, 302, 312, 322, 333];
  const colourAt = (z: number) => {
    let k = 0;
    while (k + 1 < bands.length && z >= bands[k + 1]!) k++;
    return k % 2 ? white : orange;
  };
  const C = (z: number, c: number): V3 => {
    const h = half(z);
    const s = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ][c]!;
    return [s[0]! * h, s[1]! * h, z];
  };
  // levels of the lattice's panels
  const levels: number[] = [];
  for (let z = 0; z < 40; z += 10) levels.push(z);
  for (let z = 40; z < 253; z += 7.5) levels.push(z);
  levels.push(253);
  for (let k = 0; k + 1 < levels.length; k++) {
    const z0 = levels[k]!,
      z1 = levels[k + 1]!;
    const m = colourAt((z0 + z1) / 2);
    const wChord = 2.2 * (1 - z0 / 330) + 0.5;
    for (let c = 0; c < 4; c++) {
      const a0 = C(z0, c),
        a1 = C(z1, c);
      // each corner a leg of four tubes below 40 m (the legs apart), one chord above
      M.beam(m, a0, a1, wChord);
      const b0 = C(z0, (c + 1) % 4),
        b1 = C(z1, (c + 1) % 4);
      if (z0 >= 40) {
        M.beam(m, a0, b1, 0.5);
        M.beam(m, b0, a1, 0.5);
        M.beam(m, a1, b1, 0.6);
        // a mid chord on each face
        const m0 = lerp3(a0, b0, 0.5),
          m1 = lerp3(a1, b1, 0.5);
        M.beam(m, m0, m1, 0.45);
      } else {
        // the legs: each corner's leg braced inward
        const inner0 = lerp3(a0, [0, 0, z0], 0.22),
          inner1 = lerp3(a1, [0, 0, z1], 0.22);
        M.beam(m, inner0, inner1, wChord * 0.8);
        M.beam(m, a0, inner1, 0.5);
        M.beam(m, inner0, a1, 0.5);
      }
    }
  }
  // the arches between the legs, at 40 m
  for (let c = 0; c < 4; c++) {
    const a = C(40, c),
      b = C(40, (c + 1) % 4);
    const pts: V3[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const p = lerp3(a, b, t);
      pts.push([p[0], p[1], 20 + 20 * Math.sin(Math.PI * t) ** 0.5]);
    }
    for (let k = 0; k + 1 < pts.length; k++) M.beam(orange, pts[k]!, pts[k + 1]!, 1.2);
    M.beam(orange, a, b, 1.1);
  }
  // FootTown under the legs
  M.block(foot, 0, 0, 0, 62, 40, 19);
  M.block(glass, 0, -20.1, 2, 50, 0.4, 14);
  // the Main Deck (145–157 m) and the Top Deck (247–252 m)
  const ring = (z0: number, z1: number, w: number, m: number) => M.block(m, 0, 0, z0, w, w, z1 - z0);
  ring(144, 145.5, 38, deck);
  ring(145.5, 150.5, 37, glass);
  ring(150.5, 152, 38, deck);
  ring(152, 156, 34, glass);
  ring(156, 157.5, 35, deck);
  ring(246, 247.2, 17, deck);
  ring(247.2, 251.2, 16, glass);
  ring(251.2, 252.5, 17, deck);
  // the antenna mast: square lattice to 333 m
  const mast: [number, number, number][] = [
    [253, 290, 2.6],
    [290, 315, 1.8],
    [315, 333, 1],
  ];
  for (const [z0, z1, h] of mast) {
    const m = colourAt((z0 + z1) / 2);
    M.block(m, 0, 0, z0, 2 * h, 2 * h, z1 - z0);
  }
  for (const z of [262, 271, 284, 296, 308, 318, 327])
    M.block(colourAt(z + 0.1), 0, 0, z, z < 290 ? 6.6 : z < 315 ? 4.8 : 3, z < 290 ? 6.6 : z < 315 ? 4.8 : 3, 2.4);
}
