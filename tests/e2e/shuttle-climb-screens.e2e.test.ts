import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { deckHand } from "./lib/shuttle-deck";

// The Shuttle's displays through a launch, from its seat (docs/PLAN-NAVETTE-HELICOPTERES.md, N9: the ascent's pages; their figures: tests/
// shuttle-du, shuttle-aborts) — class: contract. What only the page shows: the major mode of each phase on the deck's own properties, the
// page the computers turn to by themselves — LAUNCH TRAJ, ASCENT TRAJ 1 and 2, RTLS TRAJ —, drawn on their glass and seen from the seat.
// SCREENS_OUT (remote-results/shuttle-climb-screens). Duration: ~1.5 min on the M1 Max.

const OUT = process.env.SCREENS_OUT ?? "remote-results/shuttle-climb-screens";

describe.skipIf(!E2E)("the Shuttle's displays through a launch", () => {
  let app: App;
  const until = async (cond: string, most: number) => {
    const ok =
      await app.js<boolean>(`(async () => { const c = __bh.camera; for (let i = 0; i < ${most * 30} && !(${cond}); i++) { __bh.step(1 / 30);
      if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); } return !!(${cond}); })()`);
    expect([cond, ok]).toEqual([cond, true]);
  };
  /** the displays and the seat's view, the major mode asserted */
  const seen = async (name: string, mode: number) => {
    await app.js(
      `(async () => { for (let i = 0; i < 12; i++) { __bh.step(1 / 60); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
    );
    expect([name, await app.js<number>(`Number(__bh.shuttleDeck.props["fdm/jsbsim/systems/dps/major-mode"])`)]).toEqual([name, mode]);
    await deckHand(app, OUT).displays(`${name}-ecrans`);
    await app.shot(`${OUT}/${name}.png`);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      ...{ lang: "fr", width: 1440, height: 810, tiles: true },
    });
    app.steps(["le compte", "les boosters", "les moteurs", "le retour"]);
    await app.waitFor(`__bh.camera.pads.on && !!__bh.renderer.ship.meshes["shuttle-tank"]`, 90_000);
    await app.js(`(() => { __bh.freeze(true); Object.assign(__bh.settings, { shipMount: "cockpit", dof: false, motionBlur: 0, dynamicResolution: false });
      __bh.refresh(); __bh.camera.viewReset?.(); __bh.step(1 / 30); return 1; })()`);
    await app.waitFor(`(__bh.step(1 / 60), !!__bh.renderer.ship.deckMats && !!__bh.renderer.shuttleDu && !__bh.camera.mountAnim)`, 90_000);
    await app.settled(60_000).catch(() => {});
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("101, 102, 103: the count, the boosters, the engines alone", async () => {
    await app.step("le compte");
    await app.js(`(__bh.game.pad("start", { from: 31 }), 1)`);
    await until(`c.pads.count?.t > -10`, 40);
    await seen("1-compte", 101);
    expect(await app.js<number>(`__bh.camera.orbiterInfo().hydraulics`)).toBe(3);
    await app.step("les boosters");
    await until(`c.ascent?.t > 60`, 90);
    await seen("2-boosters", 102);
    await app.step("les moteurs");
    await until(`c.ascent?.t > 190`, 160);
    await seen("3-moteurs", 103);
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);

  test("601: an engine lost, the way back to Kennedy", async () => {
    await app.step("le retour");
    await app.js(`(__bh.camera.ascentOut(1), __bh.camera.ascentAbort("rtls"), 1)`);
    await until(`c.ascent?.abort?.leg === "back"`, 400);
    await seen("4-retour", 601);
    await until(`!c.ascent || c.ascent.cut !== null`, 500);
    await seen("5-coupes", 602);
    expect(app.cdp.errors).toEqual([]);
  }, 150_000);
});
