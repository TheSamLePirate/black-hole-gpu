import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// Two of a Shuttle's engines lost, no runway in reach: its crew bails out, in the game (PLAN-NAVETTE-HELICOPTERES N24; src/controller/ascent.ts,
// aborts.ts, bailout.ts) — class: journey. The card's own key loses one engine, then another at T+2 min 30: up on the last one, the half roll,
// the tank let go, the pull-up; under 9 km the hatch blown and the pole out, the seven gone one after another, their canopies, the sea, the
// debrief. What it asserts: the alarm and the card, one flame left, the crew gone by itself, each part drawn, the seven down in the water, the
// debrief written with its figures, no page error. What it learns: passing, the whole way out seen; failing, which moment. The glide, the
// order and the runways reached: tests/shuttle-bailout.test.ts, tests/shuttle-aborts-landing.test.ts.
// Shots and report.json in BAILOUT_OUT (remote-results/shuttle-bailout).
// Steps: 1 deux moteurs · 2 la chute · 3 le saut · 4 la mer, le bilan. Duration: ~1 min 30 on the M1 Max.

const OUT = process.env.BAILOUT_OUT ?? "remote-results/shuttle-bailout";

describe.skipIf(!E2E)("a Shuttle's crew bails out", () => {
  let app: App;
  const report: unknown[] = [];
  /** the flight stepped until `cond` (page's), a frame drawn every second of it */
  const until = async (cond: string, most: number, name: string) => {
    for (let left = most * 30; left > 0; left -= 900) {
      const done = await app.js<boolean>(`(async () => { const c = __bh.camera, done = () => !!(${cond}) || !!c.airFlight.failure;
        for (let i = 0; i < 900 && !done(); i++) { __bh.step(1 / 30); if (i % 30 === 29) await new Promise((r) => requestAnimationFrame(r)); }
        return done(); })()`);
      if (done) break;
    }
    expect(await app.js<string | null>(`__bh.camera.airFlight.failure`)).toBeNull();
    expect((await app.js<boolean>(`((c) => !!(${cond}))(__bh.camera)`)) ? "" : `${name}: ${cond}`).toBe("");
  };
  const view = async (name: string, o?: { yaw: number; pitch: number; dist: number }) => {
    if (o)
      await app.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh(); __bh.step(1 / 60);
        Object.assign(__bh.camera.outside, ${JSON.stringify(o)}); for (let i = 0; i < 40; i++) __bh.step(1 / 60); return 1; })()`);
    await app.settled(5000).catch(() => {});
    await app.shot(`${OUT}/${name}.png`);
  };
  const info = () => app.js<Record<string, unknown> & { crew: { out: number; canopies: number; down: number } }>(`__bh.camera.ejectInfo()`);

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      lang: "fr",
      width: 1440,
      height: 810,
      tiles: true,
    });
    app.steps(["deux moteurs", "la chute", "le saut", "la mer, le bilan"]);
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k])`,
      60_000,
    );
    await app.settled(60_000).catch(() => {});
  }, 200_000);
  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify(report));
    app?.close();
    stopServer();
  });

  test("two engines lost by the card's key: the alarm, one flame, up and half rolled", async () => {
    await app.step("deux moteurs");
    await app.js(`(() => { __bh.freeze(true); __bh.settings.shipMount = "around"; __bh.game.pad("start", { from: 31 }); return 1; })()`);
    await until(`c.ascent && c.ascent.t > 150`, 200, "montée");
    for (const n of [1, 2]) {
      await app.click("[data-testid=pad-engine-out]");
      await app.waitFor(`(__bh.step(1 / 60), __bh.camera.ascentNow()?.enginesOut.length === ${n})`, 5000);
    }
    await until(`c.ascent.abort?.mode === "contingency"`, 5, "abandon");
    await app.waitFor(
      `(__bh.step(1 / 120), document.getElementById("alarm-strip")?.textContent ?? "").toUpperCase().includes("DEUX MOTEURS")`,
      8000,
    );
    await app.waitFor(
      `(__bh.step(1 / 120), document.querySelector("[data-testid=pad-card]").textContent.includes("dernier moteur"))`,
      5000,
    );
    expect(await app.js<boolean>(`!!document.querySelector("[data-testid=pad-engine-out]")`)).toBe(false);
    const levels = await app.js<number[]>(`(() => { const o = new Float32Array(5); __bh.camera.ascentLevels(o); return [...o]; })()`);
    expect(levels.map((x) => x > 0)).toEqual([true, false, false, false, false]);
    await view("1-un-moteur", { yaw: 150, pitch: -6, dist: 95 });
    await until(`c.ascent.t > c.ascent.abort.from + 60`, 70, "demi-tonneau");
    await view("2-sur-le-ventre", { yaw: 80, pitch: 8, dist: 110 });
  }, 170_000);

  test("the tank let go, the pull-up, the glide", async () => {
    await app.step("la chute");
    await until(`!c.ascent`, 240, "réservoir");
    await until(`c.loose[0]?.t > 3`, 20, "réservoir");
    await view("3-reservoir", { yaw: 110, pitch: 10, dist: 110 });
    await until(`c.entryRun?.law?.pull === "load"`, 90, "ressource");
    await view("4-ressource", { yaw: 70, pitch: 4, dist: 70 });
  }, 170_000);

  test("under 9 km: the hatch, the pole, the seven gone one after another", async () => {
    await app.step("le saut");
    await until(`c.ejection`, 400, "saut");
    await app.waitFor(`["bo-fall", "bo-chute", "bo-water", "bo-pole", "bo-hatch"].every((k) => __bh.renderer.ship.meshes[k])`, 10_000);
    await until(`c.ejection.t > 2.6`, 5, "panneau");
    await app.settled(5000).catch(() => {});
    await view("5-panneau");
    await until(`c.ejectInfo().crew.out >= 1 && c.ejection.bail.crew[0].t > 0.5`, 20, "le premier");
    await view("6-premier");
    await app.js(`(() => { Object.assign(__bh.camera.outside, { yaw: 70, pitch: 3, dist: 17 }); return 1; })()`);
    await until(`c.ejectInfo().crew.out >= 2 && c.ejection.bail.crew[1].t > 0.25`, 20, "la perche");
    await view("7-perche");
    report.push(await info());
    await until(`c.ejectInfo().phase === "fall" && c.ejection.onPilot`, 90, "le commandant");
    await until(`c.ejectInfo().t > 5`, 10, "sa chute");
    await view("8-chute");
  }, 170_000);

  test("their canopies, the sea, the debrief", async () => {
    await app.step("la mer, le bilan");
    await until(`c.ejectInfo().phase === "chute"`, 90, "voile");
    await view("9-voile");
    await until(`c.ejectInfo().agl < 150`, 400, "la mer");
    await view("10-presque");
    await until(`c.ejectInfo().phase === "landed"`, 90, "à l'eau");
    await until(`c.ejection.offered`, 20, "bilan");
    const I = await info();
    report.push(I);
    console.log("   ", JSON.stringify(I));
    expect(I.crew).toMatchObject({ out: 7, canopies: 7, down: 7 });
    expect(I.water).toBe(true);
    await app.waitFor(`document.querySelector(".craft-lost")?.textContent.includes("ÉQUIPAGE")`, 10_000);
    expect(await app.js<string>(`document.querySelector(".craft-lost").textContent`)).toContain("7 sortis, 7 voiles");
    await view("11-bilan");
    expect(app.cdp.errors).toEqual([]);
  }, 170_000);
});
