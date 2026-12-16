import { afterAll, expect, test } from "bun:test";
import { describeKernelKey } from "../../../src/system/kernel-key";
import { App, E2E, stopServer } from "../lib/app";

// probe-perf — PLAN-REGLAGES-MACHINES B3 (16 Dec 2026): the kernels' key across the wormhole (T13, declared blind cold, « unsure »):
// the camera falls from our side's mouth down the throat and out by Gargantua's (wormhole-map's fall, the world frozen), the key read
// at each leg after a few frames — which bits the crossing changes, what a crossing must ask ahead. Not a pass/fail on the keys: it
// prints them (describeKernelKey) and fails on a JS error only.
// Duration: ~1 min here.
//   E2E_HEADED=0 E2E=1 bun test tests/e2e/probes/wormhole-key.e2e.test.ts --timeout 300000

afterAll(stopServer);

test.skipIf(!E2E)(
  "the key on our side, in the throat, on Gargantua's side",
  async () => {
    const app = await App.boot({ hash: "scene=Earth: the Blue Marble" });
    try {
      await app.js(`__bh.freeze(true)`);
      const read = async (leg: string) => {
        await app.js(
          `new Promise((q) => { let k = 0; const f = () => { __bh.touch(); if (++k < 20) requestAnimationFrame(f); else q(1); }; f(); })`,
        );
        const r = await app.js<{ key: number; region: string; ell: number }>(
          `({ key: __bh.renderer.kernelKey >>> 0, region: __bh.camera.flightInfo().region, ell: __bh.camera.flightInfo().ell ?? null })`,
        );
        const bits = describeKernelKey(r.key);
        console.log(`  ${leg}: key ${r.key} (${bits.join(", ")}) — region ${r.region}, ℓ ${r.ell}`);
        return r;
      };
      await app.js(`(()=>{const c=__bh.camera,s=__bh.settings;c.pilot.auto="none";c.pilot.throttle=0;c.tunnelEntry="ours";
      Object.assign(s,{anchor:"wormhole",whOrbit:false,whL:-0.05,inclination:90,azimuth:0,motion:"geodesic",velR:-0.01,velT:0,velP:0});
      c.sync();__bh.sim.setTime(c.nowTime());__bh.step(0);})()`);
      const ours = await read("our side's mouth");
      await app.js(`(()=>{const c=__bh.camera;for(let j=0;j<300;j++){c.fall(0.5,[0,0,0],false);const i=c.flightInfo();if(i.region==='throat'&&Math.abs(i.ell??1)<0.01)break;}
      __bh.sim.setTime(c.nowTime());__bh.step(0);})()`);
      const throat = await read("the throat");
      await app.js(`(()=>{const c=__bh.camera;for(let j=0;j<300 && c.flightInfo().region!=='hole';j++)c.fall(0.5,[0,0,0],false);
      __bh.sim.setTime(c.nowTime());__bh.step(0);})()`);
      const theirs = await read("Gargantua's side");
      console.log(
        `  changed bits ours→theirs: ${((ours.key ^ theirs.key) >>> 0).toString(2)}; ours→throat: ${((ours.key ^ throat.key) >>> 0).toString(2)}`,
      );
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  },
  240_000,
);
