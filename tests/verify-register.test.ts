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

// An explorer's proof holds while its inputs are those it ran on (9 Dec 2026, the proof map's lot 2 — the pre-push's
// `explore.ts --fresh` refuses a push otherwise): its guards' files, its test file, its helpers, digested.
describe("an explorer's proof: fresh while its inputs are the same", () => {
  const { digestOf, inputsOf, staleness } = require("../scripts/explore") as typeof import("../scripts/explore");
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs") as typeof import("node:fs");
  const { tmpdir } = require("node:os") as typeof import("node:os");
  const entry = { file: "x-explore.test.ts", title: "x", lot: "test", guards: ["src/game/"] };
  const world = () => {
    const root = mkdtempSync(join(tmpdir(), "kerr-fresh-"));
    for (const d of ["src/game", "src/ui", "tests/verify"]) mkdirSync(join(root, d), { recursive: true });
    const put = (f: string, s: string) => writeFileSync(join(root, f), s);
    put("src/game/law.ts", "export const k = 1;\n");
    put("src/ui/panel.ts", "export const p = 1;\n");
    put("tests/verify/x-explore.test.ts", 'import { w } from "./x-world";\n');
    put("tests/verify/x-world.ts", "export const w = 1;\n");
    put("tests/verify/other.ts", "export const o = 1;\n");
    Bun.spawnSync(["git", "init", "-q"], { cwd: root });
    const files = inputsOf(entry, root);
    const last = {
      full: null,
      files: {
        [entry.file]: {
          file: entry.file,
          tests: 1,
          failures: 0,
          skipped: 0,
          time: 1,
          at: "",
          rev: "",
          failed: [],
          digest: digestOf(files, root),
          inputs: files.length,
        },
      },
    };
    const stale = () => staleness(root, last, [entry]).get(entry.file);
    return { root, put, files, last, stale };
  };

  test("its inputs: the guarded files, its test file, the helpers it imports — not the others", () => {
    const w = world();
    try {
      expect(w.files).toEqual(["src/game/law.ts", "tests/verify/x-explore.test.ts", "tests/verify/x-world.ts"]);
    } finally {
      rmSync(w.root, { recursive: true, force: true });
    }
  });

  test("witnesses: a guarded file, a helper changed, a guarded file added, a failure — stale; the rest changed — fresh", () => {
    const w = world();
    try {
      expect(w.stale()).toBeUndefined();
      // (negative: what it does not read)
      w.put("src/ui/panel.ts", "export const p = 2;\n");
      w.put("tests/verify/other.ts", "export const o = 2;\n");
      expect(w.stale()).toBeUndefined();
      // (positive: each of its inputs)
      w.put("src/game/law.ts", "export const k = 2;\n");
      expect(w.stale()).toContain("its inputs changed");
      w.put("src/game/law.ts", "export const k = 1;\n");
      expect(w.stale()).toBeUndefined();
      w.put("tests/verify/x-world.ts", "export const w = 2;\n");
      expect(w.stale()).toContain("its inputs changed");
      w.put("tests/verify/x-world.ts", "export const w = 1;\n");
      w.put("src/game/new.ts", "export const n = 1;\n");
      expect(w.stale()).toContain("its inputs changed");
      rmSync(join(w.root, "src/game/new.ts"));
      expect(w.stale()).toBeUndefined();
      w.last.files[entry.file]!.failures = 1;
      expect(w.stale()).toContain("failing");
      expect(staleness(w.root, { full: null, files: {} }, [entry]).get(entry.file)).toBe("never proved");
    } finally {
      rmSync(w.root, { recursive: true, force: true });
    }
  });
});
