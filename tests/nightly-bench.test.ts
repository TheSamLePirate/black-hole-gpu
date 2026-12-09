import { describe, expect, test } from "bun:test";
import { baseline, judge, type NightRow } from "../scripts/nightly-bench";

// The nightly bench's verdict (audit 2026-11-10, QA-12): a night's GPU p50 against the median of the last seven measured nights;
// over by more than 10 %: a regression. The witnesses: a night 20 % slower is caught, one 5 % slower and an identical one are not;
// too few nights, the nights not measured — no verdict.

const night = (gpuP50: number, ok = true): NightRow => ({ at: `${Math.random()}`, commit: "x", ok, gpuP50 });

test("the baseline: the median of the last seven measured nights; fewer than three — none", () => {
  expect(baseline([night(20), night(22)])).toBeNull();
  expect(baseline([night(20), night(30, false), night(22), night(21)])).toBe(21);
  expect(baseline([1, 2, 3, 4, 5, 6, 7, 8, 9, 100].map((v) => night(v)))).toBe(7);
});

test("the verdict: 20 % slower caught, 5 % and the same not; a night not measured — none", () => {
  const before = [20, 20.4, 19.8, 20.1, 20].map((v) => night(v));
  expect(judge(night(24), before).regressed).toBe(true);
  expect(judge(night(21), before).regressed).toBe(false);
  expect(judge(night(20), before)).toMatchObject({ regressed: false, over: 0 });
  expect(judge(night(99, false), before).regressed).toBe(false);
  expect(judge(night(99), before.slice(0, 2)).regressed).toBe(false);
});

// The contracts' nights (9 Dec 2026, the proof map's lot 5): a verdict read from bun test's own lines, never a pass by default.
describe("a contract's night: its verdict", () => {
  const { verdictOf, CONTRACTS } = require("../scripts/nightly-bench") as typeof import("../scripts/nightly-bench");
  test("passed: its counts; failed: its first failure; no test run is not a pass", () => {
    expect(verdictOf(" 3 pass\n 0 fail\nRan 3 tests", 0)).toEqual({ ok: true, pass: 3, fail: 0 });
    const bad = verdictOf("(fail) ui-walk > every transition [12.0ms]\n 2 pass\n 1 fail\n", 1);
    expect(bad.ok).toBe(false);
    expect(bad.fail).toBe(1);
    expect(bad.note).toContain("every transition");
    // (the e2e skipped — E2E unset —, or the runner killed before its counts: never a pass)
    expect(verdictOf(" 0 pass\n 3 skip\n", 0).ok).toBe(false);
    expect(verdictOf("", 137).ok).toBe(false);
  });
  test("each contract's file exists; the reports are each its own", () => {
    for (const c of CONTRACTS) expect(require("node:fs").existsSync(`${import.meta.dir}/../${c.file}`)).toBe(true);
    const reports = CONTRACTS.flatMap((c) => (c.report ? [c.report] : []));
    expect(new Set(reports).size).toBe(reports.length);
  });
});

test("a Git LFS pointer read (the night's clone has pointers, made real for the e2e); any other text is not one", () => {
  const { lfsPointer } = require("../scripts/nightly-bench") as typeof import("../scripts/nightly-bench");
  const oid = "a".repeat(64);
  expect(lfsPointer(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize 1234\n`)).toEqual({ oid, size: 1234 });
  expect(lfsPointer("export const x = 1;\n")).toBeNull();
  expect(lfsPointer(`version https://git-lfs.github.com/spec/v1\noid sha256:short\nsize 1\n`)).toBeNull();
});
