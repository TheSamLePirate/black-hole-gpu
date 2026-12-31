import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — The famous bridges' towers stand alone: the data have them as buildings too, drawn as blocks with windows over the steel (Sam's
// Golden Gate film, 31 Dec 2026). Three bridges, the camera alone near a tower: how many buildings the masks leave out about it, and a
// picture of each. Before the fix: none left out. The trees and the lamps stay: none left out, their number written beside the picture.
// (Which buildings, and the neighbours kept: tests/bridge-tower-masks.test.ts.)
// BT_ONLY=golden-gate keeps some; BT_OUT: the shots' folder (remote-results/bridge-towers).
// Duration: ~4 min. Done when: at least one building and no tree nor lamp left out at each bridge, its picture taken once its data are in
// and its counts are still (BT_MEASURE=1: the counts alone, nothing asserted — the « before » of a pair).
// One IGN-heavy e2e at a time across the two Macs (two bridges in France).
const OUT = process.env.BT_OUT ?? "remote-results/bridge-towers";
const ONLY = process.env.BT_ONLY?.split(",");
afterAll(stopServer);
/** the eye [°, m over the sea], what it looks at, the hour */
const VIEWS = [
  { id: "golden-gate", eye: [37.8262, -122.4732, 70], at: [37.82545, -122.47928, 95], date: "2026-06-21T16:30:00Z" },
  { id: "tancarville", eye: [49.4722, 0.4705, 60], at: [49.47035, 0.46712, 75], date: "2026-06-21T08:30:00Z" },
  { id: "normandie", eye: [49.4305, 0.2805, 60], at: [49.42843, 0.27454, 100], date: "2026-06-21T08:30:00Z" },
] as const;

test.skipIf(!E2E)(
  "the famous bridges' towers: the data's own left out",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, lang: "fr", hash: "scene=game:artemis", tiles: true });
    try {
      app.steps(VIEWS.map((v) => v.id));
      await app.waitFor("__bh.camera.piloting", 60_000);
      await app.js(`(() => {
        Object.assign(__bh.settings, { autosave: false, sound: false, showFps: false, traffic: false, seaLife: false, earthPipeline: "raster", weather: "clear", earthClouds: 0, dof: false, earthScenery: "high" });
        __bh.renderer.debugSkipShip = true; document.body.classList.add("hide-ui"); __bh.refresh(); return 1; })()`);
      const seen: Record<string, { buildings: number; others: number; settled: boolean }> = {};
      for (const v of VIEWS) {
        if (ONLY && !ONLY.includes(v.id)) continue;
        await app.step(v.id);
        const e = (v.at[1] - v.eye[1]) * 111_320 * Math.cos((v.eye[0] * Math.PI) / 180),
          n = (v.at[0] - v.eye[0]) * 111_320;
        const heading = (Math.atan2(e, n) * 180) / Math.PI,
          pitch = (Math.atan2(v.at[2] - v.eye[2], Math.hypot(e, n)) * 180) / Math.PI;
        await app.js(`(() => { __bh.game.setDate("${v.date}"); __bh.freeze(true);
          __bh.film.eye(${v.eye[0]}, ${v.eye[1]}, ${v.eye[2]} + __bh.sys.geoid(${v.eye[0]}, ${v.eye[1]}), ${heading}, ${pitch}, 42, 0, "earth"); __bh.refresh(); return 1; })()`);
        // (settled three times 2 s apart, the counts the same: what a first « settled » asks for next is in too)
        const counts = () =>
          app.js<{ near: number; far: number; trees: number; nearLamps: number; farLamps: number; turbines: number; drawn: unknown }>(
            `(() => { const s = __bh.renderer.earthScenery.stats(); return { ...__bh.renderer.maskedBuildings(), drawn: { trees: s.trees, lamps: s.lamps, buildings: s.buildings } }; })()`,
          );
        let still = 0,
          last = "",
          m = await counts();
        for (const t0 = Date.now(); still < 3 && Date.now() - t0 < 90_000; ) {
          const ok = await app.dataSettled(v.id, { maxMs: 60_000 }).then(
            () => true,
            (x) => (console.log(`  (${v.id}: ${String(x).slice(0, 160)})`), false),
          );
          m = await counts();
          still = ok && JSON.stringify(m) === last ? still + 1 : 0;
          last = JSON.stringify(m);
          await Bun.sleep(2000);
        }
        await app.snap(`${OUT}/${v.id}.png`);
        const others = (m.trees ?? 0) + (m.nearLamps ?? 0) + (m.farLamps ?? 0) + (m.turbines ?? 0);
        seen[v.id] = { buildings: m.near + m.far, others, settled: still >= 3 };
        console.log(`  ${v.id}: settled ${still >= 3}, left out ${JSON.stringify(m)}`);
        await app.stepDone(`${m.near} + ${m.far} bâtiments, ${others} arbres ou lampes écartés`);
      }
      if (process.env.BT_MEASURE !== "1")
        expect(Object.entries(seen).filter(([, k]) => !k.buildings || k.others || !k.settled)).toEqual([]);
    } finally {
      await app.close();
    }
  },
  300_000,
);
