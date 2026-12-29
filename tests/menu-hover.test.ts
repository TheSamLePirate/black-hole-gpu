import { expect, test } from "bun:test";
import { hoverGate } from "../src/ui/menu/hover";

// The pointer over a menu's item (src/ui/menu/hover.ts): it counts when it came there by moving; a page opening under a still pointer
// — the one that just clicked — sends the same event for the item now under it, and that one is not a choice.

test("the pointer came by moving: it counts; a page opened under a still one: it does not", () => {
  const g = hoverGate();
  g.moved(100, 100);
  // (the item reached: the event of the arrival comes before the move that made it)
  expect(g.entered(140, 120)).toBe(true);
  g.moved(140, 120);
  // (a click there opens another page: its item under the pointer, at the very same place)
  expect(g.entered(140, 120)).toBe(false);
  expect(g.entered(140, 120)).toBe(false);
  // (then it moves, by a pixel: a choice again)
  expect(g.entered(141, 120)).toBe(true);
});

test("a pointer never seen yet: the first arrival counts", () => {
  expect(hoverGate().entered(10, 10)).toBe(true);
});

test("the witness: without the gate every event counts — the defect", () => {
  const naive = { entered: () => true };
  expect(naive.entered()).not.toBe(((g) => (g.moved(5, 5), g.entered(5, 5)))(hoverGate()));
});
