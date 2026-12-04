// The others drawn between two kept frames (game/others-between.ts — the replay's tape, the Studio's recordings): each paired with its
// own — the traffic by its feed's id, the rest with the nearest of the same mesh within 1 km —, interpolated; one without its pair as
// the first frame has it. Before 4 Dec 2026 any change of the list (a missile fired, an airliner come in) froze every other for a frame.
import { expect, test } from "bun:test";
import { lampsBetween, netBetween, othersBetween } from "../src/game/others-between";
import type { Renderer } from "../src/renderer";

type O = Renderer["combatOthers"][number];
const I: O["axes"] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const o = (id: string, rel: [number, number, number], uid?: string) => ({ id, rel, axes: I, ...(uid ? { uid } : {}) }) as unknown as O;

test("a missile fired between two frames: the fighters still interpolated, the missile as it is", () => {
  const a = [o("f16", [0, 0, 1000]), o("f16", [500, 0, 2000])];
  // (the second frame: a missile first in the list, the fighters moved 20 m)
  const b = [o("aim120", [0, -2, 10]), o("f16", [0, 0, 1020]), o("f16", [500, 0, 2020])];
  const m = othersBetween(a, b, 0.5);
  expect(m.map((x) => x.rel[2])).toEqual([1010, 2010]);
});

test("a second missile fired, first in the list: the one in flight paired with itself, not with the one on the rail", () => {
  // (studio-rv7-world, 4 Dec 2026: the missile in flight at 267 m, then 282 m; the new one on the rail at 0 — drawn at 150 m before)
  const a = [o("aim120", [1, -24, 267])];
  const b = [o("aim120", [0, -2, 0]), o("aim120", [1, -25, 282])];
  const m = othersBetween(a, b, 0.5);
  expect(m.map((x) => x.rel)).toEqual([[1, -24.5, 274.5]]);
});

test("two of the same mesh swapped in the list: each paired with the nearest, not by its place in it", () => {
  const a = [o("f16", [0, 0, 1000]), o("f16", [500, 0, 2000])];
  const b = [o("f16", [500, 0, 2010]), o("f16", [0, 0, 1010])];
  const m = othersBetween(a, b, 0.5);
  expect(m.map((x) => x.rel)).toEqual([
    [0, 0, 1005],
    [500, 0, 2005],
  ]);
});

test("the traffic by its feed's id: an airliner come into range takes nobody's pair; one gone is drawn as the first frame has it", () => {
  const a = [o("a320", [0, 0, 3000], "trf:1"), o("b738", [100, 0, 4000], "trf:2")];
  const b = [o("a320", [0, 0, 2900], "trf:3"), o("a320", [0, 0, 2990], "trf:1")];
  const m = othersBetween(a, b, 0.5);
  expect(m[0]!.rel).toEqual([0, 0, 2995]);
  expect(m[1]).toBe(a[1]!);
});

test("farther than 1 km in a step: not the same one (two missiles of a salvo, one gone)", () => {
  const a = [o("aim120", [0, 0, 100])];
  const b = [o("aim120", [0, 0, 1500])];
  expect(othersBetween(a, b, 0.5)[0]).toBe(a[0]!);
});

test("the axes the short way, their lengths kept (the traffic's carry its size)", () => {
  const A = {
    ...o("a320", [0, 0, 0], "trf:1"),
    axes: [
      [40, 0, 0],
      [0, 40, 0],
      [0, 0, 40],
    ],
  } as unknown as O;
  const B = {
    ...o("a320", [0, 0, 0], "trf:1"),
    axes: [
      [0, 0, -40],
      [0, 40, 0],
      [40, 0, 0],
    ],
  } as unknown as O;
  const m = othersBetween([A], [B], 0.5)[0]!;
  expect(Math.hypot(...m.axes[0])).toBeCloseTo(40, 9);
  expect(m.axes[0][0]).toBeCloseTo(40 / Math.SQRT2, 9);
});

test("the room's others by their slot: places (rel and X) interpolated, axes the short way; one in the first frame only kept", () => {
  const n = (slot: number, z: number) =>
    ({ slot, id: "f35", rel: [0, 0, z], X: [1e6, 0, z], axes: I, axesHome: I }) as unknown as Renderer["netOthers"][number];
  const a = [n(2, 100), n(3, 500)];
  const b = [n(3, 520), n(2, 110)];
  const m = netBetween(a, b, 0.5);
  expect(m.map((x) => [x.rel[2], x.X[2], x.X[0]])).toEqual([
    [105, 105, 1e6],
    [510, 510, 1e6],
  ]);
  expect(netBetween(a, [n(2, 110)], 0.5)[1]).toBe(a[1]!);
});

test("the traffic's lights: the same count interpolated, else the first frame's", () => {
  const L = (z: number) => ({ at: [0, 0, z], colour: [1, 0, 0], size: 1 });
  expect(lampsBetween([L(10)], [L(20)], 0.25)[0]!.at).toEqual([0, 0, 12.5]);
  const a = [L(10)];
  expect(lampsBetween(a, [L(20), L(30)], 0.25)).toBe(a);
});
