import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { deckHand } from "./lib/shuttle-deck";

// The Space Shuttle flown from its panels (docs/PLAN-NAVETTE-HELICOPTERES.md N30; their rules: tests/shuttle-navigation.test.ts,
// tests/shuttle-levers.test.ts) — class: contract. In the glide at Mach 1.4, by a real mouse: the « SPD BK/THROT » lever moves the speed brake
// under the autopilot, its button gives it back; the AIR DATA selector on a probe stowed flags its tapes; the landing aids switched off on
// panel O7, the horizontal situation's error grows; « DCLT » clears the head-up display; the probes drawn outside. What it learns: passing,
// each panel moves what it says and the displays tell the truth of it; failing, which switch, which display.
// LEV_OUT (remote-results/shuttle-levers). Steps: 1 l'aérofrein au levier · 2 les sondes · 3 les aides coupées · 4 la visée · 5 dehors.
// Duration: ~1 min 30 on the M1 Max.

const OUT = process.env.LEV_OUT ?? "remote-results/shuttle-levers";

describe.skipIf(!E2E)("the Shuttle flown from its panels", () => {
  let app: App;
  const S = "fdm/jsbsim/systems/";
  const nav = () =>
    app.js<{ error: { level: number; up: number }; gps: boolean; tacan: number[]; mls: number[]; probes: number[]; airData: string }>(
      `__bh.camera.orbiterInfo().navigation`,
    );
  const prop = (k: string) => app.js<number>(`Number(__bh.shuttleDeck.props[${JSON.stringify(k)}])`);
  /** from the commander's seat; under the overhead panel; between the seats */
  const SEAT = [0.35, 5.0, 11.75];
  const BESIDE = [0.7, 5.0, 11.75];
  const UNDER = [0.2, 4.95, 11.85];
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", lang: "fr", width: 1440, height: 810, tiles: true });
    app.steps(["l'aérofrein au levier", "les sondes", "les aides coupées", "la visée", "dehors"]);
    await app.waitFor("__bh.camera.piloting", 30_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "shuttle", dof: false, motionBlur: 0, dynamicResolution: false, pixelRatio: 1.5, cabinLight: 1 }); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "shuttle" && !!__bh.renderer.ship.shuttle && !!__bh.renderer.ship.shuttleMaps`, 60_000);
    await app.js(
      `(() => { __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.glideTo("Edwards", 60, 24, 420); __bh.settings.shipMount = "cabin"; __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`!!__bh.renderer.ship.deckMats && !!__bh.renderer.shuttleDu && !__bh.camera.mountAnim`, 60_000);
    await app.waitFor(`__bh.camera.orbiterInfo()?.phase === "entry"`, 20_000);
    await app.settled(60_000).catch(() => {});
    await app.js(`(() => { __bh.settings.fov = 45; const p = __bh.shuttleDeck.pages; p.mdu.C1 = { show: "dps", menu: "dps" };
      for (const k of ["SPEC", "5", "0", "PRO"]) p.key(1, k); __bh.refresh(); return 1; })()`);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the lever between the seats: a click takes the speed brake, the autopilot flies on; its button gives it back", async () => {
    await app.step("l'aérofrein au levier");
    const { go, displays } = deckHand(app, OUT);
    await displays("0-ecrans");
    expect(await app.js<string>(`__bh.camera.pilot.auto`)).toBe("entry");
    await go("man-sb-thrust-cmd", BESIDE);
    expect(await app.js<boolean>(`__bh.camera.shuttle.byHand`)).toBe(true);
    expect(await prop(`${S}ap/automatic-sb-control`)).toBe(0);
    await app.js(`(__bh.camera.shuttleThrottle(0.3), 1)`);
    await app.waitFor(`Math.abs(__bh.camera.shuttle.brake - 0.7) < 0.03`, 15_000);
    await app.shot(`${OUT}/1-levier.png`);
    await go("button_sb_cmd", BESIDE);
    expect(await app.js<boolean>(`__bh.camera.shuttle.byHand`)).toBe(false);
    expect(await app.js<string>(`__bh.camera.pilot.auto`)).toBe("entry");
    await app.stepDone("70 % à la main, puis rendu");
  }, 90_000);

  test("AIR DATA on the left probe: read; its probe stowed, its two tapes flagged", async () => {
    await app.step("les sondes");
    const { go, displays } = deckHand(app, OUT);
    expect((await nav()).probes).toEqual([1, 1]);
    await go("air-data-cmd", SEAT);
    expect(await prop(`${S}adi/air-data-select`)).not.toBe(0);
    const side = (await prop(`${S}adi/air-data-select`)) > 0 ? "left" : "right";
    await Bun.sleep(400);
    await displays("2-sonde-sortie");
    await app.js(`(__bh.settings.shuttleEngineer = false, __bh.camera.orbiterSwitch("navigation/air-data-deploy-${side}-switch", 0), 1)`);
    await app.waitFor(`__bh.camera.orbiter.state.nav.probes[${side === "left" ? 0 : 1}] === 0`, 40_000);
    await Bun.sleep(400);
    await displays("2-sonde-rentree");
    // (the red of the flags over the Mach number's tape: C1 is the computers', C2 the flight's)
    const red =
      await app.js<number>(`(() => { const c = __bh.renderer.shuttleDu.canvasOf("L1"), o = document.createElement("canvas"); o.width = o.height = 256;
      const x = o.getContext("2d"); x.drawImage(c, 0, 0, 256, 256); const d = x.getImageData(0, 20, 70, 110).data; let n = 0;
      for (let k = 0; k < d.length; k += 4) if (d[k] > 150 && d[k + 1] < 90) n++; return n; })()`);
    expect(red).toBeGreaterThan(100);
    await app.js(
      `(__bh.camera.orbiterSwitch("navigation/air-data-deploy-${side}-switch", 2), __bh.shuttleDeck.props["${S}adi/air-data-select"] = 0, 1)`,
    );
    await app.stepDone("bandes barrées, puis rendues");
  }, 120_000);

  test("the landing aids off: nothing corrects it, its error grows; back on: some metres", async () => {
    await app.step("les aides coupées");
    const { go, displays } = deckHand(app, OUT);
    expect((await nav()).error.level).toBeLessThan(8);
    await go("mls1", UNDER);
    expect(await app.js<number>(`__bh.camera.orbiter.state.sw["navigation/mls-sys1-switch"] ?? 1`)).toBe(0);
    await app.js(
      `(() => { const c = __bh.camera; for (const k of [1, 2, 3]) { c.orbiterSwitch("navigation/mls-sys" + k + "-switch", 0); c.orbiterSwitch("navigation/tacan-sys" + k + "-switch", 0); } c.orbiterSwitch("navigation/gps-power-switch", 0); return 1; })()`,
    );
    await app.waitFor(`__bh.camera.orbiterInfo().navigation.error.level > 14`, 40_000);
    const N = await nav();
    expect([N.gps, N.tacan, N.mls]).toEqual([false, [], []]);
    await Bun.sleep(400);
    await displays("3-aides-coupees");
    await app.js(`(__bh.camera.orbiterSwitch("navigation/gps-power-switch", 1), 1)`);
    await app.waitFor(`__bh.camera.orbiterInfo().navigation.error.level < 9`, 40_000);
    await app.stepDone("l'erreur croît, puis revient");
  }, 120_000);

  test("the head-up display: its test picture, then DCLT", async () => {
    await app.step("la visée");
    await app.js(
      `(() => { __bh.settings.shipMount = "cockpit"; __bh.settings.fov = 60; __bh.refresh(); __bh.camera.viewReset(); return 1; })()`,
    );
    await app.waitFor(`!__bh.camera.mountAnim`, 10_000);
    const set = async (v: number, name: string) => {
      await app.js(`(__bh.shuttleDeck.props["${S}hud/mode-switch-cdr"] = ${v}, 1)`);
      await Bun.sleep(700);
      await app.shot(`${OUT}/${name}.png`);
    };
    await set(1, "4-visee");
    await set(2, "4-visee-essai");
    await set(1, "4-visee-norm");
    await set(0, "4-visee-declt-1");
    expect(await prop("kerr/hud-declutter-cdr")).toBe(1);
    expect(await prop(`${S}hud/mode-switch-cdr`)).toBe(1);
    await set(0, "4-visee-declt-2");
    await set(0, "4-visee-declt-3");
    await set(0, "4-visee-declt-0");
    expect(await prop("kerr/hud-declutter-cdr")).toBe(0);
    await app.stepDone("essai, trois niveaux, tout");
  }, 90_000);

  test("outside: the two probes out of the nose", async () => {
    await app.step("dehors");
    await app.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh(); return 1; })()`);
    await app.waitFor(`!__bh.camera.mountAnim`, 10_000);
    await app.js(
      `(() => { __bh.camera.outside = { ...__bh.camera.outside, yaw: 160, pitch: -4, dist: 32 }; __bh.settings.fov = 40; __bh.refresh(); return 1; })()`,
    );
    await Bun.sleep(1500);
    await app.shot(`${OUT}/5-sondes.png`);
    const P = await app.js<number[]>(
      `["left", "right"].map((s) => __bh.renderer.shuttlePose.props["fdm/jsbsim/systems/navigation/air-data-" + s + "-pos"])`,
    );
    expect(P.every((x) => x > 0.99)).toBe(true);
    await app.stepDone("sorties");
  }, 60_000);
});
