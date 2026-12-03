import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The F-35's EOTS in thermal (docs/PLAN-GUERRE-AAA.md W13b; docs/ANALYSE-W13-PCD-EOTS-2026-12-02.md option (c), Sam's choice): the reduced
// thermal pipeline drawn from the jet along the EOTS's line of sight (system/thermal-view.ts) — the ground's temperature (the sea, the land
// warmed by the Sun on its slopes, cooled with height and by night), the hot things (ships, jets) — composited under the page's symbology
// in the PCD. Off Toulon, from the cockpit, the EOTS page full on the left: by day white-hot and black-hot; the two frigates locked by the
// radar, the EOTS slaved to them; by night. Its cost read: the frame's GPU time with the page and without (a first look — the A/B proper is
// for the measuring lot).
//
// Done when: the thermal view runs (drawn, composited), its picture not the page's old synthetic one (the composite's pixels read back),
// the frigates hot in it. Duration: about 2 min (kerr-mini).

describe.skipIf(!E2E)("the EOTS in thermal: the reduced pipeline in the PCD", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-eots";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** the frames' intervals [ms] — everything drawn, the thermal view's own submit too (the GPU's timer sees the main frame alone) —:
   *  their median and 95th percentile over `n` frames */
  const frames = async (n = 150) => {
    await app.js(
      `(() => { window.__fi = []; let t0 = performance.now(); const f = (t) => { window.__fi.push(t - t0); t0 = t; if (window.__fi.length < ${n}) requestAnimationFrame(f); }; requestAnimationFrame(f); return 1; })()`,
    );
    await app.waitFor(`window.__fi.length >= ${n}`, 30_000);
    return app.js<{ p50: number; p95: number }>(
      `(() => { const a = window.__fi.slice(5).sort((x, y) => x - y); return { p50: a[a.length >> 1], p95: a[Math.floor(a.length * 0.95)] }; })()`,
    );
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, f35EnemyMissiles: false, f35Invulnerable: true }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("by day, white-hot and black-hot; the frigates locked; by night; its cost", async () => {
    await app.scenario("EOTS thermique · cockpit F-35 au large de Toulon · frégates verrouillées · jour, nuit");
    app.steps(["la page EOTS, la vue thermique", "blanc-chaud, noir-chaud", "les frégates verrouillées", "de nuit", "le coût"]);

    await app.step("la page EOTS, la vue thermique");
    // (the frigates' fight: two ships off Toulon — W7b)
    await app.js(`(() => { __bh.game.setDate("2026-07-10T09:30:00Z"); __bh.game.fight("fregates"); return 1; })()`);
    await app.waitFor(`__bh.camera.combat?.status === "run" && __bh.camera.combat.world.targets.some((q) => q.kind === "ship")`, 30_000);
    await app.js(`(() => { for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera, g = c.geoNow(); c.apSet({ ap: true, athr: true, alt: Math.round(g.alt), hdg: g.track, spd: 230 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: -14, shipLookPitch: -30, fov: 42 });
      const p = __bh.pcd.pcd; p.pages = ["EOTS", "EOTS", "TSD", "FCR"]; p.halves = ["full", "split"]; p.eots.fov = "W"; p.eots.whot = true;
      return 1; })()`);
    // (what the thermal view waits on, said once — the page's ask, the cockpit, the ground's frame)
    await Bun.sleep(3000);
    const why = await app.js<Record<string, unknown>>(`(() => { const R = __bh.renderer, p = __bh.pcd.pcd;
      return { ask: !!R.eots, view: p.eotsView ? Math.round(performance.now() - p.eotsView.at) : null, cabin: R.ship.cabinShown, mount: __bh.settings.shipMount,
        near: !!R.lastNear, main: !!R.eotsMain, pose: !!R.shipPose, terrain: !!R.terrainRaster, live: R.eotsLive, stats: R.thermal?.stats ?? null,
        pages: p.pages, halves: p.halves }; })()`);
    console.log(`  the thermal view's state: ${JSON.stringify(why)}`);
    await app.waitFor(`__bh.renderer.eotsLive === true && (__bh.renderer.thermal?.stats.drawn ?? 0) > 20`, 40_000);
    await app.settled(60_000);
    const st = await app.js<{ drawn: number; comp: number; w: number; h: number; spots: number; ms: number }>(
      `(() => { const s = __bh.renderer.thermal.stats; return { drawn: s.drawn, comp: s.composited, w: s.w, h: s.h, spots: s.spots, ms: s.encodeMs }; })()`,
    );
    console.log(`  the thermal view: ${JSON.stringify(st)}`);
    expect(st.drawn).toBeGreaterThan(20);
    expect(st.comp).toBeGreaterThanOrEqual(st.drawn);
    await shot("e1-jour-blanc-chaud");
    // (the temperature picture itself, read back from the GPU: kept as a PNG, its rows' means — the sky cold above, the sea below)
    const pic = await app.js<{ w: number; h: number; png: string; top: number; mid: number; bot: number }>(`(async () => {
      const r = await __bh.renderer.thermal.read(); const cv = new OffscreenCanvas(r.w, r.h), g = cv.getContext("2d"), im = g.createImageData(r.w, r.h);
      for (let i = 0; i < r.t.length; i++) { im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = r.t[i]; im.data[4 * i + 3] = 255; }
      g.putImageData(im, 0, 0); const b = await cv.convertToBlob({ type: "image/png" });
      const png = btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer())));
      const band = (y0, y1) => { let s = 0, n = 0; for (let y = Math.floor(y0 * r.h); y < Math.floor(y1 * r.h); y++) for (let x = 0; x < r.w; x++) { s += r.t[y * r.w + x]; n++; } return s / n; };
      return { w: r.w, h: r.h, png, top: band(0, 0.2), mid: band(0.4, 0.6), bot: band(0.8, 1) }; })()`);
    await Bun.write(`${shots}/e1-thermique-brut.png`, Buffer.from(pic.png, "base64"));
    console.log(
      `  the raw temperature: ${pic.w}×${pic.h}; rows' means top ${pic.top.toFixed(0)}, middle ${pic.mid.toFixed(0)}, bottom ${pic.bot.toFixed(0)} (0…255)`,
    );
    await app.stepDone(`vue ${st.w}×${st.h}, ${st.drawn} images, ${st.spots} point(s) chaud(s)`);

    await app.step("blanc-chaud, noir-chaud");
    await app.js(`(() => { __bh.pcd.pcd.eots.whot = false; return 1; })()`);
    await Bun.sleep(1200);
    await shot("e2-jour-noir-chaud");
    await app.js(`(() => { __bh.pcd.pcd.eots.whot = true; return 1; })()`);
    await app.stepDone("les deux palettes");

    await app.step("les frégates verrouillées");
    // (as a pilot locks it: the nose towards it, the radar swept, Tab until its track is the lock)
    // (12 km from it on the line from where we are — E2E-VOLS rule 13: placed, ten steps, then the holds)
    await app.js(`(() => { const c = __bh.camera, W = c.combat.world, P = c.combat.last, A = c.combat.def.anchor, q = W.targets.find((x) => x.kind === "ship" && x.alive);
      const dx = q.p[0] - P.p[0], dy = q.p[1] - P.p[1], d = Math.hypot(dx, dy), k = (d - 12000) / d, e = P.p[0] + dx * k, n = P.p[1] + dy * k;
      const D = Math.PI / 180, R = 6371008.8, h = (Math.atan2(dx, dy) / D + 360) % 360;
      __bh.game.flyAt(A.lat + n / (D * R), A.lon + e / (D * R * Math.cos(A.lat * D)), 800, h, 230);
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: h * D, spd: 230 }); c.radarSweep = true;
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: -14, shipLookPitch: -30, fov: 42 }); return 1; })()`);
    await app.waitFor(
      `(() => { const c = __bh.camera, W = c.combat.world; for (let i = 0; i < 8 && W.target(W.lock)?.kind !== "ship"; i++) c.combatTrigger("lock"); return W.target(W.lock)?.kind === "ship"; })()`,
      40_000,
    );
    const lock = await app.js<string>(`__bh.camera.combat.world.target(__bh.camera.combat.world.lock).name`);
    // (the narrow field as its button sets it — the zoom with it: `fov` alone left the picture at 30°, 3 Dec 2026)
    await app.js(`(() => { __bh.pcd.pcd.eots.fov = "N"; __bh.pcd.pcd.eots.zoom = 6; __bh.pcd.pcd.eots.slave = true; return 1; })()`);
    await Bun.sleep(2500);
    await shot("e3-fregate-verrouillee");
    // (the frigate in the narrow field: hot in the raw picture — its brightest pixels well over the sea's)
    const lk = await app.js<{ max: number; mean: number; los: unknown; locked: boolean; dist: number }>(`(async () => {
      const r = await __bh.renderer.thermal.read(); let max = 0, s = 0; for (const v of r.t) { max = Math.max(max, v); s += v; }
      const p = __bh.pcd.pcd, W = __bh.camera.combat.world, P = __bh.camera.combat.last, q = W.targets.find((x) => x.kind === "ship" && x.alive);
      return { max, mean: s / r.t.length, los: p.eotsView && { hdg: +(p.eotsView.hdg * 57.3).toFixed(1), el: +(p.eotsView.el * 57.3).toFixed(2), fov: p.eotsView.fov },
        locked: W.lock !== null && __bh.camera.radar.lock === "cmb:" + W.lock, dist: Math.round(Math.hypot(q.p[0] - P.p[0], q.p[1] - P.p[1], q.p[2] - P.p[2])) }; })()`);
    console.log(`  the frigate in the narrow field: ${JSON.stringify(lk)}`);
    // (its own mesh drawn in temperature — Sam: « montre aussi l'objet 3D ciblé » —, not a spot)
    expect(await app.js<boolean>(`__bh.renderer.thermal.stats.target`)).toBeTrue();
    expect(lk.max).toBeGreaterThan(lk.mean + 30);

    // (it blows up — Sam: « quand une cible explose, on doit le voir » —: the fireball white hot in the picture)
    await app.js(`(() => { const W = __bh.camera.combat.world, q = W.target(W.lock); const C = __bh.camera.combat;
      // (its events as the fight's step takes them — a weapon's hit goes through the controller: its burst among the explosions)
      for (const e of W.hitTarget(q.id, 99999, "jsm")) if (e.kind === "explode") C.booms.push({ p: e.p, t: C.t, size: e.size }); return 1; })()`);
    await Bun.sleep(600);
    await shot("e3b-explosion");
    const boom = await app.js<number>(
      `(async () => { const r = await __bh.renderer.thermal.read(); let n = 0; for (const v of r.t) if (v >= 250) n++; return n; })()`,
    );
    console.log(`  the explosion: ${boom} pixels at white heat`);
    expect(boom).toBeGreaterThan(50);
    await app.stepDone(`verrouillée : ${lock}, son maillage en température ; son explosion vue`);

    await app.step("de nuit");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T23:30:00Z"); __bh.pcd.pcd.eots.fov = "W"; return 1; })()`);
    await Bun.sleep(2500);
    await shot("e4-nuit");
    // (the control: the same night, the EOTS page closed — what the cockpit looks like without the thermal view)
    await app.js(`(() => { __bh.pcd.pcd.pages = ["TSD", "TSD", "TSD", "FCR"]; return 1; })()`);
    await app.waitFor(`__bh.renderer.eotsLive === false`, 5000);
    await Bun.sleep(2000);
    await shot("e4b-nuit-sans-eots");
    await app.js(`(() => { __bh.pcd.pcd.pages = ["EOTS", "EOTS", "TSD", "FCR"]; return 1; })()`);
    await app.stepDone("de nuit");

    await app.step("le coût");
    const on = await frames();
    // (its own GPU time — its two passes' timestamps, the thermal view at 20 Hz and the composite each frame)
    const g = await app.js<{ thermal: number; composite: number; n: number }>(
      `(() => { const s = __bh.renderer.thermal.stats; return { thermal: s.gpuThermalMs, composite: s.gpuCompositeMs, n: s.gpuSamples }; })()`,
    );
    console.log(
      `  its GPU time: the thermal view ${g.thermal.toFixed(3)} ms (20 Hz), the composite ${g.composite.toFixed(3)} ms (each composite: a new picture or the canvas uploaded) — ${g.n} samples`,
    );
    await app.js(`(() => { const p = __bh.pcd.pcd; p.pages = ["TSD", "FCR", "TSD", "FCR"]; return 1; })()`);
    await app.waitFor(`__bh.renderer.eotsLive === false`, 5000);
    const off = await frames();
    console.log(
      `  the frames: EOTS page p50 ${on.p50.toFixed(1)} / p95 ${on.p95.toFixed(1)} ms, without p50 ${off.p50.toFixed(1)} / p95 ${off.p95.toFixed(1)} ms — a first look, not the A/B`,
    );
    await app.stepDone(
      `GPU : vue ${g.thermal.toFixed(2)} ms à 20 Hz, composition ${g.composite.toFixed(2)} ms ; images p50 ${on.p50.toFixed(1)} / ${off.p50.toFixed(1)} ms`,
    );
  }, 300_000);
});
