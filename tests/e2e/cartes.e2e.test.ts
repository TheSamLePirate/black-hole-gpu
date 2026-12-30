import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The maps (docs/PLAN-CARTES-AAA.md), real input, one page: the F-35's chart in the panel (its range by the speed, the craft called back
// after a drag) and over the whole screen (M: the plan beside, a place clicked and added to the plan, a search, the grounds), the globe and
// the planisphere (zoomed, the chart at their end), then the Ranger in orbit (the ground track on the chart, the 3D map).
// Duration: ~4 min. (E2E_SHOTS=<dir>: each map.)

describe.skipIf(!E2E)("the maps", () => {
  let a: App;
  const shots = process.env.E2E_SHOTS;
  const shot = async (n: string) => shots && a.shot(`${shots}/${n}.png`);
  const st = () =>
    a.js<{
      lat: number;
      lon: number;
      rangeKm: number;
      follow: boolean;
      auto: boolean;
      base: string;
      complete: boolean;
      drawMs: number;
      worker: boolean;
    }>(`__bh.flight.hud.tacMap.state()`);
  const box = (sel: string) =>
    a.js<{ x: number; y: number; w: number; h: number }>(
      `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`,
    );
  const drawn = () => a.waitFor(`__bh.flight.hud.tacMap.state().complete`, 45_000);

  beforeAll(async () => {
    a = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await a.js(`(() => { __bh.settings.vessel = "f35"; __bh.settings.traffic = false; return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await a.js(`(() => { __bh.game.flyAt(45.9, 6.55, 3200, 80, 200); const c = __bh.camera;
      if (c.jetModes.alt === null) c.jetToggle("ap"); if (c.jetModes.spd === null) c.jetToggle("athr"); return 1; })()`);
    await a.waitFor(`!!document.querySelector("[data-testid=jetmap]")?.getBoundingClientRect().width`, 20_000);
  }, 300_000);
  afterAll(() => {
    a?.close();
    stopServer();
  });

  test("the panel's: complete, its range by the speed; dragged it stays, called back it follows", async () => {
    await drawn();
    await shot("1-panneau");
    const s0 = await st();
    console.log(`  ${JSON.stringify(s0)}`);
    expect(s0.follow).toBe(true);
    // (its tiles painted by chart-worker.js, not by the page in its place)
    expect(s0.worker).toBe(true);
    const m = await box("[data-testid=jetmap]");
    const cx = m.x + m.w / 2,
      cy = m.y + m.h / 2;
    await a.mouse("move", cx, cy);
    await a.mouse("down", cx, cy);
    for (let k = 1; k <= 6; k++) await a.mouse("move", cx - 10 * k, cy + 4 * k);
    await a.mouse("up", cx - 60, cy + 24);
    await Bun.sleep(400);
    expect((await st()).follow).toBe(false);
    await a.click("[data-testid=jm-me]");
    await Bun.sleep(400);
    expect((await st()).follow).toBe(true);
  }, 90_000);

  test("the whole screen: a place clicked and added to the plan, the search, the grounds", async () => {
    await a.js(`(() => { __bh.camera.nav.route.wps.length = 0; __bh.camera.routeChanged(); return 1; })()`);
    await a.click("[data-testid=map-full]");
    await a.waitFor(`document.body.classList.contains("map-open")`, 5000);
    await a.js(`(() => { __bh.flight.hud.tacMap.setRange(40); return 1; })()`);
    await Bun.sleep(500);
    await drawn();
    await a.mouse("move", 1050, 420);
    await a.mouse("down", 1050, 420);
    await a.mouse("up", 1050, 420);
    await a.waitFor(`!document.querySelector("[data-testid=jm-card]").hidden`, 5000);
    await shot("2-plein-ecran-lieu");
    await a.click("[data-testid=jm-add-place]");
    await a.waitFor(`__bh.camera.nav.route.wps.length === 2`, 5000);
    await a.js(
      `(() => { const f = document.querySelector("[data-testid=jm-find]"); f.focus(); f.value = "LSGG"; f.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`,
    );
    await a.waitFor(`/LSGG/.test(document.querySelector(".jm-hit")?.textContent ?? "")`, 15_000);
    await a.click(".jm-hit");
    await a.waitFor(`/LSGG/.test(document.querySelector("[data-testid=jm-card]").textContent)`, 5000);
    await Bun.sleep(900);
    const s = await st();
    expect(Math.abs(s.lat - 46.24)).toBeLessThan(0.05);
    await drawn();
    await shot("3-recherche-lsgg");
    await a.click("[data-testid=jm-add]");
    await a.waitFor(`__bh.camera.nav.route.wps.length === 3`, 10_000);
    await a.click("[data-testid=jm-me]");
    await a.click("[data-testid=jm-layers]");
    await a.click("[data-testid=jm-base-satellite]");
    await Bun.sleep(300);
    await drawn();
    await shot("4-satellite");
    await a.click("[data-testid=jm-base-night]");
    await a.click("[data-testid=jm-layers]");
    await a.click("[data-testid=jm-prof]");
    await drawn();
    await shot("5-profil");
    await a.click("[data-testid=jm-prof]");
    const ms = await a.js<number[]>(
      `(async () => { const o = []; for (let k = 0; k < 40; k++) { o.push(__bh.flight.hud.tacMap.state().drawMs); await new Promise((r) => setTimeout(r, 50)); } return o.sort((x, y) => x - y); })()`,
    );
    // (the page's rate under the full-screen map: the scene behind it hardly drawn)
    const fps = await a.js<number>(
      `new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => (performance.now() - t0 > 3000 ? r(n / 3) : (n++, requestAnimationFrame(f))); f(); })`,
    );
    console.log(`  the page under the map: ${fps.toFixed(1)} images/s`);
    console.log(`  a drawing over the whole screen: median ${ms[20]!.toFixed(2)} ms, worst ${ms[39]!.toFixed(2)} ms`);
  }, 180_000);

  test("the globe and the planisphere: zoomed; the chart at their end", async () => {
    await a.click("[data-testid=map-tab-globe]");
    await Bun.sleep(1500);
    await shot("6-globe");
    await a.click("[data-testid=map-tab-map]");
    await Bun.sleep(1200);
    await shot("7-planisphere");
    for (let k = 0; k < 14 && !(await a.js<boolean>(`document.querySelector(".fl-mapbody").classList.contains("tac")`)); k++)
      await a.mouse("wheel", 800, 480, { deltaY: -240 });
    await a.waitFor(`document.querySelector(".fl-mapbody").classList.contains("tac")`, 5000);
    await Bun.sleep(800);
    await drawn();
    await shot("8-du-planisphere-a-la-carte");
    await a.click("[data-testid=map-full]");
    await a.waitFor(`!document.body.classList.contains("map-open")`, 5000);
  }, 120_000);

  test("aboard an aircraft: the automatisms, their lamps; the weather on the chart; the plan traced", async () => {
    await a.click("[data-testid=map-full]");
    await a.waitFor(`document.body.classList.contains("map-open")`, 5000);
    await a.click("[data-testid=map-tab-tac]");
    await a.click("[data-testid=map-tablet]");
    await a.waitFor(`!!document.querySelector("[data-testid=fc-air-ap]")`, 5000);
    await a.js(`(() => { const c = __bh.camera; if (c.jetModes.alt === null) c.jetToggle("ap"); return 1; })()`);
    await a.waitFor(`document.querySelectorAll(".fc-op.lit").length > 0`, 5000);
    await Bun.sleep(500);
    await shot("13-automatismes-f35");
    await a.click("[data-testid=tablet-ship]");
    await Bun.sleep(600);
    await shot("14-appareil-f35");
    await a.click("[data-testid=map-tablet]");
    await a.js(`(() => { __bh.game.set("weather", "random"); __bh.flight.hud.tacMap.setRange(160); return 1; })()`);
    await a.click("[data-testid=map-weather]");
    await Bun.sleep(1500);
    await drawn();
    await Bun.sleep(1500);
    expect(await a.js<boolean>(`__bh.flight.hud.tacMap.state().layers.weather`)).toBe(true);
    await shot("15-meteo");
    await a.click("[data-testid=map-weather]");
    // (the plan traced: two clicks, two points; one opened)
    await a.js(`(() => { __bh.camera.nav.route.wps.length = 0; __bh.camera.routeChanged(); return 1; })()`);
    await Bun.sleep(500);
    await a.click("[data-testid=rp-trace]");
    for (const [x, y] of [
      [900, 300],
      [1200, 420],
    ] as const) {
      await a.mouse("move", x, y);
      await a.mouse("down", x, y);
      await a.mouse("up", x, y);
      await Bun.sleep(500);
    }
    expect(await a.js<string[]>(`__bh.camera.nav.route.wps.map((w) => w.name)`)).toEqual(["PPOS", "WP01", "WP02"]);
    await a.click("[data-testid=jm-wp-2]");
    await a.waitFor(`!!document.querySelector(".jm-wp.open")`, 3000);
    await shot("16-plan-trace");
    await a.click("[data-testid=map-full]");
  }, 150_000);

  test("on the Moon: its own chart", async () => {
    await a.js(`(() => { __bh.settings.vessel = "ranger"; return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
    await a.js(`(() => { __bh.game.land("moon", 0.674, 23.473); for (let i = 0; i < 10; i++) __bh.step(1 / 30); return 1; })()`);
    await a.waitFor(`__bh.flight.hud.tacMap.state().body === "moon"`, 20_000);
    await a.click("[data-testid=map-full]");
    await a.click("[data-testid=map-tab-tac]");
    await a.js(`(() => { __bh.flight.hud.tacMap.setRange(60); return 1; })()`);
    await Bun.sleep(1000);
    await drawn();
    await shot("17-lune");
    await a.click("[data-testid=map-full]");
  }, 150_000);

  test("in orbit: the ground track on the chart; the 3D map", async () => {
    await a.js(`(() => { __bh.settings.vessel = "ranger"; __bh.game.orbit("earth", { altKm: 400, inc: 40 }); return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "ranger" && !__bh.camera.airFlight.inAir && !__bh.camera.ourLanded`, 60_000);
    await Bun.sleep(4000);
    await a.click("[data-testid=map-full]");
    await a.waitFor(`document.body.classList.contains("map-open")`, 5000);
    await a.click("[data-testid=map-tab-orbit]");
    await Bun.sleep(2500);
    await shot("9-3d");
    await a.click("[data-testid=tablet-computer]");
    // (the computer — C8 —: one program open at a time; one planned; the target's part of the analysis)
    const open = () => a.js<number>(`document.querySelectorAll(".fc-body .fc-op.open").length`);
    expect(await open()).toBe(1);
    // (in orbit: circularize, the apsides, then the Hohmann transfer; the launch closes the list)
    await a.click(".fc-body .fc-op:nth-of-type(4) .fc-op-t");
    expect(await open()).toBe(1);
    await a.click(".fc-body .fc-op.open .fc-go");
    await a.waitFor(`!!document.querySelector(".fc-result .fc-card, .fc-result .fc-err")`, 20_000);
    await Bun.sleep(800);
    await shot("11-ordinateur-plan");
    await a.js(`(() => { __bh.settings.target = "iss"; return 1; })()`);
    await Bun.sleep(1200);
    await a.js(`(document.querySelectorAll(".fc-tabs button")[1].click(), 1)`);
    await Bun.sleep(1200);
    await shot("12-ordinateur-cible");
    // (every page of the tablet, in the same hand)
    for (const page of ["ship", "systems", "telemetry", "charts", "camera", "sky", "log"]) {
      await a.click(`[data-testid=tablet-${page}]`);
      await Bun.sleep(700);
      await shot(`20-tablette-${page}`);
    }
    await a.click("[data-testid=tablet-computer]");
    await a.click("[data-testid=map-tab-tac]");
    await Bun.sleep(1500);
    if (await a.js<boolean>(`document.querySelector(".fl-mapbody").classList.contains("tac")`)) {
      await drawn();
      await shot("10-orbite-sur-la-carte");
    }
    expect(await a.js<number>(`__bh.flight.hud.lastInfo ? 1 : 0`)).toBe(1);
  }, 150_000);
});
