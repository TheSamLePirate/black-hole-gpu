import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The Space Shuttle's night landing at Kennedy (docs/PLAN-NAVETTE-HELICOPTERES.md N18): the runway lit as NASA lit it — the path lights and
// the ball-bar up the approach, the xenon lights behind the orbiter at the touchdown, its chute glowing in them —, flown by its autopilot
// from the glide's hand-over; what the lights cost, the same held frame with and without in turn.
// Class: contract. Learnt: the lights come on for the Shuttle's own runway end, light it at the touchdown, and what they cost.
// Writes remote-results/shuttle-night/ (SN_OUT names it). Duration: ~1 min on the M1 Max.
// Done when: down on the runway at under 2 m/s, lit; none by day; the shots taken; no page error.
const OUT = process.env.SN_OUT ?? "remote-results/shuttle-night";
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;

describe.skipIf(!E2E)("the Shuttle's night landing", () => {
  let app: App;
  /** the flight stepped until `cond` (page's) */
  const until = async (cond: string, most: number) => {
    for (let left = most * 30; left > 0; left -= 900) {
      const done = await app.js<boolean>(`(async () => { const c = __bh.camera; const done = () => !!(${cond}) || !!c.airFlight.failure;
        for (let i = 0; i < ${Math.min(left, 900)} && !done(); i++) { __bh.step(1 / 30); if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); }
        return done(); })()`);
      if (done) break;
    }
    expect(await app.js<string | null>(`__bh.camera.airFlight.failure`)).toBeNull();
    expect((await app.js<boolean>(`((c) => !!(${cond}))(__bh.camera)`)) ? "" : cond).toBe("");
  };
  const look = (mount: string, o: { yaw: number; pitch: number; dist: number }) =>
    app.js(`(() => { const c = __bh.camera; __bh.settings.shipMount = ${JSON.stringify(mount)}; __bh.refresh(); c.viewReset?.(); c.mountAnim = null;
      __bh.step(1 / 120); Object.assign(c.outside, ${JSON.stringify(o)}); c.mountAnim = null; return 1; })()`);
  /** a view as it is flown: a second and a half of its own time (held, the ground's depths are another view's) */
  const shot = async (name: string, o = { yaw: 40, pitch: 4, dist: 60 }, mount = "around") => {
    await look(mount, o);
    await app.js(`(__bh.freeze(false), 1)`);
    await Bun.sleep(1400);
    // (chosen while the game still showed the cockpit for a world on its way, the view goes back to the one before it: asked again)
    if ((await app.js<string>(`__bh.settings.shipMount`)) !== mount) {
      await look(mount, o);
      await Bun.sleep(1400);
    }
    await app.shot(`${OUT}/${name}.png`);
    await app.js(`(__bh.freeze(true), 1)`);
  };
  const lights = () =>
    app.js<{ level: number; glares: number; end: string | null }>(
      `({ level: __bh.renderer.runwayFlood?.level ?? 0, glares: __bh.renderer.combatGlares.length, end: __bh.camera.shuttle.runway })`,
    );
  const gpu = (off: boolean) =>
    app.js<number>(`(async () => { const R = __bh.renderer; R.prof.enabled = false; R.xenonOff = ${off}; const a = [], t0 = performance.now();
      while (performance.now() - t0 < 1000) { __bh.touch(); await new Promise(requestAnimationFrame); if (performance.now() - t0 > 300) a.push(__bh.game.perf({ gpu: true }).gpuFrameMs); }
      R.xenonOff = false; return a.sort((x, y) => x - y)[a.length >> 1]; })()`);

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Earth: the Space Shuttle, 340 km up")}`,
      lang: "fr",
      width: 1280,
      height: 720,
      tiles: true,
    });
    app.steps(["la finale", "le toucher", "le coût", "le jour"]);
    await app.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.meshes.shuttle`, 90_000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the final: the path lights, the ball and the bar ahead", async () => {
    await app.step("la finale");
    await app.js(
      `(() => { __bh.freeze(true); __bh.settings.weather = "fair"; __bh.game.setDate("2026-06-21T04:30:00Z"); __bh.game.glideTo("Kennedy"); return 1; })()`,
    );
    await until(`c.entryRun?.app?.final && c.entryRun.app.agl < 2000`, 500);
    await shot("1-finale", undefined, "cockpit");
    const L = await lights();
    expect(L.end).toStartWith("Kennedy");
    expect(L.level).toBe(1);
    expect(L.glares).toBeGreaterThan(30);
    await until(`c.entryRun?.app?.agl < 250`, 60);
    await shot("2-boule-et-barre", undefined, "cockpit");
  }, 120_000);

  test("the touchdown in the xenon lights, the chute", async () => {
    await app.step("le toucher");
    await until(`c.entryRun?.app?.agl < 12`, 60);
    await shot("3-arrondi");
    await shot("4-au-dessus-de-la-piste", { yaw: 90, pitch: 3, dist: 70 });
    await shot("5-toucher", { yaw: 160, pitch: 7, dist: 70 });
    await until(`c.shuttle.chute === "full"`, 20);
    const lit = await app.js<number[]>(`__bh.renderer.runwayFlood.onCraft`);
    expect(Math.min(...lit)).toBeGreaterThan(0.5);
    await shot("6-parachute", { yaw: 60, pitch: 6, dist: 90 });
    // (the strip either side black: no town's light on the service road beside the runway — trace.wgsl runwayDark)
    await shot("6b-bande-de-piste", { yaw: 45, pitch: 9, dist: 110 });
    await shot("7-devant", { yaw: 180, pitch: 6, dist: 60 });
    const T = await app.js<{ sink: number; across: number }>(`__bh.camera.entryLog.summary().touchdown`);
    expect(T.sink).toBeLessThan(2);
    expect(Math.abs(T.across)).toBeLessThan(15);
  }, 90_000);

  test("what they cost: the same frame with and without", async () => {
    await app.step("le coût");
    await app.js(`(Object.assign(__bh.settings, { fpsCap: "off", dynamicResolution: false }), 1)`);
    await look("around", { yaw: 170, pitch: 7, dist: 70 });
    await gpu(false);
    const on: number[] = [],
      off: number[] = [];
    for (let k = 0; k < 8; k++) for (const o of k % 2 ? [true, false] : [false, true]) (o ? off : on).push(await gpu(o));
    console.log(
      `    avec ${on.map((x) => x.toFixed(1))} · sans ${off.map((x) => x.toFixed(1))} · écart ${(med(on) - med(off)).toFixed(2)} ms`,
    );
    await Bun.write(`${OUT}/cost.json`, JSON.stringify({ on, off }));
    expect(med(on) - med(off)).toBeLessThan(4);
  }, 60_000);

  test("by day: the path lights alone; stopped, the same end", async () => {
    await app.step("le jour");
    const end = (await lights()).end;
    await until(`c.ourLanded`, 90);
    expect((await lights()).end).toBe(end);
    await app.js(`(() => { __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.glideTo("Kennedy"); return 1; })()`);
    await until(`c.entryRun?.app?.final && c.entryRun.app.agl < 1200`, 500);
    await shot("8-jour", undefined, "cockpit");
    const L = await lights();
    expect(L.level).toBe(0);
    expect(L.glares).toBeGreaterThan(20);
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);
});
