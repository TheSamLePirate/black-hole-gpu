import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EXPLORERS } from "../src/verify/explorers";
import {
  ALONE,
  APART,
  astray,
  deal,
  knownTimes,
  learned,
  limitOf,
  longTests,
  pieces,
  reportsOf,
  runAll,
  runsOf,
  tableOf,
  testFiles,
  testTimes,
  weighed,
} from "../scripts/test-parts";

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
  // (whatever the table: the committed one, none, one that is all wrong)
  const wrong = Object.fromEntries(files.map((f, i) => [f, (i * 7919) % 1000]));
  for (const times of [knownTimes(), {}, wrong]) expect(deal(files, weighed(files, times), matrix.length).flat().sort()).toEqual(files);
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

// (1 Jan 2027: 20 explorers out of 52 were not in the table, half a second each for the deal, up to 212 s in truth)
test("an explorer nobody has timed counts for what explorers take, and runs alone; an ordinary new file stays small", () => {
  const [a, b, c, fresh] = EXPLORERS.map((e) => `tests/verify/${e.file}`) as [string, string, string, string];
  const files = [a, b, c, fresh, "tests/new.test.ts"];
  const times = weighed(files, { [a]: 300, [b]: 100, [c]: 30 });
  expect(times[fresh]).toBe(100);
  expect(times["tests/new.test.ts"]).toBeUndefined();
  expect(runsOf(files, times).find((r) => r.files.includes(fresh))!.files).toEqual([fresh]);
  expect(weighed([fresh], {})[fresh]).toBe(ALONE);
  const known = { [fresh]: 3 };
  expect(weighed([fresh], known)).toBe(known);
});

test("a run's reports teach the next deal: what its processes took, imports included; what it did not run is kept, what is gone is not", async () => {
  const dir = mkdtempSync(join(tmpdir(), "learn-"));
  try {
    const wait = (name: string, ms: number) => `import { test } from "bun:test";\ntest("${name}", () => Bun.sleep(${ms}));`;
    // (1,2 s before its test: its report says nothing of it)
    writeFileSync(join(dir, "slow.test.ts"), `await Bun.sleep(1200);\n${wait("slow", 1000)}`);
    writeFileSync(join(dir, "red.test.ts"), `import { expect, test } from "bun:test";\ntest("red", () => expect(1).toBe(2));`);
    const flags = ["--parallel", "--reporter=junit", "--reporter-outfile=junit-1.xml"];
    await runAll([{ files: ["slow.test.ts"] }, { files: ["red.test.ts"] }], flags, 2, dir);
    const reports = reportsOf(dir);
    expect(reports.runs.map((r) => r.files)).toEqual([["slow.test.ts"]]);
    const before = tableOf(
      JSON.stringify({ seconds: { "slow.test.ts": 90, "kept.test.ts": 40, "gone.test.ts": 50 }, longest: { "kept.test.ts": 30 } }),
    );
    const { table: t, read } = learned(before, [reports], new Set(["slow.test.ts", "red.test.ts", "kept.test.ts"]));
    expect(read).toBe(1);
    expect(Object.keys(t.seconds).sort()).toEqual(["kept.test.ts", "slow.test.ts"]);
    expect(t.seconds["kept.test.ts"]).toBe(40);
    expect(t.seconds["slow.test.ts"]).toBeGreaterThanOrEqual(2);
    expect(t.seconds["slow.test.ts"]).toBeLessThan(60);
    expect(t.longest).toEqual({ "kept.test.ts": 30, "slow.test.ts": 1 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test("a file cut in pieces: each long test learns what its own process took", () => {
  const file = "tests/shuttle-auto.test.ts";
  const only = pieces(file, { long: 30 }, 50)[0]!.only!;
  const runs = [
    { files: [file], only, s: 42, by: { [file]: 30 } },
    { files: [file], only: "^(?!x)", s: 15, by: { [file]: 5 } },
  ];
  const { table: t } = learned(tableOf(""), [{ tests: { [file]: { long: 30, short: 5 } }, runs }], new Set([file]));
  expect(t).toEqual({ seconds: { [file]: 57 }, longest: { [file]: 30 }, tests: { [file]: { long: 42 } } });
});

test("a table that is not one: nothing known, never an error", () => {
  const none = { seconds: {}, longest: {}, tests: {} };
  for (const bad of ["", "null", "[]", "{", '"x"', '{"seconds":[],"tests":3}', '{"seconds":{"a":"9","b":-1,"c":null}}'])
    expect(tableOf(bad)).toEqual(none);
});

test("every machine deals by the same table: two tables would lose a file and run another twice; the workflows read the cache once", () => {
  // (the danger, shown: machine 1 with one table, machine 2 with another)
  const files = ["a", "b", "c", "d"];
  const mixed = [deal(files, { a: 9, b: 5, c: 4, d: 3 }, 2)[0]!, deal(files, { a: 1, b: 2, c: 30, d: 40 }, 2)[1]!].flat();
  expect(files.every((f) => mixed.filter((x) => x === f).length === 1)).toBe(false);
  interface Step {
    uses?: string;
    with?: { path?: string };
    run?: string;
    env?: Record<string, string>;
  }
  for (const [name, job, from] of [
    ["pages", "tests", "gate"],
    ["proofs", "explorers", "times"],
  ] as const) {
    const w = Bun.YAML.parse(readFileSync(join(import.meta.dir, `../.github/workflows/${name}.yml`), "utf8")) as {
      jobs: Record<string, { needs?: string | string[]; outputs?: Record<string, string>; steps: Step[] }>;
    };
    const j = w.jobs[job]!;
    expect([j.needs].flat()).toContain(from);
    expect(w.jobs[from]!.outputs!.times).toBe("${{ steps.times.outputs.times }}");
    expect(j.steps.find((s) => s.run?.includes("test-parts.ts"))!.env!.TEST_TIMES_JSON).toBe(`\${{ needs.${from}.outputs.times }}`);
    // (a machine that read the cache itself might read another table than its neighbour)
    expect(j.steps.filter((s) => s.with?.path === ".test-times.json")).toEqual([]);
    const learn = w.jobs.learn!;
    expect([learn.needs].flat()).toContain(job);
    expect(learn.steps.some((s) => s.run?.includes("--seen"))).toBe(true);
  }
  // (the site does not wait for the learning)
  expect(yml.slice(yml.indexOf("\n  site:\n")).slice(0, 700)).not.toContain("learn");
});

test("the machines' reports: a file none ran is named, one that two ran too", () => {
  const dir = mkdtempSync(join(tmpdir(), "seen-"));
  try {
    const report = (machine: string, name: string, file: string) => {
      mkdirSync(join(dir, machine), { recursive: true });
      writeFileSync(join(dir, machine, name), `<testsuites><testcase name="t" time="1" file="${file}" /></testsuites>`);
    };
    report("junit-1", "junit-1-1.xml", "a");
    // (a file cut in pieces: two reports, one machine)
    report("junit-1", "junit-1-2.xml", "a");
    report("junit-2", "junit-2-1.xml", "b");
    expect(astray(dir, ["a", "b"])).toEqual({ lost: [], twice: [] });
    expect(astray(dir, ["a", "b", "c"]).lost).toEqual(["c"]);
    report("junit-2", "junit-2-2.xml", "a");
    expect(astray(dir, ["a", "b"]).twice).toEqual(["a"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
