import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// The game's chart on the crew's console and under the drone (docs/PLAN-CARTES-AAA.md C7), one page: an F-35 in the Alps, a tablet joined —
// its map painted by the worker of the site, the terrain at the craft's height warned of, its panels —; the Ranger down on the Moon: the
// Moon's chart on the tablet; a drone up over a town: its map in the corner and full screen. Class: contract. Duration: ~1 min.

describe.skipIf(!E2E)("the crew's and the drone's maps", () => {
  let a: App;
  let crew: CrewFrame;
  const shots = process.env.E2E_SHOTS;
  const shot = async (n: string) => shots && a.shot(`${shots}/${n}.png`);
  type Map = { body: string; complete: boolean; warn: { alt: number; agl: number } | null; worker: boolean; paintMs: number };
  const drawn = async (body: string): Promise<Map> => {
    await a.waitFor(crew.w(`(() => { const m = __crew.map(); return !!m && m.body === "${body}" && m.complete; })()`), 45_000);
    await Bun.sleep(600);
    const m = await crew.js<Map>("__crew.map()");
    console.log(`  ${JSON.stringify(m)}`);
    return m;
  };

  beforeAll(async () => {
    a = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await a.js(`(() => { Object.assign(__bh.settings, { vessel: "f35", traffic: false }); __bh.net.setName("Ana"); return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await a.js(`(() => { __bh.game.flyAt(45.9, 6.55, 3200, 80, 200); const c = __bh.camera;
      if (c.jetModes.alt === null) c.jetToggle("ap"); if (c.jetModes.spd === null) c.jetToggle("athr"); return 1; })()`);
    await a.js(`__bh.net.create("Cartes")`);
    await a.waitFor(`!!__bh.net.net?.room`, 20_000);
    crew = new CrewFrame(a);
    await crew.open(await a.js<string>(`__bh.net.net.room.code`), "Zoé", { w: 1180, h: 820 });
    await a.waitFor(crew.w("!!__crew.model.own()?.snapshot"), 30_000);
  }, 300_000);
  afterAll(() => {
    a?.close();
    stopServer();
  });

  test("the tablet's map in the Alps: the game's chart, painted off the page, the relief warned of; its panels", async () => {
    await crew.js(`(__crew.setView("map"), __crew.views.zoom = 10, __crew.views.request(), 1)`);
    const m = await drawn("earth");
    expect(m.worker).toBe(true);
    expect(m.warn!.alt).toBeGreaterThan(2500);
    await shot("50-equipage-carte");
    await crew.js(`(__crew.views.zoom = 5, __crew.views.request(), 1)`);
    await drawn("earth");
    await shot("51-equipage-europe");
    await Bun.sleep(2500);
    await shot("51b");
    await crew.js(`(__crew.setView("dash"), 1)`);
    await Bun.sleep(1500);
    await shot("52-equipage-tableau");
  }, 90_000);

  test("on the Moon: the Moon's chart, nothing warned of on the ground", async () => {
    await a.js(`(() => { __bh.settings.vessel = "ranger"; return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
    await a.js(`(() => { __bh.game.land("moon", 0.674, 23.473); for (let i = 0; i < 10; i++) __bh.step(1 / 30); return 1; })()`);
    await a.waitFor(crew.w(`__crew.model.own()?.body === "moon"`), 20_000);
    await crew.js(`(__crew.setView("map"), __crew.views.zoom = 8, __crew.views.request(), 1)`);
    const m = await drawn("moon");
    expect(m.warn).toBeNull();
    await shot("53-equipage-lune");
  }, 90_000);

  test("a drone over a town: its map in the corner, full screen", async () => {
    await a.js(`(document.querySelector("#${crew.id}").remove(), 1)`);
    await a.js(`(__bh.game.land("earth", 45.8995, 6.1285), 1)`);
    await a.js(`(() => { __bh.settings.vessel = "h145"; return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "h145" && !!__bh.camera.heliNow()`, 40_000);
    const until = Date.now() + 45_000;
    for (let why = await a.js<string | null>(`__bh.drone.fly()`); why; why = await a.js<string | null>(`__bh.drone.fly()`)) {
      expect([why, Date.now() < until]).toEqual([why, true]);
      await Bun.sleep(1000);
    }
    await a.waitFor(`document.querySelector("[data-testid=drone-map]")?.getBoundingClientRect().width > 0`, 15_000);
    await Bun.sleep(3000);
    await shot("54-drone-coin");
    await a.press("KeyM", "m");
    await a.waitFor(`document.querySelector("[data-testid=drone-map]").classList.contains("big")`, 5000);
    await Bun.sleep(2500);
    expect(await a.js<string>(`document.querySelector(".dosd-map-credit").textContent`)).toContain("OpenFreeMap");
    await shot("55-drone-plein-ecran");
  }, 150_000);
});
