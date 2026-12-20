// The CN Tower (Toronto): 553.33 m (CTBUH); a concrete shaft on a Y of three hollow legs that close into a hexagonal core; the main
// pod (seven storeys: glass floor 342 m, LookOut 346 m, 360 Restaurant 351 m) on a white ring at ~334 m; the SkyPod at 447 m; the
// steel antenna, 102 m, from ~451 m to its top (cntower.ca).
import type { Mesh, P2 } from "../mesh";
import { mat } from "../parts";
import { yPlan } from "../parts-modern";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "cn-tower",
  name: "CN Tower",
  nameFr: "Tour CN",
  place: "Toronto, Canada",
  wikidata: "Q134883",
  osm: "way/32742038",
  at: { lat: 43.64256, lon: -79.38706 },
  // (its Y's turn is not read on a footprint as wide as long: given — one leg to the south, approached)
  heading: 0,
  fitZ: [0, 3],
  height: 553.3,
  sources:
    "CTBUH and cntower.ca: 553.33 m; main pod with glass floor (342 m), LookOut (346 m) and 360 Restaurant (351 m); SkyPod 447 m; antenna 102 m; Y-shaped base of three legs.",
  limits:
    "The legs' turn about the vertical, the pod's diameters and the antenna's sections are approached; the elevators' glass fronts and the base building are not drawn.",
  build,
};

function build(M: Mesh): void {
  const concrete = mat(M, "concrete", { rgb: [200, 196, 188] });
  const glass = mat(M, "glassDark");
  const white = mat(M, "white");
  const steel = mat(M, "steel");
  const red = mat(M, "red");
  // the Y legs, tapering into the core: arm length and width at heights
  const ys: [number, number, number][] = [
    [0, 31, 9.5],
    [60, 25, 8.5],
    [150, 19, 8],
    [250, 14, 7.6],
    [330, 9.5, 7.6],
  ];
  M.loft(
    concrete,
    ys.map(([z, L, w]) => yPlan(L, w, -90).map((p: P2) => [p[0], p[1], z] as [number, number, number])),
  );
  // the hexagonal core above the pod to the SkyPod
  const hex = (r: number, z: number) =>
    Array.from({ length: 6 }, (_, k) => [r * Math.cos((k * Math.PI) / 3), r * Math.sin((k * Math.PI) / 3), z] as [number, number, number]);
  M.loft(concrete, [hex(7.4, 330), hex(6.4, 440)]);
  // the main pod: its white ring of radomes, the glass floors, its roof
  M.lathe(
    white,
    [
      [0, 330],
      [8, 330],
      [17, 333],
      [21.5, 336.5],
      [21.5, 338.5],
      [17, 341],
      [0, 341],
    ],
    32,
    { smoothAlong: false },
  );
  M.lathe(
    glass,
    [
      [0, 341],
      [18.5, 341],
      [20, 343],
      [20, 349],
      [18.5, 351],
      [0, 351],
    ],
    32,
    { smoothAlong: false },
  );
  M.lathe(
    concrete,
    [
      [0, 351],
      [19, 351],
      [19, 352.5],
      [17.5, 353.5],
      [17.5, 356],
      [15, 359],
      [0, 359],
    ],
    32,
    { smoothAlong: false },
  );
  // the SkyPod
  M.lathe(
    concrete,
    [
      [0, 440],
      [7.2, 441],
      [9.5, 444],
      [9.5, 446],
      [0, 446],
    ],
    24,
    { smoothAlong: false },
  );
  M.lathe(
    glass,
    [
      [0, 446],
      [9.3, 446],
      [9.3, 449],
      [0, 449],
    ],
    24,
    { smoothAlong: false },
  );
  M.lathe(
    concrete,
    [
      [0, 449],
      [9, 449],
      [6, 452],
      [0, 452],
    ],
    24,
    { smoothAlong: false },
  );
  // the antenna: sections narrowing, its top red and white
  const ant: [number, number, number, number][] = [
    [452, 480, 3.4, 2.6],
    [480, 510, 2.6, 1.8],
    [510, 535, 1.8, 1.1],
  ];
  for (const [z0, z1, r0, r1] of ant) M.tube(steel, [0, 0, z0], [0, 0, z1], r0, 12, r1);
  for (let k = 0; k < 6; k++) M.tube(k % 2 ? white : red, [0, 0, 535 + k * 3], [0, 0, 538 + k * 3], 1.05 - k * 0.1, 10, 0.95 - k * 0.1);
  M.tube(steel, [0, 0, 553], [0, 0, 553.3], 0.35, 8, 0.1);
}
