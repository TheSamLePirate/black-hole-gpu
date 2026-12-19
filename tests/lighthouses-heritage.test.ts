// PH6 — the heritage lighthouses (src/world/lighthouses/heritage.ts, heritage-mesh.ts): each one found in the shipped base by its
// Wikidata item, its mesh within the cranes' budget, its height and lantern where its sources put them, Bell Rock's sections at
// Stevenson's own diameters, the Créac'h's and Hook Head's bands; witnesses: a lighthouse not in the list keeps the generic tower,
// a section's radius moved is seen.

import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import type { LighthouseRec } from "../src/world/lighthouses/format";
import { HERITAGE_TOWERS, heritageMesh, heritageOf, heritageProfile } from "../src/world/lighthouses/heritage";
import { heritageMeshOf } from "../src/world/lighthouses/heritage-mesh";
import { readLighthouse } from "../src/world/lighthouses/tiles";
import { pack } from "../src/world/lighthouses/tower";

const DIR = `${import.meta.dir}/../assets/lighthouses/v1/`;
const base: LighthouseRec[] = [];
for (const f of readdirSync(DIR)) if (/^t-?\d+_-?\d+\.json$/.test(f)) base.push(...(await Bun.file(DIR + f).json()).items);

/** the vertices of a mesh: position, material, packed colour */
function vertices(m: { verts: Float32Array }) {
  const out: { p: [number, number, number]; mat: number; u: number; v: number }[] = [];
  for (let i = 0; i < m.verts.length; i += 10)
    out.push({ p: [m.verts[i]!, m.verts[i + 1]!, m.verts[i + 2]!], mat: m.verts[i + 6]!, u: m.verts[i + 8]!, v: m.verts[i + 9]! });
  return out;
}

/** the sources' focal heights over high water [m] (the research of 19 Dec 2026, PLAN-PHARES-AAA PH6), for the towers standing on
 *  a rock or a platform whose height they say */
const SOURCE_FOCAL: Record<string, number> = {
  Q199234: 60.3,
  Q623540: 29,
  Q1809044: 42.65,
  Q245151: 106,
  Q2305375: 28,
  Q3067133: 49,
  Q546122: 41,
};

describe("PH6 heritage lighthouses", () => {
  test("the ten are listed, each found once in the shipped base by its Wikidata item", () => {
    expect(HERITAGE_TOWERS.length).toBe(10);
    for (const H of HERITAGE_TOWERS) {
      const hits = base.filter((r) => r.w === H.qid);
      expect({ qid: H.qid, hits: hits.length }).toEqual({ qid: H.qid, hits: 1 });
      const l = readLighthouse(hits[0]!);
      expect(heritageOf(l)?.name).toBe(H.name);
      expect(H.sources.length).toBeGreaterThanOrEqual(2);
    }
  });

  test("a lighthouse not in the list keeps the generic tower (witness)", () => {
    const other = base.find((r) => r.w && !HERITAGE_TOWERS.some((H) => H.qid === r.w))!;
    expect(heritageOf(readLighthouse(other))).toBeUndefined();
    expect(heritageOf(readLighthouse({ ...other, w: undefined }))).toBeUndefined();
  });

  test("each mesh is within the budget, finite, its top at the tower's height and its foot not under the reef", () => {
    for (const H of HERITAGE_TOWERS) {
      const m = heritageMesh(H);
      expect(m.tris).toBeGreaterThan(500);
      expect(m.tris).toBeLessThan(15_000);
      const V = vertices(m);
      expect(V.every((x) => x.p.every(Number.isFinite))).toBe(true);
      const top = Math.max(...V.map((x) => x.p[1]));
      const low = Math.min(...V.map((x) => x.p[1]));
      // (the lantern's rod a metre over its roof; the helideck's rail over Eddystone's deck)
      expect({ qid: H.qid, ok: Math.abs(top - H.height) < 0.12 * H.height }).toEqual({ qid: H.qid, ok: true });
      expect(low).toBeGreaterThanOrEqual(-8.01);
    }
  });

  test("the lantern stands on its floor, under the top; the lamp at the focal height the sources give, MSL vs high water", () => {
    for (const H of HERITAGE_TOWERS) {
      const L = H.lantern;
      expect(L.at - L.lh / 2).toBeGreaterThanOrEqual(L.floor - 0.01);
      expect(L.at + L.lh / 2).toBeLessThan(H.height);
      const P = heritageProfile(H, 12);
      expect(P.heritage).toBe(H.qid);
      expect(P.focal - P.lanternAt).toBeCloseTo(H.footMsl ?? 12, 6);
      const src = SOURCE_FOCAL[H.qid];
      // (the sources' focal over high water, ours over the mean sea: within the tide and the estimates)
      if (src !== undefined) expect({ qid: H.qid, d: Math.abs(P.focal - src) < 7 }).toEqual({ qid: H.qid, d: true });
    }
  });

  test("Bell Rock: the shaft's radius at Stevenson's floors (Account, 1824) — and a radius moved is seen", () => {
    const H = HERITAGE_TOWERS.find((x) => x.qid === "Q2305375")!;
    const floors: [number, number][] = [
      [0, 12.8],
      [9.96, 5.99],
      [14, 5.49],
      [17.02, 5.13],
      [20.02, 4.88],
      [23.06, 4.72],
      [26.19, 4.57],
    ];
    const radiusAt = (parts: typeof H.parts, y: number) =>
      Math.max(
        ...vertices(
          heritageMeshOf(
            parts.filter((p) => p.k === "shaft"),
            H.lantern,
          ),
        )
          .filter((x) => Math.abs(x.p[1] - y) < 0.005)
          .map((x) => Math.hypot(x.p[0], x.p[2])),
      );
    for (const [y, d] of floors) expect(Math.abs(radiusAt(H.parts, y) - d / 2) / (d / 2)).toBeLessThan(0.01);
    // (witness: the door's section 10 % wider)
    const moved = H.parts.map((p) => (p.k === "shaft" && p.y1 === 9.96 ? { ...p, r1: p.r1 * 1.1 } : p));
    expect(Math.abs(radiusAt(moved, 9.96) - 2.995) / 2.995).toBeGreaterThan(0.05);
  });

  test("the Créac'h has three black bands and Hook Head two, between white ones; Eddystone's lantern and deck are red", () => {
    const black = pack([0.09, 0.09, 0.09]);
    const red = pack([0.72, 0.13, 0.1]);
    const bandsOf = (qid: string) => {
      const H = HERITAGE_TOWERS.find((x) => x.qid === qid)!;
      return H.parts.filter((p) => p.k === "shaft" && p.col[0] === 0.09 && p.col[1] === 0.09).length;
    };
    expect(bandsOf("Q1272235")).toBe(3);
    expect(bandsOf("Q5897891")).toBe(2);
    const creach = vertices(heritageMesh(HERITAGE_TOWERS.find((x) => x.qid === "Q1272235")!));
    const blackYs = creach.filter((x) => x.u === black[0] && Math.abs(x.v - black[1]) < 1e-6).map((x) => x.p[1]);
    expect(Math.min(...blackYs)).toBeCloseTo(13, 1);
    expect(Math.max(...blackYs)).toBeCloseTo(43, 1);
    const edd = vertices(heritageMesh(HERITAGE_TOWERS.find((x) => x.qid === "Q546122")!));
    const redTop = Math.max(...edd.filter((x) => x.u === red[0] && Math.abs(x.v - red[1]) < 1e-6).map((x) => x.p[1]));
    expect(redTop).toBeGreaterThan(48.5);
  });

  test("the Tower of Hercules: a square body 11.75 m a side, 34.4 m high, its ramp on its faces", () => {
    const H = HERITAGE_TOWERS.find((x) => x.qid === "Q245151")!;
    const body = vertices(
      heritageMeshOf(
        H.parts.filter((p) => p.k === "shaft" && p.y1 === 34.4),
        H.lantern,
      ),
    ).filter((x) => x.p[1] > -0.01 && x.p[1] < 34.41 && x.mat === 90);
    const xs = body.map((x) => x.p[0]),
      zs = body.map((x) => x.p[2]);
    // (its corners north, west, south, east: the faces north-east… — a side 11.75 m, a diagonal 16.6 m)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(11.75 * Math.SQRT2, 1);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(11.75 * Math.SQRT2, 1);
    const ramp = vertices(
      heritageMeshOf(
        H.parts.filter((p) => p.k === "ramp"),
        H.lantern,
      ),
    ).filter((x) => x.p[1] < 34);
    expect(ramp.length).toBe(18 * 6);
    // (on the faces: |x| + |z| = the corner's radius + 8 cm out)
    for (const x of ramp) expect(Math.abs(x.p[0]) + Math.abs(x.p[2])).toBeCloseTo(11.75 / Math.SQRT2 + 0.08 * Math.SQRT2, 3);
  });
});

describe("PH6 the towers mask the game's buildings under their foot", () => {
  test("the ring holds the foot and the building centred on it, not a neighbour past it (witness: a ring too small misses it)", async () => {
    const { towerMaskRing } = await import("../src/world/lighthouses/tower");
    const { masksOf, maskedAt } = await import("../src/system/building-masks");
    const { heritageFootprint } = await import("../src/world/lighthouses/heritage");
    const bell = HERITAGE_TOWERS.find((x) => x.qid === "Q2305375")!;
    const r = heritageFootprint(bell);
    // (Bell Rock's foot 12.80 m across S: the brown sweep's)
    expect(r).toBeCloseTo(6.4, 6);
    const [lat, lon] = [56.434199, -2.387297];
    const masks = masksOf([towerMaskRing(lat, lon, r + 1)]);
    const m = 1 / 111_320;
    expect(maskedAt(lat, lon, masks)).toBe(true);
    expect(maskedAt(lat + 5 * m, lon, masks)).toBe(true);
    expect(maskedAt(lat + 9 * m, lon, masks)).toBe(false);
    expect(maskedAt(lat + 5 * m, lon, masksOf([towerMaskRing(lat, lon, 2)]))).toBe(false);
    // (Cordouan's crown, the Tower of Hercules' platform; not Fastnet's crest beside it)
    expect(heritageFootprint(HERITAGE_TOWERS.find((x) => x.qid === "Q199234")!)).toBeCloseTo(20.8, 6);
    expect(heritageFootprint(HERITAGE_TOWERS.find((x) => x.qid === "Q3067133")!)).toBeCloseTo(8.3, 6);
  });
});

describe("PH7 the scanner's lighthouse label", () => {
  test("its name and light as the lists of lights write it; no range when it is assumed; the name alone without a light", async () => {
    const { lighthouseLabel } = await import("../src/controller/lighthouses");
    const creach = readLighthouse(base.find((r) => r.w === "Q1272235")!);
    expect(lighthouseLabel(creach)).toBe("Phare du Créac'h · Fl(2) W 10s 32M");
    const noRange = base.find((r) => r.L?.length && r.L.every((x) => x.r === undefined && !x.x))!;
    expect(lighthouseLabel(readLighthouse(noRange))).not.toMatch(/\d+M$/);
    const dark = base.find((r) => !r.L?.length && r.n)!;
    expect(lighthouseLabel(readLighthouse(dark))).toBe(readLighthouse(dark).name);
  });
});
