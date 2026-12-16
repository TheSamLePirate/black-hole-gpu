import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { PROFILES, profileConstants, tracerSource } from "../scripts/lib/kernel-profiles";
import { InlineModel } from "../scripts/lib/wgsl-inline";
import { tracerEntryPoint } from "../src/system/tracer-kernels";

// The tracer's kernels once every call is inlined (what D3D12 compiles: its compile time follows this size, about
// linearly — docs/progress/kernels/BASELINE.md), per reference scene, under a budget: a change that copies a large
// function again (a new call site of the ground, of a noise in an unrolled loop, of ourSegment) fails here, before a
// Windows player waits minutes for it. docs/PLAN-LEAN-TRACER-KERNELS.md P10.
//
// The budgets: tests/kernel-budget.json, each the size measured when it was set plus 10 %. After a change that
// legitimately grows a kernel (or shrinks one: tighten it), rewrite them:
//   KB_WRITE=1 bun test tests/kernel-budget.test.ts
// The sizes themselves: bun scripts/wgsl-inline-size.ts [profile entry].

const FILE = new URL("./kernel-budget.json", import.meta.url).pathname;
const MARGIN = 1.1;

const src = tracerSource();
const sizes = PROFILES.flatMap((p) =>
  p.entries.map((entry) => {
    const m = new InlineModel(src, profileConstants(p, entry));
    return { id: `${p.id} ${entry}`, inlined: m.size(tracerEntryPoint(entry)).inlined };
  }),
);

if (process.env.KB_WRITE === "1") {
  const out = Object.fromEntries(sizes.map((s) => [s.id, Math.ceil((s.inlined * MARGIN) / 1000) * 1000]));
  writeFileSync(FILE, `${JSON.stringify(out, null, 1)}\n`);
}

describe("the tracer's inlined kernels stay under their budgets", () => {
  const budget: Record<string, number> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
  for (const s of sizes)
    test(s.id, () => {
      const b = budget[s.id];
      expect(b, `no budget for ${s.id}: KB_WRITE=1 bun test tests/kernel-budget.test.ts`).toBeDefined();
      if (s.inlined > b!)
        throw new Error(
          `${s.id}: ${s.inlined} inlined lines, over its budget of ${b} — what grew: bun scripts/wgsl-inline-size.ts ${s.id}`,
        );
    });
});

// ourSegment (our bodies along a straight piece: the kernel's largest function) has one call site, traceLook's — the Dneg
// run pauses for its pieces (dnegRun). DXC's loop passes grow faster than the code: its second copy, inside the Dneg
// loop, was two thirds of game-space main's DXC time (150 → 51 s at the proxy, kerr-mini, 16 Dec 2026 —
// docs/PLAN-REGLAGES-MACHINES.md EW2). A budget's 10 % would not see it come back in a small kernel; this does.
const copiesOf = (source: string, fn: string, only?: string) =>
  PROFILES.filter((p) => !only || p.id === only).flatMap((p) =>
    p.entries
      .filter((e) => !only || e === "main")
      .map((entry) => {
        const m = new InlineModel(source, profileConstants(p, entry));
        return { id: `${p.id} ${entry}`, copies: m.multipliers(tracerEntryPoint(entry)).find((x) => x.name === fn)?.copies ?? 0 };
      }),
  );

describe("ourSegment: one copy in every kernel", () => {
  const ours = copiesOf(src, "ourSegment");
  test("the game's kernels have it (the guard sees something)", () => {
    expect(ours.filter((c) => c.copies > 0).length).toBeGreaterThan(10);
  });
  for (const c of ours) test(c.id, () => expect(c.copies, `${c.id}: ourSegment inlined ${c.copies} times`).toBeLessThanOrEqual(1));
  test("witness: a second call site, inside the Dneg run as before EW2, is seen", () => {
    const pause = "        if (lL > 0.0) {\n          // (the piece to traceLook's look at our bodies";
    expect(src.includes(pause)).toBe(true);
    const twice = src.replace(
      pause,
      `        if (lL > 0.0 && ourSegment(q0, L / lL, lL, &out, 1.0, segTravel, true)) { out.side = -1.0; break; }\n${pause}`,
    );
    expect(copiesOf(twice, "ourSegment", "game-space")[0]?.copies).toBe(2);
  }, 30_000);
});
