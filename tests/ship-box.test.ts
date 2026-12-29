import { expect, test } from "bun:test";
import { innerBox } from "../src/ship";

// The craft's image is written in its box alone, and kept from frame to frame: what the display's filter reads must stay in the box
// (the dark line about a craft seen from outside, 29 Dec 2026).

/** the image's texels a bilinear filter reads for the display's pixel `X` of `D`, along one axis of an image `W` wide; none: outside the box */
function read(X: number, D: number, W: number, at: number, size: number): number[] {
  const u = ((X + 0.5) / D) * W;
  if (u < at || u >= at + size) return [];
  const a = Math.floor(u - 0.5);
  return [a, a + 1].filter((k) => k >= 0 && k < W);
}
const strays = (box: number[], kept: readonly number[], W: number, D: number) => {
  let n = 0;
  for (let X = 0; X < D; X++) n += read(X, D, W, kept[0]!, kept[2]!).filter((k) => k < box[0]! || k >= box[0]! + box[2]!).length;
  return n;
};

test("enlarged, the display reads nothing beside the craft's box, wherever it stands", () => {
  for (const [W, D] of [
    [1440, 1920],
    [1152, 1920],
    [1920, 1920],
  ] as const)
    for (const box of [
      [85, 100, 640, 512],
      [0, 0, 128, 128],
      [W - 128, 40, 128, 128],
      [0, 0, W, 810],
    ]) {
      const kept = innerBox(box, W, 810);
      expect({ W, box, n: strays(box, kept, W, D) }).toEqual({ W, box, n: 0 });
      // (the whole image: kept whole)
      if (box[3] === 810) expect(kept).toEqual([0, 0, W, 810]);
    }
  // (the witness: the box as it was read — the F-35's before the Mont Blanc, on the mini)
  expect(strays([85, 100, 1152, 512], [85, 100, 1152, 512], 1440, 1920)).toBeGreaterThan(0);
});
