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

// EW2, second lot (docs/PLAN-REGLAGES-MACHINES.md): what the near body cannot be, compiled out of its kernels. Each is a
// branch the specialiser folds by NEAR_KIND (trace.wgsl) — a runtime test of the near body's kind kept it whole, every copy
// of it built by D3D12's compiler for nothing:
// - the Earth's own ground (earthGround) in earthLook, earthNear's: in the kernels of another world with air near (Mars's,
//   Titan's, Venus's) the near body is never the Earth — its ground there a second copy of earthLookFar's, a fifth of `main`;
// - Gargantua's worlds (Miller, Mann, Edmunds: their relief, their shading by a light probe) and a star's surface: out of the
//   kernels whose near body is a world of ours drawn from its map (gargantuaNear) — a quarter of the moons' `main`; the Moon's
//   and Mercury's too since the third lot (their own NEAR_KIND, 8 — Sam's D34: their kernel was the one of Gargantua's worlds).
const copiesIn = (source: string, fn: string, ids: string[], entries: string[]) =>
  PROFILES.filter((p) => ids.includes(p.id)).flatMap((p) =>
    p.entries
      .filter((e) => entries.includes(e))
      .map((entry) => {
        const m = new InlineModel(source, profileConstants(p, entry));
        return { id: `${p.id} ${entry}`, copies: m.multipliers(tracerEntryPoint(entry)).find((x) => x.name === fn)?.copies ?? 0 };
      }),
  );

describe("the Earth's ground: one copy in every game kernel", () => {
  // (the camera's kernels, which know the near body's kind; the general kernel — any near body, on demand — and the light probe
  // — env: the near body seen from elsewhere, its kind not in its constants — keep both, the Earth near and the Earth far)
  const ids = PROFILES.map((p) => p.id).filter((id) => id !== "general");
  const ground = copiesIn(src, "earthGround", ids, ["main", "discs", "shade", "shadeLite"]);
  test("the game's kernels have it (the guard sees something)", () => {
    expect(ground.filter((c) => c.copies > 0).length).toBeGreaterThan(10);
  });
  for (const c of ground) test(c.id, () => expect(c.copies, `${c.id}: earthGround inlined ${c.copies} times`).toBeLessThanOrEqual(1));
  test("witness: earthLook's ground for any near body, as before EW2's second lot, is seen twice in Mars's kernel", () => {
    const gate = "} else if (NEAR_KIND != 2u && NEAR_KIND != 5u && NEAR_KIND != 6u && s.earth) {";
    expect(src.includes(gate)).toBe(true);
    const back = src.replace(gate, "} else if (s.earth) {");
    expect(copiesIn(back, "earthGround", ["mars"], ["main"])[0]?.copies).toBe(2);
  }, 30_000);
});

describe("Gargantua's worlds: out of the kernels whose near body is ours", () => {
  // (their relief and their shading by a light probe — Mann's crevasses, Edmunds's, Miller's waves; Edmunds's colours and a
  // star's granulation stay: the far bodies' too)
  const FNS = ["shadeNearProbe", "edmundsRelief", "mannCrevasse", "millerWave"];
  const OURS = ["moon", "moons", "mars", "titan", "venus"];
  for (const fn of FNS) {
    test(`${fn}: in the kernel of Gargantua's worlds (the guard sees something)`, () => {
      expect(copiesIn(src, fn, ["gargantua-worlds"], ["main"])[0]?.copies ?? 0).toBeGreaterThan(0);
    });
    for (const c of copiesIn(src, fn, OURS, ["main", "shadeLite"]))
      test(`${fn}: ${c.id}`, () => expect(c.copies, `${c.id}: ${fn} inlined ${c.copies} times`).toBe(0));
  }
  test("witness: Edmunds's relief for any near body, as before EW2's second lot, is seen in the moons' kernel", () => {
    const gate = "  if (gargantuaNear() && surf == 2u) { return edmundsRelief(q, foot, mR); }";
    expect(src.includes(gate)).toBe(true);
    const back = src.replace(gate, "  if (surf == 2u) { return edmundsRelief(q, foot, mR); }");
    expect(copiesIn(back, "edmundsRelief", ["moons"], ["main"])[0]?.copies ?? 0).toBeGreaterThan(0);
  }, 30_000);
  test("witness: the Moon's kind sharing Gargantua's worlds' kernel, as before EW2's third lot, is seen in the Moon's kernel", () => {
    const gate = "NEAR_KIND != 6u && NEAR_KIND != 7u && NEAR_KIND != 8u; }";
    expect(src.includes(`fn gargantuaNear() -> bool { return NEAR_KIND != 1u && NEAR_KIND != 2u && NEAR_KIND != 5u && ${gate}`)).toBe(true);
    const back = src.replace(gate, "NEAR_KIND != 6u && NEAR_KIND != 7u; }");
    for (const fn of ["shadeNearProbe", "edmundsRelief"])
      expect(copiesIn(back, fn, ["moon"], ["main"])[0]?.copies ?? 0, fn).toBeGreaterThan(0);
  }, 30_000);
});
