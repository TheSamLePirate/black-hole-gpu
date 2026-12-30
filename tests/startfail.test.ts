import { expect, test } from "bun:test";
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

test("no card left: quit the browser; a card's refused step: reload; a loss in play and no WebGPU first", () => {
  expect(failureOf({ webgpu: true, adapter: "processor" })).toBe("noCard");
  expect(failureOf({ webgpu: true, adapter: "none" })).toBe("noCard");
  expect(failureOf({ webgpu: true, adapter: "card" })).toBe("stopped");
  expect(failureOf({ webgpu: true })).toBe("stopped");
  expect(failureOf({ webgpu: true, lost: true, adapter: "none" })).toBe("lost");
  expect(failureOf({ webgpu: false })).toBe("noGpu");
});
