import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DOMAINS } from "../scripts/mutate";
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
