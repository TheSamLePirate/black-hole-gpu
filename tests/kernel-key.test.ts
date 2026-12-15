import { describe, expect, test } from "bun:test";
import { composeKernelKey, decodeKernelKey, describeKernelKey, KeyCensus, NO_KEY_INPUTS } from "../src/system/kernel-key";

// PLAN-REGLAGES-MACHINES B1: the kernel key as a pure function of named inputs. The renderer checks each frame that this function
// gives its own key (renderer.keyMismatches — the walk's e2e asserts 0); here, the function itself.

// (keys the game reached in the first walk, 15 Dec 2026 — load-walk: the title, Gargantua by ship, the Earth from orbit, the disk)
const SEEN = [268435972, 268436192, 67109600, 268436032];

describe("the kernel key (B1)", () => {
  test("the keys the game reached decode and compose back, bit for bit", () => {
    for (const k of SEEN) expect(composeKernelKey(decodeKernelKey(k))).toBe(k);
  });

  test("every input has its own bits: 2 000 random keys round-trip", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32) * 2 ** 31;
    for (let i = 0; i < 2000; i++) {
      // (bit 31 never set; bits 7–14 and the kind all reachable)
      const k = Math.floor(rnd()) >>> 0;
      expect(composeKernelKey(decodeKernelKey(k))).toBe(k);
    }
  });

  test("named parts: the Earth from orbit and Gargantua read as what they are", () => {
    expect(describeKernelKey(67109600)).toContain("bodies");
    expect(describeKernelKey(67109600)).toContain("near: Earth");
    expect(describeKernelKey(268436032)).toContain("hole metrics");
    expect(describeKernelKey(268436032)).toContain("thick disk");
  });

  test("negative witness: an input changed changes the key", () => {
    const base = decodeKernelKey(SEEN[2]!);
    expect(composeKernelKey({ ...base, aurora: !base.aurora })).not.toBe(SEEN[2]);
    expect(composeKernelKey({ ...base, nearKind: 3 })).not.toBe(SEEN[2]);
    expect(composeKernelKey(NO_KEY_INPUTS)).toBe(0);
  });

  test("the census keeps each key once with its inputs, bounded", () => {
    const c = new KeyCensus(4);
    for (let i = 0; i < 5; i++) c.note(SEEN[i % SEEN.length]!, decodeKernelKey(SEEN[i % SEEN.length]!), i);
    const l = c.list();
    expect(l.length).toBe(4);
    expect(l.find((e) => e.key === SEEN[0])?.frames).toBe(2);
    // (bounded: the least recently seen dropped)
    const small = new KeyCensus(2);
    for (let i = 0; i < 3; i++) small.note(SEEN[i]!, decodeKernelKey(SEEN[i]!), i);
    expect(small.list().map((e) => e.key)).toEqual([SEEN[1]!, SEEN[2]!]);
  });
});

test("the renderer's surface and scenery bits keep their own else (B1's insertion once took the scenery's: its params not cleared)", async () => {
  // (15 Dec 2026: the census lines put between `if (sceneryOn)` and its `else` made the else the census's — the scenery's params were
  // left set while its bit was off, and cleared on probe frames while it was on. A textual guard: the else right after its if.)
  const src = await Bun.file(new URL("../src/renderer.ts", import.meta.url)).text();
  expect(src).toMatch(/if \(sceneryOn\) [^\n]*\n\s*else f\.fill\(0, PARAMS\.scenery, /);
  expect(src).toMatch(/if \(surfaceOn\) [^\n]*\n\s*else f\.fill\(0, PARAMS\.surface, /);
});
