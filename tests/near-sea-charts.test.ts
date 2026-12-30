import { expect, test } from "bun:test";
// @ts-expect-error vendored JavaScript, no types
import { waterGround } from "../vendor/overclock/src/water/ground.js";
// @ts-expect-error vendored JavaScript, no types
import { seaCharts } from "../vendor/overclock/src/water/sea-ground.js";

// The one thing we change in the vendored water (scripts/vendor-overclock.ts OURS): the squares its swell is bent on are told when the ground
// under them has changed — a game's relief comes in finer. Without it the swell kept breaking on the relief of the first moment.
const read = () => {
  let reads = 0;
  const ground = waterGround({
    read: ({ width, height }: { width: number; height: number }) => {
      reads++;
      return new Float32Array(width * height).fill(-500);
    },
  });
  return { ground, count: () => reads };
};
// (over 500 m of water no wave feels the ground: nothing to bend, the squares alone)
const state = { waves: [{ k: 0.05, amplitude: 1, x: 1, z: 0, omega: 0.7, phase: 0, group: 0 }], groups: [] };

test("a square over changed ground is old, and made anew when asked; one far from it stays", async () => {
  const { ground, count } = read();
  const charts = seaCharts({ state, ground });
  const first = await charts.get(0, 0);
  expect(first.old).toBe(false);
  expect(await charts.get(10, 10)).toBe(first);
  const before = count();
  charts.changed([20_000, 20_000, 20_100, 20_100]);
  expect(first.old).toBe(false);
  expect(await charts.get(0, 0)).toBe(first);
  expect(count()).toBe(before);
  charts.changed([100, -50, 140, 50]);
  expect(first.old).toBe(true);
  const second = await charts.get(0, 0);
  expect(second).not.toBe(first);
  expect(second.old).toBe(false);
  // (the new one alone answers for that place)
  expect(charts.here.filter((c: { key: string }) => c.key === second.key)).toEqual([second]);
});

test("ground that changes while a square is being made leaves it old", async () => {
  const { ground } = read();
  const charts = seaCharts({ state, ground });
  const making = charts.get(0, 0);
  await Promise.resolve();
  charts.changed();
  expect((await making).old).toBe(true);
  expect((await charts.get(0, 0)).old).toBe(false);
});
