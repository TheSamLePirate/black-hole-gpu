import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { passesJs } from "../lib/bridge-views";

// (a measure) The cockpits' finish — docs/PLAN-BEAUTE-BUDGET-CONSTANT.md B7 —: each craft at its seat over Edwards, still, the low Sun of a
// June morning then the night, for an A/B of two builds, each its own BC_OUT. Class: probe-perf. What it learns: whether the panels' matter
// and hollows read without the print, the screens or the alarms losing any contrast, and what the craft's shading costs.
// BC_CRAFT (a320,shuttle,h145,ec130), BC_OUT (remote-results/beauty-cockpits): <craft>-<day|night|look>.png, figures.json.
// Duration: ~1 min a craft on an M1. Done when: every craft drawn at its seat, no GPU error.
const OUT = process.env.BC_OUT ?? "remote-results/beauty-cockpits";
const CRAFTS = (process.env.BC_CRAFT ?? "a320,shuttle,h145,ec130").split(",");

describe.skipIf(!E2E)("the cockpits' finish", () => {
  let app: App;
  const figures: Record<string, unknown> = {};
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", lang: "fr", width: 1440, height: 810, tiles: true });
    app.steps(CRAFTS);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(
      `(Object.assign(__bh.settings, { fpsCap: "off", weather: "clear", traffic: false, dynamicResolution: false, damage: false }), 1)`,
    );
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test.each(CRAFTS)(
    "%s",
    async (craft) => {
      await app.step(craft);
      const at = async (date: string) => {
        await app.js(
          `(() => { __bh.freeze(false); __bh.game.setDate("${date}"); __bh.settings.vessel = ${JSON.stringify(craft)}; return 1; })()`,
        );
        await app.waitFor(`__bh.fleet.active === ${JSON.stringify(craft)}`, 60_000);
        await app.js(`(() => { ${craft === "shuttle" ? `__bh.game.glideTo("Edwards", 60, 24, 420)` : `__bh.game.lineUp("Edwards", 600)`};
          __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`);
        await app.waitFor(`!__bh.camera.mountAnim`, 20_000);
        await Bun.sleep(1500);
        await app.js(`(__bh.freeze(true), document.body.classList.add("hide-ui"), 1)`);
        await app.settled(60_000).catch(() => {});
        await app.exposureSettled().catch(() => {});
      };
      const frames = (n: number) =>
        app.js(`(async () => { for (let k = 0; k < ${n}; k++) { __bh.touch(); await new Promise(requestAnimationFrame); } return 1; })()`);
      await at("2026-06-21T14:30:00Z");
      await frames(90);
      await app.shot(`${OUT}/${craft}-day.png`);
      const passes = await app.js<{ passes: Record<string, number> }>(passesJs(60));
      await app.js(`(__bh.camera.setLook(-28, -26), 1)`);
      await frames(90);
      await app.shot(`${OUT}/${craft}-look.png`);
      await at("2026-06-21T07:30:00Z");
      await frames(90);
      await app.shot(`${OUT}/${craft}-night.png`);
      const errors = await app.js<number>(`__bh.renderer.gpuErrors ?? 0`);
      figures[craft] = passes;
      writeFileSync(`${OUT}/figures.json`, `${JSON.stringify(figures, null, 1)}\n`);
      console.log(`  ${craft}: ship ${passes.passes["ship: shading (MSAA)"]} ms`);
      expect(errors).toBe(0);
    },
    300_000,
  );
});
