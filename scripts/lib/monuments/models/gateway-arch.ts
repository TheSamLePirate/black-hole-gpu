// The Gateway Arch (St. Louis): a weighted catenary of stainless steel, 630 ft (192.0 m) high and 630 ft wide between the outer
// faces of its legs (NPS fact sheet). Its centroid curve is Saarinen's and Severud's published equation
// y = fc / (Qb/Qt − 1) · (cosh(A·x/L) − 1) from the top, fc = 625.0925 ft, Qb = 1262.6651 ft², Qt = 125.1406 ft², L = 299.2239 ft,
// A = arccosh(Qb/Qt); its section an equilateral triangle whose area follows Q = Qt·cosh(A·x/L): 54 ft a side at the feet, 17 ft at
// the top.
import type { Mesh, V3 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "gateway-arch",
  name: "Gateway Arch",
  nameFr: "Gateway Arch",
  place: "St. Louis, Missouri, United States",
  wikidata: "Q2027162",
  // (OSM maps it as a node: its place and heading given — the legs north and south, the arch's face to the river, east)
  at: { lat: 38.624647, lon: -90.184766 },
  heading: 90,
  height: 192,
  sources:
    "NPS Gateway Arch fact sheet (630 ft high and wide, equilateral-triangle section 54 ft at the base, 17 ft at the top, stainless steel skin); the weighted-catenary centroid equation (fc 625.0925 ft, Qb 1262.6651 ft², Qt 125.1406 ft², L 299.2239 ft).",
  limits:
    "The section's turn about the curve (a flat face to the outside, an edge to the inside) is assumed; the legs' foundations, the museum under the grounds and the trams are not drawn.",
  build,
};

function build(M: Mesh): void {
  const steel = mat(M, "stainless");
  const ft = 0.3048;
  const fc = 625.0925,
    Qb = 1262.6651,
    Qt = 125.1406,
    L = 299.2239;
  const A = Math.acosh(Qb / Qt);
  const yOf = (x: number) => fc - (fc / (Qb / Qt - 1)) * (Math.cosh((A * x) / L) - 1);
  const sideOf = (x: number) => Math.sqrt((4 * Qt * Math.cosh((A * x) / L)) / Math.sqrt(3));
  // (samples denser near the feet, where the curve turns least but the section changes most: even in arc length is enough)
  const N = 140;
  const rings: V3[][] = [];
  for (let k = 0; k <= N; k++) {
    const x = -L + (2 * L * k) / N;
    const c: V3 = [x * ft, 0, yOf(x) * ft];
    const dx = 1e-3;
    const tx = 2 * dx,
      tz = (yOf(x + dx) - yOf(x - dx)) * 1;
    const tl = Math.hypot(tx, tz);
    const t: V3 = [tx / tl, 0, tz / tl];
    // outward (the extrados' side) and across
    const n: V3 = [-t[2], 0, t[0]];
    const b: V3 = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]];
    const s = sideOf(x) * ft;
    const r = s / (2 * Math.sqrt(3));
    const P = (a: number, bb: number): V3 => [c[0] + n[0] * a + b[0] * bb, c[1] + n[1] * a + b[1] * bb, c[2] + n[2] * a + b[2] * bb];
    rings.push([P(r, -s / 2), P(r, s / 2), P(-2 * r, 0)]);
  }
  // (the feet: the rings at y = 0 cut flat — the curve's ends are at y = 0 already, the section's corners a little under: lifted)
  for (const ring of [rings[0]!, rings.at(-1)!]) for (const p of ring) p[2] = Math.max(p[2], 0) - 0.5;
  M.loft(steel, rings);
}
