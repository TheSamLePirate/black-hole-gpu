// Burj Khalifa (Dubai, 2010): 828 m (CTBUH), the tallest building; a buttressed core — a hexagonal core braced by three wings
// in a Y — whose wings step back in a spiral (26 setbacks) up to the last occupied floor (585.7 m), then the core's crown and the
// spire to the top (SOM, CTBUH). Silvered reflective glass with stainless-steel spandrels and vertical fins.
import type { Mesh, P2, V3 } from "../mesh";
import { mat } from "../parts";
import { yPlan } from "../parts-modern";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "burj-khalifa",
  name: "Burj Khalifa",
  nameFr: "Burj Khalifa",
  place: "Dubai, United Arab Emirates",
  wikidata: "Q12495",
  osm: "way/446646206",
  at: { lat: 25.19719, lon: 55.27415 },
  // (a three-armed footprint: its turn given — the arms at 185°, 305° and 65°, read on the footprint)
  heading: 5,
  fitZ: [0, 3],
  height: 828,
  sources:
    "CTBUH and SOM: 828 m to the tip, highest occupied floor 585.7 m, Y-shaped buttressed core with 26 spiralling setbacks; arms ~61 m from the centre, its podium wings ~88 m (OSM footprint).",
  limits:
    "The setbacks' heights are spread evenly in the spiral; the podiums, the wings' rounded nose detail and the façade fins are simplified into bands.",
  budget: 80_000,
  build,
};

function build(M: Mesh): void {
  const glass = mat(M, "glass", { name: "silver-glass", rgb: [120, 140, 158], rough: 0.1 });
  const steel = mat(M, "stainless");
  // the core (a hexagon of 13 m) up to its crown
  const hex = (r: number, z: number): V3[] =>
    Array.from(
      { length: 6 },
      (_, k) => [r * Math.cos((k * Math.PI) / 3 + Math.PI / 6), r * Math.sin((k * Math.PI) / 3 + Math.PI / 6), z] as V3,
    );
  // each wing: its length from the centre stepping down in its turn of the spiral, 26 setbacks from 120 m to 585 m
  const wingLen = [61, 61, 61];
  const steps: { z: number; wing: number }[] = [];
  for (let k = 0; k < 26; k++) steps.push({ z: 150 + ((585 - 150) * k) / 25, wing: k % 3 });
  const W = 27;
  const wingPoly = (k: number, L: number): P2[] => {
    const a = ((-90 + 120 * k) * Math.PI) / 180;
    const d: P2 = [Math.cos(a), Math.sin(a)],
      p: P2 = [-d[1], d[0]];
    const out: P2[] = [];
    // from the centre's back (inside the core) to the rounded nose
    out.push([p[0] * (-W / 2) - d[0] * 4, p[1] * (-W / 2) - d[1] * 4]);
    for (let s = 0; s <= 8; s++) {
      const t = -Math.PI / 2 + (Math.PI * s) / 8;
      out.push([
        d[0] * (L - W / 2 + (W / 2) * Math.cos(t)) + p[0] * (W / 2) * Math.sin(t),
        d[1] * (L - W / 2 + (W / 2) * Math.cos(t)) + p[1] * (W / 2) * Math.sin(t),
      ]);
    }
    out.push([p[0] * (W / 2) - d[0] * 4, p[1] * (W / 2) - d[1] * 4]);
    return out;
  };
  // the wings' segments between their setbacks, banded every 16 m
  const zPrev = [0, 0, 0];
  const segment = (k: number, z0: number, z1: number, L: number) => {
    if (L < 12) return;
    const poly = wingPoly(k, L);
    for (let z = z0; z < z1 - 0.01; z += 16) {
      const za = z,
        zb = Math.min(z1, z + 16);
      M.prism(glass, poly, za, zb - 0.8);
      M.prism(steel, poly, zb - 0.8, zb);
    }
  };
  for (const s of steps) {
    const k = s.wing;
    segment(k, zPrev[k]!, s.z, wingLen[k]!);
    zPrev[k] = s.z;
    wingLen[k] = Math.max(11, wingLen[k]! - 5.6);
  }
  // the core, banded, to 600 m; then its crown narrowing to the spire
  for (let z = 0; z < 600; z += 16)
    M.loft(z % 32 ? glass : glass, [hex(15, z), hex(15, Math.min(600, z + 15.2))]),
      M.loft(steel, [hex(15.2, Math.min(600, z + 15.2)), hex(15.2, Math.min(600, z + 16))]);
  const crown: [number, number, number][] = [
    [600, 640, 12.5],
    [640, 680, 10],
    [680, 720, 7.5],
  ];
  for (const [z0, z1, r] of crown) {
    M.loft(glass, [hex(r, z0), hex(r * 0.95, z1 - 2)]);
    M.loft(steel, [hex(r * 0.95 + 0.2, z1 - 2), hex(r * 0.8, z1)]);
  }
  // the spire: steel tube to 828 m, its fins at the crown
  M.tube(steel, [0, 0, 700], [0, 0, 760], 3.6, 12, 2.6);
  M.tube(steel, [0, 0, 760], [0, 0, 805], 2.6, 12, 1.4);
  M.tube(steel, [0, 0, 805], [0, 0, 828], 1.4, 10, 0.25);
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    M.beam(steel, [9 * Math.cos(a), 9 * Math.sin(a), 640], [2.2 * Math.cos(a), 2.2 * Math.sin(a), 780], 0.6, 1.2);
  }
  // the podium wings at its foot (the footprint's arms, ~88 m)
  M.prism(mat(M, "concreteWarm"), yPlan(88, 30, -90, 6), 0, 9);
}
