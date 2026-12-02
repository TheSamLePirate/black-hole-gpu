import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The EOTS on an airliner (docs/PLAN-GUERRE-AAA.md W13b — Sam, 2 Dec 2026: « tu feras un test EOTS sur les avions de ligne (modèle 3D) +
// chaleur des moteurs »). An A320 of the fleet flies beside the F-35 off Toulon; the EOTS is put on it (its line of sight held on it, from
// the jet's place — WGS84 —, a second at a time): its own mesh drawn in temperature, its two engines under its wings white hot with their
// plumes, its tail warm (its APU), by day and by night. Seen from the cockpit, the raw temperature read back from the GPU.
//
// Done when: the A320 drawn by its mesh; its engines the hottest of the picture (white heat) against its skin; by night too. Duration: ~2 min.

describe.skipIf(!E2E)("the EOTS on an airliner: its mesh in temperature, its engines' heat", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-eots-airliner";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** the EOTS's line of sight put on the fleet's A320 (true heading and elevation from the jet: the Earth's local axes at its place) */
  const aim = () =>
    app.js<number>(`(() => { const c = __bh.camera, w = c.wing.list.find((x) => x.jet.prof.id === "a320" && x.alive), own = c.netOwn(), g = c.geoNow();
      const D = Math.PI / 180, la = g.lat * D, lo = g.lon * D;
      const E = [-Math.sin(lo), Math.cos(lo), 0], N = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)], U = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
      const r = [0, 1, 2].map((k) => w.jet.p[k] - own.p[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const e = dot(r, E), n = dot(r, N), u = dot(r, U), d = Math.hypot(e, n);
      __bh.pcd.pcd.eots.slew = { hdg: Math.atan2(e, n), el: Math.atan2(u, d) }; return Math.hypot(e, n, u); })()`);
  /** the raw temperature read back: its brightest share, its mean, a PNG kept */
  const raw = async (name: string) => {
    const r = await app.js<{ png: string; max: number; mean: number; hot: number }>(`(async () => {
      const r = await __bh.renderer.thermal.read(); const cv = new OffscreenCanvas(r.w, r.h), g = cv.getContext("2d"), im = g.createImageData(r.w, r.h);
      let max = 0, s = 0, hot = 0;
      for (let i = 0; i < r.t.length; i++) { const v = r.t[i]; im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = v; im.data[4 * i + 3] = 255; max = Math.max(max, v); s += v; if (v >= 240) hot++; }
      g.putImageData(im, 0, 0); const b = await cv.convertToBlob({ type: "image/png" });
      return { png: btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer()))), max, mean: s / r.t.length, hot }; })()`);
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

  test("the A320 beside the F-35: its mesh, its engines; by day and by night", async () => {
    await app.scenario("EOTS · un A320 de la flotte à côté du F-35 · son maillage en température, ses réacteurs · jour et nuit");
    app.steps(["l'A320 en formation", "l'EOTS sur l'A320, de jour", "de nuit"]);

    await app.step("l'A320 en formation");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.flyAt(43.0, 6.0, 4000, 90, 200); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 200 }); c.fleetAdd("a320");
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: -14, shipLookPitch: -30, fov: 42 });
      const p = __bh.pcd.pcd; p.pages = ["EOTS", "EOTS", "TSD", "FCR"]; p.halves = ["full", "split"]; p.eots.zoom = 30; p.eots.fov = "W"; p.eots.point = null;
      return 1; })()`);
    await app.waitFor(`!!__bh.camera.wing?.list.some((w) => w.jet.prof.id === "a320" && w.alive && w.dist < 400)`, 60_000);
    await app.waitFor(`__bh.renderer.eotsLive === true`, 30_000);
    await app.settled(60_000);
    await app.stepDone("A320 à moins de 400 m");

    await app.step("l'EOTS sur l'A320, de jour");
    // (held on it a second at a time; the field to its size: some three times its 38 m span)
    let d = 0;
    for (let k = 0; k < 4; k++) {
      d = await aim();
      await app.js(
        `(() => { const p = __bh.pcd.pcd; p.eots.zoom = Math.min(30, Math.max(0.5, 2 * Math.atan(60 / ${d}) * 57.3)); return 1; })()`,
      );
      await Bun.sleep(1000);
    }
    const st = await app.js<{ meshes: number; target: boolean }>(
      `(() => { const s = __bh.renderer.thermal.stats; return { meshes: s.meshes, target: s.target }; })()`,
    );
    const day = await raw("a1-jour-brut");
    console.log(
      `  by day: ${Math.round(d)} m off, meshes ${st.meshes}; raw max ${day.max}, mean ${day.mean.toFixed(0)}, ${day.hot} pixels at white heat`,
    );
    expect(st.target).toBeTrue();
    expect(day.max).toBeGreaterThanOrEqual(240);
    expect(day.hot).toBeGreaterThan(8);
    await shot("a1-jour");
    await app.stepDone(`maillage dessiné, réacteurs ${day.hot} px à blanc`);

    await app.step("de nuit");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T23:00:00Z"); return 1; })()`);
    await Bun.sleep(1500);
    for (let k = 0; k < 2; k++) {
      await aim();
      await Bun.sleep(800);
    }
    const night = await raw("a2-nuit-brut");
    console.log(`  by night: raw max ${night.max}, mean ${night.mean.toFixed(0)}, ${night.hot} pixels at white heat`);
    expect(night.hot).toBeGreaterThan(8);
    await shot("a2-nuit");
    await app.stepDone(`réacteurs ${night.hot} px à blanc de nuit`);
  }, 300_000);
});
