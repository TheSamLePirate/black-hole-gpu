// The Pantheon (Rome): a rotunda 43.3 m across inside and as high to its oculus (8.2 m), its walls about 6 m thick (the drum
// some 56 m across outside), its brick drum in three storeys of cornices, the dome's lower third in seven stepped rings, its
// lead-covered cap; before it the intermediate block with its own higher pediment, and the portico of sixteen Corinthian columns
// (eight across its front, two rows of four behind), their grey granite shafts 11.9 m and white marble bases and capitals
// (14.15 m in all), under a pediment some 33.1 m wide (MacDonald, The Pantheon; Wilson Jones, Principles of Roman Architecture).
// Its front (+y) is the portico's, facing north onto the Piazza della Rotonda.
import { circle, type Mesh, type P2, Rz } from "../mesh";
import { column, mat } from "../parts";
import type { MonumentSpec } from "../spec";

const R_OUT = 28;
const TOP = 43.3;

export const spec: MonumentSpec = {
  id: "pantheon",
  name: "Pantheon",
  nameFr: "Panthéon",
  place: "Rome, Italy",
  wikidata: "Q99309",
  osm: "relation/3374342",
  at: { lat: 41.89861, lon: 12.47687 },
  front: 0,
  height: TOP,
  sources:
    "Rotunda 43.3 m across inside and to the oculus (8.2 m across); walls about 6 m thick; seven stepped rings on the dome's foot; portico 33.1 × 15.6 m, sixteen Corinthian columns 14.15 m (granite shafts 11.9 m); facing north (MacDonald; Wilson Jones).",
  limits: "The inside is not modelled (the oculus is a dark disc); the brick's niches and the portico's inscription are left out.",
  build,
};

function build(M: Mesh): void {
  const brick = mat(M, "brick", { name: "roman-brick", rgb: [172, 136, 106], weather: 0.18 });
  const stucco = mat(M, "travertine", { name: "cornice", rgb: [206, 196, 176], weather: 0.14 });
  const lead = mat(M, "leadRoof", { name: "dome-lead", rgb: [118, 122, 124], weather: 0.08 });
  const granite = mat(M, "granite", { name: "column-granite", rgb: [128, 124, 122] });
  const marble = mat(M, "marble", { name: "portico-marble", rgb: [222, 214, 198], weather: 0.12 });
  const dark = mat(M, "dark");
  const n = 48;
  // the drum, its three storeys' cornices
  M.prism(brick, circle(R_OUT, n), 0, 24);
  for (const z of [12.3, 20.6]) M.prism(stucco, circle(R_OUT + 0.45, n), z, z + 0.8);
  M.prism(stucco, circle(R_OUT + 0.6, n), 23.2, 24.2);
  // the stepped rings, then the lead cap to the oculus's rim
  for (let k = 0; k < 7; k++) M.prism(brick, circle(R_OUT - 0.6 - k * 0.75, n), 24.2 + k * 0.85, 24.2 + (k + 1) * 0.85);
  const zc = 24.2 + 7 * 0.85;
  const rc = R_OUT - 0.6 - 6 * 0.75;
  // (the cap: a sphere through its foot and the oculus's rim)
  const zcen = (4.1 ** 2 + TOP ** 2 - rc ** 2 - zc ** 2) / (2 * (TOP - zc));
  const rs = Math.hypot(rc, zc - zcen);
  const a0 = Math.atan2(zc - zcen, rc),
    a1 = Math.atan2(TOP - zcen, 4.1);
  const cap: P2[] = [[0, zc]];
  for (let k = 0; k <= 10; k++) {
    const a = a0 + ((a1 - a0) * k) / 10;
    cap.push([rs * Math.cos(a), zcen + rs * Math.sin(a)]);
  }
  cap.push([0, TOP]);
  M.lathe(lead, cap, n);
  M.prism(dark, circle(4.1, 24), TOP - 0.05, TOP + 0.02);
  // the intermediate block and its higher pediment
  const bw = 34,
    by0 = R_OUT - 6,
    by1 = R_OUT + 5.5;
  M.box(brick, [-bw / 2, by0, 0], [bw / 2, by1, 24]);
  M.box(stucco, [-bw / 2 - 0.4, by0, 23.2], [bw / 2 + 0.4, by1 + 0.4, 24.2]);
  gableY(M, lead, -bw / 2, bw / 2, by0, by1 + 0.4, 24.2, 7.2);
  // the portico: its podium, sixteen columns, its entablature and pediment
  const py0 = by1,
    py1 = by1 + 15.6;
  const pw = 33.1;
  M.box(marble, [-pw / 2 - 0.5, py0, 0], [pw / 2 + 0.5, py1 + 0.6, 1.3]);
  const xs = Array.from({ length: 8 }, (_, k) => -pw / 2 + 1.6 + ((pw - 3.2) * k) / 7);
  const colAt = (x: number, y: number) => {
    column(M, granite, x, y, 1.3, 14.15, 0.75, { order: "corinthian", top: 0.86, sides: 14 });
    // (the white bases and capitals over the grey shafts)
    M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [x, y, 1.3] }, () => M.lathe(marble, ring(0.98, 0.5), 14));
    M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [x, y, 1.3 + 14.15 - 1.75] }, () => M.lathe(marble, bell(0.66, 1.05, 1.5), 14));
  };
  for (const x of xs) colAt(x, py1 - 1.2);
  for (const i of [0, 2, 5, 7]) {
    colAt(xs[i]!, py1 - 5.8);
    colAt(xs[i]!, py1 - 10.4);
  }
  const ze = 1.3 + 14.15;
  M.box(marble, [-pw / 2, py0, ze], [pw / 2, py1, ze + 2.2]);
  M.box(stucco, [-pw / 2 - 0.4, py0, ze + 2.2], [pw / 2 + 0.4, py1 + 0.4, ze + 3.0]);
  gableY(M, lead, -pw / 2 - 0.4, pw / 2 + 0.4, py0, py1 + 0.4, ze + 3.0, 6.6);
  // (its tympanum, marble, just inside the gable's end)
  M.slab(
    marble,
    [
      [-pw / 2 + 0.3, 0],
      [pw / 2 - 0.3, 0],
      [0, 6.3],
    ],
    [],
    [0, py1 + 0.45, ze + 3.0],
    [1, 0, 0],
    [0, 0, 1],
    0.3,
  );
}

/** a gabled roof with its ridge along y (over x0…x1, y0…y1) */
function gableY(M: Mesh, m: number, x0: number, x1: number, y0: number, y1: number, z0: number, rise: number): void {
  M.at(Rz(90), () => M.gable(m, y0, y1, -x1, -x0, z0, rise));
}
/** a base's torus approached */
function ring(r: number, h: number): P2[] {
  return [
    [0, 0],
    [r, 0],
    [r, h * 0.5],
    [r * 0.82, h],
    [0, h],
  ];
}
/** a capital's bell */
function bell(r0: number, r1: number, h: number): P2[] {
  return [
    [0, 0],
    [r0, 0],
    [r0 * 1.15, h * 0.4],
    [r1, h * 0.8],
    [r1 * 1.05, h],
    [0, h],
  ];
}
