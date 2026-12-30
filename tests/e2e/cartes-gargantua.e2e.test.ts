import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The chart of Gargantua's worlds (docs/PLAN-CARTES-AAA.md C7), one page, no network for the maps: the Ranger down at Brand's camp on
// Edmunds (its relief, the camp's height under the pointer the ground's own), the planet wide (its seas), on foot there; down on Miller: the
// walls of water drawn, the next one's time counting down with the scene's clock; down on Mann. Class: contract. Duration: ~1 min.

describe.skipIf(!E2E)("the chart of Gargantua's worlds", () => {
  let a: App;
  const shots = process.env.E2E_SHOTS;
  const shot = async (n: string) => shots && a.shot(`${shots}/${n}.png`);
  type St = { body: string; lat: number; lon: number; complete: boolean; paintMs: number; drawMs: number; rangeKm: number };
  const st = () => a.js<St>(`__bh.flight.hud.tacMap.state()`);
  const range = (km: number) => a.js(`(__bh.flight.hud.tacMap.apply({ follow: true, rangeKm: ${km} }), 1)`);
  const drawn = async () => {
    await Bun.sleep(700);
    await a.waitFor(`__bh.flight.hud.tacMap.state().complete`, 30_000);
    await Bun.sleep(400);
  };
  const down = async (body: string, lat: number, lon: number) => {
    await a.js(`(() => { __bh.game.land("${body}", ${lat}, ${lon}); for (let i = 0; i < 10; i++) __bh.step(1 / 30); return 1; })()`);
    await a.waitFor(`__bh.flight.hud.tacMap.state().body === "${body}"`, 20_000);
  };

  beforeAll(async () => {
    a = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis" });
    await a.js(`(() => { __bh.settings.traffic = false; __bh.settings.vessel = "ranger"; return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
  }, 300_000);
  afterAll(() => {
    a?.close();
    stopServer();
  });

  test("Edmunds: the camp and its canyons, the planet and its seas; on foot", async () => {
    await down("edmunds", -4, 123);
    await a.click("[data-testid=map-full]");
    await a.click("[data-testid=map-tab-tac]");
    await range(30);
    await drawn();
    const s = await st();
    console.log(`  ${JSON.stringify(s)}`);
    expect(Math.hypot(s.lat + 4, s.lon - 123)).toBeLessThan(0.3);
    await shot("40-edmunds-camp");
    await range(4000);
    await drawn();
    await shot("41-edmunds-monde");
    await a.click("[data-testid=map-full]");
    const why = await a.js<string | null>(`__bh.camera.character.start("edmunds", -4.1, 123.1) ?? null`);
    expect(why).toBeNull();
    await a.waitFor(`document.querySelector("[data-testid=foot-minimap]").dataset.chart === "true"`, 15_000);
    await Bun.sleep(2500);
    await shot("42-edmunds-a-pied");
    await a.js(`(__bh.camera.character.stop(), 1)`);
  }, 120_000);

  test("Miller: its walls of water, the next one's time; Mann's ice", async () => {
    await down("miller", 0, 20);
    if (!(await a.js<boolean>(`document.body.classList.contains("map-open")`))) await a.click("[data-testid=map-full]");
    await a.click("[data-testid=map-tab-tac]");
    await range(1500);
    await drawn();
    await shot("43-miller");
    const cell = () =>
      a.js<string>(
        `[...document.querySelectorAll(".jm-cell")].find((e) => /WAVE/.test(e.textContent))?.querySelector("b").textContent ?? ""`,
      );
    const said = await cell();
    console.log(`  the next wave: ${said}`);
    expect(said).toMatch(/min|h/);
    await down("mann", 12, -35);
    await range(25);
    await drawn();
    expect((await st()).body).toBe("mann");
    expect(await cell()).toBe("");
    await shot("44-mann");
    const m = await st();
    console.log(`  a tile painted in ${m.paintMs.toFixed(0)} ms, the map drawn in ${m.drawMs.toFixed(1)} ms`);
    expect(a.cdp.errors).toEqual([]);
  }, 120_000);
});
