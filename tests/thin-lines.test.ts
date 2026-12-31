import { expect, test } from "bun:test";
import { shimmer, uprightLines } from "./e2e/lib/thin-lines";

// The reader of the bridges' suspenders (tests/e2e/bridge-cables.e2e.test.ts): what it must see, and must not.
const image = (paint: (x: number, y: number) => number) => {
  const width = 120,
    height = 60,
    data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3,
        red = paint(x, y);
      data[i] = 100 + y + red;
      data[i + 1] = 110 + y;
      data[i + 2] = 130 + y;
    }
  return { width, height, channels: 3, data };
};
const all = { x0: 0, x1: 120, y0: 0, y1: 60 };

test("pale whole lines: each found, no hole", () => {
  const r = uprightLines(
    image((x) => (x % 20 === 10 ? 12 : 0)),
    all,
    10,
  );
  expect(r.count).toBe(6);
  expect(r.contrast).toBeCloseTo(12, 0);
  expect(r.holes).toBe(0);
});

test("the same lines in dots, one pixel in eight: found, mostly holes", () => {
  const r = uprightLines(
    image((x, y) => (x % 20 === 10 && y % 8 === 0 ? 100 : 0)),
    all,
    10,
  );
  expect(r.count).toBe(6);
  expect(r.holes).toBeGreaterThan(0.8);
});

test("shimmer: none between two same images, seen where a pixel blinks", () => {
  const still = image(() => 0),
    blink = { ...still, data: still.data.map((v, i) => (i % 9 === 1 ? v + 60 : v)) };
  const w = { x0: 0, x1: 1, y0: 0, y1: 1 };
  expect(shimmer([still, still], w)).toBe(0);
  expect(shimmer([still, blink], w)).toBeCloseTo(10, 0);
});

test("nothing drawn: no line", () => {
  const r = uprightLines(
    image(() => 0),
    all,
    10,
  );
  expect(r).toEqual({ count: 0, contrast: 0, holes: 1 });
});
