// W13e (docs/PLAN-GUERRE-AAA.md): the team's targets shared out (game/assign.ts) — each member the nearest, the threats weighed nearer,
// none given twice while one is left, those kept kept.
import { expect, test } from "bun:test";
import { autoAssign } from "../src/game/assign";

const M = (id: string, e: number, n: number, can: "air" | "ground" | "both" = "both") => ({ id, p: [e, n, 3000], can });
const T = (id: string, e: number, n: number, air = false, threat = false) => ({ id, p: [e, n, air ? 3000 : 0], air, threat });

test("each member its nearest target, none twice while some are left; the threat first", () => {
  const plan = autoAssign(
    [M("wng:2", 0, 0), M("wng:3", 10_000, 0)],
    [T("tank", 1000, 0), T("sam", 9000, 0, false, true), T("truck", 2000, 0)],
  );
  expect(plan.get("wng:2")).toBe("tank");
  expect(plan.get("wng:3")).toBe("sam");
  // (a SAM 6 km away weighed as 3: taken before a truck 4 km away)
  const p2 = autoAssign([M("wng:2", 0, 0)], [T("truck", 4000, 0), T("sam", 6000, 0, false, true)]);
  expect(p2.get("wng:2")).toBe("sam");
});

test("more members than targets: shared again; kept ones kept; what a member cannot attack left", () => {
  const plan = autoAssign([M("a", 0, 0), M("b", 100, 0), M("c", 200, 0)], [T("x", 1000, 0), T("y", 5000, 0)]);
  expect(new Set(plan.values())).toEqual(new Set(["x", "y"]));
  expect(plan.size).toBe(3);
  const kept = autoAssign([M("a", 0, 0), M("b", 100, 0)], [T("x", 1000, 0), T("y", 5000, 0)], new Map([["a", "y"]]));
  expect(kept.get("a")).toBe("y");
  expect(kept.get("b")).toBe("x");
  expect(autoAssign([M("a", 0, 0, "air")], [T("x", 1000, 0)]).size).toBe(0);
});
