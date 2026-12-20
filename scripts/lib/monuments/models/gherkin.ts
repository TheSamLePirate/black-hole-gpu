// 30 St Mary Axe, "the Gherkin" (London, 2004): 180 m, 41 floors; round in plan, 49.3 m across at its foot, widest (56.15 m)
// at the 16th floor, narrowing to its glass lens; a steel diagrid; six spiralling light wells, their tinted glass the dark
// bands turning around it — each floor turned 5° from the one below (Foster + Partners; CTBUH).
import type { Mesh, P2 } from "../mesh";
import { mat } from "../parts";
import { twistedLathe } from "../parts-modern";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "gherkin",
  name: "30 St Mary Axe (The Gherkin)",
  nameFr: "30 St Mary Axe (le Cornichon)",
  place: "London, United Kingdom",
  wikidata: "Q191161",
  osm: "way/4959489",
  at: { lat: 51.51448, lon: -0.08026 },
  heading: 0,
  fitZ: [0, 3],
  height: 180,
  sources:
    "Foster + Partners and CTBUH: 180 m, 41 floors; 49.3 m across at the foot, 56.15 m at the 16th floor; six light wells spiralling 5° a floor; glass lens dome.",
  limits: "The diagrid's members are the facets of the surface; the radius at each floor is interpolated between the documented ones.",
  build,
};

function build(M: Mesh): void {
  const light = mat(M, "glass", { name: "gherkin-glass", rgb: [118, 150, 160], rough: 0.08 });
  const dark = mat(M, "glassDark", { rgb: [32, 40, 46] });
  const lens = mat(M, "glassBlue", { rgb: [80, 120, 140] });
  const prof: P2[] = [
    [24.65, 0],
    [26.4, 18],
    [27.6, 38],
    [28.07, 64],
    [27.7, 88],
    [26.2, 108],
    [23.4, 128],
    [19.2, 146],
    [14.6, 160],
    [10.4, 170],
  ];
  const floorH = 4.15;
  // a ring every two floors (the diagrid's nodes), the radius between the documented ones by a smooth curve
  const fine: P2[] = [];
  for (let z = 0; z <= 170.01; z += 2 * floorH * (170 / 2 / floorH / Math.round(170 / 2 / floorH))) {
    let k = 0;
    while (k + 2 < prof.length && prof[k + 1]![1] < z) k++;
    const [r0, z0] = prof[k]!,
      [r1, z1] = prof[k + 1]!;
    const t = Math.min(1, (z - z0) / (z1 - z0));
    fine.push([r0 + (r1 - r0) * (t * t * (3 - 2 * t) * 0.5 + t * 0.5), z]);
  }
  twistedLathe(
    M,
    (i) => (i % 8 < 2 ? dark : light),
    fine,
    48,
    (z) => (5 * z) / floorH,
    light,
  );
  // the lens on top
  twistedLathe(
    M,
    () => lens,
    [
      [10.4, 170],
      [8.2, 174.5],
      [5, 177.8],
      [2, 179.6],
      [0, 180],
    ],
    48,
    (z) => (5 * z) / floorH,
  );
}
