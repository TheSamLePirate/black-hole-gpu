import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The maps on foot (docs/PLAN-CARTES-AAA.md C7), real input, one page: at the Eiffel Tower, the minimap on the chart (its streets), M: the
// chart over the whole screen, a place clicked and walked to — on the compass, the card, the minimap —, the goal forgotten, « stand there »;
// then the Moon's chart; then Ceres, that has none: the ground's own picture, as before (the negative witness).
// Class: contract. Duration: ~1 min. (E2E_SHOTS=<dir>.)

describe.skipIf(!E2E)("the maps on foot", () => {
  let a: App;
  const shots = process.env.E2E_SHOTS;
  const shot = async (n: string) => shots && a.shot(`${shots}/${n}.png`);
  type St = { body: string; lat: number; lon: number; rangeKm: number; follow: boolean; complete: boolean; drawMs: number };
  const st = () => a.js<St>(`__bh.flight.hud.tacMap.state()`);
  const place = () => a.js<{ body: string; lat: number; lon: number }>(`__bh.camera.character.place()`);
  const mini = () => a.js<string>(`document.querySelector("[data-testid=foot-minimap]").dataset.chart ?? ""`);
  const metres = (p: { lat: number; lon: number }, q: { lat: number; lon: number }) =>
    Math.hypot((p.lat - q.lat) * 111_200, (p.lon - q.lon) * 111_200 * Math.cos((p.lat * Math.PI) / 180));
  const stand = async (body: string, lat: number, lon: number) => {
    const why = await a.js<string | null>(`__bh.camera.character.start("${body}", ${lat}, ${lon}) ?? null`);
    expect(why).toBeNull();
    await a.waitFor(
      `__bh.camera.character.place()?.body === "${body}" && !document.querySelector("[data-testid=foot-hud]").hidden`,
      30_000,
    );
  };

  beforeAll(async () => {
    a = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: true });
    await a.js(`(__bh.settings.traffic = false, 1)`);
    await stand("earth", 48.8567, 2.2972);
  }, 300_000);
  afterAll(() => {
    a?.close();
    stopServer();
  });

  test("the minimap: the chart about the walker", async () => {
    await a.waitFor(`document.querySelector("[data-testid=foot-minimap]").dataset.chart === "true"`, 10_000);
    // (a point of the disc painted: not the bare ground alone)
    await a.waitFor(
      `(() => { const c = document.querySelector(".fh-chart"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        const s = new Set(); for (let i = 0; i < d.length; i += 404) s.add((d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3)); return s.size > 24; })()`,
      45_000,
    );
    await Bun.sleep(1200);
    await shot("30-pied-paris");
  }, 90_000);

  test("M: the chart on the walker; a place walked to, on the compass and the card; forgotten; stood at", async () => {
    await a.press("KeyM", "m");
    await a.waitFor(`document.body.classList.contains("map-open")`, 5000);
    await a.waitFor(`__bh.flight.hud.tacMap.state().complete`, 45_000);
    const p = await place(),
      s = await st();
    console.log(`  ${JSON.stringify(s)}`);
    expect(s.body).toBe("earth");
    expect(metres(p, s)).toBeLessThan(400);
    expect(s.rangeKm).toBeLessThan(1);
    // (neither the craft's computer nor its plan)
    expect(
      await a.js<boolean>(
        `!!document.querySelector(".fc-root")?.checkVisibility() || !!document.querySelector(".jm-side")?.checkVisibility()`,
      ),
    ).toBe(false);
    await shot("31-pied-carte");
    // 120 m east: clicked, walked to
    const to = { lat: p.lat, lon: p.lon + 120 / (111_200 * Math.cos((p.lat * Math.PI) / 180)) };
    const click = async () => {
      const q = await a.js<{ x: number; y: number }>(`__bh.flight.hud.tacMap.screenOf(${to.lat}, ${to.lon})`);
      await a.mouse("move", q.x, q.y);
      await a.mouse("down", q.x, q.y);
      await a.mouse("up", q.x, q.y);
      await a.waitFor(`!document.querySelector("[data-testid=jm-card]").hidden`, 3000);
    };
    await click();
    await a.click("[data-testid=jm-walk]");
    await Bun.sleep(500);
    await shot("32-pied-but");
    expect(await a.js<string>(`document.querySelector(".jm-cell.next b").textContent`)).toMatch(/1[12]\d m|0\.1/);
    await a.press("Escape", "Escape");
    await a.waitFor(`!document.body.classList.contains("map-open")`, 5000);
    await a.waitFor(`document.querySelector(".fh-goal b").checkVisibility()`, 3000);
    const said = await a.js<string>(`document.querySelector(".fh-goal b").textContent`);
    console.log(`  the goal, on foot: ${said}`);
    expect(said).toMatch(/^1[12]\d m · 0(89|90|91)° E/);
    await Bun.sleep(400);
    await shot("33-pied-but-boussole");
    // forgotten, then stood there: the walker moved, the map with them
    await a.press("KeyM", "m");
    await a.waitFor(`document.body.classList.contains("map-open")`, 5000);
    await Bun.sleep(400);
    await click();
    await a.click("[data-testid=jm-forget]");
    await Bun.sleep(300);
    expect(await a.js<boolean>(`!!document.querySelector(".jm-cell.next")`)).toBe(false);
    await click();
    await a.click("[data-testid=jm-stand]");
    await Bun.sleep(1500);
    expect(metres(await place(), to)).toBeLessThan(15);
    await a.press("KeyM", "m");
    await a.waitFor(`!document.body.classList.contains("map-open")`, 5000);
  }, 120_000);

  test("on the Moon: its chart; on Ceres: the ground's own picture", async () => {
    await stand("moon", 0.674, 23.473);
    await a.waitFor(`document.querySelector("[data-testid=foot-minimap]").dataset.chart === "true"`, 10_000);
    await a.press("KeyM", "m");
    await a.waitFor(`__bh.flight.hud.tacMap.state().body === "moon" && __bh.flight.hud.tacMap.state().complete`, 45_000);
    await shot("34-pied-lune");
    await a.press("KeyM", "m");
    await a.waitFor(`!document.body.classList.contains("map-open")`, 5000);
    await stand("ceres", 10, 20);
    await a.waitFor(`document.querySelector("[data-testid=foot-minimap]").dataset.chart === "false"`, 10_000);
    expect(await mini()).toBe("false");
    await a.press("KeyM", "m");
    await a.waitFor(`!!document.querySelector(".fl-mapbody [data-testid=local-ground-map]")?.checkVisibility()`, 5000);
    await shot("35-pied-ceres");
    expect(a.cdp.errors).toEqual([]);
  }, 120_000);
});
