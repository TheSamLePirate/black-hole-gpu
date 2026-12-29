import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { HELD } from "./lib/held";

// tool-media — The « before / after » sheet of the flying guides' defects (docs/progress/guides-defauts/lot-crew.html): the same scenes on the
// code before and after, so what is right is written down (mesures.json), not asserted:
//   1 the A320 taxiing with its autobrake armed, the levers to idle: its speed each quarter of a second;
//   2 the take-off at FLX: the FMA's first column; 3 the ND with a plan flown in NAV; 4 the ECAM's PRESS and HYD;
//   5 the photo drone set down at the lac Blanc: its roll before it is armed.
// PLANCHE=avant|apres names the folder. Shots in remote-results/guides-planche/. Duration: ~3 min.
const OUT = `remote-results/guides-planche/${process.env.PLANCHE ?? "apres"}`;

describe.skipIf(!E2E)("the guides' sheet", () => {
  let app: App;
  const found: Record<string, unknown> = {};
  const shot = (name: string) => app.shot(`${OUT}/${name}.png`);
  const look = async (yaw: number, pitch: number, fov: number) => {
    await app.js(`(__bh.camera.setLook(${yaw}, ${pitch}), __bh.camera.setFov(${fov}), 1)`);
    await Bun.sleep(1200);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", lang: "fr", tiles: true });
    app.steps(["l'A320 roule", "FLX", "la route du ND", "PRESS et HYD", "le lac Blanc"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(() => { Object.assign(__bh.settings, { weather: "fair", wind: 0, traffic: false, vessel: "a320", a320Start: "ready", sound: false });
      __bh.game.setDate("2026-07-10T11:00:00Z"); __bh.refresh(); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "a320"`, 60_000);
    await app.js(`(__bh.game.lineUp("Paris – Le Bourget"), __bh.settings.shipMount = "cockpit", __bh.refresh(), 1)`);
    await app.waitFor("!!__bh.camera.a320Ecam && !!__bh.camera.a320Fmgc && !!__bh.renderer.ship.deckMats", 90_000);
    await app.settled(90_000);
  }, 400_000);
  afterAll(async () => {
    await Bun.write(`${OUT}/mesures.json`, JSON.stringify(found, null, 1));
    app?.close();
    stopServer();
  });

  test("the A320 taxiing, its autobrake armed: the levers to idle", async () => {
    await app.step("l'A320 roule");
    found.roulage = await app.js(`(() => { const c = __bh.camera, V = [], v = () => Math.abs(c.geoNow().gs);
      __bh.freeze(true); c.a320.autobrake = 2; c.a320Park = false; c.pilot.throttle = 0.35;
      for (let i = 0; i < 1800 && v() < 8; i++) __bh.step(1 / 30);
      c.pilot.throttle = 0;
      for (let i = 0; i < 1200; i++) { if (i % 6 === 0) V.push(+v().toFixed(2)); __bh.step(1 / 30); }
      __bh.freeze(false); return V; })()`);
    const V = found.roulage as number[];
    console.log(`  8 m/s, manettes au ralenti : ${V[0]} m/s, puis ${V[25]} à 5 s, ${V[50]} à 10 s, ${V.at(-1)} à 40 s`);
    expect(V[0]).toBeGreaterThan(7);
  }, 120_000);

  test("the FMA at the take-off", async () => {
    await app.step("FLX");
    await app.js(`(__bh.game.lineUp("Paris – Le Bourget"), 1)`);
    await Bun.sleep(2500);
    await app.js(`(() => { const c = __bh.camera, M = c.a320Fmgc.fms; M.zfw = 56; M.block = 8.2; M.toConf = 1;
      Object.assign(M, M.proposeV((M.tow ?? 64) * 1000, 1), { flex: 55, thrRed: 1000, acc: 1500 }); c.a320.autobrake = 0; c.a320Park = true; c.pilot.throttle = 0.8; return 1; })()`);
    await look(-6.4, -13.5, 11);
    found.fma = await app.js(`__bh.camera.a320Fmgc.thrust`);
    await shot("1-fma-flx");
    await app.js(`(__bh.camera.pilot.throttle = 0, 1)`);
    console.log(`  FMA: ${found.fma}`);
  }, 90_000);

  test("the ND, a plan flown in NAV", async () => {
    await app.step("la route du ND");
    await app.js(
      `(() => { const c = __bh.camera; c.a320Park = false; c.gearDown = false; c.airFlight.cfg.flaps = 0; __bh.game.flyAt(48.45, 2.05, 3000, 0, 128); ${HELD} return 1; })()`,
    );
    await app.js(`(() => { const c = __bh.camera, g = c.geoNow(), W = c.nav.route.wps; W.length = 0;
      W.push({ name: "ESSAI1", lat: g.lat + 0.12, lon: g.lon + 0.12 }, { name: "ESSAI2", lat: g.lat + 0.2, lon: g.lon + 0.35 }); c.routeChanged(); return 1; })()`);
    found.route = await app.js(`JSON.stringify(__bh.camera.nav.route.wps?.map((w) => w.name))`);
    await app.js(`(__bh.camera.navToggle(), 1)`).catch(() => {});
    await app.waitFor(`/NAV/.test(String(__bh.camera.a320Fmgc.lat))`, 15_000).catch(() => {});
    await Bun.sleep(2000);
    await look(6, -15.6, 13);
    found.nav = await app.js(`__bh.camera.a320Fmgc.lat`);
    await shot("2-nd-nav");
    console.log(`  ${found.route} · ${found.nav}`);
  }, 90_000);

  test("PRESS and HYD", async () => {
    await app.step("PRESS et HYD");
    await look(17, -28, 15);
    for (const [name, page] of [
      ["press", "cabPressPage"],
      ["hyd", "hydraulicPage"],
    ] as const) {
      await app.js(`(__bh.camera.a320Ecam.sd.man(__bh.camera.a320Props, "${page}"), 1)`);
      await Bun.sleep(1500);
      await shot(`3-ecam-${name}`);
    }
  }, 60_000);

  test("the photo drone at the lac Blanc", async () => {
    await app.step("le lac Blanc");
    await app.js(`(__bh.settings.dronePreset = "photo-720", __bh.game.parkAt("earth", 45.9794, 6.8908, 100), 1)`);
    await app.settled(90_000);
    await app.waitFor(`(__bh.drone.fly() ?? "") === "" && __bh.fleet.active === "drone"`, 60_000);
    // (its ground read three times alike: the fine relief there, and the drone set down again on it)
    for (let k = 0, h = 0, same = 0; k < 20 && same < 3; k++) {
      const now = await app.js<number>("__bh.drone.state()?.h ?? 0");
      same = Math.abs(now - h) < 0.02 ? same + 1 : 0;
      h = now;
      await Bun.sleep(1000);
    }
    await app.settled(60_000);
    found.drone = await app.js(`__bh.drone.state()`);
    found.arme = await app.js(
      `(async () => { const said = __bh.drone.arm(true); await new Promise((r) => setTimeout(r, 1200)); const on = __bh.drone.state().armed; __bh.drone.arm(false); return { said, on }; })()`,
    );
    console.log(`  armé : ${JSON.stringify(found.arme)}`);
    await app.js(`(Object.assign(__bh.settings, { shipMount: "around" }), __bh.refresh(), 1)`);
    await Bun.sleep(800);
    await app.js(`(Object.assign(__bh.camera.outside, { yaw: 35, pitch: 14, dist: 1.4 }), 1)`);
    await Bun.sleep(2500);
    await shot("4-lac-blanc");
    const S = found.drone as { roll?: number; armingDisabled: string[]; onGround: boolean };
    console.log(`  ${JSON.stringify(S).slice(0, 400)}`);
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);
});
