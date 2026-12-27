import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { deckHand } from "./lib/shuttle-deck";

// The Shuttle docked to the station by its autopilot, in the page (docs/PLAN-NAVETTE-HELICOPTERES.md, N12; the flight itself:
// tests/shuttle-docking.test.ts) — class: contract. What only the page shows: the station's true hulls and the Shuttle's (no contact on the
// way, none docked), the pictures of each phase, the docking camera, the displays' rendezvous page.
// DOCK_OUT (remote-results/shuttle-docking). Duration: ~3 min on the M1 Max.

const OUT = process.env.DOCK_OUT ?? "remote-results/shuttle-docking";

describe.skipIf(!E2E)("the Shuttle docks to the station", () => {
  let app: App;
  const until = async (cond: string, most: number) => {
    const ok =
      await app.js<boolean>(`(async () => { const c = __bh.camera; for (let i = 0; i < ${most * 30} && !(${cond}); i++) { __bh.step(1 / 30);
      if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); } return !!(${cond}); })()`);
    expect([cond, ok]).toEqual([cond, true]);
  };
  const shot = async (name: string, view: string) => {
    await app.js(`(async () => { Object.assign(__bh.settings, { shipMount: "${view}" }); __bh.refresh(); __bh.camera.viewReset?.();
      for (let i = 0; i < 90; i++) { __bh.step(1 / 60); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
    await app.shot(`${OUT}/${name}-${view}.png`);
  };
  /** the director's own cameras, one after another, the flight held */
  const film = async (name: string, ids: string[]) => {
    await app.js(
      `(() => { Object.assign(__bh.settings, { shipMount: "director", cineShot: "auto" }); __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`,
    );
    for (const id of ids) {
      await app.js(
        `(async () => { __bh.rdvCam("${id}"); for (let i = 0; i < 75; i++) { __bh.step(1 / 60); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
      );
      await app.js(`(document.body.classList.add("hide-ui"), 1)`);
      await app.shot(`${OUT}/${name}-film-${id}.png`);
      await app.js(`(document.body.classList.remove("hide-ui"), 1)`);
    }
    await app.js(`(__bh.rdvCam(null), 1)`);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Earth: the Space Shuttle docking to the ISS")}`,
      ...{ lang: "fr", width: 1440, height: 810, tiles: true },
    });
    await app.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.meshes["shuttle"]`, 90_000);
    await app.js(`(() => { __bh.freeze(true); Object.assign(__bh.settings, { dof: false, motionBlur: 0, dynamicResolution: false });
      window.said = []; const say = __bh.camera.onPilotMessage; __bh.camera.onPilotMessage = (m) => { said.push(m); say?.(m); };
      __bh.refresh(); __bh.step(1 / 30); return 1; })()`);
    await Bun.sleep(4000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the whole way, then held", async () => {
    await app.step(["sous la station", "le retournement", "le quart de tour", "l'axe", "amarrée"][1 - 1]!);
    await shot("1-depart", "quarter");
    await app.js(`(__bh.camera.pilot.setAuto("dock"), 1)`);
    await until(`c.dockAuto?.rdv?.phase === "flip" && c.dockAuto.rdv.turned > 1.4`, 300);
    await app.step(["sous la station", "le retournement", "le quart de tour", "l'axe", "amarrée"][2 - 1]!);
    for (const v of ["quarter", "cabin"]) await shot("2-retournement", v);
    await film("2", ["arrival", "window", "beside", "below"]);
    await until(`c.dockAuto?.rdv?.phase === "round" && c.dockInfo.along > 90`, 400);
    await app.step(["sous la station", "le retournement", "le quart de tour", "l'axe", "amarrée"][3 - 1]!);
    for (const v of ["around", "cabin"]) await shot("3-quart", v);
    await film("3", ["profile", "truss", "arrival"]);
    await until(`c.dockInfo?.range < 25`, 300);
    await app.step(["sous la station", "le retournement", "le quart de tour", "l'axe", "amarrée"][4 - 1]!);
    for (const v of ["around", "dock", "cabin", "rear"]) await shot("4-axe", v);
    await deckHand(app, OUT).monitors("4-moniteurs", ["centre", "B"]);
    await film("4", ["bay", "truss", "profile", "port"]);
    await until(`c.dockInfo?.range < 1.2`, 200);
    for (const v of ["dock"]) await shot("5-contact", v);
    // (its ring out, its bay open, the computers' page of the rendezvous on the aft station's display)
    expect(await app.js<[number, number]>(`[__bh.renderer.shuttlePose.props["shuttle/ods-ring"], __bh.renderer.shuttlePose.bay]`)).toEqual([
      1, 1,
    ]);
    await shot("5-contact", "cabin");
    await deckHand(app, OUT).displays("5-ecrans");
    await film("5", ["ring", "bay"]);
    await until(`c.docked`, 200);
    await app.step(["sous la station", "le retournement", "le quart de tour", "l'axe", "amarrée"][5 - 1]!);
    // (the panel's own button: from its cameras to the aft station)
    await app.js(`(() => { Object.assign(__bh.settings, { shipMount: "director", cineShot: "auto" }); __bh.refresh(); return 1; })()`);
    await app.waitFor(`(__bh.step(1 / 60), document.querySelector("[data-testid=dock-film]")?.classList.contains("on"))`, 5_000);
    // (the flight's report, given at the contact, below the docking panel and not over it)
    expect(
      await app.js<number>(`(() => { const r = document.querySelector("[data-testid=flight-report]"), d = document.querySelector(".fl-dock");
        return r && !r.hidden ? r.getBoundingClientRect().top - d.getBoundingClientRect().bottom : 99; })()`),
    ).toBeGreaterThan(0);
    await app.click("[data-testid=dock-film]");
    await app.waitFor(`(__bh.step(1 / 60), __bh.settings.shipMount === "cabin")`, 5_000);
    for (const v of ["around", "cabin"]) await shot("6-amarree", v);
    await film("6", ["port", "round", "bay"]);
    // (an hour on: the same by night, under the lamps)
    await app.js(`(async () => { const s = __bh.settings, w = s.timeSpeed; s.timeSpeed = 60 * w; for (let i = 0; i < 40 * 30; i++) { __bh.step(1 / 30);
      if (__bh.renderer.dockLamps?.level > 0.99) break; if (i % 30 === 29) await new Promise((r) => requestAnimationFrame(r)); } s.timeSpeed = w;
      for (let i = 0; i < 240; i++) { __bh.step(1 / 30); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
    expect(await app.js<number>(`__bh.renderer.dockLamps?.level ?? 0`)).toBeGreaterThan(0.9);
    for (const v of ["around", "cabin", "quarter"]) await shot("7-nuit", v);
    await film("7", ["port", "round", "bay"]);
    const said = await app.js<string[]>(`said`);
    console.log(said.join("\n"));
    expect(said.filter((m) => /^Contact|^Bounced|^Choc|rebond/i.test(m))).toEqual([]);
  }, 600_000);
});
