// The Space Needle (Seattle, 1962): 605 ft (184 m) high; its top house 138 ft (42 m) across at 520 ft (158 m) — the Loupe and the
// observation deck —; three pairs of steel legs drawn in at the waist (~373 ft, 114 m) and spread at the foot; the halo of the
// SkyLine level at 100 ft (30 m); the spire (spaceneedle.com, HAER WA-139).
import type { Mesh, V3 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "space-needle",
  name: "Space Needle",
  nameFr: "Space Needle",
  place: "Seattle, Washington, United States",
  wikidata: "Q5317",
  osm: "way/12903132",
  at: { lat: 47.62051, lon: -122.34929 },
  heading: 0,
  fitZ: [0, 3],
  height: 184,
  sources: "spaceneedle.com and HAER WA-139: 605 ft high, top house 138 ft across at 520 ft, waist at 373 ft, SkyLine level at 100 ft.",
  limits: "The legs' turn about the vertical and their curves are approached; the elevators, stairs and the base pavilion are simplified.",
  build,
};

function build(M: Mesh): void {
  const white = mat(M, "white");
  const glass = mat(M, "glassDark");
  const orange = mat(M, "intlOrange", { name: "galaxy-gold", rgb: [214, 120, 40] });
  const core = mat(M, "concrete");
  // the three pairs of legs: each from a foot spread at 17 m to the waist (r 4.6, 114 m), out under the top house (r 9, 150 m)
  const path = (a: number): V3[] => {
    const pts: V3[] = [];
    const keys: [number, number][] = [
      [0, 17.5],
      [30, 12.5],
      [70, 7.2],
      [114, 4.6],
      [135, 6.5],
      [150, 9.5],
    ];
    for (let s = 0; s < keys.length - 1; s++) {
      const [z0, r0] = keys[s]!,
        [z1, r1] = keys[s + 1]!;
      for (let k = 0; k < 4; k++) {
        const t = k / 4;
        const r = r0 + (r1 - r0) * (t * t * (3 - 2 * t));
        pts.push([r * Math.cos(a), r * Math.sin(a), z0 + (z1 - z0) * t]);
      }
    }
    pts.push([9.5 * Math.cos(a), 9.5 * Math.sin(a), 150]);
    return pts;
  };
  const D = Math.PI / 180;
  for (let k = 0; k < 3; k++)
    for (const s of [-1, 1]) {
      const a = (90 + 120 * k) * D;
      // the pair: two legs together at the waist, apart at the foot and under the top
      const p = path(a).map(([x, y, z]) => {
        const spread = z < 114 ? 3.4 * (1 - z / 114) + 0.7 : 0.7 + (z - 114) * 0.03;
        return [x + -Math.sin(a) * s * spread, y + Math.cos(a) * s * spread, z] as V3;
      });
      for (let i = 0; i + 1 < p.length; i++) M.tube(white, p[i]!, p[i + 1]!, 0.8, 8);
    }
  M.tube(core, [0, 0, 0], [0, 0, 152], 2.8, 12);
  // the SkyLine halo at 30 m
  M.lathe(
    white,
    [
      [11.4, 29],
      [14, 29.6],
      [14, 30.6],
      [11.4, 31],
    ],
    32,
    { smoothAlong: false },
  );
  // the top house: its underside, the Loupe's and the deck's glass, its roof and the spire
  M.lathe(
    white,
    [
      [0, 147],
      [7, 147],
      [15, 152.5],
      [21, 155.5],
      [21, 156.3],
      [0, 156.3],
    ],
    36,
    { smoothAlong: false },
  );
  M.lathe(
    glass,
    [
      [0, 156.3],
      [20.2, 156.3],
      [20.6, 161.5],
      [0, 161.5],
    ],
    36,
    { smoothAlong: false },
  );
  M.lathe(
    white,
    [
      [0, 161.5],
      [21, 161.5],
      [21, 162.4],
      [0, 162.4],
    ],
    36,
    { smoothAlong: false },
  );
  M.lathe(
    orange,
    [
      [0, 162.4],
      [19.8, 162.4],
      [12, 166.5],
      [5.5, 169.5],
      [3.8, 170.8],
      [0, 170.8],
    ],
    36,
    { smoothAlong: false },
  );
  M.lathe(
    white,
    [
      [0, 170.8],
      [2.4, 170.8],
      [1.4, 173],
      [0, 173],
    ],
    16,
    { smoothAlong: false },
  );
  M.tube(white, [0, 0, 173], [0, 0, 184], 0.6, 8, 0.15);
}
