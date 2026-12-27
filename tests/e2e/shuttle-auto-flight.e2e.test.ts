import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The Shuttle's whole trip in two choices, watched in the page (docs/PLAN-NAVETTE-HELICOPTERES.md, N35, N37) — class: journey. From pad 39A « To the
// ISS », then « Home »: every stage in its order, the strip's words with it, a picture of each; docked; stopped on a runway, nothing broken;
// no page error. The same flight without a page: tests/shuttle-auto.test.ts, tests/shuttle-mission.test.ts. Shots and the
// stages' times in remote-results/shuttle-auto-flight/. Duration: ~8 min on the M1 Max.
const OUT = "remote-results/shuttle-auto-flight";

describe.skipIf(!E2E)("the Shuttle's whole trip by itself", () => {
  let app: App;
  const seen: { stage: string; say: string; at: number }[] = [];
  let clock = 0;
  /** Stepped at 30 a second, 20 s of the player's at a time, until the plan is over; each new stage told and shot. */
  const fly = async (most: number) => {
    const from = clock;
    while (clock - from < most) {
      const r = await app.js<{
        stage: string;
        say: string;
        over: boolean;
        s: number;
      }>(`(async () => { const c = __bh.camera, was = c.shuttleAuto?.stage;
        let i = 0; for (; i < 600 && c.shuttleAuto && c.shuttleAuto.stage === was; i++) { __bh.step(1 / 30); if (i % 90 === 89) await new Promise((r) => requestAnimationFrame(r)); }
        return { stage: c.shuttleAuto?.stage ?? "", say: c.shuttleAuto?.say ?? "", over: !c.shuttleAuto, s: i / 30 }; })()`);
      clock += r.s;
      if (r.over) return;
      if (seen.at(-1)?.stage !== r.stage) {
        seen.push({ stage: r.stage, say: r.say, at: Math.round(clock) });
        console.log(`    ${Math.round(clock)} s: ${r.stage} — ${r.say}`);
        // (some seconds into it: the picture of the stage, not of its first instant)
        await app.js(
          `(async () => { for (let i = 0; i < 180; i++) { __bh.step(1 / 30); if (i % 30 === 29) await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
        );
        clock += 6;
        await app.shot(`${OUT}/${String(seen.length).padStart(2, "0")}-${r.stage}.png`);
      }
    }
    throw new Error(`not over in ${most} s of the player's: ${JSON.stringify(seen.at(-1))}`);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      ...{ lang: "fr", width: 1440, height: 810, tiles: true },
    });
    app.steps(["vers l'ISS", "amarrée", "le retour", "arrêtée"]);
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k])`,
      60_000,
    );
    await app.settled(120_000);
    await app.js(`(__bh.freeze(true), 1)`);
  }, 300_000);
  afterAll(async () => {
    await Bun.write(`${OUT}/stages.json`, JSON.stringify(seen, null, 1));
    app?.close();
    stopServer();
  });

  test("« To the ISS »: from the pad to the latches", async () => {
    await app.step("vers l'ISS");
    expect(await app.js<string>(`__bh.game.auto("iss").said`)).toMatch(/Jusqu'à l'ISS/);
    await fly(4500);
    await app.shot(`${OUT}/amarree.png`);
    expect(await app.js<boolean>(`!!__bh.camera.docked`)).toBe(true);
    await app.step("amarrée");
  }, 600_000);

  test("« Home »: from the station to a stop on a runway", async () => {
    await app.step("le retour");
    // (its hull never against the station's as it leaves: it wedged there, sliding out aside, 27 Dec 2026)
    await app.js(
      `(() => { const c = __bh.camera, f = c.onPilotMessage; window.__hits = []; c.onPilotMessage = (m, ...r) => { if (/^Contact/.test(m)) window.__hits.push(m); return f?.(m, ...r); }; return 1; })()`,
    );
    expect(await app.js<string>(`__bh.game.auto("home").said`)).toMatch(/Rentrer/);
    await fly(4500);
    await app.shot(`${OUT}/arretee.png`);
    expect(await app.js<unknown[]>(`[__bh.camera.airFlight.failure, !!__bh.camera.ourLanded]`)).toEqual([null, true]);
    expect(await app.js<string[]>("window.__hits")).toEqual([]);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("arrêtée");
  }, 900_000);
});
