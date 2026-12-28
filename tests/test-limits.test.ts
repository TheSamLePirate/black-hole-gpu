import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_LIMIT, leastLimit, limitsOf, REFUSED, shortLimits } from "../scripts/test-limits";

// A test's limit guards against a hang (scripts/test-limits.ts): four times its longest on the CI at least, or a slower machine reddens it.

test("the limits a file writes: a test's, a hook's, an option's, the default's", () => {
  const text = `setDefaultTimeout(1_000);\ntest("a", () => {}, 2_000);\ntest.if(x)("b", async () => {}, { timeout: 3000 });\nbeforeAll(f, 4000);\nset("c", 1, 5000);\ntest("d", () => { wait(1, 2, 6000); });`;
  expect(limitsOf(text).map((l) => l.ms)).toEqual([1000, 2000, 3000, 4000]);
  expect(text.slice(limitsOf(text)[1]!.start, limitsOf(text)[1]!.end)).toBe("2_000");
});

test("witnesses: a limit met on the CI is seen; one with its margin, or a file gone, is not", () => {
  const files: Record<string, string> = { "x.test.ts": `test("a", f, 60_000);`, "y.test.ts": `test("a", f, 300_000);` };
  const read = (f: string) => files[f] ?? readFileSync("/nowhere", "utf8");
  const found = shortLimits(read, { "x.test.ts": 63, "y.test.ts": 63, "gone.test.ts": 63 });
  expect(found.map((x) => [x.file, x.least, x.limits.length])).toEqual([["x.test.ts", 300_000, 1]]);
  expect(leastLimit(2)).toBe(60_000);
});

test("no limit under twice what its file's longest test took on the CI (bun scripts/test-limits.ts --write raises them to four times)", () => {
  const under = (ms: number) => shortLimits(() => `test("a", f, ${ms});`, { "x.test.ts": 60 }, REFUSED).length;
  expect([under(119_000), under(121_000)]).toEqual([1, 0]);
  expect(shortLimits(undefined, undefined, REFUSED).map((x) => `${x.file}: ${x.least} ms at least`)).toEqual([]);
});

test("a test without its own limit has the same on the CI and before a push", () => {
  const at = (f: string) => readFileSync(join(import.meta.dir, "..", f), "utf8");
  for (const f of [".github/workflows/pages.yml", ".github/workflows/proofs.yml"])
    expect(at(f)).toContain(`--parallel --timeout ${DEFAULT_LIMIT}`);
  expect(at("scripts/push-tests.ts")).toContain(`"--timeout", "${DEFAULT_LIMIT}"`);
});
