// The Burj Al Arab (Dubai, 1999): 321 m to its mast's top (CTBUH), on its own island; a V of two wings of rooms around an atrium,
// their open side closed by a white fabric sail facing the shore, the sail's front curving back to the top; a white exoskeleton of
// great X-braces on the two straight sides; the helipad (210 m) and the Al Muntaha restaurant cantilevered near the top; the
// spine and its mast (Tom Wright, Atkins). Its triangular plan read on its OSM footprint (sides ~100 m, the sail's chord ~77 m).
import { type Mesh, type P2, type V3, lerp3 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "burj-al-arab",
  name: "Burj Al Arab",
  nameFr: "Burj Al Arab",
  place: "Dubai, United Arab Emirates",
  wikidata: "Q62939",
  osm: "way/12700546",
  at: { lat: 25.1412, lon: 55.18555 },
  // (the sail faces the shore, south-east)
  front: 128,
  fitZ: [0, 3],
  height: 321,
  sources:
    "CTBUH and Atkins: 321 m, 56 storeys, helipad at 210 m, Al Muntaha cantilevered 27 m; V plan with a PTFE fabric sail; triangular footprint (OSM way 12700546).",
  limits:
    "The sail's curve, the X-braces' layout and the island are approached; the atrium inside and the bridge to the shore are not drawn.",
  build,
};

function build(M: Mesh): void {
  const glass = mat(M, "glassBlue", { rgb: [92, 126, 150] });
  const white = mat(M, "white");
  const sail = mat(M, "white", { name: "sail", rgb: [244, 242, 236], twoSided: true });
  const deck = mat(M, "concreteWarm");
  // the plan at the foot: the apex at the back (−y), the two tips, the sail's chord bulging forward
  const front: P2[] = [];
  for (let k = 0; k <= 10; k++) {
    const t = k / 10;
    const x = 38.5 - 77 * t;
    front.push([x, 40 + 11 * Math.sin(Math.PI * t)]);
  }
  const plan: P2[] = [[0, -52], ...front];
  const back: P2 = [0, -42];
  const s = (z: number) => Math.sqrt(Math.max(0.02, 1 - (z / 206) ** 2));
  const at = (p: P2, z: number): V3 => [back[0] + (p[0] - back[0]) * s(z), back[1] + (p[1] - back[1]) * s(z), z];
  const zs: number[] = [];
  for (let z = 4; z <= 200; z += 8) zs.push(z);
  M.loft(
    glass,
    zs.map((z) => plan.map((p) => at(p, z))),
  );
  // the floors' white lines on the wings
  for (const z of zs.slice(1, -1))
    M.loft(white, [
      plan.map((p) => at(p, z - 0.35)).map(([x, y, zz]) => [back[0] + (x - back[0]) * 1.01, back[1] + (y - back[1]) * 1.01, zz] as V3),
      plan.map((p) => at(p, z + 0.35)).map(([x, y, zz]) => [back[0] + (x - back[0]) * 1.01, back[1] + (y - back[1]) * 1.01, zz] as V3),
    ]);
  // the sail: a membrane over the front, 1.5 m proud, from the second floor to the top
  for (let j = 0; j + 1 < zs.length; j++)
    for (let i = 0; i + 1 < front.length; i++) {
      const g = (p: P2, z: number): V3 => {
        const q = at(p, z);
        const dx = q[0] - back[0],
          dy = q[1] - back[1];
        const l = Math.hypot(dx, dy) || 1;
        return [q[0] + (dx / l) * 1.5, q[1] + (dy / l) * 1.5, z];
      };
      const a = g(front[i]!, zs[j]!),
        b = g(front[i + 1]!, zs[j]!),
        c = g(front[i + 1]!, zs[j + 1]!),
        d = g(front[i]!, zs[j + 1]!);
      // (its outer face toward the front: wound as seen from there)
      M.face(sail, [b, a, d]);
      M.face(sail, [b, d, c]);
    }
  // the exoskeleton: the tips' curved columns and three great X-braces a side
  for (const tip of [front[0]!, front.at(-1)!]) {
    const pts = zs.map((z) => at(tip, z));
    for (let k = 0; k + 1 < pts.length; k++) M.tube(white, pts[k]!, pts[k + 1]!, 1.6, 8);
    const side = (z: number, t: number): V3 => {
      const c = at([0, -52], z),
        e = at(tip, z);
      const p = lerp3(c, e, t);
      const dx = tip[0] > 0 ? 1 : -1;
      return [p[0] + dx * 3, p[1], p[2]];
    };
    const levels = [4, 64, 124, 184];
    for (let k = 0; k + 1 < levels.length; k++) {
      M.tube(white, side(levels[k]!, 0.15), side(levels[k + 1]!, 0.95), 1.3, 8);
      M.tube(white, side(levels[k]!, 0.95), side(levels[k + 1]!, 0.15), 1.3, 8);
    }
  }
  // the spine at the back and its mast
  const spine = zs.map((z) => at([0, -54], z));
  for (let k = 0; k + 1 < spine.length; k++) M.tube(white, spine[k]!, spine[k + 1]!, 2.2, 10);
  M.tube(white, spine.at(-1)!, [0, -44, 270], 2.2, 10, 1.4);
  M.tube(white, [0, -44, 270], [0, -44, 321], 1.4, 8, 0.3);
  // the helipad (west) and Al Muntaha (east)
  M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [-24, -36, 0] }, () =>
    M.lathe(
      deck,
      [
        [0, 207],
        [12, 208.5],
        [12, 210],
        [0, 210],
      ],
      24,
      { smoothAlong: false },
    ),
  );
  M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [-24, -36, 0] }, () => M.tube(white, [12, 0, 196], [0, 0, 207], 1, 6));
  M.box(white, [6, -44, 196], [34, -34, 199]);
  M.box(glass, [7, -43.5, 199], [33, -34.5, 202.5]);
  M.box(white, [6, -44, 202.5], [34, -34, 204]);
  // the island's deck
  const grown = plan.map(([x, y]): P2 => [x * 1.06, y * 1.04]);
  M.prism(deck, grown, 0, 4);
}
