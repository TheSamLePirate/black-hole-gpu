import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { onlyTimedOut, distances, GUARDS, importsOf, pick } from "../scripts/push-tests";
import { testFiles } from "../scripts/test-parts";

// The tests a push runs before the CI (scripts/push-tests.ts): the nearest to the change first, what the budget leaves out named; and
// what made a suite green here and red there.

const ROOT = join(import.meta.dir, "..");

test("a changed file's readers, the nearest first; an unrelated test is not taken", () => {
  const imports: Record<string, string[]> = { "a.test": ["lib"], "b.test": ["mid"], mid: ["lib"], "c.test": ["other"], lib: [], other: [] };
  const far = distances(["a.test", "b.test", "c.test"], ["lib"], (f) => imports[f] ?? []);
  expect(Object.fromEntries(far)).toEqual({ lib: 0, "a.test": 1, mid: 1, "b.test": 2 });
  expect(pick(far, ["a.test", "b.test", "c.test"], { "a.test": 3 }, 100).kept).toEqual(["a.test", "b.test"]);
});

test("the budget leaves the farthest and the longest out, and says which", () => {
  const far = new Map([
    ["near", 1],
    ["long", 1],
    ["far", 2],
  ]);
  const p = pick(far, ["far", "long", "near"], { near: 2, long: 50, far: 3 }, 10);
  expect(p).toEqual({ kept: ["near", "far"], left: ["long"], s: 5 });
});

test("every guard named exists", () => {
  expect(GUARDS.filter((f) => !existsSync(join(ROOT, f)))).toEqual([]);
});

// (28 Dec 2026: `const GEOID = await …` in a helper — green under `bun test`, « Cannot access 'GARDE' before initialization » under
// `bun test --parallel`, the CI's mode: its test read the module before it had finished)
const AWAITS = /^(?:export )?(?:const|let|var)\b[^\n;]*=\s*await\b|^await\b/m;
test("no module a test imports awaits at its top level", () => {
  expect(AWAITS.test("const A = 1;\nexport const B = await f();\n")).toBe(true);
  expect(AWAITS.test("async function f() {\n  const B = await g();\n}\n")).toBe(false);
  const tests = testFiles(ROOT);
  const seen = new Set(tests);
  const stack = [...tests];
  for (let f = stack.pop(); f; f = stack.pop())
    for (const i of importsOf(f))
      if (!seen.has(i)) {
        seen.add(i);
        stack.push(i);
      }
  expect(seen.size).toBeGreaterThan(2000);
  const own = new Set(tests);
  expect([...seen].filter((f) => /\.tsx?$/.test(f) && !own.has(f) && AWAITS.test(readFileSync(join(ROOT, f), "utf8"))).sort()).toEqual([]);
});

test("a failure that is only a time limit is tried again; any other one is not", () => {
  const late = "tests/a.test.ts:\n(fail) slow [60001.00ms]\n  ^ this test timed out after 60000ms.\n";
  const wrong = "tests/b.test.ts:\nerror: expect(received).toBe(expected)\n(fail) wrong [1.00ms]\n";
  expect(onlyTimedOut(late)).toEqual(["tests/a.test.ts"]);
  expect(onlyTimedOut(`${late}\n1 tests failed:\n(fail) slow [60001.00ms]\n`)).toEqual(["tests/a.test.ts"]);
  expect(onlyTimedOut(late + wrong)).toBeNull();
  expect(onlyTimedOut(wrong)).toBeNull();
  expect(onlyTimedOut(`${late}tests/c.test.ts:\n# Unhandled error between tests\n`)).toBeNull();
  // (a run that broke without a word: never taken for a time limit)
  expect(onlyTimedOut("")).toBeNull();
});
