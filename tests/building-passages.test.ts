import { expect, test } from "bun:test";
import {
  cutPassages,
  GAP_MAX_M,
  gapPassage,
  isPassage,
  PASSAGE_ABOVE_M,
  passageClass,
  type PassageItem,
  type Pt,
  type Tunnel,
} from "../src/system/building-passages";

// Passages under buildings (building-passages.ts). Synthetic footprints in metres; each rule with its positive and negative witness.
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const area = (rings: Pt[][]) =>
  rings.reduce((s, r, k) => {
    let a = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j]![0] * r[i]![1] - r[i]![0] * r[j]![1];
    return s + (k ? -1 : 1) * Math.abs(a / 2);
  }, 0);
const item = (rings: Pt[][], top = 12, data = 0): PassageItem<number> => ({ rings, low: 0, top, data });
const road = (points: Pt[]): Tunnel => ({ points, ...passageClass("minor")! });
const inAny = (items: PassageItem<number>[], x: number, y: number, raised: boolean) =>
  items.some((it) => (raised ? it.low > 0 : it.low === 0) && insidePoly(it.rings, x, y));
function insidePoly(rings: Pt[][], x: number, y: number) {
  let c = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i]!,
        b = r[j]!;
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
  return c;
}

test("a road through a block: the block opened along it — raised over the road, from the ground beside, its area kept", () => {
  const block = [rect(0, 0, 20, 10)];
  const r = cutPassages(
    [[item(block)]],
    [
      road([
        [10, -3],
        [10, 13],
      ]),
    ],
  );
  expect(r.passages).toBe(1);
  const items = r.buildings[0]!;
  expect(inAny(items, 10, 5, true)).toBe(true);
  expect(inAny(items, 10, 5, false)).toBe(false);
  expect(inAny(items, 3, 5, false)).toBe(true);
  expect(inAny(items, 17, 5, false)).toBe(true);
  expect(items.find((i) => i.low > 0)!.low).toBe(4.5);
  expect(items.reduce((s, i) => s + area(i.rings), 0)).toBeCloseTo(200, 3);
});

test("the ceiling one piece across two buildings, given to the one most over the road (Pomier's step in the soffit)", () => {
  // (a narrow link over the road and a wing whose corner reaches it)
  const link = [rect(8, 0, 12, 10)],
    wing = [rect(11, 0, 30, 10)];
  const r = cutPassages(
    [[item(wing, 12, 0)], [item(link, 9, 1)]],
    [
      road([
        [10, -3],
        [10, 13],
      ]),
    ],
  );
  expect(r.passages).toBe(1);
  const raised = r.buildings.flat().filter((i) => i.low > 0);
  expect(raised.length).toBe(1);
  expect(r.buildings[1]!.some((i) => i.low > 0)).toBe(true);
  expect(insidePoly(raised[0]!.rings, 12.1, 5)).toBe(true);
  expect(r.buildings[0]!.every((i) => i.low === 0)).toBe(true);
});

test("negatives: a long tunnel, one under no footprint, one ending deep inside, a building too low — nothing opened", () => {
  const block = [rect(0, 0, 20, 10)];
  // (a road tunnel of 300 m under a hill that passes under a building)
  const long = road([
    [10, -150],
    [10, 150],
  ]);
  expect(isPassage(long, [block])).toBe(false);
  expect(cutPassages([[item(block)]], [long]).passages).toBe(0);
  // (under no footprint: already open)
  expect(
    cutPassages(
      [[item(block)]],
      [
        road([
          [40, -3],
          [40, 13],
        ]),
      ],
    ).passages,
  ).toBe(0);
  // (into a car park: it ends 6 m inside the building)
  const big = [rect(0, 0, 40, 40)];
  expect(
    cutPassages(
      [[item(big)]],
      [
        road([
          [20, -3],
          [20, 14],
        ]),
      ],
    ).passages,
  ).toBe(0);
  // (a building 4 m high: no room for a passage over the road; 7.5 m: the clearance capped to keep a storey over it)
  expect(
    cutPassages(
      [[item(block, 4)]],
      [
        road([
          [10, -3],
          [10, 13],
        ]),
      ],
    ).passages,
  ).toBe(0);
  const capped = cutPassages(
    [[item(block, 6)]],
    [
      road([
        [10, -3],
        [10, 13],
      ]),
    ],
  );
  expect(capped.buildings[0]!.find((i) => i.low > 0)!.low).toBeCloseTo(6 - PASSAGE_ABOVE_M, 6);
});

test("a courtyard's entrance: the passage stops at the court, the far wing untouched; a hole kept", () => {
  // (a square block round a court, the passage through its south side into the court)
  const block = [rect(0, 0, 30, 30), rect(8, 8, 22, 22)];
  const r = cutPassages(
    [[item(block)]],
    [
      road([
        [15, -3],
        [15, 9],
      ]),
    ],
  );
  expect(r.passages).toBe(1);
  const items = r.buildings[0]!;
  expect(inAny(items, 15, 4, true)).toBe(true);
  expect(inAny(items, 15, 26, false)).toBe(true);
  expect(inAny(items, 15, 26, true)).toBe(false);
  expect(items.some((i) => insidePoly(i.rings, 15, 15))).toBe(false);
});

test("the classes: roads, tracks, paths and rails pass; ferries and aerial ways do not", () => {
  for (const c of ["minor", "service", "primary", "track", "path", "rail"]) expect(passageClass(c)).not.toBeNull();
  for (const c of ["ferry", "aerialway", "pier", ""]) expect(passageClass(c)).toBeNull();
  expect(passageClass("path", "pedestrian")!.width).toBeGreaterThan(passageClass("path", "footway")!.width);
});

// A passage between two footprints (gapPassage): the survey drew the buildings either side of a building passage, not the floors over it.
test("a gap between two footprints: roofed over the road, the flanks kept whole; underground, open-sided or long ones not", () => {
  const west = [rect(0, 0, 10, 12)],
    east = [rect(14, 0, 24, 12)];
  const through = (layer: number, y0 = -2, y1 = 14): Tunnel => ({
    ...road([
      [12, y0],
      [12, y1],
    ]),
    layer,
  });
  const r = cutPassages([[item(west)], [item(east)]], [through(0)]);
  expect(r.passages).toBe(1);
  const all = r.buildings.flat();
  expect(inAny(all, 12, 6, true)).toBe(true);
  expect(inAny(all, 12, 6, false)).toBe(false);
  expect(all.find((i) => i.low > 0)!.low).toBe(4.5);
  // (the flanks untouched; the ceiling only the gap, set back from the facades)
  expect(r.buildings[0]!.filter((i) => i.low === 0).reduce((s, i) => s + area(i.rings), 0)).toBeCloseTo(120, 3);
  expect(r.buildings[1]!.filter((i) => i.low === 0).reduce((s, i) => s + area(i.rings), 0)).toBeCloseTo(120, 3);
  expect(inAny(all, 12, 0.1, true)).toBe(false);
  const ceiling = all.filter((i) => i.low > 0).reduce((s, i) => s + area(i.rings), 0);
  expect(ceiling).toBeGreaterThan(4 * 11);
  expect(ceiling).toBeLessThan(4 * 12 + 1e-6);
  // negatives: below the street (a footway or an underpass at layer −1), one side open, too long, a building over the line
  expect(cutPassages([[item(west)], [item(east)]], [through(-1)]).passages).toBe(0);
  expect(cutPassages([[item(west)]], [through(0)]).passages).toBe(0);
  const longW = [rect(0, 0, 10, 60)],
    longE = [rect(14, 0, 24, 60)];
  expect(gapPassage(through(0, -2, GAP_MAX_M + 5), [longW, longE])).toBeNull();
  expect(gapPassage(through(0), [west, east])).not.toBeNull();
  expect(gapPassage(through(0), [west, east, [rect(11, 4, 13, 8)]])).toBeNull();
  // (too low a flank to keep a storey over the road: none)
  expect(
    cutPassages([[item(west, 6)], [item(east, 6)]], [through(0)])
      .buildings.flat()
      .find((i) => i.low > 0)?.low,
  ).toBe(3.5);
  expect(cutPassages([[item(west, 4)], [item(east, 4)]], [through(0)]).passages).toBe(0);
});
