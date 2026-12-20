// The Empire State Building (New York, 1931): 381 m to its roof, 443.2 m to its antenna's tip (CTBUH); on a lot of 424 × 187 ft
// (129 × 57 m), a five-storey base to the lot line, setbacks at the 6th, 21st, 25th, 30th, 72nd and 81st floors, the shaft to the
// 86th floor's observatory (320 m), the mooring mast's crown to the 102nd (373 m), the antenna. Indiana limestone with vertical
// stainless-steel mullions and dark windows in continuous strips (Shreve, Lamb & Harmon; NYC LPC).
import { type Mesh, rect } from "../mesh";
import { mat } from "../parts";
import { strips } from "../parts-modern";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "empire-state-building",
  name: "Empire State Building",
  nameFr: "Empire State Building",
  place: "New York City, United States",
  wikidata: "Q9188",
  osm: "way/34633854",
  at: { lat: 40.74852, lon: -73.98604 },
  // (the long axis along 34th Street; the model's +y to the north side, 34th Street)
  front: 29,
  fitZ: [0, 3],
  height: 443.2,
  sources:
    "CTBUH and NYC LPC: roof 381 m, antenna tip 443.2 m, 102 floors; lot 424 × 187 ft; five-storey base, setbacks at floors 6, 21, 25, 30, 72 and 81; 86th-floor observatory at 320 m; mooring mast to the 102nd floor (373 m).",
  limits: "The setbacks' outlines are rectangles (the real ones have recessed corners and wings); window strips are one a bay.",
  budget: 60_000,
  build,
};

function build(M: Mesh): void {
  const stone = mat(M, "limestone", { rgb: [204, 196, 178] });
  const dark = mat(M, "glassDark");
  const steel = mat(M, "stainless");
  const tiers: [number, number, number, number][] = [
    // z0, z1, width (x, along 34th Street), depth (y)
    [0, 24, 129, 57],
    [24, 84, 112, 52],
    [84, 100, 96, 48],
    [100, 118, 76, 46],
    [118, 278, 58, 40],
    [278, 310, 46, 34],
    [310, 320, 38, 28],
  ];
  for (const [z0, z1, w, d] of tiers) {
    M.prism(stone, rect(w, d), z0, z1);
    if (z1 - z0 > 12) strips(M, dark, rect(w, d), z0 + 3, z1 - 1.5, 3.2, 1.15, 0.12);
  }
  // the observatory's terrace parapet, the crown's set-back tiers, the mooring mast
  const crown: [number, number, number][] = [
    [320, 334, 24],
    [334, 344, 19],
    [344, 352, 15],
  ];
  for (const [z0, z1, s] of crown) {
    M.prism(stone, rect(s, s), z0, z1);
    strips(M, steel, rect(s, s), z0, z1 - 0.5, 2.2, 0.8, 0.2);
  }
  const oct = (r: number): [number, number][] =>
    Array.from({ length: 8 }, (_, k) => [r * Math.cos(((k + 0.5) * Math.PI) / 4), r * Math.sin(((k + 0.5) * Math.PI) / 4)]);
  M.prism(steel, oct(6.8), 352, 368);
  strips(M, dark, oct(6.8), 354, 366, 3, 1.2, 0.1);
  M.prism(stone, oct(5.6), 368, 373);
  M.taper(steel, oct(1), [
    [373, 5],
    [378, 3.4],
    [381, 2],
  ]);
  M.tube(steel, [0, 0, 381], [0, 0, 405], 1.6, 10, 1.1);
  M.tube(steel, [0, 0, 405], [0, 0, 443.2], 0.7, 8, 0.15);
}
