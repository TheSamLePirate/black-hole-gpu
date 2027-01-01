import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// contract — The view under Miller's giant wave is the free camera's alone (src/sea/under-wave.ts, renderer.encodeUnderWave): the same wave goes
// by a craft, a walker, then the free camera where the scene puts it. Witness: that camera, for which it is drawn.
// What it learns: passing, a walker's and a craft's views on Miller are as they were, and no other world makes anything of the pass; failing,
// whose view has it. Seen on 1 Jan 2027: the camera behind a walker went under the wave's slope, and had it.
// Duration: ~55 s on the M1 Max.
// Done when: no pass made on Mann; none drawn for the craft nor the walker in 62 s of the wave; the free camera's drawn.
const M = 492.5490947;
const S = JSON.stringify("Miller: the shallow sea");
afterAll(stopServer);

test.skipIf(!E2E)(
  "under Miller's wave: the free camera's view alone, nothing of it elsewhere",
  async () => {
    const app = await App.boot({
      width: 960,
      height: 540,
      hash: `scene=${encodeURIComponent("Mann: the glaciers")}`,
      tiles: false,
      telemetry: false,
    });
    try {
      await app.settled();
      // (the frames it was drawn in; null: nothing made)
      const drawn = () => app.js<number | null>(`__bh.renderer.underWave?.drawn ?? null`);
      const time = () => app.js<number>(`__bh.time()`);
      const speed = (x: number) => app.js(`(Object.assign(__bh.settings, { timeSpeed: ${x / M}, animate: ${x > 0} }), __bh.touch(), 1)`);
      const scene = async () => {
        await app.js(`(__bh.preset(${S}), 1)`);
        await app.settled();
      };
      /** sixty-two seconds of the sea: the wave is over the scene's place from the fifty-fifth */
      const goesBy = async () => {
        const t0 = await time();
        const before = (await drawn()) ?? 0;
        await speed(8);
        for (const end = Date.now() + 25_000; ((await time()) - t0) * M < 62; await Bun.sleep(50))
          if (Date.now() > end) throw new Error(`the sea's clock: ${(((await time()) - t0) * M).toFixed(0)} s of 62 in 25 s`);
        await speed(0);
        return ((await drawn()) ?? 0) - before;
      };
      expect(await drawn()).toBeNull();

      await scene();
      // (no damage: the sea breaks it up, and the loss stops the clock)
      await app.js(`(Object.assign(__bh.settings, { damage: false, ship: true }), __bh.touch(), 1)`);
      await Bun.sleep(600);
      expect(await goesBy()).toBe(0);

      await scene();
      await app.js(`(__bh.game.walk("miller", -17.9898, 124.4764), 1)`);
      await app.waitFor(`__bh.renderer.character?.active === true`, 10_000);
      const walker = await goesBy();
      await app.snap("remote-results/under-wave-walker.png");
      expect(walker).toBe(0);

      await scene();
      const free = await goesBy();
      await app.snap("remote-results/under-wave-free.png");
      console.log(`  drawn: craft 0, walker ${walker}, free camera ${free}`);
      expect(free).toBeGreaterThan(20);
      expect(await app.js<number>(`__bh.renderer.gpuErrors`)).toBe(0);
    } finally {
      app.close();
    }
  },
  150_000,
);
