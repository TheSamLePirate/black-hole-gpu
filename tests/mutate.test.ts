import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DOMAINS, mergeParts, nightlyJobs, type Part, shardOf } from "../scripts/mutate";
import { GUIDANCE } from "../src/controller/guidance";

// The mutation bench's mutants (scripts/mutate.ts, PLAN-VERIFICATION-REELLE V4): what it would run, checked without running it.
// A bench that silently generates fewer mutants scores itself higher — this keeps every operator and every site in it.

const ROOT = join(import.meta.dir, "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

describe("the mutation bench's guidance domain", () => {
  const D = DOMAINS.find((d) => d.id === "guidance")!;
  const ms = D.mutants(read);

  test("every operator present, every mutant a real change at its place", () => {
    const ops = new Set(ms.map((m) => m.op));
    for (const op of [
      "arbiter-call-removed",
      "owner-off-noop",
      "craft-flag-flipped",
      "variant-flipped",
      "guard-disabled",
      "statement-removed",
    ])
      expect(ops).toContain(op as never);
    for (const m of ms) {
      expect(m.before).not.toBe(m.after);
      expect(read(m.file).slice(m.start, m.end)).toBe(m.before);
    }
    expect(new Set(ms.map((m) => m.id)).size).toBe(ms.length);
  });

  test("each owner of the arbiter's table has its « let go » mutated; each start's two calls are taken out", () => {
    for (const g of GUIDANCE) expect(ms.some((m) => m.op === "owner-off-noop" && m.id.endsWith(`:${g.id}`))).toBe(true);
    // (the starts: every call site in the game's code, both the « who may » and the « take »)
    const calls = (name: string) =>
      [...new Bun.Glob("src/{controller,ui}/**/*.ts").scanSync({ cwd: ROOT })]
        .filter((f) => f !== "src/controller/guidance.ts")
        .reduce((n, f) => n + (read(f).match(new RegExp(`\\.${name}\\(`, "g"))?.length ?? 0), 0);
    const removed = ms.filter((m) => m.op === "arbiter-call-removed" && !m.id.includes("releaseGuidance"));
    expect(removed.filter((m) => m.id.includes(":may:")).length).toBe(calls("guidanceRefusal"));
    expect(removed.filter((m) => !m.id.includes(":may:")).length).toBe(calls("takeGuidance"));
    console.log(
      `  ${ms.length} mutants: ${[...new Set(ms.map((m) => m.op))].map((o) => `${o} ${ms.filter((m) => m.op === o).length}`).join(", ")}`,
    );
  });
});

describe("the mutation bench's escape domain", () => {
  const D = DOMAINS.find((d) => d.id === "escape")!;
  const ms = D.mutants(read);

  test("every rule of the table disabled once, every surface that gives its element has it taken away, each a real change", () => {
    for (const op of ["rule-disabled", "comparison-flipped", "guard-disabled", "statement-removed", "escape-element-removed"])
      expect(new Set(ms.map((m) => m.op))).toContain(op as never);
    for (const m of ms) {
      expect(m.before).not.toBe(m.after);
      expect(read(m.file).slice(m.start, m.end)).toBe(m.before);
    }
    // (the six rules of ESCAPE_RULES)
    expect(ms.filter((m) => m.op === "rule-disabled").length).toBe(6);
    expect(new Set(ms.map((m) => m.id)).size).toBe(ms.length);
  });
});

// Each explorer is proved by the bench (9 Dec 2026, the proof map's lot 4): a domain whose verification runs it, or a reason.
describe("every explorer has its mutation domain or a stated reason", () => {
  const { EXPLORERS } = require("../src/verify/explorers") as typeof import("../src/verify/explorers");
  const { NO_MUTATION, domainsOf } = require("../scripts/mutate") as typeof import("../scripts/mutate");
  const holes = (exp: readonly { file: string }[], no: Record<string, string>) =>
    exp.filter((e) => !domainsOf(e.file).length && !no[e.file]).map((e) => e.file);

  test("none without either; no reason for an explorer a domain proves; no reason for an explorer gone", () => {
    expect(holes(EXPLORERS, NO_MUTATION)).toEqual([]);
    expect(Object.keys(NO_MUTATION).filter((f) => domainsOf(f).length)).toEqual([]);
    expect(Object.keys(NO_MUTATION).filter((f) => !EXPLORERS.some((e) => e.file === f))).toEqual([]);
  });

  test("witnesses: an explorer added without a domain is seen; the register as it is is clean", () => {
    expect(holes([...EXPLORERS, { file: "new-explore.test.ts" }], NO_MUTATION)).toEqual(["new-explore.test.ts"]);
    const { "settings-parity.test.ts": _, ...rest } = NO_MUTATION;
    expect(holes(EXPLORERS, rest)).toEqual(["settings-parity.test.ts"]);
  });

  test("each new domain's mutants are real changes at their place, each id once", () => {
    for (const d of DOMAINS) {
      const ms = d.mutants(read);
      expect(ms.length).toBeGreaterThan(0);
      for (const m of ms) expect(read(m.file).slice(m.start, m.end)).toBe(m.before);
      expect(new Set(ms.map((m) => m.id)).size).toBe(ms.length);
    }
  });
});

// (27 Dec 2026: drone and aar-law stopped at GitHub's 350 min, no score for days)
describe("the nightly's shards", () => {
  const part = (ran: number[], survived: number[] = [], commit = "a"): Part => ({ domain: "x", commit, ran, survived });

  test("every mutant of every domain in exactly one job", () => {
    for (const d of DOMAINS) {
      const n = d.mutants(read).length;
      const jobs = nightlyJobs().filter((j) => j.domain === d.id);
      const ran = jobs.flatMap((j) => shardOf(n, ...(j.shard.split("/").map(Number) as [number, number])));
      expect(ran.sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, k) => k));
    }
    const names = nightlyJobs().map((j) => j.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test("the parts together give the survivors; a part missing, twice, too far or of another commit gives no score", () => {
    const [a, b] = [part(shardOf(5, 1, 2), [4]), part(shardOf(5, 2, 2), [1])];
    expect(mergeParts(5, [a, b])).toEqual({ survived: [1, 4], wrong: [] });
    expect(mergeParts(5, []).wrong).toEqual(["5 of 5 mutants judged by no part"]);
    expect(mergeParts(5, [a]).wrong).toEqual(["2 of 5 mutants judged by no part"]);
    expect(mergeParts(5, [a, b, b]).wrong).toEqual(["mutants judged by two parts"]);
    expect(mergeParts(4, [a, b]).wrong).toEqual(["mutants the domain does not have"]);
    expect(mergeParts(5, [a, { ...b, commit: "c" }]).wrong).toEqual(["parts of several commits"]);
  });
});
