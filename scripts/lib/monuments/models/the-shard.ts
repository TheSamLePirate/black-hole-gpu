// The Shard (London, 2012): 309.6 m (CTBUH), 95 storeys; an irregular pyramid of eight sloping glass facets ("shards") that do
// not meet at the top — the last occupied floor at ~244 m, then the facets' splinters open to the sky up to 309.6 m (Renzo
// Piano). Its plan is its OSM outline (the facets' offsets read in it), tapered to its top.
import { type Mesh, type P2, type V3, ccw } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "the-shard",
  name: "The Shard",
  nameFr: "The Shard",
  place: "London, United Kingdom",
  wikidata: "Q18536",
  osm: "way/31110737",
  at: { lat: 51.50438, lon: -0.0864 },
  // (its plan drawn in the footprint's own east-north frame: no turn)
  heading: 0,
  fitZ: [0, 3],
  height: 309.6,
  sources:
    "CTBUH and Renzo Piano Building Workshop: 309.6 m, 95 storeys, highest occupied floor ~244 m, eight sloping facets; plan from its OSM outline (way 31110737).",
  limits:
    "The facets are planes from the outline's corners to a common point; their overlaps (the 'fractures'), the spire's open steelwork and the podium are simplified.",
  build,
};

// the OSM outline around its centroid [m east, m north] (way 31110737)
const PLAN_OSM: P2[] = [
  [20, -48],
  [2, -32],
  [-4, -26],
  [-24, -13],
  [-42, -1],
  [-41, 1],
  [-36, 12],
  [-31, 23],
  [-33, 25],
  [-21, 36],
  [-9, 46],
  [10, 36],
  [9, 33],
  [25, 18],
  [23, 12],
  [23, 5],
  [32, -2],
  [20, -18],
  [15, -14],
  [14, -16],
  [29, -29],
];
const PLAN = ccw(PLAN_OSM);
// its main corners (the facets' ends)
const CORNERS: P2[] = ccw([
  [20, -48],
  [-42, -1],
  [-31, 23],
  [-9, 46],
  [25, 18],
  [32, -2],
  [29, -29],
]);

function build(M: Mesh): void {
  const glass = mat(M, "glass", { name: "shard-glass", rgb: [150, 170, 188], rough: 0.06 });
  const frame = mat(M, "steelDark");
  const apex = 318;
  const k = (z: number) => 1 - z / apex;
  const ring = (z: number): V3[] => PLAN.map(([x, y]) => [x * k(z), y * k(z), z]);
  const levels = [0, 40, 80, 120, 160, 200, 244];
  M.loft(
    glass,
    levels.map((z) => ring(z)),
  );
  // floor lines every ~ 16 m (the facets' joints), slightly proud
  for (let z = 16; z < 244; z += 16) {
    const kk = k(z);
    M.loft(frame, [
      PLAN.map(([x, y]) => [x * (kk + 0.004), y * (kk + 0.004), z - 0.25] as V3),
      PLAN.map(([x, y]) => [x * (kk + 0.004), y * (kk + 0.004), z + 0.25] as V3),
    ]);
  }
  // the splinters: each facet carried on above the top floor as a blade of glass, each to its own height
  const tops = [309.6, 296, 302, 288, 306, 292, 299];
  for (let i = 0; i < CORNERS.length; i++) {
    const a = CORNERS[i]!,
      b = CORNERS[(i + 1) % CORNERS.length]!;
    const z0 = 236;
    const zt = tops[i]!;
    const pa: V3 = [a[0] * k(z0), a[1] * k(z0), z0],
      pb: V3 = [b[0] * k(z0), b[1] * k(z0), z0];
    // the blade's top: a point toward its facet's middle, on the facet's plane carried up
    const mid: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const pt: V3 = [mid[0] * k(zt) * 1.4, mid[1] * k(zt) * 1.4, zt];
    const n = (() => {
      const u: V3 = [pb[0] - pa[0], pb[1] - pa[1], 0];
      const l = Math.hypot(u[0], u[1]);
      return [u[1] / l, -u[0] / l] as P2;
    })();
    const t = 0.5;
    const off = (p: V3, s: number): V3 => [p[0] + n[0] * s, p[1] + n[1] * s, p[2]];
    // a thin triangular prism (outer face to the outside)
    const A = [off(pa, 0), off(pb, 0), off(pt, 0)];
    const B = [off(pa, -t), off(pb, -t), off(pt, -t)];
    M.face(glass, [A[0]!, A[1]!, A[2]!].reverse());
    M.face(glass, [B[0]!, B[1]!, B[2]!]);
    for (let e = 0; e < 3; e++) {
      const f = (e + 1) % 3;
      M.face(glass, [A[e]!, B[e]!, B[f]!, A[f]!].reverse());
    }
  }
}
