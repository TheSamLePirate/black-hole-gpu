import { expect, test } from "bun:test";
import { blindPairs, verdictOf } from "../scripts/dashboard/votes";
import type { Pair } from "./e2e/probes/quality-pairs.e2e.test";

// RM4 (PLAN-REGLAGES-MACHINES, D24): the vote page is blind — what it is given names no variant, no side, no figure (positive witness:
// the pairs' own ids, files and figures carry them, and none reaches the page); a choice resolved to the base or the variant by the
// side drawn for that pair.

const pair = (id: string, baseSide: "A" | "B"): Pair => ({
  id,
  env: "night",
  variant: id.split("-")[1]!,
  label: "no dynamic resolution, ratio × 0.85",
  baseSide,
  a: { still: `remote-results/quality-pairs/s/${baseSide === "A" ? "night-base" : id}-still.png`, clip: "x.mp4" },
  b: { still: `remote-results/quality-pairs/s/${baseSide === "B" ? "night-base" : id}-still.png`, clip: "y.mp4" },
  flip: 0.2266,
  ssim: 0.8,
});

test("blind: the page's pairs carry no variant name, no side, no figure", () => {
  const ps = [pair("night-ratio85", "A"), pair("night-shadeEighth", "B")];
  // (the witness: the source does carry them)
  expect(JSON.stringify(ps)).toMatch(/ratio85|base|0\.2266|baseSide/);
  const seen = JSON.stringify(blindPairs("s", ps, () => null));
  for (const leak of ["ratio85", "shadeEighth", "base", "0.2266", "baseSide", "label", "dynamic"]) expect(seen).not.toContain(leak);
  expect(blindPairs("s", ps, () => null).map((p) => p.id)).toEqual(["0", "1"]);
});

test("a choice resolved by the side drawn", () => {
  expect(verdictOf({ baseSide: "A" }, "A")).toBe("base");
  expect(verdictOf({ baseSide: "A" }, "B")).toBe("variant");
  expect(verdictOf({ baseSide: "B" }, "A")).toBe("variant");
  expect(verdictOf({ baseSide: "B" }, "same")).toBe("same");
});
