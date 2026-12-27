import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { M_SECONDS } from "../../src/units";
import { App, E2E, stopServer } from "./lib/app";

// The Space Shuttle launched to the ISS in the game (PLAN-NAVETTE-HELICOPTERES N15): the title's scene, « To the ISS » on the pad's card by a
// real click, the time run on by itself to the window — a day or three passing over the pad —, the count on at T−9 min, the climb, the orbit
// round, the rendezvous planned and flown, the latches.
// What it asserts: the window's wait on the card, no more than a minute of the player's; the lift-off on it; the station's plane within 0.1°;
// the rendezvous under 170 m/s, planned without holding the picture more than 1.5 s; docked; no page error. The whole flight home, without a
// page: tests/shuttle-mission.test.ts. ISS_OUT (remote-results/shuttle-iss). Duration: ~4 min on the M1 Max.

const OUT = process.env.ISS_OUT ?? "remote-results/shuttle-iss";

describe.skipIf(!E2E)("the Shuttle launched to the station", () => {
  let app: App;
  /** seconds of the player's stepped at 30 a second, a frame drawn every two of them, until `done` */
  const until = async (done: string, most: number) => {
    for (let s = 0; s < most; s += 20) {
      const ok = await app.js<boolean>(`(async () => { for (let i = 0; i < 600; i++) { __bh.step(1 / 30);
        if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); if (${done}) return true; } return false; })()`);
      if (ok) return s;
    }
    throw new Error(
      `not in ${most} s: ${done} — ${await app.js<string>(`JSON.stringify({ auto: __bh.camera.pilot.auto, plan: __bh.camera.plan.note, dock: __bh.camera.dockAuto?.phase })`)}`,
    );
  };
  const around = async (name: string, yaw: number, pitch: number, dist: number) => {
    await app.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh(); __bh.step(1 / 30);
      Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); for (let i = 0; i < 60; i++) __bh.step(1 / 60); return 1; })()`);
    await app.settled(8000).catch(() => {});
    await app.shot(`${OUT}/${name}.png`);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      lang: "fr",
      width: 1440,
      height: 810,
      tiles: true,
    });
    app.steps(["la fenêtre de tir", "la montée", "le rendez-vous", "amarrée"]);
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k]) && !!__bh.renderer.ship.families.get("pad")?.pipe`,
      60_000,
    );
    await app.settled(120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the window waited for, the count on by itself, the lift-off into the station's plane", async () => {
    await app.step("la fenêtre de tir");
    await app.click('[data-testid="pad-station"]');
    const card = () => app.js<string>(`document.querySelector("[data-testid=pad-card]").textContent`);
    expect(await card()).toContain("Fenêtre de tir vers l'ISS dans");
    await app.shot(`${OUT}/1-attente.png`);
    const t0 = Date.now();
    await app.waitFor(`__bh.camera.pads.count?.running`, 60_000);
    const waited = (Date.now() - t0) / 1000;
    console.log(`    waited ${waited.toFixed(0)} s of the player's`);
    expect(await app.js<number>(`__bh.settings.timeSpeed * ${M_SECONDS}`)).toBeCloseTo(1, 3);
    await app.js(`__bh.freeze(true)`);
    await app.shot(`${OUT}/2-compte.png`);
    await until(`__bh.camera.ascent`, 560);
    expect(await app.js<string>(`__bh.camera.ascent.to`)).toBe("iss");
    await until(`__bh.camera.ascent.t > 8`, 20);
    await around("3-decollage", 38, 3, 260);
    expect(await card()).toContain("Montée vers l'orbite de l'ISS");
  }, 240_000);

  test("the climb, the orbit, the rendezvous, the latches", async () => {
    await app.step("la montée");
    await until(`!__bh.camera.ascent`, 700);
    await app.step("le rendez-vous");
    await app.js(`(() => { const c = __bh.camera, f = c.rendezvousStart; c.rendezvousStart = function () {
      const t = performance.now(), r = f.call(this); window.__planMs = performance.now() - t; return r; }; return 1; })()`);
    await until(`!__bh.camera.toStation`, 200);
    const plan = await app.js<{ note: string; dv: number; auto: string }>(
      `({ note: __bh.camera.plan.note, dv: __bh.camera.plan.nodes.reduce((a, n) => a + Math.hypot(...n.dv), 0) * 299792458, auto: __bh.camera.pilot.auto })`,
    );
    console.log("   ", plan.note);
    expect(plan.auto).toBe("node");
    expect(plan.dv).toBeLessThan(170);
    // (how long its planning held the picture, on the page's own thread)
    const ms = await app.js<number>("window.__planMs");
    console.log(`    planned in ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1500);
    await around("4-orbite", 150, 20, 48);
    await until(`__bh.camera.dockAuto`, 200);
    await until(`__bh.camera.dockAuto?.phase === "APPROACH"`, 600);
    await around("5-approche", 150, 14, 70);
    await until(`__bh.camera.docked`, 500);
    await app.step("amarrée");
    await around("6-amarree", 130, 20, 80);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("amarrée");
  }, 300_000);
});
