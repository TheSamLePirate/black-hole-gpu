// The lighthouses' towers (docs/PLAN-PHARES-AAA.md PH4, src/world/lighthouses/tower.ts): the profile read from the sources (the
// lantern at the focal height over the ground, its shape and colours), the mesh (finite, its triangles wound with their normals,
// its height the profile's, its lantern glazed — the e2e of 19 Dec saw its roof float over an open lantern —), the beams turned with the light (a panel faces a bearing the instant lightAt shows the flash there); and
// the shipped tiles hold one lighthouse a place (the e2e phares-nuit of 19 Dec 2026: Le Créac'h twice, a node and its building).

import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { characterOf, lightAt } from "../src/world/lighthouses/character";
import type { LighthouseRec } from "../src/world/lighthouses/format";
import { readLighthouse } from "../src/world/lighthouses/tiles";
import { beamAzimuths, colourWords, GLAZING, pack, towerMesh, towerProfile } from "../src/world/lighthouses/tower";

const creach: LighthouseRec = {
  i: "w282723238",
  la: 48.459198,
  lo: -5.129007,
  s: "oooo",
  n: "Phare du Créac'h",
  h: 52,
  f: 70,
  L: [{ c: "Fl(2) W 10s", r: 32 }],
  co: "white;black",
  pa: "horizontal",
};

/** every triangle's winding with its vertices' normals (cross(b − a, c − a) along their sum), every value finite */
function wellMade(m: { verts: Float32Array; idx: Uint32Array }) {
  expect(m.idx.length % 3).toBe(0);
  for (const v of m.verts) expect(Number.isFinite(v)).toBe(true);
  let bad = 0;
  for (let i = 0; i < m.idx.length; i += 3) {
    const p = [0, 1, 2].map((k) => {
      const j = m.idx[i + k]! * 10;
      return [...m.verts.slice(j, j + 6)];
    });
    const [a, b, c] = p as number[][];
    const e1 = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!],
      e2 = [c![0]! - a![0]!, c![1]! - a![1]!, c![2]! - a![2]!];
    const cr = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const n = [0, 1, 2].map((k) => a![3 + k]! + b![3 + k]! + c![3 + k]!);
    if (cr[0]! * n[0]! + cr[1]! * n[1]! + cr[2]! * n[2]! < -1e-9) bad++;
  }
  expect(bad).toBe(0);
}

const yRange = (m: { verts: Float32Array }) => {
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 1; i < m.verts.length; i += 10) {
    lo = Math.min(lo, m.verts[i]!);
    hi = Math.max(hi, m.verts[i]!);
  }
  return [lo, hi];
};

describe("the profile", () => {
  test("the lantern at the focal height over the ground; the source's focal kept", () => {
    const l = readLighthouse(creach);
    const P = towerProfile(l, 20);
    expect(P.lanternAt).toBeCloseTo(50, 6);
    expect(P.focal).toBeCloseTo(70, 6);
    expect(P.kind).toBe("tower");
    expect(P.pattern).toBe("horizontal");
    expect(P.colours.length).toBe(2);
    expect(P.bands).toBeGreaterThanOrEqual(2);
  });
  test("a focal height under the relief read: the tower's own, its lamp moved to its lantern", () => {
    const l = readLighthouse(creach);
    const P = towerProfile(l, 69);
    expect(P.lanternAt).toBeCloseTo(52 * 0.86, 6);
    expect(P.focal).toBeCloseTo(69 + 52 * 0.86, 6);
  });
  test("nothing known: a plain white tower 14 m to its lantern", () => {
    const l = readLighthouse({ i: "n1", la: 0, lo: 0, s: "o---" });
    const P = towerProfile(l, null);
    expect(P.lanternAt).toBe(14);
    expect(P.pattern).toBe("plain");
    expect(P.colours).toEqual([[0.92, 0.92, 0.9]]);
  });
  test("the description's words: a square tower, a lattice, a stone one", () => {
    const sq = towerProfile(readLighthouse({ i: "n2", la: 0, lo: 0, s: "o---", sh: "White square concrete tower, black bands; 131" }), 0);
    expect(sq.sides).toBe(4);
    expect(sq.pattern).toBe("horizontal");
    expect(colourWords("White square concrete tower, black bands")).toEqual(["white", "black"]);
    expect(towerProfile(readLighthouse({ i: "n3", la: 0, lo: 0, s: "o---", sh: "Red metal framework structure on piles" }), 0).kind).toBe(
      "lattice",
    );
    const stone = towerProfile(readLighthouse({ i: "n4", la: 0, lo: 0, s: "o---", sh: "masonry" }), 0);
    expect(stone.colours[0]).toEqual([0.66, 0.63, 0.57]);
  });
});

describe("the meshes", () => {
  test("a tower, a lattice, a column: well made, the tower's height the profile's", () => {
    for (const sh of [undefined, "lattice", "column", "octagonal", "pyramid"]) {
      const P = towerProfile(readLighthouse({ ...creach, sh, pa: sh === "octagonal" ? "vertical" : creach.pa }), 10);
      const m = towerMesh(P);
      wellMade(m);
      expect(m.tris).toBeGreaterThan(100);
      expect(m.tris).toBeLessThan(20_000);
      const [lo, hi] = yRange(m);
      expect(lo).toBeLessThanOrEqual(-0.9);
      expect(hi).toBeGreaterThan(P.lanternAt);
      expect(hi).toBeLessThan(P.height + 2);
    }
  });
  test("the lantern glazed from its sill to its roof (its dark panes all round): no roof floating over an open lantern", () => {
    const P = towerProfile(readLighthouse(creach), 10);
    const m = towerMesh(P);
    let lo = Infinity,
      hi = -Infinity;
    const around = new Set<number>();
    for (let i = 0; i < m.verts.length; i += 10) {
      const [gu, gv] = pack(GLAZING);
      if (m.verts[i + 6] !== 90 || m.verts[i + 8] !== gu || Math.abs(m.verts[i + 9]! - gv) > 1e-6) continue;
      lo = Math.min(lo, m.verts[i + 1]!);
      hi = Math.max(hi, m.verts[i + 1]!);
      const sector = Math.round((Math.atan2(m.verts[i + 2]!, m.verts[i]!) * 180) / Math.PI / 36);
      around.add(((sector % 10) + 10) % 10);
    }
    expect(lo).toBeLessThanOrEqual(P.lanternAt - P.lh / 2 + 0.01);
    expect(hi).toBeGreaterThanOrEqual(P.lanternAt + P.lh / 2 - 0.01);
    // (all round: its ten panes, one each 36°)
    expect(around.size).toBe(10);
  });
});

describe("the beams turned with the light", () => {
  test("at each beam's bearing, lightAt shows the flash now; half a turn away, not", () => {
    for (const text of ["Fl(2) W 10s", "Fl W 5s", "Fl(3) R 15s", "LFl W 10s"]) {
      const c = characterOf(text)!;
      expect(c.rotating).toBe(true);
      for (const t of [0, 1.3, 7.77, 123.4]) {
        const beams = beamAzimuths(c, t);
        expect(beams.length).toBe(c.timeline.filter((s) => s.level > 0).length);
        for (const b of beams) {
          expect(lightAt(c, t, b.azimuth).level).toBeGreaterThan(0);
          // (opposite the beam, the eclipse — every flash short of half the turn)
          if (beams.length === 1) expect(lightAt(c, t, (b.azimuth + 180) % 360).level).toBe(0);
        }
      }
    }
  });
  test("a fixed or occulting light: no beams (its lens stands)", () => {
    expect(beamAzimuths(characterOf("Oc(2) W 6s")!, 3)).toEqual([]);
    expect(beamAzimuths(characterOf("F R")!, 3)).toEqual([]);
  });
});

describe("the shipped tiles", () => {
  test("one lighthouse a place: none of the same Wikidata item or name within 60 m of another", async () => {
    const dir = `${import.meta.dir}/../assets/lighthouses/v1/`;
    const recs: LighthouseRec[] = [];
    for (const f of readdirSync(dir).filter((x) => /^t-?\d+_-?\d+\.json$/.test(x)))
      recs.push(...((await Bun.file(dir + f).json()) as { items: LighthouseRec[] }).items);
    const D = Math.PI / 180;
    const cells = new Map<string, LighthouseRec[]>();
    const key = (la: number, lo: number) => `${Math.floor(la / 0.01)}:${Math.floor(lo / 0.01)}`;
    for (const r of recs) cells.set(key(r.la, r.lo), [...(cells.get(key(r.la, r.lo)) ?? []), r]);
    const dups: string[] = [];
    for (const r of recs) {
      const ci = Math.floor(r.la / 0.01),
        cj = Math.floor(r.lo / 0.01);
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++)
          for (const o of cells.get(`${ci + di}:${cj + dj}`) ?? []) {
            if (o.i <= r.i) continue;
            const d = Math.hypot((o.lo - r.lo) * D * Math.cos(r.la * D), (o.la - r.la) * D) * 6_371_000;
            if (d < 60 && ((r.w && r.w === o.w) || (r.n && r.n === o.n))) dups.push(`${r.i} ${o.i} ${r.n ?? r.w}`);
          }
    }
    expect(dups).toEqual([]);
  });
});
