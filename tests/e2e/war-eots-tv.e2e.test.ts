import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The EOTS's TV channel and its helmet inset (docs/PLAN-GUERRE-AAA.md W13c — ANALYSE-W13 §3: « modes blanc-chaud, noir-chaud, TV (repli
// (b)) », « en option une vignette dans le casque »). The F-35 over Toulon by day, looking ahead from the cockpit; the EOTS along the nose,
// its palette key turned to TV: its video is the main view's picture cropped along its line of sight (grey, exposed as the main view);
// its HMD key on: that video in a corner of the view. Its line of sight turned behind: out of the main view's field, no video (an even
// grey). The video read back from the display's texture.
//
// Done when: the TV video has the landscape's contrast; behind, an even grey; the inset drawn in the view. Duration: ~2 min.

describe.skipIf(!E2E)("the EOTS's TV channel and its helmet inset", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-eots-tv";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** the video read back: its grey's mean and spread (its middle half — the symbology's edges and texts left out —), a PNG kept */
  const video = async (name: string) => {
    const r = await app.js<{ png: string; mean: number; sd: number }>(`(async () => {
      const r = await __bh.renderer.thermal.readVideo(); const cv = new OffscreenCanvas(r.w, r.h), g = cv.getContext("2d"), im = g.createImageData(r.w, r.h);
      let s = 0, s2 = 0, n = 0;
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
        const v = r.t[y * r.w + x], i = y * r.w + x; im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = v; im.data[4 * i + 3] = 255;
        if (y > r.h * 0.25 && y < r.h * 0.75 && x > r.w * 0.25 && x < r.w * 0.75 && Math.abs(x - r.w / 2) > 60 && Math.abs(y - r.h / 2) > 60) { s += v; s2 += v * v; n++; }
      }
      g.putImageData(im, 0, 0); const b = await cv.convertToBlob({ type: "image/png" });
      const mean = s / n;
      const u8 = new Uint8Array(await b.arrayBuffer()); let bin = "";
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      return { png: btoa(bin), mean, sd: Math.sqrt(Math.max(0, s2 / n - mean * mean)) }; })()`);
    await Bun.write(`${shots}/${name}.png`, Buffer.from(r.png, "base64"));
    return r;
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("TV along the nose, no video behind, the helmet inset", async () => {
    await app.scenario("EOTS · voie TV (l'image principale recadrée) et vignette casque · F-35 au-dessus de Toulon, de jour");
    app.steps(["le F-35 au-dessus de Toulon, l'EOTS en TV", "la vignette casque", "derrière : pas de vidéo", "retour en thermique"]);

    await app.step("le F-35 au-dessus de Toulon, l'EOTS en TV");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.flyAt(43.08, 5.95, 2500, 60, 200); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 3, spd: 200 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: 0, shipLookPitch: -14, fov: 60 });
      const p = __bh.pcd.pcd; p.pages = ["EOTS", "EOTS", "TSD", "FCR"]; p.halves = ["full", "split"];
      Object.assign(p.eots, { zoom: 8, fov: "N", point: null, slew: null, slave: false, whot: true, tv: false, hmd: false });
      while (p.eotsMode() !== "TV") p.eotsCycle();
      return 1; })()`);
    await app.waitFor(`__bh.renderer.eotsLive === true && (__bh.renderer.thermal?.stats.composited ?? 0) > 10`, 40_000);
    // (its line of sight on the ground ahead, 12° down — the coast below Toulon —, within the main view's field)
    await app.js(`(() => { const p = __bh.pcd.pcd; p.eots.slew = { hdg: p.eotsView.hdg, el: -12 * Math.PI / 180 }; return 1; })()`);
    await app.settled(60_000);
    await Bun.sleep(500);
    await shot("t1-tv");
    console.log(`  TV state: ${JSON.stringify(await app.js(`__bh.renderer.thermal.stats.tv`))}`);
    const tv = await video("t1-tv-brut");
    console.log(`  TV along the nose: mean ${tv.mean.toFixed(0)}, spread ${tv.sd.toFixed(1)}`);
    expect(tv.sd).toBeGreaterThan(6);
    await app.stepDone(`vidéo TV : moyenne ${tv.mean.toFixed(0)}, écart ${tv.sd.toFixed(1)}`);

    await app.step("la vignette casque");
    const before = await app.js<number>(`__bh.renderer.thermal.insetStats.drawn`);
    await app.js(`(() => { __bh.pcd.pcd.eots.hmd = true; return 1; })()`);
    await app.waitFor(`__bh.renderer.thermal.insetStats.drawn > ${before + 10}`, 15_000);
    await shot("t2-vignette-tv");
    await app.stepDone("vignette dessinée");

    await app.step("derrière : pas de vidéo");
    await app.js(`(() => { const p = __bh.pcd.pcd, v = p.eotsView; p.eots.slew = { hdg: v.hdg + Math.PI, el: -0.2 }; return 1; })()`);
    await Bun.sleep(800);
    const none = await video("t3-sans-video-brut");
    console.log(`  behind: mean ${none.mean.toFixed(0)}, spread ${none.sd.toFixed(1)}`);
    expect(none.sd).toBeLessThan(tv.sd / 1.5);
    expect(none.mean).toBeLessThan(80);
    await shot("t3-sans-video");
    await app.stepDone(`gris uniforme : moyenne ${none.mean.toFixed(0)}, écart ${none.sd.toFixed(1)}`);

    await app.step("retour en thermique");
    await app.js(
      `(() => { const p = __bh.pcd.pcd; p.eots.slew = { hdg: p.eotsView.hdg + Math.PI, el: -12 * Math.PI / 180 }; while (p.eotsMode() !== "WHOT") p.eotsCycle(); return 1; })()`,
    );
    const d0 = await app.js<number>(`__bh.renderer.thermal.stats.drawn`);
    await app.waitFor(`__bh.renderer.thermal.stats.drawn > ${d0 + 10}`, 15_000);
    const ir = await video("t4-thermique-brut");
    console.log(`  thermal again: mean ${ir.mean.toFixed(0)}, spread ${ir.sd.toFixed(1)}`);
    expect(ir.sd).toBeGreaterThan(1);
    const g0 = await app.js<number>(`__bh.renderer.thermal.stats.gpuSamples`);
    await app.waitFor(`__bh.renderer.thermal.stats.gpuSamples > ${g0 + 2}`, 20_000);
    const cost = await app.js<{ view: number; comp: number }>(
      `(() => { const s = __bh.renderer.thermal.stats; return { view: s.gpuThermalMs, comp: s.gpuCompositeMs }; })()`,
    );
    console.log(`  its passes' GPU time: view ${cost.view.toFixed(2)} ms, composite ${cost.comp.toFixed(2)} ms`);
    await shot("t4-vignette-thermique");
    await app.stepDone("vignette en blanc-chaud");
  }, 300_000);
});
