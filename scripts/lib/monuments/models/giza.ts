// The Giza necropolis: the three pyramids as they stand (their casing gone but at Khafre's top and Menkaure's granite foot,
// their courses stepped, their corners worn) and the Great Sphinx.
import { chamfered, type Mesh, type P2, rect, T, type V3 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

/** a deterministic jitter in [−1, 1] */
const jit = (k: number, s = 1) => {
  const x = Math.sin(k * 12.9898 + s * 78.233) * 43758.5453;
  return 2 * (x - Math.floor(x)) - 1;
};

/**
 * A pyramid of courses: its base side `base`, its faces at `slope` degrees, its courses `course` m high, up to `top` m (where the
 * stone stops), each course a riser then its setback; its corners worn by `wear` m (a little more each course, jittered).
 * `smoothFrom`: from this height a smooth casing to `apex` (Khafre's).
 */
function pyramid(
  M: Mesh,
  m: number,
  base: number,
  slope: number,
  top: number,
  course: number,
  wear: number,
  o: { smoothFrom?: number; casing?: number; apex?: number; seed?: number } = {},
): void {
  const t = Math.tan((slope * Math.PI) / 180);
  const side = (z: number) => base - (2 * z) / t;
  const rings: V3[][] = [];
  const ringAt = (z: number, s: number, c: number): V3[] => chamfered(s, s, Math.min(c, s / 3)).map((p) => [p[0], p[1], z]);
  const stop = Math.min(top, o.smoothFrom ?? top);
  const n = Math.round(stop / course);
  for (let k = 0; k < n; k++) {
    const z0 = (k * stop) / n,
      z1 = ((k + 1) * stop) / n;
    const c = wear * (0.6 + 0.4 * jit(k, o.seed ?? 1)) + wear * 0.6 * (z0 / top);
    // (the riser at the course's outer side, then the step back to the next one's)
    rings.push(ringAt(z0, side(z0) + 0.15, c), ringAt(z1, side(z0) + 0.15, c));
  }
  if (o.smoothFrom === undefined) rings.push(ringAt(stop, side(stop), wear));
  M.loft(m, rings);
  if (o.smoothFrom !== undefined && o.casing !== undefined) {
    const ap = o.apex ?? top;
    M.loft(o.casing, [ringAt(stop, side(stop) + 0.3, 0.2), ringAt(ap, side(ap), 0.1)]);
  }
}

// ------------------------------------------------------------------------------------------------- Khufu
export const khufu: MonumentSpec = {
  id: "giza-khufu",
  name: "Great Pyramid of Giza (Khufu)",
  nameFr: "Grande pyramide de Gizeh (Khéops)",
  place: "Giza, Egypt",
  wikidata: "Q37200",
  osm: "way/4420397",
  at: { lat: 29.97917, lon: 31.13417 },
  heading: 0,
  fitZ: [20, 120],
  height: 147.8,
  sources:
    "Base 230.33 m a side, faces at 51.84° (51°50′40″), 138.5 m today (146.6 m when cased), its sides on the cardinal points to 4′ (Lehner, The Complete Pyramids; Dash 2013 survey); ≈ 203 courses (Petrie) — here 0.68 m a course; the survey mast on its top platform (9.3 m, its tip at the cased height); the north entrance's chevron gables at 17 m.",
  limits: "The courses are regular; the queens' pyramids, the boat pits and the casing stones at the foot are left out.",
  build(M) {
    const stone = mat(M, "sandstone", { name: "giza-limestone", rgb: [204, 172, 126], weather: 0.14 });
    const dark = mat(M, "dark");
    const wood = mat(M, "steelDark");
    pyramid(M, stone, 230.33, 51.84, 138.5, 0.68, 1.6, { seed: 1 });
    // the entrance: two gabled pairs of slabs on the north face, the robbers' tunnel below (dark)
    const t = Math.tan((51.84 * Math.PI) / 180);
    const y = (z: number) => (230.33 - (2 * z) / t) / 2;
    M.box(dark, [-1.1, y(18.5) - 2, 16.8], [1.1, y(18.5) + 0.3, 18.6]);
    M.box(dark, [-0.9 + 4, y(7.5) - 2, 6.8], [0.9 + 4, y(7.5) + 0.3, 8.3]);
    for (const s of [-1, 1]) M.beam(stone, [s * 3.6, y(18) + 0.6, 17.6], [0, y(20.5) + 0.4, 21.6], 1.2, 1.4);
    // the survey mast on the top platform
    const zt = 138.5;
    for (let k = 0; k < 3; k++) {
      const a = (k * 2 * Math.PI) / 3;
      M.beam(wood, [1.4 * Math.cos(a), 1.4 * Math.sin(a), zt], [0, 0, zt + 9.3], 0.18);
    }
  },
};

// ------------------------------------------------------------------------------------------------- Khafre
export const khafre: MonumentSpec = {
  id: "giza-khafre",
  name: "Pyramid of Khafre",
  nameFr: "Pyramide de Khéphren",
  place: "Giza, Egypt",
  wikidata: "Q208358",
  osm: "way/4420396",
  at: { lat: 29.97611, lon: 31.13083 },
  heading: 0,
  fitZ: [20, 100],
  height: 136.4,
  sources:
    "Base 215.25 m, faces at 53.13° (a 3-4-5 slope), 136.4 m today (143.5 m), its casing of Tura limestone kept over its top quarter; on bedrock 10 m higher than Khufu's (Lehner; Petrie).",
  limits: "The casing's line drawn level (it is ragged); the bedrock terrace is the game's ground.",
  build(M) {
    const stone = mat(M, "sandstone", { name: "giza-limestone-khafre", rgb: [200, 166, 120], weather: 0.14 });
    const casing = mat(M, "limestone", { name: "tura-casing", rgb: [222, 206, 176], weather: 0.18 });
    pyramid(M, stone, 215.25, 53.13, 136.4, 0.75, 1.2, { smoothFrom: 105, casing, apex: 136.4, seed: 2 });
  },
};

// ------------------------------------------------------------------------------------------------- Menkaure
export const menkaure: MonumentSpec = {
  id: "giza-menkaure",
  name: "Pyramid of Menkaure",
  nameFr: "Pyramide de Mykérinos",
  place: "Giza, Egypt",
  wikidata: "Q238623",
  osm: "way/4420398",
  at: { lat: 29.97278, lon: 31.12806 },
  heading: 0,
  fitZ: [10, 50],
  height: 61,
  sources:
    "Base 102.2 × 104.6 m, faces at 51.2°, 61 m today (65.5 m); its lower courses of Aswan granite still cased; the breach in its north face (1196, al-Aziz Uthman) (Lehner).",
  limits: "Its base drawn square (103.4 m); the queens' pyramids south of it left out.",
  build(M) {
    const stone = mat(M, "sandstone", { name: "giza-limestone-menkaure", rgb: [198, 160, 112], weather: 0.14 });
    const granite = mat(M, "granitePink", { name: "aswan-granite", rgb: [150, 104, 88], weather: 0.1 });
    const dark = mat(M, "dark", { name: "breach-shadow", rgb: [60, 48, 36] });
    const t = Math.tan((51.2 * Math.PI) / 180);
    const side = (z: number) => 103.4 - (2 * z) / t;
    // the granite casing, smooth, to 9 m (patchy above: left out)
    M.taper(granite, rect(1, 1), [
      [0, side(0) + 0.4],
      [9, side(9) + 0.4],
    ]);
    M.at(T(0, 0, 9), () => pyramid(M, stone, side(9), 51.2, 61 - 9, 0.6, 0.9, { seed: 3 }));
    // the breach: a deep notch down the north face's middle
    const yN = (z: number) => side(z) / 2;
    M.loft(dark, [
      [
        [-4, yN(10) - 3, 10],
        [4, yN(10) - 3, 10],
        [4, yN(10) + 0.5, 10],
        [-4, yN(10) + 0.5, 10],
      ],
      [
        [-3, yN(34) - 3, 34],
        [3, yN(34) - 3, 34],
        [3, yN(34) + 0.5, 34],
        [-3, yN(34) + 0.5, 34],
      ],
    ]);
  },
};

// ------------------------------------------------------------------------------------------------- the Sphinx
export const sphinx: MonumentSpec = {
  id: "giza-sphinx",
  name: "Great Sphinx of Giza",
  nameFr: "Grand Sphinx de Gizeh",
  place: "Giza, Egypt",
  wikidata: "Q130958",
  osm: "way/540058405",
  at: { lat: 29.97528, lon: 31.13757 },
  front: 90,
  height: 20.2,
  sources:
    "73 m long, 19 m wide, 20 m high, facing due east; its head 4.1 m wide at the face, its nemes headdress, its paws 15 m before its chest; carved from the plateau's limestone layers (Lehner & Hawass, Giza and the Pyramids).",
  limits: "Sculpted in simple volumes (no carved face detail, no missing nose); its quarried enclosure is the game's ground.",
  build(M) {
    const rock = mat(M, "sandstone", { name: "sphinx-limestone", rgb: [196, 160, 110], weather: 0.18 });
    const head = mat(M, "sandstone", { name: "sphinx-head", rgb: [206, 172, 124], weather: 0.12 });
    const plinth = mat(M, "sandstone", { name: "sphinx-floor", rgb: [180, 148, 104], weather: 0.1 });
    // (its front to +y: the face at y ≈ +21, the tail's end at −52)
    M.box(plinth, [-11, -53, 0], [11, 37, 0.8]);
    // the body: a long rounded loft from the haunches to the chest
    const sec = (w: number, h: number, z0: number): P2[] => {
      const out: P2[] = [];
      for (let k = 0; k <= 8; k++) {
        const a = (Math.PI * k) / 8;
        out.push([(w / 2) * Math.cos(a), z0 + h * Math.sin(a) ** 0.7]);
      }
      return out;
    };
    const body: [number, number, number][] = [
      // y, width, height
      [-50, 9, 9],
      [-46, 15, 13],
      [-36, 17, 14],
      [-20, 16, 13.5],
      [-6, 16.5, 14.5],
      [4, 17.5, 15.5],
      [10, 15, 14],
    ];
    M.loft(
      rock,
      body.map(([y, w, h]) => {
        const s = sec(w, h, 0.8);
        // (the section's outline closed along its floor: a half-ellipse, anticlockwise seen from +y — x, z in the frame)
        return s.map(([x, z]) => [x, y, z] as V3);
      }),
    );
    // the haunches and the tail curled on the right flank
    for (const s of [-1, 1])
      M.at(T(s * 6.5, -40, 0.8), () =>
        M.lathe(
          rock,
          [
            [0, 0],
            [5.5, 0],
            [5.5, 5],
            [3.5, 8],
            [0, 9],
          ],
          10,
          { sx: 0.8, sy: 1.6 },
        ),
      );
    // the forelegs and paws, forward of the chest
    for (const s of [-1, 1]) {
      M.box(rock, [s * 5 - 2.4, 8, 0.8], [s * 5 + 2.4, 36, 3.6]);
      M.box(rock, [s * 5 - 2.6, 33, 0.8], [s * 5 + 2.6, 37, 2.6]);
    }
    // the chest and neck
    M.loft(rock, [
      rect(14, 8, 0, 12).map((p) => [p[0], p[1], 0.8] as V3),
      rect(12, 7, 0, 15).map((p) => [p[0], p[1], 12] as V3),
      rect(7, 5, 0, 16).map((p) => [p[0], p[1], 15] as V3),
    ]);
    // the head: the nemes (a flared box), its lappets on the chest, the face forward, the stripes of the headdress
    M.loft(head, [
      rect(10.5, 7.5, 0, 16).map((p) => [p[0], p[1], 13] as V3),
      rect(10, 7.5, 0, 16).map((p) => [p[0], p[1], 16.5] as V3),
      rect(7.5, 6.5, 0, 16.3).map((p) => [p[0], p[1], 19.2] as V3),
      rect(4.8, 4.5, 0, 16.6).map((p) => [p[0], p[1], 20.2] as V3),
    ]);
    for (const s of [-1, 1]) M.box(head, [s * 4.2 - 1.3, 16.5, 8.5], [s * 4.2 + 1.3, 19.5, 15]);
    // the face: brow, the (broken) nose's ridge, the chin
    M.loft(head, [
      rect(4.4, 1.6, 0, 20.2).map((p) => [p[0], p[1], 13.8] as V3),
      rect(4.6, 1.6, 0, 20.4).map((p) => [p[0], p[1], 16.8] as V3),
      rect(4.2, 1.2, 0, 20.3).map((p) => [p[0], p[1], 18.4] as V3),
    ]);
    M.box(head, [-0.6, 20.8, 15.6], [0.6, 21.4, 16.8]);
  },
};
