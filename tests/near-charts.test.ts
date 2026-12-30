import { expect, test } from "bun:test";
import { leastSwell } from "../src/sea/near-sea";
import type { NearSeaState } from "../src/sea/near/frame";
// @ts-expect-error (vendored JavaScript, no types)
import { seaState } from "../vendor/overclock/src/water/sea.js";
// @ts-expect-error (vendored JavaScript, no types)
import { seaCharts } from "../vendor/overclock/src/water/sea-ground.js";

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
