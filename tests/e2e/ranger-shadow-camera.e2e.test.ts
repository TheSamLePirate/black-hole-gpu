import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "./lib/app";

// The Ranger's shadow on the runway, by camera (Sam, 4 Dec 2026, about the promo film: « le ranger n'a pas d'ombre sur la piste…
// c'est bizarre, ça vient de la caméra ? »): the Ranger lined up on Kourou–Cayenne's 08 as in promo-ranger, frozen; seen by the game's
// own outside mounts (chase, quarter) and by the free eye the director places (`film.eye`, where its first runway shot stands: 22 m to
// the left, 20 m behind, 3 m up), at the film's low Sun (21:10Z, ~8° from the west-north-west) and at a high one (16:00Z), each frame
// shot with the shadow's inputs read: the craft's sphere the ground shadows with (`renderer.ship.shadowBound`, in the camera's axes),
// the renderer's ship flags, and that sphere compared with the craft's place seen from the eye.
//   1. the Ranger lined up and settled;
//   2. for each Sun: the chase mount, the quarter mount, the director's eye on the film's side (left) and on the right — a shot
//      each, its inputs said (with the craft's pose the free eye draws it at);
// Done when: the eight shots are taken and the inputs written (`shadow.json`) — the verdict is read from the shots (a diagnosis).
// Duration: ~3 min.

const DIR = process.env.E2E_SHOTS ?? "remote-results/ranger-shadow-camera";
mkdirSync(DIR, { recursive: true });
const RWY = { name: "Kourou – Cayenne-Félix-Éboué", hdg: 65.27 };
const SUNS = [
  { key: "low", utc: "2026-07-10T21:10:00Z", what: "the film's: ~8° WNW" },
  { key: "high", utc: "2026-07-10T16:00:00Z", what: "high, early afternoon" },
];

describe.skipIf(!E2E)("the Ranger's shadow on the runway, by camera", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1280, height: 720, tiles: true, hash: "scene=game:artemis" });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the chase, the quarter, the director's eye — low and high Sun", async () => {
    await app.scenario("Diagnostic · l'ombre du Ranger sur la piste de Kourou selon la caméra (Sam, 4 déc.)");
    app.steps(["le Ranger aligné à Kourou", ...SUNS.map((s) => `Soleil ${s.key}`)]);

    await app.step("le Ranger aligné à Kourou");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "ranger", damage: false, traffic: false, weather: "fair", wind: 0, earthClouds: 0 }); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
    const lined = await app.js<string>(
      `(() => { __bh.game.setDate(${JSON.stringify(SUNS[0]!.utc)}); const s = __bh.game.lineUp(${JSON.stringify(RWY.name)}, 60);
      __bh.settings.shipMount = "chase"; __bh.freeze(true); __bh.refresh(); __bh.camera.viewReset(); return String(s); })()`,
    );
    await app.settled(90_000);
    console.log(`  lineUp: ${lined}`);
    await app.stepDone(lined);

    const out: Record<string, unknown>[] = [];
    for (const sun of SUNS) {
      await app.step(`Soleil ${sun.key}`);
      await app.js(`(() => { __bh.game.setDate(${JSON.stringify(sun.utc)}); __bh.refresh(); return 1; })()`);
      for (const view of ["chase", "quarter", "director", "director-right"] as const) {
        if (view === "director" || view === "director-right") {
          // (promo-ranger's first shot: a track 22 m to the left, 3 m up, 20 m behind, looking at the craft; and its mirror, 22 m to
          // the right — the low Sun's shadow falls to the craft's right, ~112°: seen from the left, straight behind it)
          await app.js(`(() => { const g = __bh.camera.geoNow(), D = Math.PI / 180, h = ${RWY.hdg} * D;
            const back = -20, side = ${view === "director" ? -22 : 22}, cl = Math.cos(g.lat * D);
            const n = back * Math.cos(h) - side * Math.sin(h), e = back * Math.sin(h) + side * Math.cos(h);
            const lat = g.lat + n / 111195, lon = g.lon + e / (111195 * cl);
            const hM = __bh.sys.groundAt(lat, lon) + 3;
            return __bh.film.eye(lat, lon, hM, Math.atan2(-e, -n) / D, -6, 48); })()`);
        } else {
          await app.js(`(() => { if (__bh.camera.spectating) __bh.spectate(false); __bh.settings.shipMount = ${JSON.stringify(view)};
            __bh.refresh(); __bh.camera.viewReset(); return 1; })()`);
        }
        // (a few frames drawn over the new view — the shadow's sphere is the last drawn's)
        await app.js(
          `new Promise((r) => { let n = 0; const f = () => (++n >= 12 ? r(1) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
        );
        await app.settled(60_000);
        const file = join(DIR, `${sun.key}-${view}.png`);
        await app.shot(file);
        const inputs = await app.js<
          Record<string, unknown>
        >(`(() => { const r = __bh.renderer, s = __bh.settings, b = r.ship?.shadowBound ?? null, pl = r.shipPlace;
          const g = __bh.camera.geoNow();
          return { ship: !!s.ship, shipInView: !!r.shipInView, ready: !!r.ship?.ready, spectating: !!__bh.camera.spectating, mount: s.shipMount,
            bound: b && { c: b.c.map((x) => Math.round(x * 10) / 10), r: Math.round(b.r * 10) / 10 },
            // (the craft's axes in the view's — rows: the view's axes in the craft's frame — and its origin there: its pose as drawn)
            place: pl && { S: pl.S.map((row) => row.map((x) => Math.round(x * 1000) / 1000)), t: pl.t.map((x) => Math.round(x * 10) / 10) },
            main: g && { lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6), alt: +(g.alt ?? 0).toFixed(1) },
            sun: __bh.camera.sunAltAz ? __bh.camera.sunAltAz() : null }; })()`);
        out.push({ sun: sun.key, view, file, ...inputs });
        console.log(`  ${sun.key} · ${view}: ${JSON.stringify(inputs)}`);
      }
      await app.stepDone(`4 vues, Soleil ${sun.what}`);
    }
    writeFileSync(join(DIR, "shadow.json"), `${JSON.stringify(out, null, 1)}\n`);
    expect(out.length).toBe(SUNS.length * 4);
  }, 600_000);
});
