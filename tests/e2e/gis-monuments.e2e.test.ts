import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { readGltf } from "../../src/gis/gltf";
import { parseKml } from "../../src/gis/kml";
import { unzip } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";

// The GIS example « Monuments of the World » in the game (docs/MONUMENTS.md; Sam, 20 Dec 2026: « lance un e2e qui fais quelques
// vues de chaque batiment »): the example loaded by default, then each of its monuments looked at in the free camera without a
// craft, its ground and buildings in, under a morning sun of its own longitude — three views: three-quarters before its front,
// three-quarters behind it lower, from above. Each view: the monument drawn (the craft's pass's « gis: » draws, triangles > 0),
// its frame frozen and shot. MONUMENTS=<id,id> keeps some.
// Steps: 1 boot (the example ready) · one step a monument (its three views) · last: errors.
// Shots in remote-results/gis-monuments/<id>-<1|2|3>.png, the draws in remote-results/gis-monuments/views.json. Each failed check is
// collected (the test goes on) and said at the end.
// Earth tiles: network (Paris, IGN, among others — one IGN-heavy e2e at a time across the two Macs).
// Duration: ~40 min on kerr-mini (22 monuments × 3 views; a try of 2: 107 s on 20 Dec 2026, run 20261220-021858-gis-monuments-try).
// Done when: the 22 monuments' three views shot, then the errors said.
afterAll(stopServer);

const OUT = "remote-results/gis-monuments";
const HASH = "scene=game:artemis";
const KMZ = new URL("../../assets/gis-samples/world-monuments.kmz", import.meta.url);
const D = Math.PI / 180;

interface Monument {
  id: string;
  name: string;
  lat: number;
  lon: number;
  heading: number;
  /** its top over its anchor, its half-extent on the ground [m] */
  h: number;
  r: number;
}

/** the monuments read from the shipped KMZ, by the game's readers */
async function monuments(): Promise<Monument[]> {
  const entries = await unzip(new Uint8Array(await Bun.file(KMZ).arrayBuffer()));
  const kml = parseKml(new TextDecoder().decode(entries.get("doc.kml")!), "m");
  const out: Monument[] = [];
  for (const f of kml.features) {
    if (!f.model || f.geom?.type !== "Point") continue;
    const mesh = await readGltf(entries.get(f.model.href)!);
    out.push({
      id: f.model.href.replace(/^models\/|\.glb$/g, ""),
      name: f.name ?? "",
      lon: f.geom.c[0]!,
      lat: f.geom.c[1]!,
      heading: f.model.pose.heading,
      h: mesh.max[2],
      r: Math.max(-mesh.min[0], mesh.max[0], -mesh.min[1], mesh.max[1]),
    });
  }
  return out;
}

/** a place `dist` m from (lat, lon) toward `bearing` [deg] (flat, a few km) */
function offset(lat: number, lon: number, bearing: number, dist: number) {
  return {
    lat: lat + (dist * Math.cos(bearing * D)) / 111_132,
    lon: lon + (dist * Math.sin(bearing * D)) / (111_320 * Math.cos(lat * D)),
  };
}

test.skipIf(!E2E)(
  "Monuments of the World: each monument drawn at its place, three views shot",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const keep = process.env.MONUMENTS?.split(",").filter(Boolean);
    const list = (await monuments()).filter((m) => !keep || keep.includes(m.id));
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps(["1 · démarrage", ...list.map((m, i) => `${i + 2} · ${m.name}`), `${list.length + 2} · erreurs`]);
    const look = (from: object, aim: object) => app.js<string | null>(`__bh.gis.look(${JSON.stringify(from)}, ${JSON.stringify(aim)})`);
    const gisTris = () =>
      app.js<number>(
        `(__bh.touch(), (__bh.renderer.ship.lastDraws ?? []).filter((d) => d.id.startsWith("gis:")).reduce((s, d) => s + d.tris, 0))`,
      );
    // (the ground, the scene and the near buildings' cells in)
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(), nm = r.nearMeshes?.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending
        && (sc.status === "ready" || sc.status === "altitude") && !sc.pending && (!nm || nm.missing === 0); })()`;
    const groundIn = async (what: string, maxMs: number) =>
      app.waitProgress(ready, what, { stallMs: Math.min(30_000, maxMs), maxMs }).then(
        () => true,
        (e) => (console.log(`  (not all in: ${String(e).slice(0, 200)})`), false),
      );
    const freezeShot = async (file: string) => {
      await app.settled(20_000).catch(() => {});
      await Bun.sleep(800);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1200);
      await app.shot(file);
      await app.js("(__bh.freeze(false), true)");
    };
    const views: { id: string; view: number; tris: number; groundIn: boolean; s: number }[] = [];
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
        weather: "fair", earthClouds: 0 }); __bh.touch(); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      // (the explorer folded to its head: the try of 20 Dec had it over the frame's right third)
      const panel = await app.js<{ folded: boolean } | null>("__bh.gis.panel({ folded: true })");
      check(panel?.folded === true, `the explorer folded (${JSON.stringify(panel)})`);
      const loaded = '__bh.gis.sources().find((s) => s.title === "Monuments of the World" && s.state === "ready")';
      const ok = await app.waitProgress(`!!(${loaded})`, "Monuments of the World loaded by default", { maxMs: 60_000 }).then(
        () => true,
        () => false,
      );
      check(ok, "the example « Monuments of the World » ready by default within 60 s");
      const nFeatures = await app.js<number>(`__bh.gis.find("", 500).length`).catch(() => -1);
      console.log(`  ${list.length} monuments to see (${nFeatures} GIS features found)`);
      await app.stepDone(`${list.length} monuments`, ok);

      // ---------------------------------------------------------------- one a monument
      for (const [i, m] of list.entries()) {
        await app.step(`${i + 2} · ${m.name}`);
        const tm = Date.now();
        // (a morning sun of its own longitude: 10:30 local solar time, the June solstice)
        const utc = new Date(Date.UTC(2026, 5, 21, 0, 0) + (10.5 - m.lon / 15) * 3_600_000);
        await app.js(`(__bh.game.setDate(${JSON.stringify(utc.toISOString())}), __bh.touch(), 1)`);
        const size = Math.max(m.h, 2 * m.r, 20);
        const front = m.heading;
        const plan = [
          // three-quarters before its front, a little above
          { bearing: front + 25, dist: 1.25 * size + 40, agl: 0.35 * m.h + 0.18 * (1.25 * size + 40), aim: 0.45 * m.h },
          // three-quarters behind it, lower
          { bearing: front + 145, dist: 1.0 * size + 30, agl: Math.max(2, 0.12 * m.h + 0.06 * (size + 30)), aim: 0.4 * m.h },
          // from above
          { bearing: front + 250, dist: 0.8 * size + 30, agl: m.h + 0.9 * (0.8 * size + 30), aim: 0.15 * m.h },
        ];
        let drawn = 0;
        for (const [k, v] of plan.entries()) {
          const from = { ...offset(m.lat, m.lon, v.bearing, v.dist), agl: v.agl };
          const err = await look(from, { lat: m.lat, lon: m.lon, agl: v.aim });
          check(err === null, `${m.id} view ${k + 1}: look() (${err ?? "ok"})`);
          // (the first view of a place waits for its ground; the next ones, close by, for less)
          let inn = await groundIn(`${m.id} view ${k + 1}: ground and buildings`, k === 0 ? 60_000 : 40_000);
          // (a monument on a summit — the Christ on the Corcovado —: the ground before it falls away, a view `agl` over it was under
          // the statue's foot, in the forest; the camera put again at least over the foot, the ground read once in)
          const [gA, gF] = await app.js<[number, number]>(
            `[__bh.sys.groundAt(${m.lat}, ${m.lon}), __bh.sys.groundAt(${from.lat}, ${from.lon})]`,
          );
          const over = gA + 0.3 * m.h + 10 - (gF + v.agl);
          if (over > 0) {
            console.log(
              `  ${m.id} view ${k + 1}: its foot ${(gA - gF).toFixed(0)} m over the camera's ground — raised ${over.toFixed(0)} m`,
            );
            await look({ ...from, agl: v.agl + over }, { lat: m.lat, lon: m.lon, agl: v.aim });
            inn = await groundIn(`${m.id} view ${k + 1}: ground and buildings, raised`, 30_000);
          }
          let tris = await gisTris();
          for (let w = 0; w < 30 && tris === 0; w++) {
            await Bun.sleep(500);
            tris = await gisTris();
          }
          // (the monument drawn sets its mask: the game's buildings under it put again — the scenery restarts; the run of 20 Dec
          // shot Mykérinos inside OSM's 66 m box, « Scenery · starting »: waited for again)
          if (tris > 0) {
            await Bun.sleep(1000);
            await groundIn(`${m.id} view ${k + 1}: buildings put again under its mask`, 30_000);
          }
          await freezeShot(`${OUT}/${m.id}-${k + 1}.png`);
          views.push({ id: m.id, view: k + 1, tris, groundIn: inn, s: (Date.now() - tm) / 1000 });
          if (tris > 0) drawn++;
        }
        check(drawn === plan.length, `${m.id}: drawn in its ${plan.length} views (${drawn})`);
        await Bun.write(`${OUT}/views.json`, JSON.stringify(views, null, 1));
        await app.stepDone(`${drawn}/3 vues dessinées · ${((Date.now() - tm) / 1000).toFixed(0)} s`, drawn === plan.length);
      }

      // ---------------------------------------------------------------- errors
      await app.step(`${list.length + 2} · erreurs`);
      const notes = await app.js<string[]>(`__bh.gis.state().sources.find((s) => s.title === "Monuments of the World")?.notes ?? []`);
      console.log(`  the source's notes: ${JSON.stringify(notes).slice(0, 400)}`);
      check(!notes.some((n) => /not drawn|not read|failed/i.test(n)), "no monument noted as not drawn");
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
      await app.stepDone(`${problems.length} problème(s)`, !problems.length);
    } finally {
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      app.close();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  4 * 3_600_000,
);
