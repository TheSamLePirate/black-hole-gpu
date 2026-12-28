import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deal, junitTimes, knownTimes, testFiles } from "../scripts/test-parts";

// The CI's unit suite, one part a machine (scripts/test-parts.ts): a file in no part would be a test nobody runs any more.

const yml = readFileSync(join(import.meta.dir, "../.github/workflows/pages.yml"), "utf8");
const matrix = JSON.parse(/part: (\[[^\]]*\])/.exec(yml)![1]!) as number[];

test("every test file of the repository is in one part, and one only; the workflow runs every part", () => {
  const files = testFiles();
  // (never Bun.$ here: beside other processes its buffered command sometimes never ends — 30 s, then red, twice on 28 Dec 2026)
  const tracked = Bun.spawnSync(["git", "ls-files"], { cwd: join(import.meta.dir, "..") })
    .stdout.toString()
    .split("\n")
    .filter((f) => /[._](test|spec)\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/.test(f) && existsSync(join(import.meta.dir, "..", f)));
  expect(tracked.filter((f) => !files.includes(f))).toEqual([]);
  const parts = deal(files, knownTimes(), matrix.length);
  expect(parts.flat().sort()).toEqual(files);
  expect(matrix).toEqual(Array.from({ length: matrix.length }, (_, i) => i + 1));
  expect(yml).toContain(`bun scripts/test-parts.ts \${{ matrix.part }}/${matrix.length} --parallel`);
});

test("the parts weigh the same, but one longer file; the longest file starts first", () => {
  const parts = deal(["a", "b", "c", "d", "e", "new"], { a: 9, b: 5, c: 4, d: 3, e: 3 }, 2);
  expect(parts).toEqual([
    ["a", "d", "new"],
    ["b", "c", "e"],
  ]);
});

test("the site is not published before the tests have passed", () => {
  const site = yml.slice(yml.indexOf("\n  site:\n"));
  expect(site.slice(0, 700)).toMatch(/needs: \[[^\]]*\btests\b[^\]]*\]/);
  expect(site.slice(0, 700)).toContain("needs.tests.result == 'success'");
});

test("a junit report's files and their times, whatever the suites inside", () => {
  const xml = `<testsuites name="bun test"><testsuite name="tests/a.test.ts" file="tests/a.test.ts" tests="2" time="0">
    <testcase name="y" classname="" time="0.5" file="tests/a.test.ts" assertions="1" />
    <testsuite name="inner" file="tests/a.test.ts" time="0"><testcase name="x" classname="inner" time="3" file="tests/a.test.ts" /></testsuite></testsuite>
    <testsuite name="tests/b.test.ts" time="1"><testcase name="z" time="1" file="tests/b.test.ts" /></testsuite></testsuites>`;
  expect(junitTimes(xml)).toEqual({ "tests/a.test.ts": 3.5, "tests/b.test.ts": 1 });
});
