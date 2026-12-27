import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// A Shuttle's launch abandoned, in the game (PLAN-NAVETTE-HELICOPTERES N6f; src/shuttle/aborts.ts, src/controller/aborts.ts) — class: journey.
// By the card's own key an engine is lost: the alarm, the two flames left, then, the boosters gone, the guidance turns the whole stack about
// with its engines running, cuts them 70 km up, lets the tank go, pulls out of the fall and lands on Kennedy's runway. A second launch loses
// its engine at T+2 min 30 and lands in France, on Istres' real runway. A third, at T+4 min 20, goes once around the Earth and lands in New
// Mexico on its first pass. What it asserts: the alarm written, the aborts the card offers, each
// leg flown, the runway reached and stopped on, the craft whole, no page error. What it learns: passing, an abort flown whole in the page —
// its tiles, its weather, its card —; failing, which leg. The equations and the other cases: tests/shuttle-aborts*.test.ts.
// Shots and report.json in ABORTS_OUT (remote-results/shuttle-aborts).
// Steps: 1 la panne · 2 le demi-tour · 3 la chute, la finale · 4 la traversée · 5 le tour unique. Duration: ~3 min on the M1 Max.

const OUT = process.env.ABORTS_OUT ?? "remote-results/shuttle-aborts";
interface Row {
  t: number;
  h: number;
  v: number;
  g: number;
  /** the short final: its height over the ground and its way along the strip [m], its path and the one asked [rad] */
  agl?: number;
  along?: number;
  gam?: number;
  ref?: number;
  what: string;
}

describe.skipIf(!E2E)("a Shuttle's launch abandoned", () => {
  let app: App;
  const report: Record<string, Row[]> = {};
  /** the flight stepped until `cond` (page's), a frame drawn every two seconds of it; its figures kept */
  const until = async (cond: string, most: number, name: string) => {
    for (let left = most * 30; left > 0; left -= 900) {
      const r = await app.js<{ done: boolean; rows: Row[] }>(`(async () => { const c = __bh.camera, rows = [];
        const done = () => !!(${cond}) || !!c.airFlight.failure;
        for (let i = 0; i < 900 && !done(); i++) { __bh.step(1 / 30);
          const low = c.entryRun?.app?.agl < 300 && !c.ourLanded;
          if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r));
          if (i % (low ? 10 : 60) === 9 || i % 60 === 59) {
            const n = c.ascentNow(), L = c.airFlight.last, R = c.entryRun;
            rows.push({ t: +(c.shipTime ?? 0), h: Math.round(n?.height ?? L?.h ?? 0), v: Math.round(n?.speed ?? L?.speed ?? 0), g: +c.airFlight.g.toFixed(2),
              ...(low ? { agl: +R.app.agl.toFixed(1), along: Math.round(R.app.along), gam: +(R.app.gam ?? 0).toFixed(3), ref: +(R.app.gRef ?? 0).toFixed(3) } : {}),
              what: n ? n.stage + (n.abort ? "/" + n.abort.mode + "/" + n.abort.leg : "") : (R?.phase ?? "") + "/" + (R?.law?.pull ?? "") }); } }
        return { done: done(), rows }; })()`);
      (report[name] ??= []).push(...r.rows);
      if (r.done) break;
    }
    expect(await app.js<string | null>(`__bh.camera.airFlight.failure`)).toBeNull();
    // (which one was not reached)
    expect((await app.js<boolean>(`((c) => !!(${cond}))(__bh.camera)`)) ? "" : `${name}: ${cond}`).toBe("");
  };
  const view = async (name: string, o: { yaw?: number; pitch?: number; dist?: number; mount?: string } = {}) => {
    await app.js(`(() => { __bh.settings.shipMount = ${JSON.stringify(o.mount ?? "around")}; __bh.refresh(); __bh.step(1 / 60);
      Object.assign(__bh.camera.outside, { yaw: ${o.yaw ?? 90}, pitch: ${o.pitch ?? 4}, dist: ${o.dist ?? 150} });
      for (let i = 0; i < 80; i++) __bh.step(1 / 60); return 1; })()`);
    await app.settled(5000).catch(() => {});
    await app.shot(`${OUT}/${name}.png`);
  };
  const count = async () => {
    await app.js(`(() => { __bh.freeze(true); __bh.settings.shipMount = "around"; __bh.game.pad("start", { from: 31 }); return 1; })()`);
    await until(`c.ascent`, 60, "compte");
  };
  const landed = () =>
    app.js<{ site: string; along: number; across: number; sink: number }>(`(() => { const c = __bh.camera, s = c.entryLog.summary();
      return { site: c.entrySite?.name ?? "", along: s.touchdown.along, across: s.touchdown.across, sink: s.touchdown.sink }; })()`);

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      lang: "fr",
      width: 1440,
      height: 810,
      tiles: true,
    });
    app.steps(["la panne", "le demi-tour", "la chute, la finale", "la traversée", "le tour unique"]);
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k])`,
      90_000,
    );
    await app.settled(60_000).catch(() => {});
  }, 200_000);
  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify(report));
    app?.close();
    stopServer();
  });

  test("an engine lost by the card's key: the alarm, two flames, the way back", async () => {
    await app.step("la panne");
    await count();
    await until(`c.ascent.t > 25`, 60, "rtls");
    await app.click("[data-testid=pad-engine-out]");
    await app.waitFor(`(__bh.step(1 / 60), __bh.camera.ascent?.out)`, 5000);
    await until(`c.ascent.t > 27`, 5, "rtls");
    // (named where an alarm is: the strip, over any view)
    await app.waitFor(
      `(__bh.step(1 / 120), document.getElementById("alarm-strip")?.textContent ?? "").toUpperCase().includes("MOTEUR")`,
      8000,
    );
    const levels = await app.js<number[]>(`(() => { const o = new Float32Array(5); __bh.camera.ascentLevels(o); return [...o]; })()`);
    expect(levels.map((x) => x > 0)).toEqual([true, false, true, true, true]);
    await view("1-panne", { yaw: 160, pitch: -8, dist: 95 });
    await view("1b-panne-siege", { mount: "cockpit" });
    await app.step("le demi-tour");
    await until(`c.ascent.abort`, 120, "rtls");
    expect(await app.js<string>(`document.querySelector("[data-testid=pad-card]").textContent`)).toContain("Kennedy");
    expect(
      await app.js<string | null>(`document.querySelector("[data-testid=pad-abort-rtls]")?.getAttribute("aria-pressed") ?? null`),
    ).toBe("true");
    await until(`c.ascent.abort.leg === "turn"`, 330, "rtls");
    await until(`c.ascent.th > 1.75`, 10, "rtls");
    await view("2-demi-tour", { yaw: 90, pitch: 6, dist: 150 });
    await until(`c.ascent.abort.leg === "back" && c.ascent.now.v < 900`, 300, "rtls");
    await view("3-retour", { yaw: 60, pitch: 12, dist: 150 });
    await until(`!c.ascent`, 240, "rtls");
    await until(`c.loose[0]?.t > 4`, 20, "rtls");
    await view("4-reservoir", { yaw: 120, pitch: 10, dist: 110 });
  }, 170_000);

  test("the fall broken at two g, the glide, Kennedy's runway", async () => {
    await app.step("la chute, la finale");
    await until(`c.entryRun?.law?.pull === "load"`, 60, "rtls");
    await view("5-cabre", { yaw: 70, pitch: 4, dist: 70 });
    await until(`c.entryRun?.app?.final && c.entryRun.app.agl < 1500`, 400, "rtls");
    await view("6-finale", { yaw: 170, pitch: 10, dist: 80 });
    await until(`c.ourLanded`, 200, "rtls");
    const L = await landed();
    console.log("   ", JSON.stringify(L));
    expect(L.site).toContain("Kennedy");
    expect(L.along).toBeWithin(100, 1500);
    expect(Math.abs(L.across)).toBeLessThan(15);
    expect(L.sink).toBeLessThan(2);
    await view("7-pose", { yaw: 30, pitch: 5, dist: 70 });
  }, 170_000);

  test("another lost at T+2 min 30: across the Atlantic, Istres' runway", async () => {
    await app.step("la traversée");
    await app.js(`(() => { __bh.camera.newFlight?.(); __bh.camera.padPlace("lc39a"); __bh.step(1 / 30); return 1; })()`);
    await count();
    await until(`c.ascent.t > 150`, 180, "tal");
    expect(await app.js<string>(`__bh.game.pad("engine-out").said`)).toMatch(/moteur|engine/i);
    await until(`c.ascent.abort?.mode === "tal"`, 5, "tal");
    await until(`c.ascent?.cut != null`, 600, "tal");
    await view("8-extinction", { yaw: 100, pitch: 8, dist: 140 });
    await until(`c.entryRun?.app?.final && c.entryRun.app.agl < 1500`, 900, "tal");
    await view("9-istres", { yaw: 170, pitch: 10, dist: 80 });
    await until(`c.ourLanded`, 200, "tal");
    const L = await landed();
    console.log("   ", JSON.stringify(L));
    expect(L.site).toContain("Istres");
    expect(L.along).toBeWithin(100, 1500);
    expect(Math.abs(L.across)).toBeLessThan(15);
    expect(L.sink).toBeLessThan(2);
    await view("10-pose-istres", { yaw: 30, pitch: 5, dist: 70 });
  }, 200_000);

  test("another at T+4 min 20, once around by the card's key: the low orbit, the burn on the first pass, New Mexico", async () => {
    await app.step("le tour unique");
    await app.js(
      `(() => { __bh.camera.newFlight?.(); __bh.settings.autoWarp = false; __bh.camera.padPlace("lc39a"); __bh.step(1 / 30); return 1; })()`,
    );
    await count();
    await until(`c.ascent.t > 260`, 300, "aoa");
    await app.js(`(__bh.game.pad("engine-out"), __bh.step(1 / 30), 1)`);
    await app.click("[data-testid=pad-abort-aoa]");
    await until(`c.ascent.abort?.mode === "aoa"`, 5, "aoa");
    expect(await app.js<string>(`document.querySelector("[data-testid=pad-card]").textContent`)).toContain("White Sands");
    await until(`!c.ascent`, 600, "aoa");
    await until(`c.entryRun?.phase === "wait"`, 1100, "aoa");
    await view("11-tour-orbite", { yaw: 150, pitch: 14, dist: 60 });
    // (three quarters of a turn, coasted at the warp the game gives a coast)
    await app.js(`(__bh.settings.autoWarp = true, 1)`);
    await until(`c.entryRun?.app?.final && c.entryRun.app.agl < 1500`, 1500, "aoa");
    await view("12-white-sands", { yaw: 170, pitch: 10, dist: 80 });
    await until(`c.ourLanded`, 200, "aoa");
    const L = await landed();
    console.log("   ", JSON.stringify(L));
    expect(L.site).toContain("White Sands");
    expect(L.along).toBeWithin(100, 1500);
    expect(Math.abs(L.across)).toBeLessThan(15);
    expect(L.sink).toBeLessThan(2);
    await view("13-pose-white-sands", { yaw: 30, pitch: 5, dist: 70 });
    expect(app.cdp.errors).toEqual([]);
  }, 240_000);
});
