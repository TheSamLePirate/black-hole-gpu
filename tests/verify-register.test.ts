import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { computeImpact } from "../scripts/proof-impact";
import { importsOf, parseJunit } from "../scripts/explore";
import { EXPLORERS, guardMatches, impactedExplorers } from "../src/verify/explorers";

// The explorers' register held to the folder (src/verify/explorers.ts — docs/VERIFICATION-FORMELLE.md): an explorer missing from
// it would never be selected by a change (check:impact, proof-impact, the dashboard), a guard matching no code would guard
// nothing. And the impact's choice, the JUnit report's reading, checked on known cases.

const ROOT = join(import.meta.dir, "..");
const tracked = Bun.spawnSync(["git", "ls-files"], { cwd: ROOT }).stdout.toString().split("\n").filter(Boolean);

describe("the explorers' register", () => {
  test("every explorer of tests/verify/ is registered, every entry's file exists, no file twice", () => {
    const onDisk = readdirSync(join(ROOT, "tests/verify")).filter((f) => f.endsWith(".test.ts"));
    expect(onDisk.filter((f) => !EXPLORERS.some((e) => e.file === f))).toEqual([]);
    expect(EXPLORERS.filter((e) => !existsSync(join(ROOT, "tests/verify", e.file))).map((e) => e.file)).toEqual([]);
    expect(new Set(EXPLORERS.map((e) => e.file)).size).toBe(EXPLORERS.length);
  });

  test("every guard matches code of the repository (a guard on nothing guards nothing)", () => {
    const dead = EXPLORERS.flatMap((e) => e.guards.filter((g) => !tracked.some((f) => guardMatches(g, f))).map((g) => `${e.file}: ${g}`));
    expect(dead).toEqual([]);
  });

  test("the impact: the formation law touches its explorers, a doc nothing, the explorer's engine everything", () => {
    const f = impactedExplorers(["src/game/formation.ts"]).map((e) => e.file);
    expect(f).toContain("formation-explore.test.ts");
    expect(f).toContain("aar-law-explore.test.ts");
    expect(f).not.toContain("ui-escape.test.ts");
    expect(impactedExplorers(["docs/VOL-AVIONS.md"])).toEqual([]);
    expect(impactedExplorers(["tests/verify/explorer.ts"]).length).toBe(EXPLORERS.length);
    // (an explorer's own file; a world it imports)
    expect(impactedExplorers(["tests/verify/pcd-explore.test.ts"]).map((e) => e.file)).toEqual(["pcd-explore.test.ts"]);
    const viaWorld = impactedExplorers(["tests/verify/room-world.ts"], importsOf).map((e) => e.file);
    expect(viaWorld).toContain("room-dock-explore.test.ts");
    expect(viaWorld).not.toContain("formation-explore.test.ts");
  });

  test("proof-impact names the explorers a change touches", () => {
    const plan = computeImpact(["src/ui/netsession.ts"]);
    expect(plan.explorers).toContain("room-dock-explore");
  });

  test("the JUnit report read: a file's tests, its failures with their message, its time", () => {
    const xml = `<testsuites><testsuite name="tests/verify/a.test.ts" file="tests/verify/a.test.ts">
      <testcase name="one" time="1.5" file="tests/verify/a.test.ts" />
      <testcase name="two &amp; more" time="0.25" file="tests/verify/a.test.ts"><failure message="expect(received).toEqual(expected)" type="AssertionError" /></testcase>
      </testsuite></testsuites>`;
    const [r] = parseJunit(xml, "t", "r");
    expect(r).toEqual({
      file: "a.test.ts",
      tests: 2,
      failures: 1,
      skipped: 0,
      time: 1.75,
      at: "t",
      rev: "r",
      failed: [{ name: "two & more", message: "expect(received).toEqual(expected)" }],
    });
  });
});
