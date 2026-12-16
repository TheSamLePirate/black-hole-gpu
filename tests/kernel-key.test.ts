import { describe, expect, test } from "bun:test";
import { composeKernelKey, decodeKernelKey, describeKernelKey, KeyCensus, migrateKeyV1, NO_KEY_INPUTS } from "../src/system/kernel-key";

// PLAN-REGLAGES-MACHINES B1: the kernel key as a pure function of named inputs. The renderer checks each frame that this function
// gives its own key (renderer.keyMismatches — the walk's e2e asserts 0); here, the function itself.

// (keys the game reached in the first walk, 15 Dec 2026 — load-walk: the title, Gargantua by ship, the Earth from orbit, the disk —,
// in the layout of then: the kind 3 bits at 26; and in today's — EW2's third lot, 16 Dec 2026: 4 bits at 25)
const SEEN_V1 = [268435972, 268436192, 67109600, 268436032];
const SEEN = [134218244, 134218464, 33555168, 134218304];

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
    expect(describeKernelKey(SEEN[2]!)).toContain("bodies");
    expect(describeKernelKey(SEEN[2]!)).toContain("near: Earth");
    expect(describeKernelKey(SEEN[3]!)).toContain("hole metrics");
    expect(describeKernelKey(SEEN[3]!)).toContain("thick disk");
    expect(describeKernelKey(SEEN[3]!)).toContain("near: none");
    expect(describeKernelKey(736 | (8 << 25))).toContain("near: airless world mapped (the Moon, Mercury…)");
  });

  test("a key of the layout before EW2's third lot read in today's (the calibration's kept keys)", () => {
    expect(SEEN_V1.map(migrateKeyV1)).toEqual(SEEN);
    // (the old airless kind — the Moon's and Gargantua's worlds' at once —: not told; a tune past 31: no place)
    expect(migrateKeyV1(736 | (3 << 26))).toBeNull();
    expect(migrateKeyV1(736 | (40 << 20) | (1 << 26))).toBeNull();
    expect(migrateKeyV1(-1)).toBeNull();
    // (every other key: the same inputs, read the old way and the new)
    let seed = 11;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32) * 2 ** 31;
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const old = Math.floor(rnd()) >>> 0;
      const m = migrateKeyV1(old);
      const tune = (old >>> 20) & 63;
      const nk = (old >>> 26) & 7;
      if (nk === 3 || tune > 31) {
        expect(m).toBeNull();
        continue;
      }
      n++;
      const d = decodeKernelKey(m!);
      expect(d.tune).toBe(tune);
      expect(d.nearKind).toBe(nk === 0 ? null : nk);
      expect(m! & ~((31 << 20) | (15 << 25))).toBe(old & ~((63 << 20) | (7 << 26)));
    }
    expect(n).toBeGreaterThan(500);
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

/** the renderer's lines that set a bit of the key without naming its input (ki.… or this.keyInputs.…): composeKernelKey would miss it */
function unpairedKeySites(src: string): string[] {
  return src
    .split("\n")
    .filter((l) => /\bfeatureKey \|=/.test(l) && !/\b(ki|this\.keyInputs)\.\w+/.test(l))
    .map((l) => l.trim());
}

test("every bit the renderer sets in its key names its input (16 Dec 2026: the Earth's weather, 1024, did not — every cloudy frame a mismatch)", async () => {
  const src = await Bun.file(new URL("../src/renderer.ts", import.meta.url)).text();
  expect(unpairedKeySites(src)).toEqual([]);
  // (witnesses: the line as it was is seen; the near kind's, its input on the right, is not)
  expect(unpairedKeySites("    if (g.params[0]! > 0) this.featureKey |= 1024;")).toHaveLength(1);
  expect(unpairedKeySites("      this.featureKey |= ki.nearKind << NEAR_KIND_SHIFT;")).toEqual([]);
  expect(unpairedKeySites("    if (x) (this.featureKey |= 1024), (this.keyInputs.storm = true);")).toEqual([]);
});

test("the renderer's surface and scenery bits keep their own else (B1's insertion once took the scenery's: its params not cleared)", async () => {
  // (15 Dec 2026: the census lines put between `if (sceneryOn)` and its `else` made the else the census's — the scenery's params were
  // left set while its bit was off, and cleared on probe frames while it was on. A textual guard: the else right after its if.)
  const src = await Bun.file(new URL("../src/renderer.ts", import.meta.url)).text();
  expect(src).toMatch(/if \(sceneryOn\) [^\n]*\n\s*else f\.fill\(0, PARAMS\.scenery, /);
  expect(src).toMatch(/if \(surfaceOn\) [^\n]*\n\s*else f\.fill\(0, PARAMS\.surface, /);
});
