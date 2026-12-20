// The Petronas Twin Towers (Kuala Lumpur, 1998): 451.9 m (CTBUH), 88 floors; each tower on an eight-pointed star of two squares
// with arcs in its inner corners (Cesar Pelli), stepping in at its upper floors to a crown and a pinnacle; a round 44-storey
// "bustle" beside each; the double-deck skybridge at floors 41–42 (170 m), 58.4 m long, on its inverted V of legs; stainless steel
// and glass in horizontal bands. Their footprint (OSM, both towers and bustles) sets them: centres ~108 m apart.
import type { Mesh, P2 } from "../mesh";
import { glassShaft, mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "petronas-towers",
  name: "Petronas Twin Towers",
  nameFr: "Tours jumelles Petronas",
  place: "Kuala Lumpur, Malaysia",
  wikidata: "Q83063",
  osm: "way/279944536",
  at: { lat: 3.15796, lon: 101.71176 },
  // (the towers on a line at 50°, the bustles to its north-west: the model's +y)
  front: 320,
  fitZ: [0, 3],
  height: 451.9,
  sources:
    "CTBUH: 451.9 m, 88 floors; skybridge at floors 41–42 (170 m), 58.4 m long; Pelli's eight-pointed star plan with filled corners, ~46 m across; 44-storey circular annexes; centres and annexes read on the OSM footprint.",
  limits: "The setbacks' heights and the pinnacles' rings are approached; the podium (Suria KLCC) is not drawn.",
  budget: 90_000,
  build,
};

/** the tower's plan: eight points and eight arcs between them, radius R */
function plan(R: number): P2[] {
  const out: P2[] = [];
  const D = Math.PI / 180;
  for (let k = 0; k < 8; k++) {
    const a = 22.5 + 45 * k;
    const pt = (deg: number, r: number): P2 => [r * Math.cos(deg * D), r * Math.sin(deg * D)];
    out.push(pt(a, R));
    out.push(pt(a + 9, 0.79 * R));
    out.push(pt(a + 16, 0.86 * R));
    out.push(pt(a + 22.5, 0.885 * R));
    out.push(pt(a + 29, 0.86 * R));
    out.push(pt(a + 36, 0.79 * R));
  }
  return out;
}

function build(M: Mesh): void {
  const glass = mat(M, "glass", { name: "petronas-glass", rgb: [92, 112, 124], rough: 0.1 });
  const steel = mat(M, "stainless");
  const circle = (r: number, n = 28): P2[] =>
    Array.from({ length: n }, (_, k) => [r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n)]);
  for (const cx of [-54, 54]) {
    M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [cx, 0, 0] }, () => {
      const tiers: [number, number, number][] = [
        [0, 252, 23],
        [252, 300, 20.5],
        [300, 330, 17.5],
        [330, 350, 14.5],
        [350, 365, 11],
      ];
      for (const [z0, z1, R] of tiers) {
        glassShaft(M, glass, steel, plan(R), z0, z1, { floor: 4, every: 2, bandH: 1.4, proud: 0.3 });
        M.prism(steel, plan(R + 0.4), z1 - 0.6, z1 + 0.6);
      }
      // the crown: rings narrowing, then the pinnacle with its orb
      const rings: [number, number, number][] = [
        [365, 372, 8.5],
        [372, 378, 6.5],
        [378, 384, 4.8],
        [384, 390, 3.4],
      ];
      for (const [z0, z1, r] of rings) {
        M.prism(steel, circle(r), z0, z1 - 1.5);
        M.prism(glass, circle(r * 0.9), z1 - 1.5, z1);
      }
      M.tube(steel, [0, 0, 390], [0, 0, 430], 2.2, 12, 1.2);
      M.sphere(steel, [0, 0, 424], 2.8, 14, 8);
      M.tube(steel, [0, 0, 430], [0, 0, 451.9], 1.2, 10, 0.15);
      // the bustle (north-west, +y)
      M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 33, 0] }, () => {
        glassShaft(M, glass, steel, circle(11.5), 0, 168, { floor: 4, every: 2, bandH: 1.4, proud: 0.3 });
        glassShaft(M, glass, steel, circle(9.5), 168, 180, { floor: 4, every: 2, bandH: 1.4, proud: 0.3 });
      });
    });
  }
  // the skybridge (170 m, two decks) and its legs from the 29th floor (~120 m) to its middle
  M.block(steel, 0, 0, 167, 66, 6, 1.2);
  M.block(glass, 0, 0, 168.2, 64, 5.4, 7);
  M.block(steel, 0, 0, 175.2, 66, 6, 1.2);
  for (const s of [-1, 1]) {
    M.beam(steel, [s * 32, -2, 120], [0, -2, 166], 1.6);
    M.beam(steel, [s * 32, 2, 120], [0, 2, 166], 1.6);
  }
}
