// contract — what floats, blows and walks on Edmunds's sea (docs/PLAN-MER-EDMUNDS-AAA.md ME5), off the turquoise shore: the Ranger's shadow on the
// water, its belly jets that hollow it, the walker who wades in up to the waist, the sea that is heard.
// What a pass teaches: each of the Earth's effects reaches Edmunds's water. When it fails, its line says which one no longer does.
// Duration: ~1 min 30 s. CRAFT_OUT: where the images go. The jets' push is imposed (the pilot's own is flown elsewhere).
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.CRAFT_OUT ?? "remote-results/near-edmunds-craft";
const D = Math.PI / 180;
/** the shore's edge at 0° N; the sea to the east of it [m] */
const off = (m: number) => 195.703053 + m / 6371e3 / D;

test.skipIf(!E2E)(
  "Edmunds's sea and what is on it",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game%3Ainterstellar" });
    try {
      await app.js(
        `(Object.assign(__bh.settings, { dynamicResolution: false, autosave: false, sound: false, animate: true }), document.body.classList.add("hide-ui"), 1)`,
      );
      const settle = async (name: string) => {
        await Bun.sleep(1500);
        await app.waitFor(
          `(__bh.touch(), __bh.renderer.kernelsSettled && !__bh.renderer.compilesPending && __bh.renderer.nearSea?.state === "drawn" && __bh.renderer.nearSea.settled)`,
          90_000,
        );
        await Bun.sleep(3000);
        await app.shot(`${OUT}/${name}.png`);
      };
      /** how often the water is pushed down in a second, and by how much at most [m] */
      const pushed = () =>
        app.js<{ n: number; most: number }>(
          `(async () => { const W = __bh.renderer.nearSea.water.water, own = W.push; let n = 0, most = 0; W.push = (p) => { if (p.lift < 0) { n++; most = Math.min(most, p.lift); } return own.call(W, p); };
            const t = performance.now(); while (performance.now() - t < 1000) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); } W.push = own; return { n, most }; })()`,
        );

      await app.js(
        `(__bh.game.land("edmunds", 0, ${off(60)}), __bh.settings.shipMount = "chase", __bh.refresh(), __bh.camera.viewReset?.(), 1)`,
      );
      await settle("ranger");
      expect(await app.js<boolean>("!!__bh.renderer.ship.seaCast?.tex")).toBe(true);
      const calm = await pushed();
      await app.js(
        `(Object.defineProperty(__bh.renderer, "shipThrust", { configurable: true, get: () => ({ throttle: 0, force: [0, 0.9, 0], torque: [0, 0, 0], air: 1, time: performance.now() / 1000, levels: null }), set() {} }), 1)`,
      );
      await settle("jets");
      const jets = await pushed();
      await app.js(`(delete __bh.renderer.shipThrust, __bh.renderer.shipThrust = null, 1)`);
      console.log(JSON.stringify({ calm, jets }));
      expect(calm.n).toBe(0);
      expect(jets.n).toBeGreaterThan(10);
      expect(jets.most).toBeLessThan(-0.01);

      await app.js(`(__bh.game.walk("edmunds", 0, ${off(-3)}), 1)`);
      const deep: number[] = [];
      for (const m of [2, 6, 14]) {
        expect(await app.js<string | null>(`__bh.camera.character.start("edmunds", 0, ${off(m)}) ?? null`)).toBeNull();
        await settle(`walker-${m}m`);
        const w = await app.js<{ h: number; sink: number; heard: number | null }>(
          `(() => { const c = __bh.camera.character, s = __bh.renderer.seaHeard(); return { h: c.height(), sink: __bh.renderer.strandSink(c.q, "edmunds"), heard: s ? s.shore : null }; })()`,
        );
        console.log(m, JSON.stringify(w));
        expect(Math.abs(w.h)).toBeLessThan(0.1);
        expect(w.heard).not.toBeNull();
        deep.push(w.sink);
      }
      // (his feet on the bed, deeper as he goes; past his waist the water stops him: renderer.wadeAt)
      expect(deep[0]).toBeGreaterThan(0.05);
      expect(deep[1]).toBeGreaterThan(deep[0]!);
      expect(deep[2]).toBeGreaterThan(deep[1]!);
      expect(
        await app.js<boolean>(
          `(() => { const c = __bh.camera.character, r = Math.hypot(...c.q), lo = ${off(40) * D}; return c.surface("edmunds", [r * Math.cos(lo), r * Math.sin(lo), 0]); })()`,
        ),
      ).toBe(false);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  400_000,
);
