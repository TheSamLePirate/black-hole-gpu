import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { type BridgeView, passesJs, sceneStats, showView } from "../lib/bridge-views";

// (a measure) The façades and the shores of docs/PLAN-BEAUTE-BUDGET-CONSTANT.md (B5, B6): fixed views from a free camera, noon in June,
// the weather fair, for an A/B of two builds — each its own BV_OUT —, with the passes' GPU times on the held view.
// Class: probe-perf. What it learns: what a street, a district, a beach and a reef look like, and what drawing them costs.
// BV_ONLY=name,name some views; BV_OUT (remote-results/beauty-views): <view>.png, figures.json; BV_MEASURE=0: no passes.
// BV_LEVER: a page statement run before each view (an A/B in one build). Duration: ~1 min a view on an M1.
// Done when: every view asked drawn in the raster pipeline with its scene ready, no GPU error.
const OUT = process.env.BV_OUT ?? "remote-results/beauty-views";
const ONLY = process.env.BV_ONLY?.split(",");
const VIEWS: BridgeView[] = (<BridgeView[]>[
  // the towns: over the roofs, and at a street's height
  { key: "paris-roofs", at: [48.8662, 2.3105], aglM: 110, look: [48.8715, 2.299], fov: 45, holds: "true" },
  { key: "paris-far", at: [48.853, 2.302], aglM: 420, look: [48.8867, 2.3431], fov: 50, holds: "true" },
  { key: "paris-boulevard", at: [48.8716, 2.3368], aglM: 14, look: [48.8722, 2.3405], lookAglM: 12, fov: 55, holds: "true" },
  { key: "lyon", at: [45.758, 4.8265], aglM: 90, look: [45.7665, 4.8335], fov: 45, holds: "true" },
  { key: "toulouse", at: [43.6, 1.4375], aglM: 80, look: [43.6045, 1.4445], fov: 45, holds: "true" },
  { key: "nice", at: [43.6935, 7.2705], aglM: 70, look: [43.6985, 7.277], fov: 45, holds: "true", dataMs: 150_000 },
  { key: "luxembourg", at: [49.6075, 6.1265], aglM: 90, look: [49.6118, 6.1325], fov: 45, holds: "true" },
  // the shores: sand (Pampelonne, Porquerelles), rock (the Calanques), weed (the Hyères bay), a lagoon, an ocean beach
  { key: "pampelonne", at: [43.229, 6.668], aglM: 260, look: [43.24, 6.6645], fov: 50, holds: "true", dataMs: 150_000 },
  { key: "porquerolles", at: [43.012, 6.222], altM: 420, look: [43.0035, 6.196], fov: 50, holds: "true", dataMs: 150_000 },
  { key: "calanques", at: [43.2, 5.452], altM: 380, look: [43.2095, 5.446], fov: 50, holds: "true", dataMs: 150_000 },
  { key: "hyeres-top", at: [43.043, 6.15], altM: 1500, look: [43.045, 6.146], fov: 50, holds: "true", dataMs: 150_000 },
  { key: "bora-bora", at: [-16.55, -151.77], altM: 900, look: [-16.505, -151.75], fov: 55, holds: "true", dataMs: 150_000 },
  { key: "arcachon", at: [44.585, -1.225], altM: 600, look: [44.6, -1.206], fov: 50, holds: "true", dataMs: 150_000 },
]).filter((v) => !ONLY || ONLY.includes(v.key));

describe.skipIf(!E2E)("the façades and the shores", () => {
  let app: App;
  const figures: Record<string, unknown> = {};
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, width: 1440, height: 810, tiles: true });
    app.steps(VIEWS.map((v) => v.key));
    await app.js(`(Object.assign(__bh.settings, { dynamicResolution: false, damage: false, earthPipeline: "raster" }), 1)`);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test.each(VIEWS)(
    "$key",
    async (v) => {
      await app.step(v.key);
      if (process.env.BV_LEVER) await app.js(`(() => { ${process.env.BV_LEVER}; return 1; })()`);
      const state = await showView(app, v);
      await app.exposureSettled().catch(() => {});
      // (as in flight — the Camera profile —; the image is stored pre-exposed: its history made again at the exposure it settled to)
      await app.js(
        `(async () => { __bh.settings.lookProfile = "camera"; for (let k = 0; k < 90; k++) { __bh.touch(); await new Promise(requestAnimationFrame); } return 1; })()`,
      );
      await app.shot(`${OUT}/${v.key}.png`);
      const passes = process.env.BV_MEASURE === "0" ? null : await app.js<{ passes: Record<string, number> }>(passesJs(40));
      const stats = await sceneStats(app);
      const light =
        await app.js(`(() => { const r = __bh.renderer; return { ev: r.autoEVDrawn, incident: r.meterIncident, keep: r.shadowKeep,
        raise: r.dayRaiseNow, spot: r.meterSpotUsed, inAir: r.meterInAir, tonemap: __bh.settings.tonemap, look: __bh.settings.lookProfile,
        exposure: __bh.settings.exposure, w: r.live?.width, canvas: document.querySelector("canvas").width }; })()`);
      figures[v.key] = { state, stats, light, passes };
      writeFileSync(`${OUT}/figures.json`, `${JSON.stringify(figures, null, 1)}\n`);
      if (passes)
        console.log(
          `  ${v.key}: ${Object.entries(passes.passes)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([k, x]) => `${k} ${x.toFixed(2)}`)
            .join(", ")}`,
        );
      expect(stats.gpuErrors).toBe(0);
      expect(stats.pipeline).toBe("raster");
    },
    600_000,
  );
});
