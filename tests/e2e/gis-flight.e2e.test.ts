import { afterAll, expect, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// V1 of docs/PLAN-GIS-VIEWER-AAA.md §10 — the GIS in flight: a GIS layer (a magenta area of 70 × 66 km over the Mont-Blanc
// massif, pasted as GeoJSON) not drawn with a craft while « GIS data » is off; the top bar's button pressed by the real mouse:
// drawn under an F-35 flying on its autopilot (cockpit view), then under a Ranger hovering over the same ground; the layer's ✈
// off in the explorer: not drawn in flight; the button off: nothing. Each state judged on the screenshot's magenta pixels and
// the drape's state; the drape pass's time (profiler) and the GPU frame time (p50) read with the layers drawn and not.
// Steps: 1 boot · 2 F-35, GIS data off · 3 GIS data on · 4 cost · 5 the layer's ✈ · 6 Ranger · 7 kept.
// Shots in remote-results/gis-flight/; results.json. Duration: about 2 min (estimate, first run).
// Done when: the area seen in flight with the button on (aircraft and spacecraft), nothing with it off or the layer's ✈ off.
afterAll(stopServer);

const OUT = "remote-results/gis-flight";
const HASH = "scene=game:artemis";
const AREA = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "Zone V1" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [6.4, 45.6],
            [7.3, 45.6],
            [7.3, 46.2],
            [6.4, 46.2],
            [6.4, 45.6],
          ],
        ],
      },
    },
  ],
};
/** the share of a PNG's pixels in the area's magenta (tone-mapped, hazed: red and blue high, green low) */
const magenta = (file: string, box = [0, 0, 1, 1]) => {
  const { width, height, channels, data } = readPng(readFileSync(file));
  let n = 0,
    all = 0;
  for (let y = Math.floor(height * box[1]!); y < height * box[3]!; y++)
    for (let x = Math.floor(width * box[0]!); x < width * box[2]!; x++) {
      const i = (y * width + x) * channels;
      const r = data[i]!,
        g = data[i + 1]!,
        b = data[i + 2]!;
      all++;
      if (r > 130 && b > 120 && g < 110 && r - g > 70 && b - g > 60) n++;
    }
  return n / Math.max(all, 1);
};
/** the chase view's craft: a patch on its fuselage and nozzle (the F-35 seen from behind, the view reset) */
const CRAFT = [0.46, 0.5, 0.54, 0.58];
/** the Ranger's cabin from its seat: its lower panels, left of the centre (the window above them) */
const CABIN = [0.05, 0.8, 0.4, 0.97];

test.skipIf(!E2E)(
  "GIS in flight (V1): the layers drawn with a craft only with « GIS data » on (aircraft, spacecraft), each layer's ✈; the cost",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · F-35, données SIG éteintes",
      "3 · données SIG allumées",
      "4 · coût",
      "5 · ✈ de la couche",
      "6 · Ranger",
      "7 · gardé",
    ]);
    const results: Record<string, unknown> = {};
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
    return r.earthTiles.pending === 0 && !r.earthSurface.pending && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    const ground = (what: string) => app.waitProgress(ready, what, { stallMs: 15_000, maxMs: 45_000 }).catch(() => null);
    let shots = 0;
    /** a shot after a few frames; its magenta share and the drape's state */
    const look = async (name: string) => {
      await app.js(
        `(async () => { for (let k = 0; k < 20; k++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
      );
      const file = `${OUT}/${String(++shots).padStart(2, "0")}-${name}.png`;
      await app.shot(file);
      const m = magenta(file);
      const st = await app.js<{ shown: boolean; on: boolean; flying: boolean; marks: number }>(
        `(() => { const s = __bh.gis.state(), f = __bh.gis.flight(); return { shown: !!s.drape?.shown, on: f.on, flying: f.flying, marks: s.marks ?? 0 }; })()`,
      );
      console.log(`  ${name}: magenta ${(m * 100).toFixed(2)} %, drape ${st.shown}, GIS data ${st.on}, flying ${st.flying}`);
      return { file, m, ...st };
    };
    const mount = (m: string) => `(() => { __bh.settings.shipMount = "${m}"; __bh.refresh(); __bh.camera.viewReset();
      __bh.settings.shipMount = "${m}"; for (let i = 0; i < 5; i++) __bh.step(1 / 30); return __bh.settings.shipMount; })()`;
    const cockpit = mount("cockpit");

    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.waitFor("__bh.camera.piloting", 30_000);
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, weather: "fair",
        earthClouds: 0, wind: 0, gisFlight: false }); __bh.game.setDate("2026-07-10T10:00:00Z"); return 1; })()`);
      await app.js(`(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); return 1; })()`);
      const src = await app.js<{ id: string }>(
        `__bh.gis.addText(${JSON.stringify(JSON.stringify(AREA))}, { kind: "geojson", title: "Zone V1" })`,
      );
      const layer = await app.js<string>(`__bh.gis.flight().layers[0]?.id ?? ""`);
      await app.js(
        `(__bh.gis.style(${JSON.stringify(layer)}, { fill: "#ff00ff", fillOpacity: 1, filled: true, line: "#ff00ff", lineWidth: 4 }), 1)`,
      );
      console.log(`  source ${src.id}, layer ${layer}`);
      check(!!layer, "the area pasted as a GIS layer");
      await app.stepDone(`couche ${layer}`, !!layer);

      // ---------------------------------------------------------------- 2
      await app.step("2 · F-35, données SIG éteintes");
      await app.js(`(() => { __bh.freeze(true); __bh.settings.vessel = "f35"; __bh.settings.flightMode = "plane";
        for (let i = 0; i < 5; i++) __bh.step(1 / 30); return 1; })()`);
      await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
      const place = `(() => { __bh.game.flyAt(45.72, 6.5, 4800, 55, 180); for (let i = 0; i < 10; i++) __bh.step(1 / 30); return 1; })()`;
      await app.js(place);
      await ground("relief sous le F-35");
      await app.js(place);
      const fl = await app.js<{
        alt: number | null;
        spd: number | null;
        engine: number;
        gearDown: boolean;
        v: number;
        vs: number;
      }>(`(() => {
        const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), spd: 180 });
        for (let i = 0; i < 30; i++) __bh.step(1 / 30);
        const g = c.geoNow();
        return { alt: c.jetModes.alt, spd: c.jetModes.spd, engine: c.pilot.engineNow, gearDown: !!c.gearDown, v: g.gs, vs: g.vs }; })()`);
      console.log(`  F-35: ${JSON.stringify(fl)}`);
      check(fl.alt !== null && fl.spd !== null, "the F-35 on its autopilot and autothrottle");
      check(fl.engine > 0, `its engine pushing (${fl.engine.toFixed(2)})`);
      check(!fl.gearDown, "its gear up in cruise");
      check(fl.v > 120 && Math.abs(fl.vs) < 15, `level, well above the stall (${fl.v.toFixed(0)} m/s, vs ${fl.vs.toFixed(1)} m/s)`);
      await app.js(cockpit);
      await ground("relief vu du cockpit");
      const off = await look("f35-donnees-sig-eteintes");
      check(off.flying, "the GIS knows a craft flies");
      check(!off.shown && off.m < 0.002, `GIS data off: the area not drawn (${(off.m * 100).toFixed(2)} %)`);
      await app.stepDone(`magenta ${(off.m * 100).toFixed(2)} %, drape ${off.shown}`, !off.shown);

      // ---------------------------------------------------------------- 3
      await app.step("3 · données SIG allumées");
      await app.click("[data-testid=topbar-gis-flight]");
      const lit = await app.js<boolean>(`!!document.getElementById("btn-gis-flight")?.classList.contains("active")`);
      await ground("couche SIG drapée");
      const on = await look("f35-donnees-sig-allumees");
      check(on.on && lit, "the button pressed: « GIS data » on, the button lit");
      check(on.shown && on.m > 0.05, `the area drawn under the F-35 (${(on.m * 100).toFixed(1)} % of the image)`);
      // (the craft over the drape: seen from outside, composed into the scene — its depth — and after the history — its image's
      // alpha, the path taken while its composition compiles —; the patch on its hull not painted)
      check((await app.js<string>(mount("chase"))) === "chase", "the chase view");
      const chase: number[] = [];
      for (const inScene of [true, false]) {
        // (the view frozen and converged: drawn again)
        await app.js(`(__bh.renderer.shipInScene = ${inScene}, __bh.refresh(), 1)`);
        const v = await look(`f35-exterieur-${inScene ? "dans-la-scene" : "apres-historique"}`);
        const composed = await app.js<boolean>("__bh.renderer.ship.composed");
        check(
          composed === inScene,
          `the craft ${inScene ? "composed into the scene" : "composited after the history"} (composed ${composed})`,
        );
        const hull = magenta(v.file, CRAFT);
        chase.push(hull);
        check(
          v.m > 0.05 && hull < 0.1,
          `the F-35 over the drape (${inScene ? "in the scene" : "after the history"}): its hull ${(hull * 100).toFixed(1)} % magenta, the image ${(v.m * 100).toFixed(1)} %`,
        );
      }
      await app.js("(__bh.renderer.shipInScene = true, 1)");
      check((await app.js<string>(cockpit)) === "cockpit", "back in the cockpit");
      results.f35 = { off: off.m, on: on.m, chaseHull: chase };
      await app.stepDone(
        `magenta ${(on.m * 100).toFixed(1)} % ; coque ${chase.map((x) => (x * 100).toFixed(1)).join(" / ")} %`,
        on.shown && on.m > 0.05,
      );

      // ---------------------------------------------------------------- 4
      await app.step("4 · coût");
      const measure = () =>
        app.js<{ supported: boolean; pass: number | null; frameMs: number; gpu: number }>(`(async () => {
        const p = __bh.renderer.prof; p.enabled = true; p.reset?.();
        for (let k = 0; k < 90; k++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
        const row = p.table(4).find((r) => r.label === "gis drape"); const frameMs = p.frameMs; p.enabled = false;
        for (let k = 0; k < 60; k++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
        const d = [...(__bh.gpu.frames().durationsMs ?? [])].slice(-50).sort((a, b) => a - b);
        return { supported: p.supported, pass: row ? row.ms : null, frameMs, gpu: d.length ? d[d.length >> 1] : NaN }; })()`);
      // (the pass read once by the profiler — Apple's timestamps overlap: indicative —; then the GPU frame p50 in A B B A, the
      // view frozen, 120 frames a leg: the image is what counts)
      const costOn = await measure();
      await app.js("(__bh.gis.flight(false), 1)");
      const costOff = await measure();
      const leg = (on: boolean) =>
        app.js<number>(`(async () => { __bh.gis.flight(${on});
          for (let k = 0; k < 40; k++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
          const n0 = (__bh.gpu.frames().durationsMs ?? []).length;
          for (let k = 0; k < 120; k++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
          const d = [...(__bh.gpu.frames().durationsMs ?? [])].slice(-100).sort((a, b) => a - b);
          return d.length ? d[d.length >> 1] : NaN; })()`);
      const abba = [await leg(true), await leg(false), await leg(false), await leg(true)];
      await app.js("(__bh.gis.flight(true), 1)");
      const dOn = (abba[0]! + abba[3]!) / 2,
        dOff = (abba[1]! + abba[2]!) / 2;
      console.log(
        `  cost: profiler drawn ${JSON.stringify(costOn)}; not drawn ${JSON.stringify(costOff)}; GPU p50 A B B A ${abba.map((x) => x.toFixed(2)).join(" / ")} ms → +${(dOn - dOff).toFixed(2)} ms`,
      );
      results.cost = { profilerOn: costOn, profilerOff: costOff, abba, deltaMs: dOn - dOff };
      check(costOff.pass === null, "GIS data off: the drape pass not encoded");
      await app.stepDone(`image GPU ${dOn.toFixed(1)} / ${dOff.toFixed(1)} ms (A B B A) → ${(dOn - dOff).toFixed(2)} ms`, true);

      // ---------------------------------------------------------------- 5
      await app.step("5 · ✈ de la couche");
      check((await app.js<string | null>("__bh.gis.open()")) === null, "the explorer opens in flight with « GIS data » on");
      // (its layers' tab, the source unfolded: the layer's row and its ✈)
      await app.click("[data-testid=gis-tab-layers]");
      const SRC = `[data-testid="gis-source-${src.id}"]`;
      if (!(await app.js<boolean>(`!!document.querySelector('${SRC} [data-testid=gis-flight-btn]')`)))
        await app.click(`${SRC} .gis-src-head .gis-fold`);
      const FLT = `${SRC} [data-testid=gis-flight-btn]`;
      await app.click(FLT);
      const plane = await look("f35-couche-sans-avion");
      const row = await app.js<{ flight: boolean; shown: boolean }>(`__bh.gis.flight().layers[0]`);
      check(!row.flight && !row.shown, "the layer's ✈ off: not shown in flight");
      check(plane.m < 0.002, `the layer's ✈ off: the area not drawn (${(plane.m * 100).toFixed(2)} %)`);
      await app.snap(`${OUT}/${String(++shots).padStart(2, "0")}-explorateur-avion-coupe.png`);
      await app.click(FLT);
      await app.js("__bh.gis.open(false)");
      const back = await look("f35-couche-avec-avion");
      check(back.m > 0.05, `the ✈ on again: the area drawn (${(back.m * 100).toFixed(1)} %)`);
      await app.stepDone(
        `✈ coupé ${(plane.m * 100).toFixed(2)} %, rallumé ${(back.m * 100).toFixed(1)} %`,
        plane.m < 0.002 && back.m > 0.05,
      );

      // ---------------------------------------------------------------- 6
      await app.step("6 · Ranger");
      await app.js(`(() => { __bh.settings.vessel = "ranger"; for (let i = 0; i < 5; i++) __bh.step(1 / 30); return 1; })()`);
      await app.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
      const hover = `(() => { __bh.game.hoverOver("earth", 45.75, 6.55, 3); for (let i = 0; i < 10; i++) __bh.step(1 / 30); return 1; })()`;
      await app.js(hover);
      await ground("relief sous le Ranger");
      await app.js(hover);
      const rs = await app.js<{ auto: string; status: string }>(
        `(() => ({ auto: String(__bh.camera.pilot.auto), status: __bh.game.status().status }))()`,
      );
      console.log(`  Ranger: ${JSON.stringify(rs)}`);
      await app.js(cockpit);
      await ground("relief vu du Ranger");
      // (from its seat the window shows the sky: its cabin — composed into the scene with no depth — not painted; a 99.8 % magenta
      // patch there before the fix, run 20261206-040300)
      const seat = await look("ranger-cabine-donnees-sig-allumees");
      const cabin = magenta(seat.file, CABIN);
      check(seat.shown && cabin < 0.03, `the Ranger's cabin over the drape: its lower panels ${(cabin * 100).toFixed(1)} % magenta`);
      // (seen from outside: the area under it)
      check((await app.js<string>(mount("chase"))) === "chase", "the Ranger seen from outside");
      await ground("relief autour du Ranger");
      const rOn = await look("ranger-donnees-sig-allumees");
      check(rOn.shown && rOn.m > 0.05, `the area drawn under the Ranger (${(rOn.m * 100).toFixed(1)} %)`);
      await app.click("[data-testid=topbar-gis-flight]");
      const rOff = await look("ranger-donnees-sig-eteintes");
      check(!rOff.on && !rOff.shown && rOff.m < 0.002, `the button off: nothing under the Ranger (${(rOff.m * 100).toFixed(2)} %)`);
      results.ranger = { cabin, on: rOn.m, off: rOff.m, ...rs };
      await app.stepDone(
        `cabine ${(cabin * 100).toFixed(1)} %, allumé ${(rOn.m * 100).toFixed(1)} %, éteint ${(rOff.m * 100).toFixed(2)} %`,
        cabin < 0.03 && rOn.m > 0.05 && rOff.m < 0.002,
      );

      // ---------------------------------------------------------------- 7
      await app.step("7 · gardé");
      await app.click("[data-testid=topbar-gis-flight]");
      await app.js("__bh.gis.flush()");
      await app
        .waitFor(`(() => { try { return /"gisFlight":true/.test(JSON.stringify(localStorage)); } catch { return false; } })()`, 10_000)
        .catch(() => null);
      await app.load(HASH);
      await app.waitFor("__bh.camera.piloting", 30_000);
      const kept = await app.js<{ on: boolean; layer: boolean | undefined }>(
        `(async () => { for (let k = 0; k < 50 && !__bh.gis.flight().layers.length; k++) await new Promise((r) => setTimeout(r, 200));
          return { on: __bh.settings.gisFlight, layer: __bh.gis.flight().layers[0]?.flight }; })()`,
      );
      console.log(`  after the reload: ${JSON.stringify(kept)}`);
      check(kept.on === true, "« GIS data » kept with the player's settings");
      await app.stepDone(`gisFlight ${kept.on}`, kept.on === true);

      results.problems = problems;
      results.seconds = Math.round((Date.now() - t0) / 1000);
      await Bun.write(`${OUT}/results.json`, JSON.stringify(results, null, 2));
      expect(problems).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
    } finally {
      await app.close();
    }
  },
  420_000,
);
