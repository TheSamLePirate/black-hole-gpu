// Taipei 101 (2004): 508 m to its pinnacle (CTBUH), 101 floors; a tapering base to the 26th floor, then eight segments of eight
// floors each flaring outward (a bamboo's knots, a pagoda's tiers; the number eight), the top floors and the 60 m pinnacle
// (C.Y. Lee & Partners). Green-blue glass, its corners double-notched. Its observation floors' outline in OSM: 49 m at 390 m.
import type { Mesh, P2 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "taipei-101",
  name: "Taipei 101",
  nameFr: "Taipei 101",
  place: "Taipei, Taiwan",
  wikidata: "Q83101",
  osm: "way/615183621",
  at: { lat: 25.03362, lon: 121.56468 },
  front: 0,
  // (the footprint used: its observation floors' part, 49 × 49 m, the top of the last segment)
  fitZ: [385, 391],
  height: 508,
  sources:
    "CTBUH: 508 m, 101 floors, pinnacle 60 m; base to the 25th floor, eight segments of eight floors (27th–90th) sloping outward 7°; OSM building part of floors 89–90 (49 m square, 390.6 m).",
  limits: "The ruyi ornaments, the coin motifs and the podium mall are not drawn; the notched corners are chamfers.",
  build,
};

const notched = (w: number): P2[] => {
  const c = w * 0.09,
    n = w * 0.035;
  const h = w / 2;
  // a square, each corner cut by two small steps
  const q: P2[] = [];
  const corner = (sx: number, sy: number) => {
    // going anticlockwise: from the side along x to the side along y
    const pts: P2[] = [
      [h - c, -h],
      [h - c, -h + n],
      [h - n, -h + n],
      [h - n, -h + c],
      [h, -h + c],
    ];
    return pts.map(([x, y]) => [x * sx, y * sy] as P2);
  };
  // corners anticlockwise: SE, NE, NW, SW — each corner's points ordered anticlockwise
  const se = corner(1, 1);
  const ne = corner(1, -1).reverse();
  const nw = corner(-1, -1);
  const sw = corner(-1, 1).reverse();
  q.push(...se, ...ne, ...nw, ...sw);
  return q;
};

function build(M: Mesh): void {
  const glass = mat(M, "glassGreen", { rgb: [74, 116, 112] });
  const frame = mat(M, "steelDark", { rgb: [70, 86, 86] });
  // the base: 62 m at the foot to 43 m at the 25th floor (~ 108 m), banded
  const loft = (m: number, z0: number, w0: number, z1: number, w1: number) => {
    const p0 = notched(w0),
      p1 = notched(w1);
    M.loft(m, [p0.map(([x, y]) => [x, y, z0] as [number, number, number]), p1.map(([x, y]) => [x, y, z1] as [number, number, number])]);
  };
  const bands = (z0: number, w0: number, z1: number, w1: number, every: number) => {
    const n = Math.max(1, Math.round((z1 - z0) / every));
    for (let k = 0; k < n; k++) {
      const a = z0 + ((z1 - z0) * k) / n,
        b = z0 + ((z1 - z0) * (k + 1)) / n;
      const wa = w0 + ((w1 - w0) * k) / n,
        wb = w0 + ((w1 - w0) * (k + 1)) / n;
      loft(glass, a, wa, b - 0.7, wb - (wb - wa) * (0.7 / (b - a)));
      loft(frame, b - 0.7, wb + 0.3, b, wb + 0.3);
    }
  };
  bands(0, 62, 108, 43, 8.4);
  M.prism(frame, notched(46), 106, 110);
  // the eight segments (27th–90th): each 8 floors (~ 34.6 m), from 41 m to 49 m wide
  let z = 110;
  for (let s = 0; s < 8; s++) {
    const h = 34.6;
    bands(z, 41, z + h - 1.5, 48.8, 4.2 * 2);
    M.prism(frame, notched(49.4), z + h - 1.5, z + h);
    z += h;
  }
  // the top floors (91–101): narrowing tiers
  const top: [number, number, number][] = [
    [z, z + 14, 30],
    [z + 14, z + 32, 24],
    [z + 32, z + 46, 19],
    [z + 46, z + 58, 14],
  ];
  for (const [a, b, w] of top) {
    bands(a, w, b - 1, w, 7);
    M.prism(frame, notched(w + 1), b - 1, b);
  }
  // the pinnacle
  const zt = z + 58;
  M.tube(frame, [0, 0, zt], [0, 0, zt + 20], 3.4, 12, 2.4);
  M.tube(frame, [0, 0, zt + 20], [0, 0, 490], 2.4, 12, 1.2);
  M.tube(frame, [0, 0, 490], [0, 0, 508], 1.2, 10, 0.2);
}
