import { expect, test } from "bun:test";
import { clockOver, costTold, type NearCost } from "./e2e/lib/near-cost";

const run = (gpu: number, from: number, water = 0) => ({
  from,
  to: from + 6000,
  gpu,
  p50: 17,
  p95: 20,
  images: 300,
  passes: { water, land: 2 },
});

test("a cost in cycles is the same on a hot Mac's slower clock; the same state again shows no difference", () => {
  // (the clock halves half-way through: the milliseconds double)
  const clock = (a: number) => (a < 30_000 ? 1000 : 500);
  const c: NearCost = {
    cost: 1,
    on: [run(12, 0, 4), run(12, 14_000, 4), run(24, 42_000, 8)],
    off: [run(8, 7000), run(8, 21_000), run(16, 49_000)],
    stalled: [17, 70],
  };
  const t = costTold(c, clock);
  expect([t.on.cycles, t.off.cycles, t.more]).toEqual([12, 8, 4]);
  expect([t.on.spread, t.off.spread]).toEqual([0, 0]);
  expect(t.passes[0]).toEqual(["water", 4, 0]);
  expect(costTold({ ...c, on: c.off }, clock).more).toBe(0);
  // (held at 30 images a second by the game: no cost read there — the sea off, 30 Dec 2026)
  const held = { ...c, off: [run(33.31, 7000), run(33.31, 21_000), run(33.3, 49_000)] };
  expect([costTold(held, clock).more, costTold(held, clock).off.paced]).toEqual([null, 3]);
  // (no clock known: said, no figure made up)
  expect(costTold(c, () => null).more).toBeNull();
});

test("the clock of a run is that of the snapshot that lies the most within it, whenever they fall", () => {
  // (at least 55 % of it in the run, whatever the phase)
  // (one every five seconds, told 2.6 s late; the clock is 1000 in the run, 500 before and after)
  for (let phase = 0; phase < 5000; phase += 250) {
    const shots = Array.from({ length: 8 }, (_, k) => phase + 5000 * k).map((t) => {
      const [a, b] = [t - 7600, t - 2600];
      const share = Math.max(0, Math.min(b, 16_000) - Math.max(a, 10_000)) / 5000;
      return { t, mhz: 500 + 500 * share };
    });
    const mhz = clockOver(10_000, 16_000, (a, b) => shots.find((s) => s.t >= a && s.t <= b)?.mhz ?? null);
    expect(mhz).toBeGreaterThan(775);
  }
});
