import { expect, test } from "bun:test";
import { guardPage } from "../scripts/lib/guard-page";
import { GROUND, LOOPS, nextTry, NOT_MET, PIECES, type Try, type Tried } from "../scripts/lib/orbit-search";

// The search played against culprits made up, before a rented card is: it ends, on the right piece, in the time given.
const seconds = (t: Try) => (t.how === "switches" ? 45 : 145);
function play(card: (t: Try) => boolean, most = 60) {
  const done: Tried[] = [];
  // (the first kernel's own compile)
  let time = 100;
  for (let i = 0; i < most; i++) {
    const n = nextTry(done);
    if ("end" in n) return { ...n, done, time };
    done.push({ ...n.try, kept: card(n.try) } as Tried);
    time += seconds(n.try);
  }
  throw new Error("the search does not end");
}
/** a card lost while one of these is at work and the ground is drawn */
const switches = (bad: string[]) => (t: Try) =>
  t.how === "switches" ? t.cut.includes(GROUND) || bad.every((b) => t.cut.includes(b)) : true;

test("the page's switches are the search's pieces, on bits of their own; every one's function is in the tracer", async () => {
  const js = (
    await guardPage(
      (_, d) => d,
      (k) => k === "switches",
    )
  ).replace("window.__loops", "globalThis.__loops");
  const proto = () => ({
    prototype: { createShaderModule() {}, createComputePipeline() {}, createComputePipelineAsync() {}, setPipeline() {} },
  });
  const page = {} as {
    __loops: {
      PIECES: [string, number, Record<string, string>][];
      word(n: string[]): number;
      setCut(n: string[]): number;
      switched(c: string): string;
      failed: string[];
    };
  };
  new Function("globalThis", "GPUDevice", "GPUComputePassEncoder", js)(page, proto(), proto());
  const L = page.__loops;
  // (the page's all, in its order: the search's, and those it leaves alone — never met in that view)
  const known = L.PIECES.map((p) => p[0]);
  expect(known.filter((p) => !(NOT_MET as readonly string[]).includes(p))).toEqual([...PIECES, GROUND]);
  expect([...known].sort()).toEqual([...PIECES, ...NOT_MET, GROUND].sort());
  const bits = L.PIECES.map((p) => p[1]);
  expect(new Set(bits).size).toBe(bits.length);
  // (the kernel's own bits, the game's, the exponent's top, the one always on)
  for (const b of [15, 20, 22, 26, 28, 29, 30, 31]) expect(bits).not.toContain(b);
  expect(L.setCut([])).toBe(2 ** 28);
  expect(L.word(["relief-map", GROUND])).toBe(2 ** 28 + 1 + 2 ** 27);
  const code = L.switched(await Bun.file(`${import.meta.dir}/../src/shaders/trace.wgsl`).text());
  expect(L.failed).toEqual([]);
  expect(code.match(/gdCuts\(\) &/g)?.length).toBe(L.PIECES.reduce((n, p) => n + Object.keys(p[2]).length, 0));
});

test("one piece alone: found, whichever, within 14 minutes", () => {
  for (const p of PIECES) {
    const r = play(switches([p]));
    expect(r.culprit).toEqual([p]);
    expect(r.end).toContain("alone at work, they lose it");
    expect(r.time).toBeLessThan(14 * 60);
  }
});

test("two pieces that must both be cut: both found, within 31 minutes", () => {
  let worst = 0;
  for (const a of PIECES)
    for (const b of PIECES) {
      if (a >= b) continue;
      const r = play(switches([a, b]));
      expect([...r.culprit].sort()).toEqual([a, b].sort());
      worst = Math.max(worst, r.time);
    }
  expect(worst).toBeLessThan(31 * 60);
});

test("the ground's own lines: told, not a piece accused", () => {
  const r = play((t) => t.how === "switches" && t.cut.includes(GROUND));
  expect(r.culprit).toEqual([GROUND]);
});

test("the switches hide the hang: the counters' way, one family found, within 26 minutes", () => {
  for (const f of Object.keys(LOOPS)) {
    const r = play((t) => t.how === "switches" || t.in.includes(f));
    expect(r.culprit).toEqual([f]);
    expect(r.time).toBeLessThan(26 * 60);
  }
});

test("nothing holds, or everything: said, no one accused", () => {
  expect(play((t) => t.how === "switches").culprit).toEqual([]);
  expect(play(() => false).culprit).toEqual([]);
});
