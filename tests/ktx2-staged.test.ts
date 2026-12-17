import { expect, test } from "bun:test";
import { stagedLayout } from "../src/system/ktx2";

// The planets' maps staged in one buffer (ktx2.ts writeLevelsStaged — PLAN-REGLAGES-MACHINES « Fin de B »): copyBufferToTexture wants
// rows of a multiple of 256 bytes and offsets aligned too; the small levels' rows padded, the large ones' kept.
test("each level's rows padded to 256 bytes, its offset aligned, the buffer holding them all", () => {
  const { levels, size } = stagedLayout(2048, 1024, 12, "bc7");
  expect(levels[0]).toEqual({ offset: 0, bytesPerRow: 8192, srcBytesPerRow: 8192, rows: 256, size: [2048, 1024] });
  // (a level 16 blocks wide: 256 bytes, unpadded; 8 wide: 128 bytes padded to 256)
  expect(levels[3]!.srcBytesPerRow).toBe(1024);
  expect(levels[6]!).toMatchObject({ srcBytesPerRow: 128, bytesPerRow: 256, rows: 4, size: [32, 16] });
  // (the last levels smaller than a block: one block copied)
  expect(levels[11]!).toMatchObject({ srcBytesPerRow: 16, bytesPerRow: 256, rows: 1, size: [4, 4] });
  for (const L of levels) {
    expect(L.offset % 256).toBe(0);
    expect(L.bytesPerRow % 256).toBe(0);
  }
  const last = levels.at(-1)!;
  expect(size).toBe(last.offset + last.bytesPerRow * last.rows);
  // (rgba rows: 4 bytes a texel)
  expect(stagedLayout(100, 10, 1, "rgba").levels[0]).toMatchObject({ srcBytesPerRow: 400, bytesPerRow: 512, rows: 10, size: [100, 10] });
});
