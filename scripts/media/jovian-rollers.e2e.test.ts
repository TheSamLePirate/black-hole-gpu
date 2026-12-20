import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoRender } from "../../tests/e2e/lib/promo-settings";

// tool-media. 8 s of Jupiter's equatorial front, ~2 min on M1 Max.
// First hold the camera fixed to the rotating planet, then skim the crest.
// The clock must advance, with no render drift, failed kernels or GPU errors.
afterAll(stopServer);
test.skipIf(!E2E)(
  "Jovian rollers in motion",
  async () => {
    const R = promoRender();
    const filmDir = promoDir("jovian-rollers");
    const app = await App.boot({ width: R.width, height: R.height, hash: "scene=Jupiter%3A%20from%20orbit" });
    try {
      await app.js(`(() => {
      __bh.presets.zzFilm = {...__bh.presets["Jupiter: from orbit"], ship:false};
      __bh.game.preset("zzFilm");
      Object.assign(__bh.settings,{traffic:false,ship:false,dof:false,motionBlur:0,autoExposure:true,exposure:-0.12,bloom:0.035});
      __bh.freeze(true); __bh.game.warp(2); __bh.refresh(); return true;
    })()`);
      await app.settled();
      const D = new Director(app, { filmDir, log: console.log });
      await D.recordPromo({ ...R, shutter: 0, prerollS: 0 });
      const start = await app.js<number>("__bh.game.now()");
      for (const [label, lat, lon, h, heading, pitch, fov, travel] of [
        ["Rouleau", 0.12, 77.89265, 75, 113, 11, 45, 0],
        ["Crête", 0.11, 33.89265, 80, 95, 11, 52, 0.024],
      ] as const) {
        const keys = [0, 1].map((u) => ({ u, at: { lat, lon: lon + u * travel, h: h * 1000 }, heading, pitch, fov }));
        await D.compiled();
        await D.play({ kind: "path", body: "jupiter", label, hold: 4, keys });
        await D.roll(4);
      }
      const frames = D.filmed;
      const end = await app.js<number>("__bh.game.now()");
      console.log("scene clock [M]", start, end);
      console.log(await D.stop());
      const cuts = await Bun.file(`${filmDir}/cuts.json`).json();
      expect(end).toBeGreaterThan(start);
      expect(cuts.frames).toBe(frames);
      expect(frames).toBeGreaterThan(0);
      expect(cuts.render.drift).toEqual([]);
      expect(promoKernels(cuts).failed).toEqual([]);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  3600000,
);
