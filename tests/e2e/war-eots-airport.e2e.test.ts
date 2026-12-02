import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// An airfield in the EOTS (docs/PLAN-GUERRE-AAA.md W13 — Sam, 2 Dec 2026: « rends les airports visibles dans l'EOTS »). The F-35 some
// 8 km from Toulon-Hyères (LFTH), the EOTS's point on its runway (WGS84); its thermal picture read back with the runways drawn and without
// (ThermalView.runways — the A/A, two reads with them, its negative witness): by day the asphalt warmer than the grass, its paint
// cooler; by night the asphalt still warmer. Cockpit shots.
//
// Done when: the runways change the picture (by day and by night) far more than two reads alike. Duration: ~2 min.

describe.skipIf(!E2E)("an airfield in the EOTS: its runway's asphalt and paint in temperature", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-eots-airport";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** the raw temperature of the next thermal picture (runways on or off — the next one, so the reads follow each other closely: on the slow
   *  machine the ground's mesh still settles for seconds after the pause, its grain shifting): its values, a PNG kept */
  const raw = async (name: string, runways: boolean) => {
    const d0 = await app.js<number>(`(() => { __bh.renderer.thermal.runways = ${runways}; return __bh.renderer.thermal.stats.drawn; })()`);
    await app.waitFor(`__bh.renderer.thermal.stats.drawn > ${d0}`, 15_000);
    const r = await app.js<{ png: string; t: number[]; w: number; h: number }>(`(async () => {
      const r = await __bh.renderer.thermal.read(); const cv = new OffscreenCanvas(r.w, r.h), g = cv.getContext("2d"), im = g.createImageData(r.w, r.h);
      for (let i = 0; i < r.t.length; i++) { const v = r.t[i]; im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = v; im.data[4 * i + 3] = 255; }
      g.putImageData(im, 0, 0); const b = await cv.convertToBlob({ type: "image/png" }); const u8 = new Uint8Array(await b.arrayBuffer()); let bin = "";
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      return { png: btoa(bin), t: r.t, w: r.w, h: r.h }; })()`);
    await Bun.write(`${shots}/${name}.png`, Buffer.from(r.png, "base64"));
    return r.t;
  };
  /** the mean absolute difference of two pictures, and the share of pixels changed by more than 6 levels */
  const diff = (a: number[], b: number[]) => {
    let s = 0,
      n = 0;
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i]! - b[i]!);
      s += d;
      if (d > 6) n++;
    }
    return { mean: s / a.length, share: n / a.length };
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

  test("LFTH's runway by day and by night, with and without the runways", async () => {
    await app.scenario("EOTS · l'aérodrome de Toulon-Hyères en thermique · piste avec et sans · jour, nuit");
    app.steps(["le F-35 à 8 km de LFTH, l'EOTS sur la piste", "de jour : avec, sans, avec", "de nuit : avec, sans"]);

    await app.step("le F-35 à 8 km de LFTH, l'EOTS sur la piste");
    // (south-west of it, heading north-east, 2 000 m; the point on its reference point — WGS84, its height the ground's)
    await app.js(`(() => { __bh.game.setDate("2026-07-10T11:00:00Z"); __bh.game.flyAt(43.045, 6.07, 2000, 50, 190); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 50 * Math.PI / 180, spd: 190 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: -14, shipLookPitch: -30, fov: 42 });
      const p = __bh.pcd.pcd; p.pages = ["EOTS", "EOTS", "TSD", "FCR"]; p.halves = ["full", "split"];
      Object.assign(p.eots, { zoom: 6, fov: "N", slew: null, slave: false, whot: true, tv: false, hmd: false });
      return 1; })()`);
    await app.waitFor(`__bh.renderer.eotsLive === true && (__bh.renderer.thermal?.stats.drawn ?? 0) > 10`, 40_000);
    const pt = await app.js<{ lat: number; lon: number; h: number }>(
      `(() => { const p = __bh.pcd.pcd, d = p.pcdData, h = Math.max(d?.ground?.(43.0973, 6.14603) ?? 0, 0); p.eots.point = { lat: 43.0973, lon: 6.14603, h }; return p.eots.point; })()`,
    );
    await app.settled(60_000);
    // (the scene held: the jet still between the reads — the A/A then compares two pictures of one place)
    await app.js(`(() => { __bh.game.pause(true); return 1; })()`);
    // (held: the view's place unchanged over half a second — the slow machine's frames catch up after the pause)
    let still = 0;
    for (let k = 0; k < 40 && still < 3; k++) {
      const a = await app.js<string>(`JSON.stringify(__bh.pcd.pcd.eotsView?.from)`);
      await Bun.sleep(250);
      const b = await app.js<string>(`JSON.stringify(__bh.pcd.pcd.eotsView?.from)`);
      still = a === b ? still + 1 : 0;
    }
    expect(still).toBe(3);
    await app.stepDone(`point ${pt.lat}, ${pt.lon}, ${Math.round(pt.h)} m`);

    await app.step("de jour : avec, sans, avec");
    // (the ground itself settled first: its heights still refined for some seconds on the slow machine, the camera unmoved — two pictures
    // in a row alike, under 2 % of their pixels changed)
    let prev = await raw("a0-jour-stable-brut", true);
    let calm = 1;
    for (let k = 0; k < 30; k++) {
      await Bun.sleep(500);
      const next = await raw("a0-jour-stable-brut", true);
      calm = diff(prev, next).share;
      prev = next;
      if (calm < 0.02) break;
    }
    console.log(`  the ground settled: ${(calm * 100).toFixed(1)} % changed between two pictures`);
    expect(calm).toBeLessThan(0.02);
    const on1 = await raw("a1-jour-avec-brut", true);
    await shot("a1-jour-avec");
    const off = await raw("a2-jour-sans-brut", false);
    const on2 = await raw("a3-jour-avec-brut", true);
    const ab = diff(on1, off),
      aa = diff(on1, on2);
    console.log(
      `  by day: with/without ${ab.mean.toFixed(2)} levels, ${(ab.share * 100).toFixed(1)} % changed; A/A ${aa.mean.toFixed(2)}, ${(aa.share * 100).toFixed(1)} %`,
    );
    expect(ab.share).toBeGreaterThan(0.01);
    expect(ab.share).toBeGreaterThan(4 * aa.share);
    await app.stepDone(`piste : ${(ab.share * 100).toFixed(1)} % des pixels changés (A/A ${(aa.share * 100).toFixed(1)} %)`);

    await app.step("de nuit : avec, sans");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T23:00:00Z"); return 1; })()`);
    await app.settled(60_000);
    const n1 = await raw("a4-nuit-avec-brut", true);
    await shot("a4-nuit-avec");
    const n0 = await raw("a5-nuit-sans-brut", false);
    const nab = diff(n1, n0);
    console.log(`  by night: with/without ${nab.mean.toFixed(2)} levels, ${(nab.share * 100).toFixed(1)} % changed`);
    expect(nab.share).toBeGreaterThan(0.01);
    await app.js(`(() => { __bh.renderer.thermal.runways = true; return 1; })()`);
    await app.stepDone(`piste de nuit : ${(nab.share * 100).toFixed(1)} % des pixels changés`);
  }, 300_000);
});
