// The e2e's journal of verdicts (scripts/lib/e2e-journal.ts, scripts/e2e-verdicts.ts): bun's report and output read as one verdict per
// file, the lines kept and settled, what the triage says of a file.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nightLines, standing, unstable } from "../scripts/e2e-verdicts";
import { fileInfo } from "./e2e/lib/banner";
import { budgetOf, causesOf, type Line, note, readLines, settled, verdictsOf } from "../scripts/lib/e2e-journal";

const dir = mkdtempSync(join(tmpdir(), "e2e-journal-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const line = (o: Partial<Line>): Line => ({ run: "r1", file: "landing", at: 1, host: "m1", commit: "abc", dirty: false, v: "pass", ...o });

test("bun's own report and output: one verdict per file, the first failure and its reason, a broken import seen", () => {
  writeFileSync(
    join(dir, "a.e2e.test.ts"),
    `import { describe, expect, test } from "bun:test";
describe("the page", () => {
  test("holds <a> & \\"b\\"", () => {});
  test.skip("later", () => {});
  test("lands", () => { expect(1).toBe(2); });
  test("goes round", () => { throw new Error("no runway & no fuel"); });
});`,
  );
  writeFileSync(join(dir, "b.e2e.test.ts"), `import "./missing"; import { test } from "bun:test"; test("never", () => {});`);
  writeFileSync(join(dir, "c.e2e.test.ts"), `import { test } from "bun:test"; test("fine", () => {});`);
  const xml = join(dir, "o.xml");
  const files = ["a", "b", "c"].map((f) => `./${f}.e2e.test.ts`);
  const p = Bun.spawnSync(["bun", "test", ...files, "--reporter=junit", `--reporter-outfile=${xml}`], {
    cwd: dir,
    stdout: "pipe",
    stderr: "pipe",
  });
  const v = verdictsOf(readFileSync(xml, "utf8"), files, p.stdout.toString() + p.stderr.toString());
  expect(v.a).toMatchObject({ v: "fail", pass: 1, skip: 1, fail: 2, why: "lands — expect(received).toBe(expected)" });
  expect(v.b).toMatchObject({ v: "none", pass: 0, fail: 0 });
  expect(v.c).toMatchObject({ v: "pass", pass: 1, fail: 0 });
  expect(v.c!.why).toBeUndefined();
});

test("why a test failed: its own error, the time limit said after it; never a passing one's, nor the list bun repeats", () => {
  const out = `error: swallowed by a test that passes
(pass) A > one [1.00ms]
\x1b[31merror\x1b[0m: the gear is up
      at x.ts:1
(fail) A > two [2.10ms]
(fail) A > three [60001.20ms]
  ^ this test timed out after 60000ms.
2 tests failed:
error: again
(fail) A > two [2.10ms]`;
  expect(causesOf(out)).toEqual({ two: "the gear is up", three: "this test timed out after 60000ms." });
});

test("a run begun then judged is one line, its start kept; one never judged stays begun; a cut line is left out", () => {
  const path = join(dir, "j", "v.jsonl");
  note([line({ v: "begun", at: 10 })], path);
  note([line({ v: "fail", at: 12, why: "x" }), line({ run: "r2", file: "tars", v: "begun", at: 20 })], path);
  writeFileSync(path, `${readFileSync(path, "utf8")}{"run":"r3","fi`);
  const L = settled(readLines(path));
  expect(L.map((l) => [l.file, l.v, l.at])).toEqual([
    ["landing", "fail", 10],
    ["tars", "begun", 20],
  ]);
  // (the verdict first, the beginning after — two journals put together: the verdict stays)
  expect(settled([line({ v: "pass", at: 5 }), line({ v: "begun", at: 4 })])).toEqual([line({ v: "pass", at: 5 })]);
  expect(readLines(join(dir, "none"))).toEqual([]);
});

test("a journal that cannot be written never fails the run", () => {
  writeFileSync(join(dir, "file"), "");
  expect(() => note([line({})], join(dir, "file", "v.jsonl"))).not.toThrow();
});

test("unstable: a pass and a failure on the same clean commit and machine, nothing else", () => {
  expect(unstable([line({}), line({ v: "fail" })])).toEqual([{ file: "landing", commit: "abc", pass: 1, fail: 1 }]);
  expect(unstable([line({}), line({ v: "fail", commit: "def" })])).toEqual([]);
  expect(unstable([line({}), line({ v: "fail", dirty: true })])).toEqual([]);
  expect(unstable([line({}), line({ v: "fail", host: "m2" })])).toEqual([]);
});

test("what the triage says of a file", () => {
  const D = 86_400_000;
  const now = 100 * D;
  expect(standing([], 0, now)).toBe("unseen");
  expect(standing([line({ at: D })], 0, now)).toBe("first");
  expect(standing([line({ at: D }), line({ at: 9 * D, v: "begun" })], 0, now)).toBe("passing");
  expect(standing([line({ at: 9 * D, v: "begun" })], 0, now)).toBe("again");
  expect(standing([line({ at: D }), line({ at: 9 * D, v: "fail" })], 0, now)).toBe("red");
  expect(standing([], 95 * D, now)).toBe("young");
  expect(standing([line({ at: 96 * D, v: "fail" })], 95 * D, now)).toBe("red");
});

test("a night of kerr-mini is a run like another", () => {
  const n = `{"at":"2026-12-09T22:39:13.267Z","commit":"387af4be","host":"mini","name":"ui-walk","ok":false,"pass":1,"fail":2,"ms":88850,"note":"a panel"}\n`;
  expect(nightLines(n)).toEqual([
    expect.objectContaining({
      file: "ui-walk",
      v: "fail",
      s: 89,
      commit: "387af4be",
      why: "a panel",
      at: Date.parse("2026-12-09T22:39:13.267Z"),
    }),
  ]);
});

test("the time a header gives itself: the longest it says, the first said", () => {
  expect(budgetOf("// A film.\n// Duration: ~4–6 min (boot 90 s).\n")).toBe(360);
  expect(budgetOf("// Duration: about 1.5 min")).toBe(90);
  expect(budgetOf("// … ended. Duration: ~45 s here")).toBe(45);
  expect(budgetOf("// Duration: long on the mini:\n// ~2 h there")).toBe(7200);
  expect(budgetOf("// Duration: long\n// Done when: 3 min of flight")).toBeNull();
  expect(budgetOf("// A film of 4 min")).toBeNull();
});

test("a measure and a film are read where they are, by their name alone", () => {
  expect(fileInfo("a11y.e2e.test.ts").tests.length).toBeGreaterThan(0);
  expect(fileInfo("profile-floor.e2e.test.ts").tests.length).toBeGreaterThan(0);
  expect(fileInfo("a320-cine.e2e.test.ts").duration).toContain("min");
});
