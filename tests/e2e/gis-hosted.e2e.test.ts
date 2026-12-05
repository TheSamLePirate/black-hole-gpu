import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// The GIS viewer's KML and 3D models read from the web, as they are hosted (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, Sam's ask of
// 6 Dec: « try the kml fonctionality from a hosted kml; cherche des modèles sur internet »): Google's own KMZ sample (MackyBldg.kmz,
// a SketchUp COLLADA of Macky Auditorium in Boulder with its pictures, served without CORS: through the GIS proxy) seen from its
// LookAt; Google's KML_Samples.kml read; a KML of this repository served by raw.githubusercontent.com whose models are Khronos's
// glTF sample assets on their own server — CesiumMilkTruck (wheels turned by node rotations), BoxAnimated (played once within 60 m,
// by its ExtendedData), AnimatedCube (a .gltf with its .bin and picture beside it), Fox (skinned: noted, not played) — on the
// Plan de l'Aiguille; and a GLB added by its URL alone (put where the view looks), read again after a reload.
// Steps: 1 boot · 2 Google's KMZ · 3 Google's samples · 4 the hosted KML · 5 its animations · 6 a model by URL · 7 notes.
// Witness (rule 3): the truck's wheels moved between two times (pixels changed) against the same two times drawn at rest
// (ship debugSkip "gis-anim": nothing changed). Shots in remote-results/gis-hosted/. Each failed check is collected and said at the
// end. Duration: about 3 min (the network: Google, GitHub).
afterAll(stopServer);

const OUT = "remote-results/gis-hosted";
const HASH = "scene=game:artemis";
const MACKY = "https://developers.google.com/static/kml/documentation/MackyBldg.kmz";
const SAMPLES = "https://developers.google.com/static/kml/documentation/KML_Samples.kml";
const HOSTED =
  process.env.HOSTED_KML ??
  "https://raw.githubusercontent.com/TheSamLePirate/black-hole-gpu/main/tests/fixtures/gis-hosted/khronos-animated.kml";
const TRUCK_URL =
  "https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CesiumMilkTruck/glTF-Binary/CesiumMilkTruck.glb";
const D = Math.PI / 180;
const AT = { lat: 45.905, lon: 6.89 };
const KM = 1 / 111_320;
const lonOf = (east: number, lat = AT.lat) => AT.lon + (east * KM) / Math.cos(lat * D);

test.skipIf(!E2E)(
  "the GIS viewer's KML and 3D models from the web: Google's KMZ through the proxy, a hosted KML of animated Khronos models, a GLB by URL",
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
      "2 · le KMZ de Google",
      "3 · les exemples de Google",
      "4 · le KML hébergé",
      "5 · ses animations",
      "6 · un modèle par URL",
      "7 · notes",
    ]);
    const SETUP = `(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
      __bh.game.setDate("2026-07-10T16:00:00Z"); __bh.touch(); return 1; })()`;
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
      return r.earthTiles.pending === 0 && !r.earthSurface.pending && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    type Src = { id: string; kind: string; title: string; state: string; error: string | null; access: string; notes: string[] };
    type Models = { made: number; failed: number; drawn: number; placed: { id: string; lat: number; lon: number; h: number }[] };
    const models = () => app.js<Models>("(__bh.touch(), __bh.gis.state().models)");
    const source = async (id: string) => (await app.js<{ sources: Src[] }>("__bh.gis.state()")).sources.find((s) => s.id === id) ?? null;
    /** the camera `dist` m away on `bearing` (from the target), `up` m over the target's ground, aimed `aim` m over it */
    const look = (at: { lat: number; lon: number }, dist: number, bearing: number, up: number, aim: number) => {
      const from = {
        lat: at.lat + (dist * Math.cos(bearing * D)) / 111_132,
        lon: at.lon + (dist * Math.sin(bearing * D) * KM) / Math.cos(at.lat * D),
      };
      return app.js<string | null>(
        `(async () => { const g0 = __bh.relief("earth", ${at.lat}, ${at.lon}), gf = __bh.relief("earth", ${from.lat}, ${from.lon});
          return __bh.gis.look({ lat: ${from.lat}, lon: ${from.lon}, agl: Math.max(5, g0 + ${up} - gf) }, { lat: ${at.lat}, lon: ${at.lon}, agl: ${aim} }); })()`,
      );
    };
    const settle = async (what: string) => {
      const ok = await app.waitProgress(ready, what, { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 240)})`), false),
      );
      await app.settled(60_000);
      return ok;
    };
    /** waits until `n` models are drawn near a place (within 300 m) — the files read from the web, the meshes made */
    const drawnNear = async (at: { lat: number; lon: number }, n: number, maxS = 40) => {
      let m: Models | null = null;
      for (let k = 0; k < maxS * 2; k++) {
        m = await models();
        const near = m.placed.filter(
          (p) => Math.hypot((p.lat - at.lat) * 111_132, (p.lon - at.lon) * 111_320 * Math.cos(at.lat * D)) < 300,
        );
        if (near.length >= n) return { m, near: near.length };
        if (k % 6 === 5) await app.progress(`objets ${near.length}/${n}`, `${(k + 1) / 2} s, faits ${m.made}, ratés ${m.failed}`);
        await Bun.sleep(500);
      }
      return { m, near: 0 };
    };
    const still = async (file: string) => {
      await app.js("(__bh.freeze(true), __bh.touch(), true)");
      await Bun.sleep(1400);
      await app.shot(file);
    };
    /** the pixels changed between two shots (any channel by more than 24) */
    const changed = async (a: string, b: string) => {
      const A = readPng(new Uint8Array(await Bun.file(a).arrayBuffer())),
        B = readPng(new Uint8Array(await Bun.file(b).arrayBuffer()));
      let n = 0;
      for (let i = 0; i < A.data.length; i += A.channels)
        if (
          Math.abs(A.data[i]! - B.data[i]!) > 24 ||
          Math.abs(A.data[i + 1]! - B.data[i + 1]!) > 24 ||
          Math.abs(A.data[i + 2]! - B.data[i + 2]!) > 24
        )
          n++;
      return n;
    };
    let hostedId = "";
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(SETUP);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      await app.stepDone("prêt", true);

      // ---------------------------------------------------------------- 2
      await app.step("2 · le KMZ de Google");
      const mk = await app.js<Src & { kind: string }>(`__bh.gis.add(${JSON.stringify(MACKY)})`);
      console.log(`  MackyBldg.kmz: ${JSON.stringify(mk)}`);
      check(mk.state === "ready", `Google's MackyBldg.kmz read from its URL (${mk.state}${mk.error ? `: ${mk.error}` : ""})`);
      check(mk.access === "proxy", `served without CORS: through the GIS proxy (${mk.access})`);
      // (its LookAt: range 127 m, tilt 65.7°, heading −27.7° — the camera on the other side of the heading)
      const macky = { lat: 40.009993372683, lon: -105.272774533734 };
      check((await look(macky, 116, 180 - 27.7, 52, 12)) === null, "look() at Macky Auditorium from its KML's LookAt");
      await settle("Boulder's ground");
      check((await look(macky, 116, 180 - 27.7, 52, 12)) === null, "look() again on the ground loaded");
      const dm = await drawnNear(macky, 1);
      console.log(`  models: ${JSON.stringify({ ...dm.m, placed: dm.m?.placed.length })}`);
      check(dm.near >= 1, "Macky Auditorium made and drawn (its COLLADA and pictures from the KMZ)");
      const mkSrc = await source(mk.id);
      console.log(`  its notes: ${JSON.stringify(mkSrc?.notes)}`);
      await app.js("(__bh.gis.open(false), true)");
      await still(`${OUT}/02-macky.png`);
      await app.js("(__bh.freeze(false), __bh.gis.open(), true)");
      await app.stepDone(`KMZ ${mk.state} (${mk.access}), ${dm.near} objet`, mk.state === "ready" && dm.near >= 1);

      // ---------------------------------------------------------------- 3
      await app.step("3 · les exemples de Google");
      const sm = await app.js<Src>(`__bh.gis.add(${JSON.stringify(SAMPLES)})`);
      const smState = await app.js<{ visible: { id: string; title: string; features?: number }[] }>("__bh.gis.state()");
      const smFeatures = smState.visible.filter((v) => v.id.startsWith(`${sm.id}/`)).reduce((a, v) => a + (v.features ?? 0), 0);
      console.log(`  KML_Samples.kml: ${sm.state} ${sm.access}, ${smFeatures} features, notes ${JSON.stringify(sm.notes)}`);
      check(sm.state === "ready" && smFeatures > 10, `Google's KML_Samples.kml read (${sm.state}, ${smFeatures} features)`);
      await app.stepDone(`${smFeatures} objets, ${sm.notes.length} notes`, sm.state === "ready");

      // ---------------------------------------------------------------- 4
      await app.step("4 · le KML hébergé");
      const hk = await app.js<Src>(`__bh.gis.add(${JSON.stringify(HOSTED)})`);
      hostedId = hk.id;
      console.log(`  hosted KML: ${JSON.stringify(hk)}`);
      check(hk.state === "ready", `the hosted KML read (${hk.state}${hk.error ? `: ${hk.error}` : ""})`);
      check(hk.access === "direct", `raw.githubusercontent.com read straight (CORS) (${hk.access})`);
      const mid = { lat: AT.lat, lon: lonOf(30) };
      check((await look(mid, 70, 200, 25, 2)) === null, "look() at the four models from the south-south-west");
      await settle("the Plan de l'Aiguille's ground");
      check((await look(mid, 70, 200, 25, 2)) === null, "look() again on the ground loaded");
      const dh = await drawnNear(mid, 4, 60);
      console.log(`  models: ${JSON.stringify({ ...dh.m, placed: dh.m?.placed.length })}`);
      check(dh.near >= 4, `the four Khronos models read from GitHub and drawn (${dh.near})`);
      const hkSrc = await source(hk.id);
      console.log(`  its notes: ${JSON.stringify(hkSrc?.notes)}`);
      check(!!hkSrc?.notes.some((n) => /skin/i.test(n)), "the fox's skin noted as not played");
      check(!hkSrc?.notes.some((n) => /buffer/i.test(n)), "AnimatedCube's .bin found beside its .gltf (no buffer noted missing)");
      await app.js("(__bh.gis.open(false), true)");
      await still(`${OUT}/04-khronos.png`);
      await app.stepDone(`${dh.near} objets dessinés`, dh.near >= 4);

      // ---------------------------------------------------------------- 5
      await app.step("5 · ses animations");
      type Row = {
        id: string;
        name: string;
        clips: { name: string; duration: number }[];
        groups: number;
        settings: { t: number; playing: boolean; mode: string; trigger: string; near: number };
        from: string;
        running: boolean;
        drawn: boolean;
      };
      const rows = await app.js<Row[]>("(__bh.touch(), __bh.gis.animations())");
      console.log(
        `  animated: ${JSON.stringify(rows.map((r) => ({ name: r.name, clips: r.clips.map((c) => `${c.name} ${c.duration.toFixed(2)} s`), groups: r.groups, from: r.from, s: r.settings })))}`,
      );
      const byName = (n: string) => rows.find((r) => r.name === n);
      const truck = byName("CesiumMilkTruck"),
        box = byName("BoxAnimated"),
        cube = byName("AnimatedCube");
      check(!!truck && truck.clips.length >= 1 && truck.groups >= 1, "the truck's « Wheels » clip read, its wheels' groups");
      check(!!cube && cube.clips.length >= 1, "AnimatedCube's clip read (its .gltf's buffer from beside it)");
      check(
        !!box && box.from === "attributes" && box.settings.mode === "once" && box.settings.trigger === "near" && box.settings.near === 60,
        `BoxAnimated's settings from its ExtendedData: once, near 60 m (${JSON.stringify(box?.settings)}, ${box?.from})`,
      );
      // the wheels between two times: pixels changed; drawn at rest (the witness): none
      const set = (r: Row | undefined, t: number) =>
        r ? app.js(`__bh.gis.animate(${JSON.stringify(r.id)}, { playing: false, t: ${t} })`) : Promise.resolve();
      for (const r of rows) await set(r, 0);
      await still(`${OUT}/05-t0.png`);
      await set(truck, 0.4);
      await still(`${OUT}/05-roues-t0.4.png`);
      const nMoved = await changed(`${OUT}/05-t0.png`, `${OUT}/05-roues-t0.4.png`);
      await app.js(`(__bh.renderer.ship.debugSkip.add("gis-anim"), true)`);
      await set(truck, 0);
      await still(`${OUT}/05-temoin-t0.png`);
      await set(truck, 0.4);
      await still(`${OUT}/05-temoin-t0.4.png`);
      await app.js(`(__bh.renderer.ship.debugSkip.delete("gis-anim"), true)`);
      const nWitness = await changed(`${OUT}/05-temoin-t0.png`, `${OUT}/05-temoin-t0.4.png`);
      console.log(`  the wheels: ${nMoved} px changed between t 0 and 0.4 s; drawn at rest: ${nWitness}`);
      check(nMoved > 40 && nMoved > 5 * nWitness, `the truck's wheels turned (${nMoved} px changed; at rest ${nWitness})`);
      // BoxAnimated: still from 70 m, played once within 60 m
      if (box) await app.js(`__bh.gis.animate(${JSON.stringify(box.id)}, { playing: true, t: 0 })`);
      await app.js("(__bh.freeze(false), true)");
      await Bun.sleep(1500);
      const b1 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(box?.id ?? "")})`))[0];
      check(!!b1 && b1.settings.t === 0, `BoxAnimated still from 70 m (t ${b1?.settings.t})`);
      await look({ lat: AT.lat, lon: lonOf(20) }, 30, 200, 12, 2);
      await Bun.sleep(2500);
      const b2 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(box?.id ?? "")})`))[0];
      check(!!b2 && b2.settings.t > 0.5, `BoxAnimated played within 60 m (t ${b2?.settings.t.toFixed(2)})`);
      await app.shot(`${OUT}/05-box-de-pres.png`);
      await app.stepDone(`roues ${nMoved} px (témoin ${nWitness}), boîte t ${b2?.settings.t.toFixed(1)}`, nMoved > 40);

      // ---------------------------------------------------------------- 6
      await app.step("6 · un modèle par URL");
      // (the view's middle 60 m east of the four: the truck put there)
      await look({ lat: AT.lat - 0.0005, lon: lonOf(30) }, 60, 180, 20, 0);
      await Bun.sleep(1500);
      const tu = await app.js<Src>(`__bh.gis.add(${JSON.stringify(TRUCK_URL)})`);
      console.log(`  by URL: ${JSON.stringify(tu)}`);
      check(tu.state === "ready" && tu.kind === "model", `a GLB added by its URL alone (${tu.state}${tu.error ? `: ${tu.error}` : ""})`);
      const placeOf = async (id: string) =>
        (await app.js<{ id: string; lat: number; lon: number }[]>("(__bh.touch(), __bh.gis.state().models.placed)")).find((p) =>
          p.id.startsWith(`${id}/`),
        );
      let pu = null as Awaited<ReturnType<typeof placeOf>> | null;
      for (let k = 0; k < 40 && !pu; k++) {
        pu = await placeOf(tu.id);
        if (!pu) await Bun.sleep(500);
      }
      check(!!pu, `put where the view looks and drawn (${JSON.stringify(pu)})`);
      await app.shot(`${OUT}/06-camion-par-url.png`);
      await app.js("__bh.gis.flush()");
      await app.load(HASH);
      await app.js(SETUP);
      await app.js("__bh.gis.open()");
      await look({ lat: AT.lat - 0.0005, lon: lonOf(30) }, 60, 180, 20, 0);
      await settle("the ground after the reload");
      let pr = null as Awaited<ReturnType<typeof placeOf>> | null;
      for (let k = 0; k < 40 && !pr; k++) {
        pr = await placeOf(tu.id);
        if (!pr) await Bun.sleep(500);
      }
      check(
        !!pr && !!pu && Math.abs(pr.lat - pu.lat) < 1e-7 && Math.abs(pr.lon - pu.lon) < 1e-7,
        "after a reload: the model by URL read again, at the same place",
      );
      await app.js("(__bh.gis.open(false), true)");
      await still(`${OUT}/06-apres-rechargement.png`);
      await app.stepDone(pr ? "relu au même endroit" : "absent", !!pr);

      // ---------------------------------------------------------------- 7
      await app.step("7 · notes");
      const all = (await app.js<{ sources: Src[] }>("__bh.gis.state()")).sources;
      for (const s of all) console.log(`  ${s.title}: ${s.state} ${s.access} ${JSON.stringify(s.notes)}`);
      const errs = app.cdp.errors;
      check(errs.length === 0, `no page error (${JSON.stringify(errs).slice(0, 300)})`);
      await app.stepDone(`${all.length} sources`, true);
    } finally {
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s; ${problems.length} problems`);
      // (the project left empty for the next test)
      await app
        .js("(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); __bh.freeze(false); return true; })()")
        .catch(() => {});
      void hostedId;
      app.close();
    }
    expect(problems).toEqual([]);
  },
  600_000,
);
