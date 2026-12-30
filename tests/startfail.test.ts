import { expect, test } from "bun:test";
import { lostLately, rememberLoss } from "../src/gpu-loss";
import { drawsOnProcessor, guessTier } from "../src/tier";
import { failureOf } from "../src/ui/startfail";

// The page of a start that failed says what to do (src/ui/startfail.ts): a browser that lost the graphics card too often draws on the
// processor until it is quit — Chrome on Linux after three losses, 30 Dec 2026, its adapter « google / swiftshader » — and « Reload »
// changes nothing there. The witnesses: a real card's refused step still says « reload », a loss in play says its own words.

const SWIFTSHADER = { vendor: "google", architecture: "swiftshader", device: "", description: "" };
const L4 = { vendor: "nvidia", architecture: "lovelace", device: "", description: "" };

test("the processor in the card's place told from a card", () => {
  expect(drawsOnProcessor(SWIFTSHADER)).toBe(true);
  expect(drawsOnProcessor({ vendor: "mesa", description: "llvmpipe (LLVM 17)" })).toBe(true);
  expect(drawsOnProcessor({ vendor: "microsoft", isFallbackAdapter: true })).toBe(true);
  expect(drawsOnProcessor(L4)).toBe(false);
  expect(drawsOnProcessor({ vendor: "apple", architecture: "metal-3" })).toBe(false);
  expect(drawsOnProcessor(undefined)).toBe(false);
  // (the tier reads the same: the lowest on the processor)
  expect(guessTier({ info: SWIFTSHADER } as unknown as GPUAdapter).level).toBe(0);
});

test("the card gone: quit the browser; a card's refused step, no card found: reload; a loss in play and no WebGPU first", () => {
  expect(failureOf({ webgpu: true, cardGone: true })).toBe("noCard");
  expect(failureOf({ webgpu: true, cardGone: false })).toBe("stopped");
  expect(failureOf({ webgpu: true })).toBe("stopped");
  expect(failureOf({ webgpu: true, lost: true, cardGone: true })).toBe("lost");
  expect(failureOf({ webgpu: false, cardGone: true })).toBe("noGpu");
});

test("a real loss is remembered a day, past the reload; a browser that never lost a card remembers none", () => {
  const kept = new Map<string, string>();
  const was = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  } as unknown as Storage;
  try {
    const at = 1_800_000_000_000;
    expect(lostLately(at)).toBe(false);
    rememberLoss(at);
    expect([lostLately(at + 1000), lostLately(at + 23 * 3600_000), lostLately(at + 25 * 3600_000)]).toEqual([true, true, false]);
    // (a clock set back, a value spoilt: none)
    expect(lostLately(at - 1000)).toBe(false);
    kept.set([...kept.keys()][0]!, "???");
    expect(lostLately(at + 1000)).toBe(false);
  } finally {
    globalThis.localStorage = was;
  }
});

test("said in French and in English: quit the browser, not reload", async () => {
  const words = await Bun.file(`${import.meta.dir}/../src/ui/startfail.ts`).text();
  const said = words.slice(words.indexOf("noCardText"), words.indexOf("lost: {"));
  expect(said).toContain("quittez complètement le navigateur");
  expect(said).toContain("quit the browser completely");
});
