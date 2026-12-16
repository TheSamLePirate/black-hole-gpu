import { expect, test } from "bun:test";
import { bestThreshold, calibrate, type VoteRow } from "../scripts/quality-thresholds";

// RM4 (PLAN-REGLAGES-MACHINES, D24): the votes calibrate the probes — the threshold « a visible difference » found where the eye's votes
// split (positive witness: a clean split found exactly, all agreeing; a crossed vote written as a disagreement), none without votes of
// both kinds (negative), the last vote of a pair counting, the controls counted apart.

const v = (pair: string, flip: number, verdict: VoteRow["verdict"], env = "sea", variant = "x"): VoteRow => ({
  session: "s",
  pair,
  env,
  variant,
  verdict,
  flip,
  ssim: 1 - flip,
});

test("a clean split: the threshold between the last « same » and the first « seen », every vote agreeing", () => {
  const t = bestThreshold([
    { pair: "a", value: 0.01, seen: false },
    { pair: "b", value: 0.02, seen: false },
    { pair: "c", value: 0.05, seen: true },
    { pair: "d", value: 0.09, seen: true },
  ]);
  expect(t?.at).toBeCloseTo(0.035, 5);
  expect(t?.agree).toBe(4);
  expect(t?.disagree).toEqual([]);
});

test("a crossed vote is written as a disagreement, not hidden", () => {
  const t = bestThreshold([
    { pair: "a", value: 0.01, seen: false },
    { pair: "b", value: 0.06, seen: false },
    { pair: "c", value: 0.05, seen: true },
    { pair: "d", value: 0.09, seen: true },
    { pair: "e", value: 0.1, seen: true },
  ]);
  expect(t?.agree).toBe(4);
  expect(t?.disagree.length).toBe(1);
});

test("no threshold without votes of both kinds", () => {
  expect(bestThreshold([{ pair: "a", value: 0.1, seen: true }])).toBeNull();
  expect(bestThreshold([])).toBeNull();
});

test("calibrate: per environment, the last vote of a pair counting, the controls apart", () => {
  const c = calibrate([
    v("sea-1", 0.01, "variant"),
    v("sea-1", 0.01, "same"),
    v("sea-2", 0.08, "base"),
    v("orbit-1", 0.02, "same", "orbit"),
    v("orbit-2", 0.1, "variant", "orbit"),
    v("sea-aa", 0.005, "base", "sea", "aa"),
  ]);
  expect(c.votes).toBe(5);
  expect(c.controls).toEqual({ n: 1, guessed: ["sea-aa"] });
  expect(c.envs.sea?.flip?.agree).toBe(2);
  expect(c.envs.orbit?.variantBetter).toEqual(["orbit-2"]);
});
