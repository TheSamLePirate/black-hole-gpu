import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// PLAN-PLANETES-AAA P5: Edmunds — its steep-sided mesas, its canyons, its asymmetric dunes (terrain.ts and trace.wgsl
// reliefBase, the same), its strata's colours (trace.wgsl planetAlbedo, EDM_H): the body raster drawing them, no GPU error;
// shots from 2.6 km towards the horizon (chase), from high looking down, on foot.
// Duration: ~2 min on kerr-mini.
// Done when: every view shot without a GPU error.

const OUT = process.env.OUT ?? "remote-results/edmunds";
const HOLD = `Object.assign(__bh.settings, { animate: false, damage: false, crashSpeed: 1e9, dynamicResolution: false });`;
const VIEWS: [string, string][] = [
  ["orbit", `__bh.game.preset("Edmunds: the desert world"); ${HOLD}`],
  [
    "horizon",
    `__bh.presets.ed1 = { ...__bh.presets["Edmunds: the plains"], ship: true, shipMount: "chase", fov: 70, pose: { body: "edmunds", altKm: 2.6, nu: 240, off: [0, 86] } }; __bh.game.preset("ed1"); ${HOLD}`,
  ],
  [
    "down",
    `__bh.presets.ed2 = { ...__bh.presets["Edmunds: the plains"], ship: false, fov: 60, pose: { body: "edmunds", altKm: 6, nu: 240, off: [0, 55] } }; __bh.game.preset("ed2"); ${HOLD}`,
  ],
  ["brands-camp", `__bh.game.preset("Edmunds: Brand's camp"); ${HOLD}`],
  ["wolf-site", `__bh.game.preset("Edmunds: Wolf's landing site"); ${HOLD}`],
  ["canyon-free", `__bh.game.preset("Edmunds: the canyon oasis"); ${HOLD}`],
  ["caldera-geysers", `__bh.game.preset("Edmunds: the obsidian caldera"); ${HOLD}`],
  ["coast-free", `__bh.game.preset("Edmunds: the turquoise coast"); ${HOLD}`],
  ["canyon-storm", `__bh.game.preset("Edmunds: the canyon oasis"); __bh.settings.weather = "storm"; ${HOLD}`],
  ["dusk", `__bh.game.preset("Edmunds: Gargantua at dusk"); ${HOLD}`],
];

describe.skipIf(!E2E)("P5: Edmunds", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=${encodeURIComponent("Edmunds: the desert world")}` });
    await app.js(`(() => { __bh.settings.showFps = true; return 1; })()`);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const settle = () =>
    app.js(`(async () => { const r = __bh.renderer; const t0 = performance.now();
      for (let i = 0; i < 6; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); }
      while ((!r.kernelsSettled || r.compilesPending > 0 || r.compilingNow.length > 0 || r.camp?.preparing || r.edmundsClouds?.preparing || r.edmundsForest?.preparing || r.edmundsProps?.preparing) && performance.now() - t0 < 600000) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); }
      for (let i = 0; i < 60; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); } return 1; })()`);
  /** Read K2 star elevation [deg] at the current camera position on tidally-locked Edmunds. */
  const sunElDeg = () =>
    app.js<number>(`(() => {
      const n = __bh.renderer.lastNear;
      const p = n?.centre;
      if (!n || !p || !n.light) return -99;
      const lp = Math.hypot(p[0], p[1], p[2]) || 1;
      const ll = Math.hypot(n.light[0], n.light[1], n.light[2]) || 1;
      const s = -(p[0] * n.light[0] + p[1] * n.light[1] + p[2] * n.light[2]) / (lp * ll);
      return Math.round(Math.asin(Math.max(-1, Math.min(1, s))) * 1800 / Math.PI) / 10;
    })()`);
  const shot = async (name: string) => {
    await app.js(`(() => { document.body.classList.add("hide-ui"); return 1; })()`);
    await app.shot(`${OUT}/${name}.png`);
    await app.js(`(() => { document.body.classList.remove("hide-ui"); return 1; })()`);
  };
  const state = () =>
    app.js<Record<string, unknown>>(
      `(() => { const r = __bh.renderer; return { raster: r.bodyRasterNow, levels: r.bodyRaster?.levels ?? 0, sunDrawn: !!r.sunDrawn, campDraws: r.camp?.stats?.draws ?? 0, cloudDraws: r.edmundsClouds?.stats?.draws ?? 0, forestTrees: r.edmundsForest?.stats?.trees ?? 0, forestShadows: r.edmundsForest?.stats?.shadowDraws ?? 0, propsDraws: r.edmundsProps?.stats?.draws ?? 0, err: r.bodyRaster?.error ?? null, gpuErrors: r.gpuErrors }; })()`,
    );

  for (const [name, set] of VIEWS)
    test(name, async () => {
      await app.js(`(() => { ${set} return 1; })()`);
      await settle();
      const st = await state();
      console.log(`  ${name}: ${JSON.stringify(st)}`);
      await shot(name);
      expect(st.err).toBeNull();
      expect(st.gpuErrors).toBe(0);
    }, 900_000);

  test("on foot", async () => {
    await app.js(`(() => { __bh.game.preset("Edmunds: the desert world"); ${HOLD} return 1; })()`);
    await settle();
    let best = 0;
    let lum = -1;
    for (const lon of [240, 210, 150, 125]) {
      await app.js(
        `(() => { __bh.camera.character.start("edmunds", 0, ${lon}); for (let i = 0; i < 30; i++) __bh.step(1 / 60); __bh.touch(); return 1; })()`,
      );
      await settle();
      const { data } = await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 60 });
      const L = await app.js<number>(`(async () => {
        const i = await createImageBitmap(await (await fetch("data:image/jpeg;base64,${data}")).blob());
        const c = new OffscreenCanvas(160, 100), g = c.getContext("2d"); g.drawImage(i, 0, 0, 160, 100);
        const d = g.getImageData(0, 55, 160, 45).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k] + d[k + 1] + d[k + 2];
        return s / (d.length / 4) / 3; })()`);
      if (L > lum) [lum, best] = [L, lon];
      await app.js(`(() => { __bh.camera.character.stop(); return 1; })()`);
    }
    await app.js(
      `(() => { __bh.camera.character.start("edmunds", 0, ${best}); for (let i = 0; i < 30; i++) __bh.step(1 / 60); __bh.touch(); return 1; })()`,
    );
    await settle();
    await shot("foot");
    await app.js(`(() => { __bh.camera.character.stop(); return 1; })()`);
    // Lot 2: sunlit canyon-oasis on foot (K2 olive-gold 3D grass, shrubs, boulders & mesa walls)
    await app.js(
      `(() => { __bh.camera.character.start("edmunds", -54, 174); for (let i = 0; i < 45; i++) __bh.step(1 / 60); __bh.touch(); return 1; })()`,
    );
    await settle();
    const gState = await app.js<Record<string, unknown>>(
      `(() => { const cr = __bh.renderer.characterRenderer; return { reason: cr?.reason, vegetated: cr?.grassGround?.vegetated ?? 0, ready: cr?.grassGround?.ready ?? false }; })()`,
    );
    console.log(`  foot-oasis grass: ${JSON.stringify(gState)}`);
    await shot("foot-oasis");
    await app.js(`(() => { __bh.camera.character.stop(); return 1; })()`);
    // Lot 3: sunlit coastal cove on foot looking East directly over Edmunds' turquoise water (4-cascade FFT waves + clouds)
    await app.js(
      `(() => { __bh.camera.character.start("edmunds", 0, 195.7023); __bh.camera.character.yaw = Math.PI * 0.5; for (let i = 0; i < 45; i++) __bh.step(1 / 60); __bh.touch(); return 1; })()`,
    );
    await settle();
    await shot("foot-coast");
    const st = await state();
    console.log(`  foot: ${JSON.stringify(st)}`);
    expect(st.gpuErrors).toBe(0);
    expect(app.cdp.errors).toEqual([]);
    await app.js(`(() => { __bh.camera.character.stop(); return 1; })()`);
  }, 900_000);

  test("golden hour", async () => {
    // Edmunds is tidally locked to K2 (lon 180° = noon, lon 90°/270° = terminator):
    // shoot real golden-hour sites along the permanent twilight belt (~8–12° K2 elevation)!
    // 1) Golden-hour canyon mesas & ridges (lon 100°, lat -18° -> ~9.5° K2 elevation): kilometre-long relief shadows!
    await app.js(`(() => {
      __bh.presets.edGoldMesa = { ...__bh.presets["Edmunds: the canyon oasis"], pose: { body: "edmunds", altKm: 0.45, lat: -18, nu: 100, off: [-45, 78] } };
      __bh.game.preset("edGoldMesa"); ${HOLD} return 1;
    })()`);
    await settle();
    const elMesa = await sunElDeg();
    const stMesa = await state();
    console.log(`  golden-mesa (sun ${elMesa}°): ${JSON.stringify(stMesa)}`);
    await shot("golden-mesa");
    expect(elMesa).toBeGreaterThan(5);
    expect(elMesa).toBeLessThan(16);
    expect(stMesa.sunDrawn).toBe(true);
    expect(stMesa.err).toBeNull();
    expect(stMesa.gpuErrors).toBe(0);

    // 2) Golden-hour forest & valley (lon 258°, lat -8° -> ~11.8° K2 dawn elevation): long tree & hill shadows!
    await app.js(`(() => {
      __bh.presets.edGoldForest = { ...__bh.presets["Edmunds: the canyon oasis"], pose: { body: "edmunds", altKm: 0.14, lat: -8, nu: 258, off: [65, 76] } };
      __bh.game.preset("edGoldForest"); ${HOLD} return 1;
    })()`);
    await settle();
    const elForest = await sunElDeg();
    const stForest = await state();
    console.log(`  golden-forest (sun ${elForest}°): ${JSON.stringify(stForest)}`);
    await shot("golden-forest");
    expect(elForest).toBeGreaterThan(5);
    expect(elForest).toBeLessThan(16);
    expect(stForest.sunDrawn).toBe(true);
    expect(stForest.err).toBeNull();
    expect(stForest.gpuErrors).toBe(0);

    // 3) On foot at golden hour (lon 258°, lat -8°): slanting golden sunbeams, long astronaut & tree shadows
    await app.js(
      `(() => { __bh.camera.character.start("edmunds", -8, 258); for (let i = 0; i < 45; i++) __bh.step(1 / 60); __bh.touch(); return 1; })()`,
    );
    await settle();
    const elFoot = await sunElDeg();
    const stFoot = await state();
    console.log(`  golden-foot (sun ${elFoot}°): ${JSON.stringify(stFoot)}`);
    await shot("golden-foot");
    expect(elFoot).toBeGreaterThan(5);
    expect(elFoot).toBeLessThan(16);
    expect(stFoot.gpuErrors).toBe(0);
    expect(app.cdp.errors).toEqual([]);
    await app.js(`(() => { __bh.camera.character.stop(); return 1; })()`);
  }, 900_000);

  test("atlas edmunds & k2 star", async () => {
    // Verify Atlas Edmunds map tab + 8 POIs render cleanly
    await app.js(`(() => { __bh.game.preset("Edmunds: the canyon oasis"); ${HOLD} return 1; })()`);
    await settle();
    await app.js(`(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "F8", code: "F8", bubbles: true })); return 1; })()`);
    await app.waitFor(`!!document.querySelector("[data-testid=atlas]")`, 5_000);
    await app.click("[data-testid=atlas-body-edmunds]");
    await new Promise((r) => setTimeout(r, 800));
    await app.shot(`${OUT}/atlas-edmunds.png`);
    const poiCount = await app.js<number>(`(() => document.querySelectorAll('.at-list li').length)()`);
    console.log(`  atlas-edmunds POIs shown: ${poiCount}`);
    await app.js(
      `(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })); return 1; })()`,
    );
    expect(poiCount).toBeGreaterThanOrEqual(8);

    // Verify far forest impostors are active (> 0) alongside near 3D trees
    const st = await app.js<Record<string, unknown>>(
      `(() => { const r = __bh.renderer; return { trees: r.edmundsForest?.stats?.trees ?? 0, farTrees: r.edmundsForest?.stats?.farTrees ?? 0, gpuErrors: r.gpuErrors }; })()`,
    );
    console.log(`  forest-far: ${JSON.stringify(st)}`);
    expect(Number(st.farTrees)).toBeGreaterThan(0);
    expect(st.gpuErrors).toBe(0);
  }, 900_000);
});
