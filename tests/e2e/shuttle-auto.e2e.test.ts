import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The Shuttle flown whole by itself, in the page (docs/PLAN-NAVETTE-HELICOPTERES.md, N35; the flights: tests/shuttle-auto.test.ts) — class:
// contract. What only the page shows: the plans in the wheel (Tab), first; the strip that says each stage, over the arm's card; Hubble laid in the
// bay from one choice, then let go and left behind; « Stop ». Shots in remote-results/shuttle-auto/. Duration: ~1 min on the M1 Max.
const OUT = "remote-results/shuttle-auto";

describe.skipIf(!E2E)("the Shuttle by itself", () => {
  let app: App;
  const until = async (cond: string, most: number) => {
    const ok =
      await app.js<boolean>(`(async () => { const c = __bh.camera; for (let i = 0; i < ${most * 30} && !(${cond}); i++) { __bh.step(1 / 30);
      if (i % 90 === 89) await new Promise((r) => requestAnimationFrame(r)); } return !!(${cond}); })()`);
    expect([cond, ok]).toEqual([cond, true]);
  };
  const shot = async (name: string) => {
    await app.js(
      `(async () => { for (let i = 0; i < 20; i++) { __bh.step(1 / 60); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
    );
    await app.shot(`${OUT}/${name}.png`);
  };
  const key = (code: string, k: string, type = "keydown") =>
    app.js(`(dispatchEvent(new KeyboardEvent("${type}", { code: "${code}", key: "${k}", bubbles: true })), 1)`);
  const strip = () =>
    app.js<string>(`(() => { const e = document.querySelector("[data-testid=auto-strip]"); return e.hidden ? "" : e.textContent; })()`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Earth: the Space Shuttle and Hubble")}`,
      ...{ lang: "fr", width: 1440, height: 810, tiles: true },
    });
    app.steps(["la roue", "Hubble en soute", "relâché", "arrêté", "propulseurs avant"]);
    await app.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.meshes["shuttle"] && !!__bh.renderer.ship.meshes["hubble"]`, 60_000);
    await app.js(
      `(() => { __bh.freeze(true); Object.assign(__bh.settings, { dynamicResolution: false }); __bh.refresh(); __bh.step(1 / 30); return 1; })()`,
    );
    await Bun.sleep(3000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("one choice in the wheel, each stage said, Hubble in the bay", async () => {
    await app.step("la roue");
    await key("Tab", "Tab");
    await app.waitFor(`document.querySelectorAll(".rw-label").length > 5`, 5000);
    await app.shot(`${OUT}/1-roue.png`);
    expect(await app.js<string>(`document.querySelector(".rw-label").textContent`)).toMatch(/Tout automatique/);
    await key("Escape", "Escape");
    await key("Tab", "Tab", "keyup");
    await app.step("Hubble en soute");
    const r = await app.js<{ said: string; plans: string[] }>(`__bh.game.auto("hubble")`);
    expect(r).toMatchObject({ said: "Tout automatique : Hubble en soute", plans: ["iss", "hubble", "home"] });
    await until(`c.shuttleAutoNow()?.stage === "grapple"`, 400);
    await shot("2-saisie");
    expect(await strip()).toMatch(/Hubble en soute.*La goupille de Hubble.*Arrêter/);
    await until(`!c.shuttleAuto`, 400);
    expect(await app.js<{ load: string; latch: number }>(`(({ load, latch }) => ({ load, latch }))(__bh.game.arm())`)).toEqual({
      load: "arm",
      latch: 1,
    });
    await shot("3-en-soute");
    expect(await strip()).toBe("");
    await app.stepDone("en soute");
  }, 180_000);

  test("let go and left behind; « Stop » leaves the last stage to end", async () => {
    await app.step("relâché");
    await app.js(`__bh.game.auto("letgo")`);
    await until(`c.arm.leaving && c.arm.seen.at[1] > 22`, 500);
    await shot("4-relache");
    expect(await strip()).toMatch(/On s'éloigne de Hubble/);
    await app.step("arrêté");
    await app.click("[data-testid=auto-strip] button");
    expect(await app.js<boolean>(`__bh.camera.shuttleAuto === null && __bh.camera.arm.leaving`)).toBe(true);
    await until(`!c.arm.leaving`, 400);
    await shot("5-loin");
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("Hubble à 40 m");
  }, 180_000);

  test("the forward thrusters emptied before the entry: the wheel's « Shuttle », four plumes at the nose, the tank going down", async () => {
    await app.step("propulseurs avant");
    // (Hubble taken away: its jets would blow at it)
    expect(await app.js<string>(`(__bh.camera.shuttleFwd("arm"))`)).toMatch(/trop près/);
    await app.js(`(__bh.camera.armFit("none"), __bh.step(1 / 30), 1)`);
    await app.js(`(__bh.camera.shuttleFwd("arm"), __bh.camera.shuttleFwd("dump"), 1)`);
    await until(`c.shuttleProp.levels.filter((x) => x === 1).length === 4`, 3);
    await app.js(`(async () => { document.body.classList.add("hide-ui"); Object.assign(__bh.settings, { shipMount: "around" }); __bh.refresh(); __bh.camera.viewReset?.();
      Object.assign(__bh.camera.outside, { yaw: 150, pitch: 18, dist: 45 }); for (let i = 0; i < 60; i++) { __bh.step(1 / 60); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
    await app.shot(`${OUT}/6-vidange.png`);
    await app.js(`(document.body.classList.remove("hide-ui"), __bh.camera.shuttleFwd("off"), 1)`);
    await key("Tab", "Tab");
    await app.waitFor(`document.querySelectorAll(".rw-label").length > 5`, 5000);
    await app.shot(`${OUT}/7-roue.png`);
    const words = await app.js<string[]>(`[...document.querySelectorAll(".rw-label")].map((e) => e.textContent)`);
    expect([words.some((w) => /Navette/.test(w)), words.length <= 13]).toEqual([true, true]);
    await key("Escape", "Escape");
    await key("Tab", "Tab", "keyup");
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("quatre jets");
  }, 60_000);
});
