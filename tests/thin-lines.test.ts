import { expect, test } from "bun:test";
import { outOfWindow, suspenderWindow } from "./e2e/lib/bridge-window";
import { SHIMMER_MOST, shimmer, uprightLines } from "./e2e/lib/thin-lines";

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

// (1 Jan 2027: the e2e's one rule left on the stays. Five images of a fan, one pixel in five a stay 60 levels over its background)
test("the stays' rule at 3: a fan that blinks is refused, one that holds within a few levels is not", () => {
  const fan = (level: (k: number, y: number) => number) =>
    Array.from({ length: 5 }, (_, k) => {
      const p = image(() => 0);
      for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x += 5) p.data[(y * p.width + x) * 3 + 1]! += level(k, y);
      return p;
    });
  const w = { x0: 0, x1: 1, y0: 0, y1: 1 };
  expect(
    shimmer(
      fan(() => 60),
      w,
    ),
  ).toBe(0);
  // each pixel of a stay there two images in five only: the defect put in
  expect(
    shimmer(
      fan((k, y) => ((k + y) % 5 < 2 ? 60 : 0)),
      w,
    ),
  ).toBeGreaterThan(SHIMMER_MOST);
  // the same stays, 60 ± 10: what is left of the draw once smoothed
  expect(
    shimmer(
      fan((k, y) => 60 + ((k + y) % 2 ? 10 : -10)),
      w,
    ),
  ).toBeLessThan(SHIMMER_MOST);
});

// (1 Jan 2027: the sky over a main cable coming down through the window was counted as missing suspenders)
const cable = (x: number) => 10 + x / 4;
test("lines under a slanting cable: whole when read from it, the sky above counted as holes without it", () => {
  const p = image((x, y) => (x % 20 === 10 && y >= cable(x) ? 12 : 0));
  expect(uprightLines(p, { ...all, top: cable }, 10)).toMatchObject({ count: 6, holes: 0 });
  expect(uprightLines(p, all, 10).holes).toBeGreaterThan(0.3);
});

test("three rows in ten taken out of these lines: seen under the cable, over the e2e's witness limit", () => {
  const p = image((x, y) => (x % 20 === 10 && y >= cable(x) && y % 10 >= 3 ? 12 : 0));
  const r = uprightLines(p, { ...all, top: cable }, 10);
  expect(r.count).toBe(6);
  expect(r.holes).toBeGreaterThan(0.25);
  expect(r.holes).toBeLessThan(0.35);
});

test("the Golden Gate's window: readable where each shot is taken, refused once the eye has glided away", () => {
  for (const d of [300, 700, 1500, 3000]) {
    for (const [from, to] of [
      [0, 0],
      [-24, 27],
    ] as const)
      expect(outOfWindow(d, from, to, suspenderWindow(d, from, to, 1280, 720).read)).toBeNull();
    // (3.6 s on, M1 Max, five shots in a row: the false red)
    const gone = outOfWindow(d, 61, 117, suspenderWindow(d, 61, 117, 1280, 720).read);
    expect(gone).toContain("zone de lecture sortie du sujet");
  }
  // (the box was not all suspenders, the eye still: 0, 10, 28 and 39 % of sky)
  const sky = [300, 700, 1500].map((d) => 1 - suspenderWindow(d, 0, 0, 1280, 720).read);
  expect(sky[0]).toBeLessThan(0.05);
  expect(sky[1]).toBeGreaterThan(0.08);
  expect(sky[2]).toBeGreaterThan(0.25);
});

test("nothing drawn: no line", () => {
  const r = uprightLines(
    image(() => 0),
    all,
    10,
  );
  expect(r).toEqual({ count: 0, contrast: 0, holes: 1 });
});
