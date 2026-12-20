// The Oriental Pearl Tower (Shanghai, 1994): 468 m; three columns 9 m across between a lower sphere 50 m across (~68–118 m) and
// an upper one 45 m across (~250–295 m), five small spheres between them, the space module (14 m) at ~342 m, then the mast; three
// inclined legs from the ground to the lower sphere (Wikipedia, CTBUH).
import type { Mesh, V3 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "oriental-pearl-tower",
  name: "Oriental Pearl Tower",
  nameFr: "Tour de la Perle de l'Orient",
  place: "Shanghai, China",
  wikidata: "Q223207",
  osm: "way/40778038",
  at: { lat: 31.24194, lon: 121.49556 },
  heading: 0,
  fitZ: [0, 3],
  height: 468,
  sources:
    "CTBUH and Wikipedia: 468 m; lower sphere 50 m, upper sphere 45 m, space module 14 m at ~350 m, three 9 m columns, three inclined legs, five small spheres.",
  limits:
    "The sphere heights and the inclined legs' feet are approached; the base building, the glass skins' panels and the night lights are not drawn.",
  budget: 70_000,
  build,
};

function build(M: Mesh): void {
  const concrete = mat(M, "concrete", { rgb: [214, 210, 204] });
  const pearl = mat(M, "glass", { name: "pearl-pink", rgb: [178, 74, 132], rough: 0.2 });
  const steel = mat(M, "steel");
  const D = Math.PI / 180;
  // the three columns (r 4.5, on a circle of 11 m), 0 → 295 m; the central shaft above
  for (let k = 0; k < 3; k++) {
    const a = (90 + 120 * k) * D;
    M.tube(concrete, [11 * Math.cos(a), 11 * Math.sin(a), 0], [11 * Math.cos(a), 11 * Math.sin(a), 290], 4.5, 16);
  }
  M.tube(concrete, [0, 0, 285], [0, 0, 345], 5, 16, 4);
  // the inclined legs: from 45 m out, at the gaps between the columns, to the lower sphere's foot
  for (let k = 0; k < 3; k++) {
    const a = (30 + 120 * k) * D;
    const foot: V3 = [45 * Math.cos(a), 45 * Math.sin(a), 0];
    const head: V3 = [13 * Math.cos(a), 13 * Math.sin(a), 74];
    M.tube(concrete, foot, head, 3.6, 12, 3.2);
  }
  M.sphere(pearl, [0, 0, 93], 25, 36, 18);
  M.sphere(pearl, [0, 0, 272.5], 22.5, 36, 18);
  for (let k = 0; k < 5; k++) M.sphere(pearl, [0, 0, 150 + k * 18], 6.2, 16, 9);
  // the space module and its rings
  M.lathe(
    concrete,
    [
      [0, 334],
      [9, 334],
      [9, 336],
      [0, 336],
    ],
    24,
    { smoothAlong: false },
  );
  M.sphere(pearl, [0, 0, 342], 7, 24, 12);
  // the mast: narrowing tiers to the top
  const tiers: [number, number, number][] = [
    [349, 380, 3],
    [380, 410, 2.3],
    [410, 440, 1.6],
    [440, 468, 1],
  ];
  for (const [z0, z1, r] of tiers) M.tube(steel, [0, 0, z0], [0, 0, z1], r, 12, r * 0.8);
  for (const z of [380, 410, 440])
    M.lathe(
      steel,
      [
        [0, z - 1],
        [r1(z), z - 1],
        [r1(z), z + 1],
        [0, z + 1],
      ],
      12,
      { smoothAlong: false },
    );
}
const r1 = (z: number) => (z < 400 ? 3.8 : z < 430 ? 3 : 2.2);
