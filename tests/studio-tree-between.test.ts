// A recorded record between two frames (studio/tree-between.ts): the HUD's runway aid and places to come interpolated with the view.
import { expect, test } from "bun:test";
import { treeBetween } from "../src/studio/tree-between";

test("numbers interpolated where both frames have them; words, flags and nulls the first frame's", () => {
  const a = { name: "05", along: -21000, across: 2800, final: false, flareIn: null, aim: { d: [0, 0, 1], r: 21000 } };
  const b = { name: "05", along: -20986, across: 2789, final: true, flareIn: 40, aim: { d: [0.02, 0, 1], r: 20986 } };
  const m = treeBetween(a, b, 0.5);
  expect(m.along).toBe(-20993);
  expect(m.across).toBe(2794.5);
  expect(m.final).toBe(false);
  expect(m.flareIn).toBeNull();
  expect(m.aim.d).toEqual([0.01, 0, 1]);
  expect(m.aim.r).toBe(20993);
});

test("a list grown or shrunk between the frames (a gate passed, a fix gone): the first frame's", () => {
  const a = { gates: [[{ d: [0, 0, 1], r: 1 }], [{ d: [0, 0, 1], r: 2 }]] };
  const b = { gates: [[{ d: [0, 0, 1], r: 3 }]] };
  expect(treeBetween(a, b, 0.5).gates).toBe(a.gates);
});

test("u at 0, or b missing: a itself", () => {
  const a = { x: 1 };
  expect(treeBetween(a, { x: 3 }, 0)).toBe(a);
  expect(treeBetween(a, null, 0.5)).toBe(a);
  expect(treeBetween(1, Number.NaN, 0.5)).toBe(1);
});
