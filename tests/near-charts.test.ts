import { expect, test } from "bun:test";
import { leastSwell } from "../src/sea/near-sea";
import type { NearSeaState } from "../src/sea/near/frame";
import { bentElsewhere, tileAstray } from "../src/sea/near/squares";
// @ts-expect-error (vendored JavaScript, no types)
import { seaState } from "../vendor/overclock/src/water/sea.js";
// @ts-expect-error (vendored JavaScript, no types)
import { CHARTS, chartGround, seaCharts } from "../vendor/overclock/src/water/sea-ground.js";

// The near sea's waves bent on the ground (vendor/overclock, our changes in scripts/vendor-overclock.ts): the relief that comes in finer
// while they are being bent leaves the result known, marked old, until the next one replaces it. Until 30 Dec 2026 it was thrown away: no
// square was known any more, and no wave broke, seen or heard, for as long as the relief streamed.
test("a chart whose ground changed while it was made stays known, old, until the next one", async () => {
  let open = () => {};
  const gate = () => new Promise<void>((done) => (open = done));
  let wait = gate();
  let reads = 0;
  // (deep water: nothing to bend, the making alone counts)
  const ground = {
    read: async ({ width, height }: { width: number; height: number }) => {
      reads++;
      await wait;
      return new Float32Array(width * height).fill(-900);
    },
  };
  const charts = seaCharts({ state: seaState({ wind: [5, 0], swell: [{ height: 1.6, period: 10 }] }), ground });
  const first = charts.get(0, 0);
  while (!reads) await Bun.sleep(1);
  charts.changed(null);
  open();
  const old = await first;
  expect(old.old).toBe(true);
  expect(charts.here).toEqual([old]);
  wait = Promise.resolve();
  const next = await charts.get(0, 0);
  expect(next.old).toBe(false);
  expect(charts.here).toEqual([next]);
  // (and a ground that changes once it is made: the same one, told old)
  charts.changed(null);
  expect(charts.here.map((c: { old: boolean }) => c.old)).toEqual([true]);
});

// Off the Almanarre, the Mac under load (30 Dec 2026): the water took 42 s to make, the relief came in finer meanwhile, and the near sea showed a hundred
// metres of white water over five metres of depth: its swell still bent on the coarse relief's bank.
test("the waves of a square are bent anew where its ground was another one, and only there", async () => {
  const bank = (x: number, z: number) => (Math.hypot(x, z - 40) < 60 ? -0.8 : -5);
  const read =
    (height: (x: number, z: number) => number) =>
    async ({ origin, cell, width, height: rows }: { origin: number[]; cell: number; width: number; height: number }) =>
      Float32Array.from({ length: width * rows }, (_, c) =>
        height(origin[0]! + ((c % width) + 0.5) * cell, origin[1]! + (Math.floor(c / width) + 0.5) * cell),
      );
  const depths = async (height: (x: number, z: number) => number) => ({
    level: 0,
    maps: [await chartGround({ read: read(height) }, CHARTS.near, [0, 0], { level: 0 })],
  });
  const had = await depths(bank);
  expect(
    bentElsewhere(had, () => -5),
    "the bank gone",
  ).toBe(true);
  expect(bentElsewhere(had, bank), "the same ground").toBe(false);
  expect(
    bentElsewhere(had, (x, z) => bank(x, z) - 0.6),
    "a finer reading of it",
  ).toBe(false);
  // (and a bank that was not known)
  expect(bentElsewhere(await depths(() => -5), bank)).toBe(true);
  // (hills made finer behind the beach bend no wave)
  const hills = (x: number) => (x > 100 ? 40 : -5);
  expect(bentElsewhere(await depths(hills), (x) => (x > 100 ? 30 : -5))).toBe(false);
});

// The dark spike of water at the end of the Almanarre's beach (30 Dec 2026): a hill of the coarse relief, 215 m wide, 16 m high, kept by a tile of
// 2 km after the fine relief had put the sea there. Over 0.02 a tile is wrong: made anew first, and awaited before the sea is shown.
test("a hill that is gone is found on a water tile of any width, wherever it lies", () => {
  const region = (cell: number, height: (x: number, z: number) => number) => {
    const width = 260,
      bed = new Int32Array(width * width);
    for (let c = 0; c < bed.length; c++)
      bed[c] = Math.round(1000 * height(((c % width) + 0.5) * cell, (Math.floor(c / width) + 0.5) * cell));
    return { origin: [0, 0], cell, width, height: width, bed };
  };
  const sea = () => -6.3;
  // (the share counted until then, sixty-four places of it: the witness)
  const until = (r: ReturnType<typeof region>) => {
    let off = 0;
    for (let j = r.height >> 4; j < r.height; j += r.height >> 3)
      for (let i = r.width >> 4; i < r.width; i += r.width >> 3) if (r.bed[j * r.width + i]! / 1000 > -4.8) off++;
    return off / 64;
  };
  let missed = 0;
  for (const cell of [0.5, 2, 8])
    for (let k = 0; k < 40; k++) {
      const wide = Math.min(215, 60 * cell),
        room = 260 * cell - wide,
        x0 = ((k * 0.618) % 1) * room,
        z0 = ((k * 0.414) % 1) * room;
      const hill = (x: number, z: number) => (x > x0 && x < x0 + wide && z > z0 && z < z0 + wide ? 16 : -6.3);
      const had = region(cell, hill);
      expect(tileAstray(had, sea), `${cell} m a cell, at ${Math.round(x0)}, ${Math.round(z0)}`).toBeGreaterThan(0.02);
      expect(tileAstray(had, hill)).toBe(0);
      if (until(had) <= 0.02) missed++;
    }
  expect(missed, "the witness misses some").toBeGreaterThan(10);
  // (a finer reading of the same bed, and hills behind the coast: none)
  expect(tileAstray(region(8, sea), () => -7)).toBe(0);
  expect(
    tileAstray(
      region(8, () => 40),
      () => 30,
    ),
  ).toBe(0);
});

// (a dead calm chosen by the player, no swell from anywhere: the water could not be made, and the near sea gave up for good — 30 Dec 2026)
test("a calm sea still has waves to be made with", () => {
  const sea = (u: number, swell: NearSeaState["swell"] = []): NearSeaState =>
    ({ wind: [u, 0], swell, look: { absorption: [1, 1, 1], scattering: [1, 1, 1] } }) as NearSeaState;
  expect(seaState({ wind: [0, 0], swell: [] }).waves.length, "the witness: without it, none").toBe(0);
  for (let u = 0; u <= 12; u += 0.25) {
    const swell = leastSwell(sea(u));
    expect(seaState({ wind: [u, 0], swell }).waves.length, `${u} m/s of wind`).toBeGreaterThan(0);
  }
  const own: NearSeaState["swell"] = [{ height: 1.6, period: 10, towards: [1, 0] }];
  expect(leastSwell(sea(0, own))).toBe(own);
});
