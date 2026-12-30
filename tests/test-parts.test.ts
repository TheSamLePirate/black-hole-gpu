import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deal, APART, knownTimes, limitOf, longTests, pieces, runAll, runsOf, testFiles, testTimes } from "../scripts/test-parts";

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

test("the parts weigh the same, but one longer file", () => {
  const parts = deal(["a", "b", "c", "d", "e", "new"], { a: 9, b: 5, c: 4, d: 3, e: 3 }, 2);
  expect(parts).toEqual([
    ["a", "d", "new"],
    ["b", "c", "e"],
  ]);
  // (one that keeps several cores busy leaves the others to the other machine)
  const flight = "tests/verify/flight-explore.test.ts";
  expect(deal([flight, "a", "b", "c"], { [flight]: 5, a: 5, b: 5, c: 5 }, 2)).toEqual([[flight], ["a", "b", "c"]]);
});

test("on a machine the longest file starts first, alone; the short ones go by batches; none is lost", () => {
  const times = { "z-long": 400, "a-mid": 25, b: 12, c: 9, d: 7 };
  expect(runsOf(["a-mid", "b", "c", "d", "new", "z-long"], times).map((r) => r.files)).toEqual([
    ["z-long"],
    ["a-mid"],
    ["c", "d", "new"],
    ["b"],
  ]);
  const files = testFiles();
  const runs = runsOf(files, knownTimes(), longTests());
  expect([...new Set(runs.flatMap((r) => r.files))].sort()).toEqual(files);
  // (a file cut is whole again: its last run takes every test the others do not name)
  for (const f of files) {
    const own = runs.filter((r) => r.files.includes(f));
    if (own.length > 1) expect(own.filter((r) => r.only?.startsWith("^(?!")).length).toBe(1);
    else expect(own[0]!.only).toBeUndefined();
  }
  expect([...APART].filter((f) => !files.includes(f))).toEqual([]);
  // (a test judged by a later one stays with it, in the run that names none)
  const cut = pieces("tests/verify/drone-explore.test.ts", { "DSIM-1…5, over every order": 200, "DSIM-3D alone": 300 }, 550);
  expect(cut.map((r) => [r.only!.includes("DSIM-1"), r.s])).toEqual([
    [false, 300],
    [false, 250],
  ]);
  expect(runsOf([], {})).toEqual([]);
});

test("the runs of a part: a failure is said and does not stop the others, each file has its own world and its line in a report", async () => {
  const dir = mkdtempSync(join(tmpdir(), "parts-"));
  try {
    const file = (name: string, body: string) =>
      writeFileSync(join(dir, name), `import { expect, test } from "bun:test";\ntest("${name}", () => { ${body} });`);
    writeFileSync(join(dir, "shared.ts"), "export const s = { n: 0 };");
    const alone = `const { s } = require("./shared"); s.n++; expect(s.n).toBe(1);`;
    file("a.test.ts", alone);
    file("b.test.ts", alone);
    file("c.test.ts", "expect(1).toBe(2);");
    const flags = ["--parallel", "--reporter=junit", "--reporter-outfile=junit-1.xml"];
    const failed = await runAll([{ files: ["c.test.ts"] }, { files: ["a.test.ts", "b.test.ts"] }], flags, 2, dir);
    expect(failed).toEqual([{ files: ["c.test.ts"] }]);
    const seen = [1, 2].map((i) => Object.keys(testTimes(readFileSync(join(dir, `junit-1-${i}.xml`), "utf8"))).sort());
    expect(seen).toEqual([["c.test.ts"], ["a.test.ts", "b.test.ts"]]);
    expect(await runAll([{ files: ["a.test.ts"] }], flags, 2, dir)).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// (30 Dec 2026, run 52844502055: one file hung, the site held 45 min and nothing said which)
test("a run that hangs — a loop no test's limit can end, a child left with its output open — is ended with all it started, and named", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hung-"));
  const log = console.log;
  const lines: string[] = [];
  try {
    writeFileSync(
      join(dir, "loop.test.ts"),
      `import { test } from "bun:test";
import { writeFileSync } from "node:fs";
test("never ends", () => {
  const child = Bun.spawn(["sleep", "60"], { stdio: ["ignore", "inherit", "inherit"] });
  writeFileSync("child.pid", String(child.pid));
  console.log("was here");
  for (;;);
});`,
    );
    writeFileSync(join(dir, "fine.test.ts"), `import { test } from "bun:test";\ntest("fine", () => {});`);
    console.log = (...a: unknown[]) => void lines.push(a.join(" "));
    const t0 = performance.now();
    const runs = [{ files: ["loop.test.ts"] }, { files: ["fine.test.ts"] }];
    const failed = await runAll(runs, ["--parallel"], 2, dir, (r) => (r.files[0] === "loop.test.ts" ? 3 : 60));
    console.log = log;
    expect(failed).toEqual([{ files: ["loop.test.ts"] }]);
    expect(performance.now() - t0).toBeLessThan(20_000);
    const text = lines.join("\n");
    expect(text).toContain("▶ 1/2 loop.test.ts");
    expect(text).toContain("(fail) loop.test.ts — hung: ended after 3 s");
    expect(text).toContain("✓ fine.test.ts");
    await Bun.sleep(200);
    expect(() => process.kill(Number(readFileSync(join(dir, "child.pid"), "utf8")), 0)).toThrow();
  } finally {
    console.log = log;
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test("a run's limit: three times what it takes, never under 15 min; the job's own is longer than the longest", () => {
  expect(limitOf({ files: ["new.test.ts"] })).toBe(900);
  expect(limitOf({ files: ["long.test.ts"], s: 461 })).toBe(1383);
  const longest = Math.max(...runsOf(testFiles(), knownTimes(), longTests()).map((r) => limitOf(r)));
  expect(longest / 60).toBeLessThan(Number(/timeout-minutes: (\d+)/.exec(yml)![1]));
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
  expect(testTimes(xml)).toEqual({ "tests/a.test.ts": { y: 0.5, x: 3 }, "tests/b.test.ts": { z: 1 } });
});

test("a file cut in runs: each of its tests is run once, whatever its name; one renamed since is not lost, one that fails is seen", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pieces-"));
  try {
    const src = (fifth: string) => `import { describe, expect, test } from "bun:test";
import { appendFileSync } from "node:fs";
const ran = (n: string) => appendFileSync("ran.txt", n + "\\n");
describe("outer (1)", () => { test("long: a|b [x] +1.5 \\"q\\"", () => ran("1")); test("short", () => ran("2")); });
test("short", () => ran("3"));
test("long", () => ran("4"));
${fifth}`;
    writeFileSync(join(dir, "f.test.ts"), src(`test("renamed since", () => ran("5"));`));
    const ran = () => readFileSync(join(dir, "ran.txt"), "utf8").trim().split("\n").sort();
    const known = { 'long: a|b [x] +1.5 "q"': 30, long: 25, "its old name": 22 };
    const runs = pieces("f.test.ts", known, 90);
    expect(runs.map((r) => r.s)).toEqual([30, 25, 22, 13]);
    expect(await runAll(runs, ["--parallel"], 2, dir)).toEqual([]);
    expect(ran()).toEqual(["1", "2", "3", "4", "5"]);
    writeFileSync(join(dir, "f.test.ts"), src(`test("long", () => expect(1).toBe(2));`));
    expect((await runAll(runs, ["--parallel"], 2, dir)).map((r) => r.only)).toEqual([runs[1]!.only]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
