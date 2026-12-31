import { expect, test } from "bun:test";
import type { GridArea, NearGround } from "../src/sea/near/frame";
import { type BedBox, BedSquares, missing } from "../src/sea/near/squares";

// The sea bed's squares about the eye (src/sea/near/squares.ts): they hold the same heights as squares read whole, for a fraction of the readings, a few
// milliseconds a frame. A made-up ground, a made-up clock: a height costs 4 µs.
const N = 65,
  CELLS = [0.5, 2, 8] as const,
  COST = 0.004;
function world() {
  let t = 0,
    lift: { box: BedBox; by: number } | null = null,
    reads = 0,
    longest = 0,
    began = 0;
  const at = (x: number, z: number) =>
    Math.fround(
      Math.sin(x / 7.3) * 3 +
        Math.cos(z / 5.1) * 2 +
        (lift && x >= lift.box[0] && x <= lift.box[2] && z >= lift.box[1] && z <= lift.box[3] ? lift.by : 0),
    );
  const ground: NearGround = {
    height: at,
    rock: (x, z) => Math.fround(0.5 + 0.5 * Math.sin(x + z)),
    async read(a: GridArea, work?) {
      const out = new Float32Array(a.width * a.height);
      for (let j = 0, c = 0; j < a.height; j++) {
        for (let i = 0; i < a.width; i++, c++) out[c] = at(a.origin[0] + (i + 0.5) * a.cell, a.origin[1] + (j + 0.5) * a.cell);
        reads += a.width;
        t += a.width * COST;
        longest = Math.max(longest, t - began);
        await work?.turn();
      }
      return out;
    },
  };
  const bed = new BedSquares(
    ground,
    CELLS,
    N,
    () => {},
    () => t,
  );
  /** a frame: 16 ms, the eye there, the readings' microtasks run */
  const frame = async (x: number, z: number) => {
    t += 16;
    began = t;
    bed.follow(x, z);
    for (let k = 0; k < 400; k++) await Promise.resolve();
  };
  const right = (level: number) => {
    const s = bed.squares[level]!;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const o = 2 * (level * N * N + j * N + i),
          x = s.x + i * s.cell,
          z = s.z + j * s.cell;
        if (bed.heights[o] !== at(x, z) || bed.heights[o + 1] !== ground.rock!(x, z))
          return `level ${level}, ${i} ${j}: ${bed.heights[o]} for ${at(x, z)}`;
      }
    return "right";
  };
  return {
    bed,
    frame,
    right,
    raise: (box: BedBox, by: number) => (lift = { box, by }),
    reads: () => reads,
    forget: () => (reads = longest = 0),
    longest: () => longest,
  };
}

test("a square that moved holds what a square read whole there would, whichever way it went", async () => {
  const w = world();
  let x = 3,
    z = -8;
  for (let k = 0; k < 60; k++) await w.frame(x, z);
  expect(w.bed.settled).toBe(true);
  expect([0, 1, 2].map(w.right)).toEqual(["right", "right", "right"]);
  for (const [dx, dz] of [
    [0.4, 0.1],
    [-0.5, 0.3],
    [0.2, -0.6],
    [-0.3, -0.3],
  ] as const) {
    for (let k = 0; k < 150; k++) await w.frame((x += dx), (z += dz));
    for (let k = 0; k < 40; k++) await w.frame(x, z);
    expect([0, 1, 2].map(w.right)).toEqual(["right", "right", "right"]);
    // (and it is about the eye)
    expect(Math.abs(w.bed.squares[0]!.x + ((N - 1) / 2) * 0.5 - x)).toBeLessThan(24 * 0.5);
  }
});

// (31 Dec 2026: a jump west by a square's width and more, its rows kept, wrote past the square's end: the reading threw, and again at each frame —
// the bed stood where it was for good. A camera that cuts, an aircraft that flew west and slows down)
test("an eye that jumps farther than a square is wide, any way, finds the bed read there", async () => {
  for (const [dx, dz] of [
    [-40, 0],
    [40, 0],
    [0, -40],
    [0, 40],
    [-40, 3],
    [-700, 5],
    [900, -900],
  ] as const) {
    const w = world();
    for (let k = 0; k < 60; k++) await w.frame(3, -8);
    // (its speed forgotten first, half a second's mean: a square outrun is not read)
    for (let k = 0; k < 300; k++) await w.frame(3 + dx, -8 + dz);
    expect([0, 1, 2].map(w.right), `${dx}, ${dz}`).toEqual(["right", "right", "right"]);
    expect(Math.abs(w.bed.squares[0]!.x + ((N - 1) / 2) * 0.5 - (3 + dx)), `${dx}, ${dz}`).toBeLessThan(24 * 0.5);
    expect(Math.abs(w.bed.squares[0]!.z + ((N - 1) / 2) * 0.5 - (-8 + dz)), `${dx}, ${dz}`).toBeLessThan(24 * 0.5);
  }
});

test("following an eye costs its new strips, not whole squares, and never more than a slice a frame", async () => {
  const w = world();
  for (let k = 0; k < 60; k++) await w.frame(0, 0);
  w.forget();
  for (let k = 1; k <= 200; k++) await w.frame(0.3 * k, 0);
  // (60 m: the finest square moved some five times. Read whole each time as before 30 Dec 2026: 21 000 heights and more)
  expect(w.reads()).toBeGreaterThan(2000);
  expect(w.reads()).toBeLessThan(0.55 * 5 * N * N);
  // (2.5 ms of readings, and the piece under way)
  expect(w.longest()).toBeLessThan(2.5 + 2 * N * COST + 1e-9);
});

test("a ground that changed is read again where it did, a change that comes during a reading too", async () => {
  const w = world();
  for (let k = 0; k < 60; k++) await w.frame(0, 0);
  w.forget();
  const box: BedBox = [-6, -4, 5, 9];
  w.raise(box, 2);
  w.bed.changed(box);
  expect(w.bed.settled).toBe(false);
  for (let k = 0; k < 30; k++) await w.frame(0, 0);
  expect(w.bed.settled).toBe(true);
  expect([0, 1, 2].map(w.right)).toEqual(["right", "right", "right"]);
  expect(w.reads()).toBeLessThan(0.2 * 3 * N * N);
  // (whole, and changed again before it is done)
  w.bed.changed();
  await w.frame(0, 0);
  w.raise(box, 5);
  w.bed.changed(box);
  for (let k = 0; k < 60; k++) await w.frame(0, 0);
  expect([0, 1, 2].map(w.right)).toEqual(["right", "right", "right"]);
  // (the witness: a change nobody tells of is not seen)
  w.raise(box, 9);
  for (let k = 0; k < 20; k++) await w.frame(0, 0);
  expect(w.right(0)).not.toBe("right");
});

test("a ground that changed is shown by all the squares in one image, never one beside another's old one", async () => {
  const w = world();
  for (let k = 0; k < 60; k++) await w.frame(0, 0);
  const box: BedBox = [-1e4, -1e4, 1e4, 1e4],
    before = w.bed.heights.slice();
  w.raise(box, 3);
  w.bed.changed(box);
  let images = 0;
  // (the eye goes on: a strip read on the new ground is not shown in the old one either)
  for (let k = 0; k < 60 && w.bed.heights.every((h, c) => h === before[c]); k++, images++) await w.frame(0.1 * k, 0);
  expect(images).toBeGreaterThan(5);
  expect([0, 1, 2].map(w.right)).toEqual(["right", "right", "right"]);
});

test("an aircraft's speed leaves the finest square where it lies, the wide ones follow; slowed down, it comes back", async () => {
  const w = world();
  for (let k = 0; k < 60; k++) await w.frame(0, 0);
  const at0 = w.bed.squares[0]!.x;
  let x = 0;
  for (let k = 0; k < 300; k++) await w.frame((x += 1.8), 0);
  // (110 m/s: the finest square, 32 m wide, was crossed three times a second)
  expect(w.bed.squares[2]!.x + ((N - 1) / 2) * 8).toBeGreaterThan(x - 24 * 8 - 20);
  expect(w.bed.squares[0]!.x - at0).toBeLessThan(120);
  expect(w.right(2)).toBe("right");
  // (left behind on a ground that changes, it gives way to the wider ones)
  expect(w.bed.squares[0]!.shown).toBe(true);
  w.raise([-1e4, -1e4, 1e4, 1e4], 4);
  w.bed.changed([-1e4, -1e4, 1e4, 1e4]);
  for (let k = 0; k < 40; k++) await w.frame((x += 1.8), 0);
  // (the middle one too, here: 130 m wide)
  expect(w.bed.squares.map((s) => s.shown)).toEqual([false, false, true]);
  for (let k = 0; k < 200; k++) await w.frame(x, 0);
  expect(w.bed.squares[0]!.shown).toBe(true);
  expect(Math.abs(w.bed.squares[0]!.x + ((N - 1) / 2) * 0.5 - x)).toBeLessThan(12);
  expect([0, 1, 2].map(w.right)).toEqual(["right", "right", "right"]);
});

test("the strips a move leaves out cover it whole and once", () => {
  for (const [di, dj] of [
    [3, 0],
    [0, -5],
    [4, 7],
    [-6, 2],
    [-2, -9],
    [40, 0],
  ] as const) {
    const n = 16,
      seen = new Uint8Array(n * n);
    for (const [i0, j0, i1, j1] of missing(n, di, dj)) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) seen[j * n + i]!++;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const held = i + di >= 0 && i + di < n && j + dj >= 0 && j + dj < n;
        expect(seen[j * n + i]).toBe(held ? 0 : 1);
      }
  }
});
